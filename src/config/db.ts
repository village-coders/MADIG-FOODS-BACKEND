import mongoose from "mongoose";
import { env } from "./env.js";

let connectPromise: Promise<typeof mongoose> | null = null;

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectPromise) {
    mongoose.set("strictQuery", true);
    connectPromise = mongoose.connect(env.MONGODB_URI).catch((err) => {
      connectPromise = null;
      throw err;
    });
  }

  await connectPromise;
  console.log("[DB] Connected to MongoDB successfully");
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  connectPromise = null;
}
