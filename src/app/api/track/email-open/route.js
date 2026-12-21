import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

// 1x1 transparent GIF buffer
const PIXEL_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

const PIXEL_HEADERS = {
  "Content-Type": "image/gif",
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

/**
 * GET /api/track/email-open?t=<tracking_token>
 * Tracks when a lead opens an outbound email sent from CMS and logs
 * an "Email Opened" event directly into the lead's Activity History.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = (searchParams.get("t") || "").trim();

    if (token && token.length >= 16) {
      await initDatabase();
      const db = getDbPool();

      const [emailRows] = await db.query(
        `SELECT id, lead_id, to_email, subject, opened_at, open_count
         FROM lead_emails
         WHERE tracking_token = ?
         LIMIT 1`,
        [token]
      );
      const emailRecord = emailRows[0];

      if (emailRecord) {
        const nextCount = Number(emailRecord.open_count || 0) + 1;
        await db.query(
          `UPDATE lead_emails
           SET open_count = ?,
               opened_at = COALESCE(opened_at, NOW())
           WHERE id = ?`,
          [nextCount, emailRecord.id]
        );

        // Log "Email Opened" into the lead's timeline (deduplicate within 5 mins)
        const [leadRows] = await db.query(
          "SELECT id, name, timeline FROM leads WHERE id = ? LIMIT 1",
          [emailRecord.lead_id]
        );
        const lead = leadRows[0];
        if (lead) {
          let timeline = [];
          try {
            timeline = Array.isArray(lead.timeline)
              ? [...lead.timeline]
              : typeof lead.timeline === "string"
              ? JSON.parse(lead.timeline || "[]")
              : [];
          } catch {
            timeline = [];
          }

          const nowMs = Date.now();
          const recentDup = timeline.find((ev) => {
            if (!ev || ev.event !== "Email Opened" || ev.emailId !== emailRecord.id) {
              return false;
            }
            const evMs = new Date(ev.date || 0).getTime();
            return !Number.isNaN(evMs) && nowMs - evMs < 5 * 60 * 1000;
          });

          if (!recentDup) {
            timeline.unshift({
              date: new Date(nowMs).toISOString(),
              event: "Email Opened",
              detail: `${lead.name || emailRecord.to_email} opened email "${emailRecord.subject}" (Open #${nextCount})`,
              actor: lead.name || "Lead",
              source: "SMTP Email",
              emailId: emailRecord.id,
            });

            if (timeline.length > 200) {
              timeline = timeline.slice(0, 200);
            }

            await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
              JSON.stringify(timeline),
              lead.id,
            ]);
          }
        }
      }
    }
  } catch (err) {
    console.warn("GET /api/track/email-open warning:", err.message);
  }

  return new NextResponse(PIXEL_GIF, { status: 200, headers: PIXEL_HEADERS });
}
