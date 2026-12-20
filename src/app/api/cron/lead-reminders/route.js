import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { checkAndSendUncalledLeadReminders } from "@/lib/leadReminders";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/lead-reminders
 * Checks for fresh leads ("New Lead") added >= 15 minutes ago with no logged call
 * and sends a single reminder email to the owner (with Super Admin in BCC).
 *
 * Optional auth: set CRON_SECRET (or pass ?secret=<CMS_WEBHOOK_SECRET>) for external schedulers.
 */
export async function GET(request) {
  try {
    const cronSecret = process.env.CRON_SECRET || process.env.CMS_WEBHOOK_SECRET;
    if (cronSecret) {
      const provided =
        request.headers.get("x-cron-secret") ||
        request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
        request.nextUrl.searchParams.get("secret") ||
        "";
      if (provided && provided !== cronSecret) {
        return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
      }
    }

    await initDatabase();
    const db = getDbPool();
    const result = await checkAndSendUncalledLeadReminders(db, {
      minutesThreshold: 15,
      force: true,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/cron/lead-reminders error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
