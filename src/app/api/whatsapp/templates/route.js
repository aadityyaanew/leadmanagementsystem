import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getSessionFromRequest,
  getWhatsAppAccessScope,
  getActiveWhatsAppAccount,
  syncMetaTemplates,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();
    const scope = await getWhatsAppAccessScope(db, session);
    if (!scope.allowed) {
      return NextResponse.json({ success: false, error: "WhatsApp access disabled." }, { status: 403 });
    }

    const [templates] = await db.query(
      "SELECT * FROM whatsapp_templates ORDER BY status = 'APPROVED' DESC, name ASC"
    );
    return NextResponse.json({ success: true, templates });
  } catch (error) {
    console.error("GET /api/whatsapp/templates error:", error);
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
    const body = await request.json().catch(() => ({}));

    if (body.action === "sync") {
      const account = await getActiveWhatsAppAccount(db);
      const result = await syncMetaTemplates(db, account);
      const [templates] = await db.query(
        "SELECT * FROM whatsapp_templates ORDER BY status = 'APPROVED' DESC, name ASC"
      );
      return NextResponse.json({ success: true, ...result, templates });
    }

    const name = String(body.name || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    const language = String(body.language || "en_US").trim();
    const category = String(body.category || "UTILITY").toUpperCase();
    const status = String(body.status || "APPROVED").toUpperCase();
    const bodyText = String(body.body_text || "").trim();

    if (!name || !bodyText) {
      return NextResponse.json({ success: false, error: "Template name and body text are required" }, { status: 400 });
    }

    await db.query(
      `INSERT INTO whatsapp_templates (name, language, category, status, body_text)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE category = VALUES(category), status = VALUES(status), body_text = VALUES(body_text)`,
      [name, language, category, status, bodyText]
    );
    const [templates] = await db.query(
      "SELECT * FROM whatsapp_templates ORDER BY status = 'APPROVED' DESC, name ASC"
    );
    return NextResponse.json({ success: true, templates });
  } catch (error) {
    console.error("POST /api/whatsapp/templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, error: "Template id is required" }, { status: 400 });
    }

    await db.query("DELETE FROM whatsapp_templates WHERE id = ?", [id]);
    const [templates] = await db.query(
      "SELECT * FROM whatsapp_templates ORDER BY status = 'APPROVED' DESC, name ASC"
    );
    return NextResponse.json({ success: true, templates });
  } catch (error) {
    console.error("DELETE /api/whatsapp/templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
