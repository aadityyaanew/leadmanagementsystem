import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { getSessionFromRequest, maskSecret } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

function formatAccount(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name || "Compare Degree Official",
    waba_id: row.waba_id || "",
    phone_number_id: row.phone_number_id || "",
    display_phone_number: row.display_phone_number || "",
    verify_token: row.verify_token || "",
    has_access_token: Boolean(row.access_token),
    masked_access_token: maskSecret(row.access_token),
    has_app_secret: Boolean(row.app_secret),
    masked_app_secret: maskSecret(row.app_secret),
    auto_create_lead: Boolean(row.auto_create_lead),
    is_active: Boolean(row.is_active),
    updated_at: row.updated_at,
  };
}

export async function GET(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query(
      "SELECT * FROM whatsapp_accounts ORDER BY id ASC LIMIT 1"
    );
    return NextResponse.json({
      success: true,
      account: formatAccount(rows[0] || null),
      envConfigured: Boolean(
        process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN
      ),
    });
  } catch (error) {
    console.error("GET /api/admin/whatsapp-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const body = await request.json();

    const [existing] = await db.query("SELECT * FROM whatsapp_accounts ORDER BY id ASC LIMIT 1");
    const curr = existing[0] || null;

    const name = String(body.name || curr?.name || "Compare Degree Official").trim();
    const wabaId = String(body.waba_id ?? curr?.waba_id ?? "").trim();
    const phoneNumberId = String(body.phone_number_id ?? curr?.phone_number_id ?? "").trim();
    const displayPhone = String(body.display_phone_number ?? curr?.display_phone_number ?? "").trim();
    const verifyToken =
      String(body.verify_token || "").trim() ||
      curr?.verify_token ||
      `cd_wa_${crypto.randomBytes(12).toString("hex")}`;
    const accessToken = String(body.access_token || "").trim() || curr?.access_token || "";
    const appSecret = String(body.app_secret || "").trim() || curr?.app_secret || "";
    const autoCreateLead = body.auto_create_lead === undefined ? (curr?.auto_create_lead ?? 1) : (body.auto_create_lead ? 1 : 0);

    if (curr) {
      await db.query(
        `UPDATE whatsapp_accounts
         SET name = ?, waba_id = ?, phone_number_id = ?, display_phone_number = ?,
             access_token = ?, verify_token = ?, app_secret = ?, auto_create_lead = ?
         WHERE id = ?`,
        [name, wabaId, phoneNumberId, displayPhone, accessToken, verifyToken, appSecret, autoCreateLead, curr.id]
      );
    } else {
      await db.query(
        `INSERT INTO whatsapp_accounts
           (name, waba_id, phone_number_id, display_phone_number, access_token, verify_token, app_secret, auto_create_lead, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [name, wabaId, phoneNumberId, displayPhone, accessToken, verifyToken, appSecret, autoCreateLead]
      );
    }

    const [updated] = await db.query("SELECT * FROM whatsapp_accounts ORDER BY id ASC LIMIT 1");
    return NextResponse.json({ success: true, account: formatAccount(updated[0]) });
  } catch (error) {
    console.error("POST /api/admin/whatsapp-settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
