import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { syncInboundEmailReplies } from "@/lib/imapReplySync";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const result = await syncInboundEmailReplies(db, { force: true });
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/cron/sync-email-replies error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

export async function POST() {
  return GET();
}
