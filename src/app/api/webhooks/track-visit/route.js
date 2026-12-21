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

  // Paid click IDs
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

  // Explicit UTM parameters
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

  // External Referrer classification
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
 * POST /api/webhooks/track-visit
 * CORS-enabled public endpoint that records CompareDegree website visits & attribution.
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
    const pagePath = cleanStr(body.pagePath || "/", 512) || "/";

    if (!visitorId || !sessionId) {
      return NextResponse.json(
        { success: false, error: "visitorId and sessionId are required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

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

    await initDatabase();
    const db = getDbPool();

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

    return NextResponse.json({ success: true }, { headers: CORS_HEADERS });
  } catch (error) {
    console.error("POST /api/webhooks/track-visit error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to record visit." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
