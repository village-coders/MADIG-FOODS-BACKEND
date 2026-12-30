import { Router, type Request, type Response, type NextFunction } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { VisitorSession } from "../models/VisitorSession.js";
import { ActivityLog } from "../models/ActivityLog.js";
import { requireAdminAuth } from "../middleware/auth.middleware.js";
import { AppError } from "../middleware/error.middleware.js";
import { sendPushToAdmins } from "../services/push.service.js";
import type { AuthenticatedRequest } from "../types/index.js";

const router = Router();

const heartbeatSchema = z.object({
  visitorId: z.string().trim().min(4).max(100),
  path: z.string().trim().max(200).optional().default("/"),
  appInstalled: z.boolean().optional(),
});

const appInstalledSchema = z.object({
  visitorId: z.string().trim().min(4).max(100),
});

interface GeoInfo {
  city: string;
  region: string;
  country: string;
  countryCode: string;
  cachedAt: number;
}

const geoCache = new Map<string, GeoInfo>();
const GEO_SUCCESS_TTL = 6 * 60 * 60 * 1000; // 6 hours
const GEO_FAIL_TTL = 10 * 60 * 1000; // 10 minutes

function extractClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof rawForwarded === "string" && rawForwarded.trim()) {
    const first = rawForwarded.split(",")[0]?.trim();
    if (first) return first.replace(/^::ffff:/, "");
  }
  const realIp = req.headers["x-real-ip"];
  const rawRealIp = Array.isArray(realIp) ? realIp[0] : realIp;
  if (typeof rawRealIp === "string" && rawRealIp.trim()) {
    return rawRealIp.trim().replace(/^::ffff:/, "");
  }
  return (req.ip || req.socket.remoteAddress || "Unknown").replace(/^::ffff:/, "");
}

function detectDeviceType(ua: string): "mobile" | "tablet" | "desktop" {
  const lower = ua.toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(lower)) return "tablet";
  if (/mobi|android|iphone|ipod|blackberry|iemobile|opera mini/.test(lower)) {
    return "mobile";
  }
  return "desktop";
}

function isLocalOrPrivateIp(ip: string): boolean {
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "localhost" ||
    ip === "Unknown" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 2500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "madig-foods-monitor/1.0" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveGeo(ip: string, req: Request): Promise<GeoInfo> {
  if (isLocalOrPrivateIp(ip)) {
    return {
      city: "Local Network",
      region: "",
      country: "Localhost",
      countryCode: "",
      cachedAt: Date.now(),
    };
  }

  // Fast path: proxy geo headers if present
  const headerCountry = String(
    req.headers["cf-ipcountry"] || req.headers["x-vercel-ip-country"] || ""
  ).trim();
  const headerCity = String(
    req.headers["cf-ipcity"] || req.headers["x-vercel-ip-city"] || ""
  ).trim();
  if (headerCountry && headerCountry !== "XX" && headerCity) {
    return {
      city: decodeURIComponent(headerCity),
      region: "",
      country: headerCountry,
      countryCode: headerCountry.length === 2 ? headerCountry : "",
      cachedAt: Date.now(),
    };
  }

  const cached = geoCache.get(ip);
  if (cached) {
    const ttl = cached.country === "Unknown" ? GEO_FAIL_TTL : GEO_SUCCESS_TTL;
    if (Date.now() - cached.cachedAt < ttl) {
      return cached;
    }
  }

  // Provider 1: ipwho.is (HTTPS, generous free limit, very reliable on Render)
  const ipwho = await fetchJsonWithTimeout<{
    success?: boolean;
    city?: string;
    region?: string;
    country?: string;
    country_code?: string;
  }>(`https://ipwho.is/${encodeURIComponent(ip)}`);

  if (ipwho?.success && (ipwho.city || ipwho.country)) {
    const info: GeoInfo = {
      city: ipwho.city || "Unknown",
      region: ipwho.region || "",
      country: ipwho.country || "Unknown",
      countryCode: ipwho.country_code || "",
      cachedAt: Date.now(),
    };
    geoCache.set(ip, info);
    return info;
  }

  // Provider 2: ipapi.co fallback
  const ipapi = await fetchJsonWithTimeout<{
    error?: boolean;
    city?: string;
    region?: string;
    country_name?: string;
    country_code?: string;
  }>(`https://ipapi.co/${encodeURIComponent(ip)}/json/`);

  if (ipapi && !ipapi.error && (ipapi.city || ipapi.country_name)) {
    const info: GeoInfo = {
      city: ipapi.city || "Unknown",
      region: ipapi.region || "",
      country: ipapi.country_name || "Unknown",
      countryCode: ipapi.country_code || "",
      cachedAt: Date.now(),
    };
    geoCache.set(ip, info);
    return info;
  }

  // Provider 3: ip-api.com fallback
  const ipApiCom = await fetchJsonWithTimeout<{
    status?: string;
    city?: string;
    regionName?: string;
    country?: string;
    countryCode?: string;
  }>(
    `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city`
  );

  if (ipApiCom?.status === "success" && (ipApiCom.city || ipApiCom.country)) {
    const info: GeoInfo = {
      city: ipApiCom.city || "Unknown",
      region: ipApiCom.regionName || "",
      country: ipApiCom.country || "Unknown",
      countryCode: ipApiCom.countryCode || "",
      cachedAt: Date.now(),
    };
    geoCache.set(ip, info);
    return info;
  }

  const fallback: GeoInfo = {
    city: "Unknown",
    region: "",
    country: "Unknown",
    countryCode: "",
    cachedAt: Date.now(),
  };
  geoCache.set(ip, fallback);
  return fallback;
}

// Public: Live visitor heartbeat (race-safe atomic upsert)
router.post("/heartbeat", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { visitorId, path, appInstalled } = heartbeatSchema.parse(req.body);
    const ipAddress = extractClientIp(req);
    const userAgent = String(req.headers["user-agent"] || "");
    const deviceType = detectDeviceType(userAgent);
    const now = new Date();

    const existing = await VisitorSession.findOne({ visitorId });
    const needsGeo =
      !existing ||
      existing.country === "Unknown" ||
      (existing.ipAddress !== ipAddress && !isLocalOrPrivateIp(ipAddress));

    const geo = needsGeo ? await resolveGeo(ipAddress, req) : null;
    const pathChanged = !existing || existing.currentPath !== path;
    const newlyInstalled = Boolean(appInstalled && !existing?.appInstalled);

    const setFields: Record<string, unknown> = {
      ipAddress,
      currentPath: path,
      deviceType,
      userAgent,
      lastSeenAt: now,
    };

    if (geo) {
      setFields.city = geo.city;
      setFields.region = geo.region;
      setFields.country = geo.country;
      setFields.countryCode = geo.countryCode;
    }

    if (newlyInstalled) {
      setFields.appInstalled = true;
      setFields.installedAt = now;
    }

    const updated = await VisitorSession.findOneAndUpdate(
      { visitorId },
      {
        $set: setFields,
        $inc: { totalPageViews: pathChanged ? 1 : 0 },
        $setOnInsert: {
          visitorId,
          ...(!newlyInstalled ? { appInstalled: Boolean(appInstalled) } : {}),
        },
      },
      { upsert: true, new: true }
    );

    if (newlyInstalled && updated) {
      const loc =
        updated.city !== "Unknown"
          ? `${updated.city}, ${updated.country}`
          : updated.country;
      void sendPushToAdmins({
        title: "New MADIG FOODS App Install!",
        body: `A ${deviceType} visitor from ${loc} opened the installed app.`,
        url: "/admin",
        tag: "app-install",
      });
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Public: Record PWA app download/install (race-safe atomic upsert)
router.post("/app-installed", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { visitorId } = appInstalledSchema.parse(req.body);
    const ipAddress = extractClientIp(req);
    const userAgent = String(req.headers["user-agent"] || "");
    const deviceType = detectDeviceType(userAgent);
    const now = new Date();

    const existing = await VisitorSession.findOne({ visitorId });
    const wasAlreadyInstalled = Boolean(existing?.appInstalled);
    const geo =
      !existing || existing.country === "Unknown"
        ? await resolveGeo(ipAddress, req)
        : null;

    const session = await VisitorSession.findOneAndUpdate(
      { visitorId },
      {
        $set: {
          ipAddress,
          deviceType,
          userAgent,
          appInstalled: true,
          lastSeenAt: now,
          ...(wasAlreadyInstalled ? {} : { installedAt: now }),
          ...(geo
            ? {
                city: geo.city,
                region: geo.region,
                country: geo.country,
                countryCode: geo.countryCode,
              }
            : {}),
        },
        $setOnInsert: {
          visitorId,
          currentPath: "/",
          totalPageViews: 1,
        },
      },
      { upsert: true, new: true }
    );

    if (!wasAlreadyInstalled && session) {
      const loc =
        session.city !== "Unknown"
          ? `${session.city}, ${session.country}`
          : session.country;
      void sendPushToAdmins({
        title: "New MADIG FOODS App Install!",
        body: `A ${deviceType} visitor from ${loc} just installed the app.`,
        url: "/admin",
        tag: "app-install",
      });
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Admin: Live Monitoring & Audit Activity Feed
router.get(
  "/live",
  requireAdminAuth,
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const onlineCutoff = new Date(Date.now() - 90 * 1000); // Active in last 90s
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [
        onlineVisitors,
        recentVisitors,
        totalUniqueVisitors,
        totalAppDownloads,
        todayVisitors,
        recentActivity,
      ] = await Promise.all([
        VisitorSession.find({ lastSeenAt: { $gte: onlineCutoff } })
          .sort({ lastSeenAt: -1 })
          .limit(100),
        VisitorSession.find().sort({ lastSeenAt: -1 }).limit(80),
        VisitorSession.countDocuments(),
        VisitorSession.countDocuments({ appInstalled: true }),
        VisitorSession.countDocuments({ lastSeenAt: { $gte: startOfDay } }),
        ActivityLog.find().sort({ createdAt: -1 }).limit(50),
      ]);

      res.json({
        success: true,
        summary: {
          onlineNow: onlineVisitors.length,
          todayVisitors,
          totalUniqueVisitors,
          totalAppDownloads,
        },
        onlineVisitors,
        recentVisitors,
        recentActivity,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin only: Clear all audit logs
router.delete(
  "/activity",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (req.user?.role !== "admin") {
        throw new AppError("Only admin users can clear audit logs", 403);
      }
      const result = await ActivityLog.deleteMany({});
      res.json({
        success: true,
        deletedCount: result.deletedCount,
        message: "Audit logs cleared",
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin only: Delete a single audit log entry
router.delete(
  "/activity/:id",
  requireAdminAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (req.user?.role !== "admin") {
        throw new AppError("Only admin users can delete audit logs", 403);
      }
      const id = String(req.params.id ?? "");
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError("Invalid activity log ID", 400);
      }
      await ActivityLog.findByIdAndDelete(id);
      res.json({ success: true, message: "Audit log entry deleted" });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
