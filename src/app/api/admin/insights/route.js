import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function requireAdmin(request) {
  let cookieVal = request.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  const session = parseSessionCookie(cookieVal);
  if (!session || session.role !== "Admin") {
    return null;
  }
  return session;
}

function getDateFilter(range) {
  switch (range) {
    case "today":
      return { sql: "created_at >= CURDATE()", label: "Today" };
    case "7d":
      return { sql: "created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)", label: "Last 7 Days" };
    case "90d":
      return { sql: "created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)", label: "Last 90 Days" };
    case "all":
      return { sql: "1=1", label: "All Time" };
    case "30d":
    default:
      return { sql: "created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)", label: "Last 30 Days" };
  }
}

/**
 * GET /api/admin/insights?range=7d|30d|90d|today|all
 * Admin-only analytics & acquisition insights for comparedegree.com
 */
export async function GET(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Admin access required." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();

    const { searchParams } = new URL(request.url);
    const range = (searchParams.get("range") || "30d").toLowerCase();
    const { sql: dateSql, label: rangeLabel } = getDateFilter(range);

    // 1. KPI Summary
    const [[kpiRow]] = await db.query(
      `SELECT
         COUNT(*) AS totalPageviews,
         COUNT(DISTINCT visitor_id) AS uniqueVisitors,
         COUNT(DISTINCT session_id) AS totalSessions
       FROM website_visits
       WHERE ${dateSql}`
    );

    const totalPageviews = Number(kpiRow?.totalPageviews || 0);
    const uniqueVisitors = Number(kpiRow?.uniqueVisitors || 0);
    const totalSessions = Number(kpiRow?.totalSessions || 0);

    // 2. Channels Breakdown (by session_start / first row per session approximation)
    const [channelRows] = await db.query(
      `SELECT
         channel,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(DISTINCT visitor_id) AS visitors,
         COUNT(*) AS pageviews
       FROM website_visits
       WHERE ${dateSql}
       GROUP BY channel
       ORDER BY sessions DESC, pageviews DESC`
    );

    const channels = channelRows.map((c) => ({
      channel: c.channel || "Direct",
      sessions: Number(c.sessions || 0),
      visitors: Number(c.visitors || 0),
      pageviews: Number(c.pageviews || 0),
      share:
        totalSessions > 0
          ? Math.round((Number(c.sessions || 0) / totalSessions) * 1000) / 10
          : 0,
    }));

    // 3. Daily Trend
    const [trendRows] = await db.query(
      `SELECT
         DATE(created_at) AS day,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(DISTINCT visitor_id) AS visitors,
         COUNT(*) AS pageviews
       FROM website_visits
       WHERE ${dateSql}
       GROUP BY DATE(created_at)
       ORDER BY day ASC
       LIMIT 90`
    );

    const trend = trendRows.map((t) => ({
      day: t.day instanceof Date ? t.day.toISOString().slice(0, 10) : String(t.day),
      sessions: Number(t.sessions || 0),
      visitors: Number(t.visitors || 0),
      pageviews: Number(t.pageviews || 0),
    }));

    // 4. Top Sources & Mediums
    const [sourceRows] = await db.query(
      `SELECT
         source,
         COALESCE(NULLIF(medium, ''), 'none') AS medium,
         channel,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(DISTINCT visitor_id) AS visitors,
         COUNT(*) AS pageviews
       FROM website_visits
       WHERE ${dateSql}
       GROUP BY source, medium, channel
       ORDER BY sessions DESC, pageviews DESC
       LIMIT 15`
    );

    // 5. Top UTM Campaigns
    const [campaignRows] = await db.query(
      `SELECT
         campaign,
         source,
         COALESCE(NULLIF(medium, ''), 'none') AS medium,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(DISTINCT visitor_id) AS visitors
       FROM website_visits
       WHERE ${dateSql}
         AND campaign IS NOT NULL AND campaign != ''
       GROUP BY campaign, source, medium
       ORDER BY sessions DESC
       LIMIT 15`
    );

    // 6. Top Landing Pages
    const [landingRows] = await db.query(
      `SELECT
         COALESCE(NULLIF(landing_page, ''), page_path) AS page,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(*) AS pageviews
       FROM website_visits
       WHERE ${dateSql}
       GROUP BY page
       ORDER BY sessions DESC, pageviews DESC
       LIMIT 12`
    );

    // 7. Top External Referrer Domains
    const [referrerRows] = await db.query(
      `SELECT
         referrer_domain AS domain,
         COUNT(DISTINCT session_id) AS sessions,
         COUNT(DISTINCT visitor_id) AS visitors
       FROM website_visits
       WHERE ${dateSql}
         AND referrer_domain IS NOT NULL AND referrer_domain != ''
       GROUP BY referrer_domain
       ORDER BY sessions DESC
       LIMIT 12`
    );

    // 8. Device / Browser / OS breakdown
    const [deviceRows] = await db.query(
      `SELECT device_type AS name, COUNT(DISTINCT session_id) AS sessions
       FROM website_visits WHERE ${dateSql}
       GROUP BY device_type ORDER BY sessions DESC`
    );
    const [browserRows] = await db.query(
      `SELECT browser AS name, COUNT(DISTINCT session_id) AS sessions
       FROM website_visits WHERE ${dateSql}
       GROUP BY browser ORDER BY sessions DESC LIMIT 6`
    );
    const [osRows] = await db.query(
      `SELECT os AS name, COUNT(DISTINCT session_id) AS sessions
       FROM website_visits WHERE ${dateSql}
       GROUP BY os ORDER BY sessions DESC LIMIT 6`
    );

    // 9. Recent Visitor Sessions
    const [recentRows] = await db.query(
      `SELECT
         id, visitor_id, session_id, page_path, landing_page,
         referrer_domain, channel, source, medium, campaign,
         click_id_type, device_type, browser, os, created_at
       FROM website_visits
       WHERE ${dateSql}
         AND event_type = 'session_start'
       ORDER BY created_at DESC
       LIMIT 25`
    );

    return NextResponse.json({
      success: true,
      range,
      rangeLabel,
      kpis: {
        totalPageviews,
        uniqueVisitors,
        totalSessions,
        topChannel: channels[0]?.channel || "—",
        topChannelShare: channels[0]?.share || 0,
        topSource: sourceRows[0]?.source || "—",
      },
      channels,
      trend,
      sources: sourceRows.map((r) => ({
        ...r,
        sessions: Number(r.sessions || 0),
        visitors: Number(r.visitors || 0),
        pageviews: Number(r.pageviews || 0),
      })),
      campaigns: campaignRows.map((r) => ({
        ...r,
        sessions: Number(r.sessions || 0),
        visitors: Number(r.visitors || 0),
      })),
      landingPages: landingRows.map((r) => ({
        page: r.page || "/",
        sessions: Number(r.sessions || 0),
        pageviews: Number(r.pageviews || 0),
      })),
      referrers: referrerRows.map((r) => ({
        domain: r.domain,
        sessions: Number(r.sessions || 0),
        visitors: Number(r.visitors || 0),
      })),
      devices: deviceRows.map((r) => ({ name: r.name || "Other", sessions: Number(r.sessions || 0) })),
      browsers: browserRows.map((r) => ({ name: r.name || "Other", sessions: Number(r.sessions || 0) })),
      osList: osRows.map((r) => ({ name: r.name || "Other", sessions: Number(r.sessions || 0) })),
      recentSessions: recentRows,
    });
  } catch (error) {
    console.error("GET /api/admin/insights error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
