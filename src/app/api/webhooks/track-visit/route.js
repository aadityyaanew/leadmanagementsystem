import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

const BOT_PATTERN =
  /bot|crawler|spider|slurp|lighthouse|headless|phantom|puppeteer|selenium|curl|wget|python-requests|monitor|uptime/i;

const SEARCH_ENGINES = [
  "google.",
  "bing.",
  "yahoo.",
  "duckduckgo.",
  "ecosia.",
  "yandex.",
  "baidu.",
  "brave.",
];

const SOCIAL_DOMAINS = [
  "instagram.",
  "facebook.",
  "fb.",
  "m.facebook.",
  "l.facebook.",
  "lm.facebook.",
  "l.instagram.",
  "linkedin.",
  "lnkd.in",
  "youtube.",
  "youtu.be",
  "twitter.",
  "x.com",
  "t.co",
  "whatsapp.",
  "wa.me",
  "telegram.",
  "t.me",
  "reddit.",
  "pinterest.",
  "quora.",
  "threads.net",
  "snapchat.",
];

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function cleanStr(val, maxLen = 255) {
  if (!val) return "";
  return String(val).trim().slice(0, maxLen);
}

function extractDomain(rawUrl) {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function normalizePhone10(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function detectDevice(ua = "") {
  if (/ipad|tablet|playbook|silk/i.test(ua)) return "Tablet";
  if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) return "Mobile";
  return "Desktop";
}

function detectBrowser(ua = "") {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/chrome|crios/i.test(ua) && !/edg\//i.test(ua)) return "Chrome";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) return "Safari";
  return "Other";
}

function detectOs(ua = "") {
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/windows/i.test(ua)) return "Windows";
  if (/mac os x|macintosh/i.test(ua)) return "macOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Other";
}

function describePageVisit(pagePath = "/") {
  const p = String(pagePath || "/").toLowerCase();
  if (p.startsWith("/blog/")) return "Website Activity: Opened Blog Article";
  if (p === "/blog" || p === "/blog/") return "Website Activity: Visited Blog";
  if (p.startsWith("/colleges/")) return "Website Activity: Viewed College Page";
  if (p === "/colleges" || p === "/colleges/") return "Website Activity: Browsed Colleges";
  if (p.startsWith("/courses/")) return "Website Activity: Viewed Course Page";
  if (p === "/courses" || p === "/courses/") return "Website Activity: Browsed Courses";
  if (p.startsWith("/compare")) return "Website Activity: Used College Compare";
  if (p.startsWith("/career-studio")) return "Website Activity: Visited Career Studio";
  if (p.startsWith("/scholarships")) return "Website Activity: Visited Scholarships";
  if (p.startsWith("/course-finder")) return "Website Activity: Used Course Finder";
  if (p.startsWith("/contact")) return "Website Activity: Visited Contact Page";
  if (p.startsWith("/about")) return "Website Activity: Visited About Page";
  if (p === "/" || p === "") return "Website Activity: Visited Homepage";
  return "Website Activity: Visited Website Page";
}

function classifySource({
  utmSource,
  utmMedium,
  clickIdType,
  referrerDomain,
  siteHost,
}) {
  const srcLower = utmSource.toLowerCase();
  const medLower = utmMedium.toLowerCase();

  const isSameSite =
    referrerDomain &&
    siteHost &&
    (referrerDomain === siteHost || referrerDomain.endsWith(`.${siteHost}`));

  if (clickIdType === "gclid") {
    return {
      channel: "Paid Search",
      source: utmSource || "google",
      medium: utmMedium || "cpc",
    };
  }
  if (clickIdType === "msclkid") {
    return {
      channel: "Paid Search",
      source: utmSource || "bing",
      medium: utmMedium || "cpc",
    };
  }
  if (clickIdType === "fbclid") {
    const isIg = srcLower.includes("insta") || referrerDomain.includes("instagram");
    return {
      channel: "Paid Social",
      source: utmSource || (isIg ? "instagram" : "facebook"),
      medium: utmMedium || "paid_social",
    };
  }

  if (srcLower || medLower) {
    if (medLower.includes("email") || medLower.includes("newsletter")) {
      return {
        channel: "Email",
        source: utmSource || "email",
        medium: utmMedium || "email",
      };
    }
    if (
      medLower.includes("cpc") ||
      medLower.includes("ppc") ||
      medLower.includes("paid_search") ||
      medLower.includes("sem")
    ) {
      return {
        channel: "Paid Search",
        source: utmSource || "search_ads",
        medium: utmMedium,
      };
    }
    if (
      medLower.includes("paid_social") ||
      medLower.includes("paidsocial") ||
      (medLower.includes("paid") &&
        SOCIAL_DOMAINS.some((d) => srcLower.includes(d.replace(".", ""))))
    ) {
      return {
        channel: "Paid Social",
        source: utmSource || "social_ads",
        medium: utmMedium,
      };
    }
    if (
      medLower.includes("social") ||
      SOCIAL_DOMAINS.some((d) => srcLower.includes(d.replace(".", "")))
    ) {
      return {
        channel: "Social",
        source: utmSource || "social",
        medium: utmMedium || "social",
      };
    }
    if (medLower.includes("organic")) {
      return {
        channel: "Organic Search",
        source: utmSource || "search",
        medium: utmMedium,
      };
    }
    if (medLower.includes("referral")) {
      return {
        channel: "Referral",
        source: utmSource || referrerDomain || "referral",
        medium: utmMedium,
      };
    }
    return {
      channel: "Campaign",
      source: utmSource || "campaign",
      medium: utmMedium || "utm",
    };
  }

  if (referrerDomain && !isSameSite) {
    const matchedSearch = SEARCH_ENGINES.find((d) => referrerDomain.includes(d));
    if (matchedSearch) {
      return {
        channel: "Organic Search",
        source: matchedSearch.replace(".", ""),
        medium: "organic",
      };
    }
    const matchedSocial = SOCIAL_DOMAINS.find((d) => referrerDomain.includes(d));
    if (matchedSocial) {
      const normalized = matchedSocial
        .replace(/^(l|lm|m)\./, "")
        .replace(/\.$/, "");
      const friendly =
        normalized === "fb"
          ? "facebook"
          : normalized === "t.co" || normalized === "x.com"
          ? "twitter"
          : normalized === "youtu.be"
          ? "youtube"
          : normalized === "wa.me"
          ? "whatsapp"
          : normalized === "t.me"
          ? "telegram"
          : normalized === "lnkd.in"
          ? "linkedin"
          : normalized;
      return {
        channel: "Social",
        source: friendly,
        medium: "social",
      };
    }
    return {
      channel: "Referral",
      source: referrerDomain,
      medium: "referral",
    };
  }

  return {
    channel: "Direct",
    source: "direct",
    medium: "none",
  };
}

/**
 * Finds an existing punched lead linked to this visitorId (or links via leadId/phone/email).
 */
async function findAndLinkLead(db, { visitorId, leadId, phone, email }) {
  // 1. Direct match on visitor_id
  if (visitorId) {
    const [byVisitor] = await db.query(
      "SELECT id, name, timeline, visitor_id FROM leads WHERE visitor_id = ? ORDER BY punchDate DESC LIMIT 1",
      [visitorId]
    );
    if (byVisitor[0]) return byVisitor[0];
  }

  // 2. Match by explicit lead ID
  let matched = null;
  if (leadId) {
    const [byId] = await db.query(
      "SELECT id, name, timeline, visitor_id FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    if (byId[0]) matched = byId[0];
  }

  // 3. Match by last 10 digits of phone number
  const phone10 = normalizePhone10(phone);
  if (!matched && phone10) {
    const [byPhone] = await db.query(
      `SELECT id, name, timeline, visitor_id
       FROM leads
       WHERE RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(mobile, ''), '+', ''), ' ', ''), '-', ''), '(', ''), ')', ''), 10) = ?
       ORDER BY punchDate DESC
       LIMIT 1`,
      [phone10]
    );
    if (byPhone[0]) matched = byPhone[0];
  }

  // 4. Match by email
  const cleanEmail = cleanStr(email, 255).toLowerCase();
  if (!matched && cleanEmail && cleanEmail.includes("@")) {
    const [byEmail] = await db.query(
      "SELECT id, name, timeline, visitor_id FROM leads WHERE LOWER(TRIM(COALESCE(email, ''))) = ? ORDER BY punchDate DESC LIMIT 1",
      [cleanEmail]
    );
    if (byEmail[0]) matched = byEmail[0];
  }

  // Persist visitor_id onto the matched lead for instant future tracking
  const newlyLinked = Boolean(
    matched && visitorId && matched.visitor_id !== visitorId
  );
  if (newlyLinked) {
    await db
      .query("UPDATE leads SET visitor_id = ? WHERE id = ?", [visitorId, matched.id])
      .catch(() => {});
  }

  return matched ? { ...matched, newlyLinked } : null;
}

/**
 * Backfills recent prior visits from `website_visits` into the lead's timeline
 * so pages browsed BEFORE form submission also appear in Lead Activity History.
 */
async function backfillVisitsToLeadTimeline(db, lead, visitorId) {
  if (!lead?.id || !visitorId) return;

  const [visits] = await db.query(
    `SELECT page_path, channel, source, device_type, created_at
     FROM website_visits
     WHERE visitor_id = ?
     ORDER BY created_at DESC
     LIMIT 30`,
    [visitorId]
  );

  if (!Array.isArray(visits) || visits.length === 0) return;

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

  let added = 0;
  for (const visit of visits) {
    const pagePath = cleanStr(visit.page_path || "/", 512) || "/";
    const visitMs = new Date(visit.created_at || Date.now()).getTime();
    if (Number.isNaN(visitMs)) continue;

    const alreadyLogged = timeline.some((ev) => {
      if (!ev || ev.source !== "Website Tracker") return false;
      if (ev.pagePath !== pagePath) return false;
      const evMs = new Date(ev.date || 0).getTime();
      return !Number.isNaN(evMs) && Math.abs(evMs - visitMs) < 60_000;
    });
    if (alreadyLogged) continue;

    const viaPart =
      visit.channel && visit.channel !== "Direct"
        ? ` · Via ${visit.channel} (${visit.source})`
        : "";

    timeline.push({
      date: new Date(visitMs).toISOString(),
      event: describePageVisit(pagePath),
      detail: `Viewed ${pagePath}${viaPart} · ${visit.device_type || "Desktop"}`,
      actor: lead.name || "Lead",
      source: "Website Tracker",
      pagePath,
    });
    added++;
  }

  if (added === 0) return;

  timeline.sort(
    (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
  );
  if (timeline.length > 200) {
    timeline = timeline.slice(0, 200);
  }

  lead.timeline = timeline;
  await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
    JSON.stringify(timeline),
    lead.id,
  ]);
}

/**
 * Logs the website visit directly into the matched lead's timeline array.
 */
async function appendVisitToLeadTimeline(
  db,
  lead,
  { pagePath, pageTitle, channel, source, deviceType }
) {
  if (!lead?.id) return;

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
  // Deduplicate rapid reloads of the exact same page within 60 seconds
  const recentDup = timeline.find((ev) => {
    if (!ev || ev.source !== "Website Tracker") return false;
    const evMs = new Date(ev.date || 0).getTime();
    return (
      ev.pagePath === pagePath &&
      !Number.isNaN(evMs) &&
      nowMs - evMs < 60_000
    );
  });
  if (recentDup) return;

  const eventLabel = describePageVisit(pagePath);
  const cleanTitle = cleanStr(pageTitle, 140)
    .replace(/\s*\|\s*Compare\s*Degree\s*$/i, "")
    .trim();
  const titlePart = cleanTitle ? `"${cleanTitle}" (${pagePath})` : pagePath;
  const viaPart =
    channel && channel !== "Direct" ? ` · Via ${channel} (${source})` : "";

  timeline.unshift({
    date: new Date(nowMs).toISOString(),
    event: eventLabel,
    detail: `Viewed ${titlePart}${viaPart} · ${deviceType || "Desktop"}`,
    actor: lead.name || "Lead",
    source: "Website Tracker",
    pagePath,
  });

  // Keep timeline bounded (latest 200 events)
  if (timeline.length > 200) {
    timeline = timeline.slice(0, 200);
  }

  await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
    JSON.stringify(timeline),
    lead.id,
  ]);
}

/**
 * POST /api/webhooks/track-visit
 * CORS-enabled public endpoint that:
 * 1) Records CompareDegree website visits & attribution into `website_visits`.
 * 2) Links `visitor_id` to already-punched leads (`action: "identify"` or via phone/email).
 * 3) Instantly logs every website/blog/college visit into the matched lead's Activity History.
 */
export async function POST(request) {
  try {
    const ua = request.headers.get("user-agent") || "";
    if (!ua || BOT_PATTERN.test(ua)) {
      return NextResponse.json(
        { success: true, ignored: true },
        { headers: CORS_HEADERS }
      );
    }

    const rawText = await request.text();
    const body = rawText ? JSON.parse(rawText) : {};

    const visitorId = cleanStr(body.visitorId, 64);
    const sessionId = cleanStr(body.sessionId, 64);
    const leadId = cleanStr(body.leadId, 64);
    const phone = cleanStr(body.phone, 40);
    const email = cleanStr(body.email, 255);
    const action = cleanStr(body.action, 32);

    if (!visitorId) {
      return NextResponse.json(
        { success: false, error: "visitorId is required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    await initDatabase();
    const db = getDbPool();

    // Identify-only ping (links visitorId to existing lead right after form submission)
    if (action === "identify") {
      const lead = await findAndLinkLead(db, { visitorId, leadId, phone, email });
      if (lead) {
        try {
          await backfillVisitsToLeadTimeline(db, lead, visitorId);
        } catch (backfillErr) {
          console.warn("Lead visit backfill notice:", backfillErr.message);
        }
      }
      return NextResponse.json(
        { success: true, linkedLeadId: lead?.id || null },
        { headers: CORS_HEADERS }
      );
    }

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "sessionId is required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const pagePath = cleanStr(body.pagePath || "/", 512) || "/";
    const pageTitle = cleanStr(body.pageTitle, 200);
    const eventType =
      body.eventType === "session_start" ? "session_start" : "pageview";
    const landingPage = cleanStr(body.landingPage || pagePath, 512);
    const referrer = cleanStr(body.referrer, 512);
    const referrerDomain = extractDomain(referrer);
    const siteHost = cleanStr(body.siteHost, 255)
      .replace(/^www\./i, "")
      .toLowerCase();

    const utmSource = cleanStr(body.utmSource, 128);
    const utmMedium = cleanStr(body.utmMedium, 128);
    const campaign = cleanStr(body.utmCampaign, 255);
    const utmTerm = cleanStr(body.utmTerm, 255);
    const utmContent = cleanStr(body.utmContent, 255);
    const clickIdType = cleanStr(body.clickIdType, 32).toLowerCase();

    const { channel, source, medium } = classifySource({
      utmSource,
      utmMedium,
      clickIdType,
      referrerDomain,
      siteHost,
    });

    const deviceType = cleanStr(body.deviceType, 32) || detectDevice(ua);
    const browser = detectBrowser(ua);
    const os = detectOs(ua);

    await db.query(
      `INSERT INTO website_visits (
        visitor_id, session_id, event_type, page_path, landing_page,
        referrer, referrer_domain, channel, source, medium,
        campaign, utm_term, utm_content, click_id_type,
        device_type, browser, os
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        visitorId,
        sessionId,
        eventType,
        pagePath,
        landingPage,
        referrer || null,
        referrerDomain || null,
        channel,
        source,
        medium || null,
        campaign || null,
        utmTerm || null,
        utmContent || null,
        clickIdType || null,
        deviceType,
        browser,
        os,
      ]
    );

    // Log activity immediately into the matched lead's Activity History panel
    let linkedLeadId = null;
    try {
      const matchedLead = await findAndLinkLead(db, {
        visitorId,
        leadId,
        phone,
        email,
      });
      if (matchedLead) {
        linkedLeadId = matchedLead.id;
        if (matchedLead.newlyLinked) {
          await backfillVisitsToLeadTimeline(db, matchedLead, visitorId);
        }
        await appendVisitToLeadTimeline(db, matchedLead, {
          pagePath,
          pageTitle,
          channel,
          source,
          deviceType,
        });
      }
    } catch (activityErr) {
      console.warn("Lead activity tracking notice:", activityErr.message);
    }

    return NextResponse.json(
      { success: true, linkedLeadId },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    console.error("POST /api/webhooks/track-visit error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to record visit." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
