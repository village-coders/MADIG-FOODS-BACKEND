import type { Request, Response } from "express";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/db.js";
import { seedInitialDataIfEmpty } from "../src/services/seed.service.js";

const app = createApp();
let initialized = false;
let initPromise: Promise<void> | null = null;

async function ensureInitialized(): Promise<void> {
  if (initialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      await connectDatabase();
      await seedInitialDataIfEmpty();
      initialized = true;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export default async function handler(req: Request, res: Response) {
  await ensureInitialized();
  return app(req, res);
}
