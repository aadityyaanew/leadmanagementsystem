import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie, getRoleLabel } from "@/lib/auth";

export const dynamic = "force-dynamic";

const DEDUPE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes per viewer per lead

async function getSessionFromRequest(request) {
  let cookieVal = request.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

/**
 * POST /api/leads/view
 * Logs when an authenticated Admin, Unit Head, or Counsellor opens a lead,
 * recording their name, position, date, and time inside `leads.timeline`.
 */
export async function POST(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.name) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const leadId = String(body.leadId || "").trim();
    if (!leadId) {
      return NextResponse.json(
        { success: false, error: "leadId is required" },
        { status: 400 }
      );
    }

    await initDatabase();
    const db = getDbPool();

    const [rows] = await db.query(
      "SELECT id, timeline FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Lead not found" },
        { status: 404 }
      );
    }

    let timeline = [];
    try {
      timeline = Array.isArray(rows[0].timeline)
        ? [...rows[0].timeline]
        : typeof rows[0].timeline === "string"
        ? JSON.parse(rows[0].timeline || "[]")
        : [];
    } catch {
      timeline = [];
    }

    const viewerName = String(session.name).trim();
    const positionLabel = getRoleLabel(session.role) || session.role || "User";
    const actorLabel = `${viewerName} (${positionLabel})`;
    const nowMs = Date.now();

    const recentlyLogged = timeline.some((ev) => {
      if (!ev || ev.event !== "Lead Viewed") return false;
      if (ev.actor !== actorLabel) return false;
      const evMs = new Date(ev.date || 0).getTime();
      return !Number.isNaN(evMs) && nowMs - evMs < DEDUPE_WINDOW_MS;
    });

    if (recentlyLogged) {
      return NextResponse.json({ success: true, logged: false, deduped: true });
    }

    const viewEvent = {
      date: new Date(nowMs).toISOString(),
      event: "Lead Viewed",
      detail: `Lead opened by ${viewerName} · Position: ${positionLabel}`,
      actor: actorLabel,
      source: "Lead Access",
      viewerName,
      viewerRole: positionLabel,
    };

    timeline.unshift(viewEvent);
    if (timeline.length > 200) {
      timeline = timeline.slice(0, 200);
    }

    await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
      JSON.stringify(timeline),
      leadId,
    ]);

    return NextResponse.json({ success: true, logged: true, event: viewEvent });
  } catch (error) {
    console.error("POST /api/leads/view error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to log lead view" },
      { status: 500 }
    );
  }
}
