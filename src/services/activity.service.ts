import mongoose from "mongoose";
import { ActivityLog, type IActivityLog } from "../models/ActivityLog.js";

export async function logAdminActivity(params: {
  actorId?: string;
  actorName: string;
  action: string;
  summary: string;
  entityType: IActivityLog["entityType"];
  entityId?: string;
}): Promise<void> {
  try {
    await ActivityLog.create({
      actorId:
        params.actorId && mongoose.isValidObjectId(params.actorId)
          ? new mongoose.Types.ObjectId(params.actorId)
          : undefined,
      actorName: params.actorName,
      action: params.action,
      summary: params.summary,
      entityType: params.entityType,
      entityId: params.entityId,
    });
  } catch (err) {
    console.error("[ActivityLog] Failed to record activity:", err);
  }
}
