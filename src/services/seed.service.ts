import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { Product } from "../models/Product.js";
import { SalesLink } from "../models/SalesLink.js";
import { HeroSlide } from "../models/HeroSlide.js";

interface InitialAdminConfig {
  name: string;
  email: string;
  password: string;
  role?: "admin" | "staff";
}

function parseInitialAdminsFromEnv(): InitialAdminConfig[] {
  const raw = process.env.INITIAL_ADMINS_JSON?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is InitialAdminConfig =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as InitialAdminConfig).name === "string" &&
        typeof (item as InitialAdminConfig).email === "string" &&
        typeof (item as InitialAdminConfig).password === "string" &&
        (item as InitialAdminConfig).password.length >= 6
    );
  } catch {
    console.warn("[Seed] Invalid INITIAL_ADMINS_JSON format; skipping env admin bootstrap");
    return [];
  }
}

export async function seedInitialDataIfEmpty(): Promise<void> {
  // Remove legacy demo accounts if present
  await User.deleteMany({
    email: { $in: ["admin@madigfoods.com", "manager@madigfoods.com"] },
  });

  // Normalize any legacy superadmin role to admin
  await User.updateMany({ role: "superadmin" }, { $set: { role: "admin" } });

  // Optional env-driven admin bootstrap (set INITIAL_ADMINS_JSON in Render env, never in git)
  const envAdmins = parseInitialAdminsFromEnv();
  for (const member of envAdmins) {
    const email = member.email.toLowerCase().trim();
    const existing = await User.findOne({ email });
    if (!existing) {
      const passwordHash = await bcrypt.hash(member.password, 12);
      await User.create({
        name: member.name.trim(),
        email,
        passwordHash,
        role: member.role === "staff" ? "staff" : "admin",
      });
      console.log(`[Seed] Bootstrapped ${member.role || "admin"} account: ${member.name}`);
    }
  }

  const admins = await User.find().sort({ createdAt: 1 }).limit(2);
  const primaryAdmin = admins[0] ?? null;
  const manager = admins[1] ?? primaryAdmin;

  const existingProducts = await Product.countDocuments();
  if (existingProducts === 0 && primaryAdmin && manager) {
      const createdProducts = await Product.create([
        {
          name: "Jollof Pepper Mix Hot (150g)",
          description:
            "The perfect blend for delicious Jollof — 100% natural ingredients, bold spicy heat, sealed fresh in wholesale cartons.",
          category: "Pepper Mixes",
          sku: "MF-WS-015",
          shipmentBatch: "SHP-2026-015",
          price: 96.0,
          imageUrl: "/images/products/jollof-pepper-mix-hot.jpg",
          type: "wholesale",
          quantity: 40,
          unitsPerPack: 12,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: manager._id,
          lastUpdatedByName: manager.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 4),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 48,
              delta: 48,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Recorded from Shipment Batch SHP-2026-015",
              createdAt: new Date(Date.now() - 86400000 * 2),
            },
            {
              previousQuantity: 48,
              newQuantity: 40,
              delta: -8,
              updatedByName: manager.name,
              updatedById: manager._id,
              source: "admin_edit",
              note: "Sold 8 packs to AfroMart Groceries",
              createdAt: new Date(Date.now() - 3600000 * 4),
            },
          ],
        },
        {
          name: "Jollof Pepper Mix Mild (250g Jar)",
          description:
            "Rich, aromatic mild Jollof pepper mix crafted from 100% natural ingredients — family-friendly warmth in resealable 250g jars.",
          category: "Pepper Mixes",
          sku: "MF-WS-019",
          shipmentBatch: "SHP-2026-015",
          price: 112.0,
          imageUrl: "/images/products/jollof-pepper-mix-mild.jpg",
          type: "wholesale",
          quantity: 35,
          unitsPerPack: 12,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 10),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 35,
              delta: 35,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Recorded from Shipment Batch SHP-2026-015",
              createdAt: new Date(Date.now() - 3600000 * 10),
            },
          ],
        },
        {
          name: "Chopped Pepper Mix (250g Jar)",
          description:
            "Fresh, chopped, flavorful 100% natural pepper medley in 250g jars — ideal for stews, Ayamase, stir-fries, and grilled meats.",
          category: "Pepper Mixes",
          sku: "MF-WS-017",
          shipmentBatch: "SHP-2026-015",
          price: 108.0,
          imageUrl: "/images/products/chopped-pepper-mix.jpg",
          type: "wholesale",
          quantity: 26,
          unitsPerPack: 12,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 8),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 26,
              delta: 26,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Recorded from Shipment Batch SHP-2026-015",
              createdAt: new Date(Date.now() - 3600000 * 8),
            },
          ],
        },
        {
          name: "White Corn Pap — African Ogi (500g)",
          description:
            "Ready-to-cook Halal-certified White Corn Pap (African Ogi), smooth and nourishing — 8 boxes in a wholesale pack.",
          category: "Pap & Flours",
          sku: "MF-WS-025",
          shipmentBatch: "SHP-2026-016",
          price: 68.0,
          imageUrl: "/images/products/white-corn-pap.jpg",
          type: "wholesale",
          quantity: 32,
          unitsPerPack: 8,
          createdById: manager._id,
          createdByName: manager.name,
          lastUpdatedById: manager._id,
          lastUpdatedByName: manager.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 6),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 32,
              delta: 32,
              updatedByName: manager.name,
              updatedById: manager._id,
              source: "initial_shipment",
              note: "Shipment Batch SHP-2026-016 (8 in a pack)",
              createdAt: new Date(Date.now() - 3600000 * 6),
            },
          ],
        },
        {
          name: "Yellow Corn Pap — African Ogi (500g)",
          description:
            "Ready-to-cook Halal-certified Yellow Corn Pap (Pap de maïs jaune / African Ogi) — creamy, golden, and rich in natural flavour.",
          category: "Pap & Flours",
          sku: "MF-RT-026",
          shipmentBatch: "SHP-2026-016",
          price: 9.5,
          imageUrl: "/images/products/yellow-corn-pap.jpg",
          type: "retail",
          quantity: 110,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 5),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 110,
              delta: 110,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Initial retail stock recorded",
              createdAt: new Date(Date.now() - 3600000 * 5),
            },
          ],
        },
        {
          name: "Cassava Fufu Flour (1kg)",
          description:
            "Halal-certified, finely milled 1kg Cassava Fufu Flour — prepares into smooth, lump-free traditional fufu in minutes.",
          category: "Pap & Flours",
          sku: "MF-RT-027",
          shipmentBatch: "SHP-2026-016",
          price: 11.0,
          imageUrl: "/images/products/cassava-fufu-flour.jpg",
          type: "retail",
          quantity: 120,
          createdById: manager._id,
          createdByName: manager.name,
          lastUpdatedById: manager._id,
          lastUpdatedByName: manager.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 3),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 130,
              delta: 130,
              updatedByName: manager.name,
              updatedById: manager._id,
              source: "initial_shipment",
              note: "Initial retail stock logged",
              createdAt: new Date(Date.now() - 86400000),
            },
            {
              previousQuantity: 130,
              newQuantity: 120,
              delta: -10,
              updatedByName: manager.name,
              updatedById: manager._id,
              source: "admin_edit",
              note: "Walk-in retail sales",
              createdAt: new Date(Date.now() - 3600000 * 3),
            },
          ],
        },
        {
          name: "Dry Mango Flakes (50g)",
          description:
            "Naturally sweet, chewy sun-dried tropical mango flakes in a handy 50g resealable pouch — zero preservatives.",
          category: "Dried Fruits & Snacks",
          sku: "MF-RT-018",
          shipmentBatch: "SHP-2026-015",
          price: 6.5,
          imageUrl: "/images/products/dry-mango-flakes.jpg",
          type: "retail",
          quantity: 145,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 2),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 145,
              delta: 145,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Shipment verified",
              createdAt: new Date(Date.now() - 3600000 * 2),
            },
          ],
        },
        {
          name: "Jollof Pepper Mix Hot (150g Retail)",
          description:
            "Single 150g resealable pouch of our 100% natural Hot Jollof Pepper Mix — ready for party Jollof right at home.",
          category: "Pepper Mixes",
          sku: "MF-RT-021",
          shipmentBatch: "SHP-2026-015",
          price: 8.5,
          imageUrl: "/images/products/jollof-pepper-mix-hot.jpg",
          type: "retail",
          quantity: 140,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000 * 2),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 140,
              delta: 140,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Retail pouch stock logged",
              createdAt: new Date(Date.now() - 3600000 * 2),
            },
          ],
        },
        {
          name: "Chopped Pepper Mix (250g Retail Jar)",
          description:
            "Single 250g jar of fresh, flavorful chopped pepper mix for quick everyday stews and sauces.",
          category: "Pepper Mixes",
          sku: "MF-RT-024",
          shipmentBatch: "SHP-2026-015",
          price: 10.0,
          imageUrl: "/images/products/chopped-pepper-mix.jpg",
          type: "retail",
          quantity: 105,
          createdById: manager._id,
          createdByName: manager.name,
          lastUpdatedById: primaryAdmin._id,
          lastUpdatedByName: primaryAdmin.name,
          lastUpdatedAt: new Date(Date.now() - 3600000),
          quantityHistory: [
            {
              previousQuantity: 0,
              newQuantity: 105,
              delta: 105,
              updatedByName: primaryAdmin.name,
              updatedById: primaryAdmin._id,
              source: "initial_shipment",
              note: "Retail jar stock logged",
              createdAt: new Date(Date.now() - 3600000),
            },
          ],
        },
      ]);

      const firstProduct = createdProducts[0];
      if (firstProduct) {
        await SalesLink.create({
          token: "madig-jollof-hot",
          productId: firstProduct._id,
          createdById: primaryAdmin._id,
          createdByName: primaryAdmin.name,
          note: "Direct Wholesale Offer — Jollof Pepper Mix Hot (Pay by Card)",
          isActive: true,
        });
      }

      console.log("[Seed] Seeded MADIG FOODS real product catalog with packaged images");
    }

  // Seed default landing page hero slides if none exist
  const existingSlides = await HeroSlide.countDocuments();
  if (existingSlides === 0) {
    const fallbackAuthor = primaryAdmin?.name || "Amina";
    await HeroSlide.create([
      {
        title: "My Go-To White Corn Pap!",
        badge: "Featured",
        imageUrl: "/images/hero-white-corn-pap-featured.jpg",
        hideOverlay: true,
        order: 0,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
      {
        title: "Jollof Pepper Mix Hot",
        badge: "Bestseller",
        imageUrl: "/images/products/jollof-pepper-mix-hot.jpg",
        hideOverlay: false,
        order: 1,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
      {
        title: "White Corn Pap",
        badge: "8 in a Pack",
        imageUrl: "/images/products/white-corn-pap.jpg",
        hideOverlay: false,
        order: 2,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
      {
        title: "Dry Mango Flakes",
        badge: "100% Natural",
        imageUrl: "/images/products/dry-mango-flakes.jpg",
        hideOverlay: false,
        order: 3,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
      {
        title: "Yellow Corn Pap",
        badge: "Halal Certified",
        imageUrl: "/images/products/yellow-corn-pap.jpg",
        hideOverlay: false,
        order: 4,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
      {
        title: "Cassava Fufu Flour",
        badge: "1kg Pack",
        imageUrl: "/images/products/cassava-fufu-flour.jpg",
        hideOverlay: false,
        order: 5,
        isActive: true,
        createdById: primaryAdmin?._id,
        createdByName: fallbackAuthor,
        lastUpdatedById: primaryAdmin?._id,
        lastUpdatedByName: fallbackAuthor,
      },
    ]);
    console.log("[Seed] Seeded default MADIG FOODS landing hero slides");
  }
}
