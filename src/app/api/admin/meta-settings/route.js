import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { listMetaWebhooks } from "@/lib/metaSettings";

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

function formatWebhookRow(row) {
  return {
    id: row.id,
    name: row.name,
    verifyToken: row.verify_token,
    pageId: row.page_id || "",
    sourceName: row.source_name || "meta ads",
    enabled: Boolean(row.is_enabled),
    hasAppSecret: Boolean(row.app_secret),
    maskedAppSecret: maskSecret(row.app_secret),
    hasPageAccessToken: Boolean(row.page_access_token),
    maskedPageAccessToken: maskSecret(row.page_access_token),
    createdAt: row.created_at,
  };
}

export async function GET(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    await initDatabase();
    const db = getDbPool();
    const rows = await listMetaWebhooks(db);

    return NextResponse.json({
      success: true,
      webhooks: rows.map(formatWebhookRow),
    });
  } catch (error) {
    console.error("GET /api/admin/meta-settings error:", error);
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
      const id = body.id;
      let storedToken = "";
      let storedPageId = "";

      if (id) {
        const [rows] = await db.query("SELECT * FROM meta_webhooks WHERE id = ? LIMIT 1", [id]);
        if (rows.length > 0) {
          storedToken = rows[0].page_access_token || "";
          storedPageId = rows[0].page_id || "";
        }
      }

      const pageId = String(body.pageId || storedPageId || "").trim();
      const token = String(body.pageAccessToken || storedToken || "").trim();

      if (!pageId || !token) {
        return NextResponse.json(
          { success: false, error: "Facebook Page ID and Page Access Token are required." },
          { status: 400 }
        );
      }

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

      if (id) {
        await db.query("UPDATE meta_webhooks SET page_id = ? WHERE id = ?", [pageId, id]);
      }

      return NextResponse.json({
        success: true,
        message: `Page ${pageId} subscribed to leadgen events successfully.`,
      });
    }

    // Create new Meta webhook account
    const name = String(body.name || "").trim();
    const appSecret = String(body.appSecret || "").trim();
    const pageAccessToken = String(body.pageAccessToken || "").trim();
    const verifyToken =
      String(body.verifyToken || "").trim() ||
      `cd_meta_${crypto.randomBytes(10).toString("hex")}`;
    const pageId = String(body.pageId || "").trim() || null;
    const sourceName = String(body.sourceName || "meta ads").trim() || "meta ads";
    const isEnabled = body.enabled === false ? 0 : 1;

    if (!name || !appSecret || !pageAccessToken) {
      return NextResponse.json(
        {
          success: false,
          error: "Account Name, Meta App Secret, and Page Access Token are required.",
        },
        { status: 400 }
      );
    }

    const [insertRes] = await db.query(
      `INSERT INTO meta_webhooks (name, app_secret, verify_token, page_access_token, page_id, source_name, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, appSecret, verifyToken, pageAccessToken, pageId, sourceName, isEnabled]
    );

    const [rows] = await db.query("SELECT * FROM meta_webhooks WHERE id = ?", [
      insertRes.insertId,
    ]);

    return NextResponse.json({
      success: true,
      webhook: formatWebhookRow(rows[0]),
    });
  } catch (error) {
    console.error("POST /api/admin/meta-settings error:", error);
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
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "Webhook id is required" }, { status: 400 });
    }

    const updates = [];
    const values = [];

    if (body.name !== undefined) {
      const cleanName = String(body.name || "").trim();
      if (!cleanName) {
        return NextResponse.json({ success: false, error: "Name cannot be empty" }, { status: 400 });
      }
      updates.push("name = ?");
      values.push(cleanName);
    }
    if (body.verifyToken !== undefined) {
      updates.push("verify_token = ?");
      values.push(String(body.verifyToken || "").trim());
    }
    if (body.pageId !== undefined) {
      updates.push("page_id = ?");
      values.push(String(body.pageId || "").trim() || null);
    }
    if (body.sourceName !== undefined) {
      updates.push("source_name = ?");
      values.push(String(body.sourceName || "meta ads").trim() || "meta ads");
    }
    if (body.enabled !== undefined) {
      updates.push("is_enabled = ?");
      values.push(body.enabled ? 1 : 0);
    }
    if (body.appSecret && String(body.appSecret).trim()) {
      updates.push("app_secret = ?");
      values.push(String(body.appSecret).trim());
    }
    if (body.pageAccessToken && String(body.pageAccessToken).trim()) {
      updates.push("page_access_token = ?");
      values.push(String(body.pageAccessToken).trim());
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    values.push(id);
    await db.query(`UPDATE meta_webhooks SET ${updates.join(", ")} WHERE id = ?`, values);

    const [rows] = await db.query("SELECT * FROM meta_webhooks WHERE id = ?", [id]);
    return NextResponse.json({
      success: true,
      webhook: rows[0] ? formatWebhookRow(rows[0]) : null,
    });
  } catch (error) {
    console.error("PUT /api/admin/meta-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    await initDatabase();
    const db = getDbPool();
    const id = request.nextUrl.searchParams.get("id");

    if (!id) {
      return NextResponse.json({ success: false, error: "id parameter is required" }, { status: 400 });
    }

    await db.query("DELETE FROM meta_webhooks WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/meta-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
