import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { getMetaSettings, saveMetaSettings } from "@/lib/metaSettings";

export const dynamic = "force-dynamic";

async function requireAdmin(request) {
  let cookieVal = request.cookies.get(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const cookieStore = await cookies();
      cookieVal = cookieStore.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  let session = parseSessionCookie(cookieVal);
  if (!session) {
    const customHeader = request.headers.get("x-user-session");
    if (customHeader) {
      try {
        session = JSON.parse(decodeURIComponent(customHeader));
      } catch {}
    }
  }
  if (!session || session.role !== "Admin") {
    return null;
  }
  return session;
}

function maskSecret(val = "") {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••••••${val.slice(-4)}`;
}

export async function GET(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    await initDatabase();
    const db = getDbPool();
    const settings = await getMetaSettings(db);

    return NextResponse.json({
      success: true,
      settings: {
        verifyToken: settings.verifyToken,
        pageId: settings.pageId,
        sourceName: settings.sourceName,
        enabled: settings.enabled,
        hasAppSecret: Boolean(settings.appSecret),
        maskedAppSecret: maskSecret(settings.appSecret),
        hasPageAccessToken: Boolean(settings.pageAccessToken),
        maskedPageAccessToken: maskSecret(settings.pageAccessToken),
      },
    });
  } catch (error) {
    console.error("GET /api/admin/meta-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    await initDatabase();
    const db = getDbPool();
    const body = await request.json();

    const updates = {};
    if (body.verifyToken !== undefined) {
      updates.meta_verify_token = String(body.verifyToken || "").trim();
    }
    if (body.pageId !== undefined) {
      updates.meta_page_id = String(body.pageId || "").trim();
    }
    if (body.sourceName !== undefined) {
      updates.meta_source_name = String(body.sourceName || "meta ads").trim() || "meta ads";
    }
    if (body.enabled !== undefined) {
      updates.meta_enabled = body.enabled ? "1" : "0";
    }
    if (body.appSecret && String(body.appSecret).trim()) {
      updates.meta_app_secret = String(body.appSecret).trim();
    }
    if (body.pageAccessToken && String(body.pageAccessToken).trim()) {
      updates.meta_page_access_token = String(body.pageAccessToken).trim();
    }

    await saveMetaSettings(db, updates);
    const settings = await getMetaSettings(db);

    return NextResponse.json({
      success: true,
      settings: {
        verifyToken: settings.verifyToken,
        pageId: settings.pageId,
        sourceName: settings.sourceName,
        enabled: settings.enabled,
        hasAppSecret: Boolean(settings.appSecret),
        maskedAppSecret: maskSecret(settings.appSecret),
        hasPageAccessToken: Boolean(settings.pageAccessToken),
        maskedPageAccessToken: maskSecret(settings.pageAccessToken),
      },
    });
  } catch (error) {
    console.error("PUT /api/admin/meta-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    await initDatabase();
    const db = getDbPool();
    const body = await request.json();

    if (body.action === "subscribePage") {
      const settings = await getMetaSettings(db);
      const pageId = String(body.pageId || settings.pageId || "").trim();
      const token = String(body.pageAccessToken || settings.pageAccessToken || "").trim();

      if (!pageId || !token) {
        return NextResponse.json(
          { success: false, error: "Facebook Page ID and Page Access Token are required." },
          { status: 400 }
        );
      }

      // If a User or System User token was saved, exchange it for this Page's own access_token
      let effectivePageToken = token;
      const pageTokenRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=access_token&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const pageTokenData = await pageTokenRes.json().catch(() => ({}));
      if (pageTokenRes.ok && pageTokenData?.access_token) {
        effectivePageToken = pageTokenData.access_token;
      }

      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/subscribed_apps?subscribed_fields=leadgen&access_token=${encodeURIComponent(effectivePageToken)}`,
        { method: "POST", signal: AbortSignal.timeout(8000) }
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        return NextResponse.json(
          {
            success: false,
            error: data?.error?.message || `Meta returned HTTP ${res.status}`,
          },
          { status: 400 }
        );
      }

      await saveMetaSettings(db, { meta_page_id: pageId });
      return NextResponse.json({
        success: true,
        message: `Page ${pageId} subscribed to leadgen events successfully.`,
      });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/admin/meta-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
