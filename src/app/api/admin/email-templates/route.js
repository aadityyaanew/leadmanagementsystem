import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function getSession(request) {
  let session = null;
  try {
    const val = request.cookies?.get?.(SESSION_COOKIE)?.value;
    if (val) session = parseSessionCookie(val);
  } catch {}
  if (!session) {
    try {
      const store = await cookies();
      const val = store.get(SESSION_COOKIE)?.value;
      if (val) session = parseSessionCookie(val);
    } catch {}
  }
  return session;
}

/**
 * GET /api/admin/email-templates
 * - Authenticated users get active templates.
 * - Admin with ?all=1 gets active and inactive templates.
 */
export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    await initDatabase();
    const db = getDbPool();

    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get("all") === "1" && session.role === "Admin";

    const [rows] = await db.query(
      includeInactive
        ? "SELECT * FROM email_templates ORDER BY is_active DESC, updated_at DESC, id DESC"
        : "SELECT id, name, subject, body, is_active, updated_at FROM email_templates WHERE is_active = 1 ORDER BY name ASC"
    );

    return NextResponse.json({ success: true, templates: rows });
  } catch (error) {
    console.error("GET /api/admin/email-templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required." }, { status: 403 });
    }

    const body = await request.json();
    const name = String(body.name || "").trim();
    const subject = String(body.subject || "").trim();
    const tplBody = String(body.body || "").trim();
    const isActive = body.is_active === false || body.is_active === 0 ? 0 : 1;

    if (!name || !subject || !tplBody) {
      return NextResponse.json(
        { success: false, error: "Template name, subject, and body are required." },
        { status: 400 }
      );
    }

    await initDatabase();
    const db = getDbPool();

    const [res] = await db.query(
      "INSERT INTO email_templates (name, subject, body, is_active, created_by) VALUES (?, ?, ?, ?, ?)",
      [name, subject, tplBody, isActive, session.name || "Admin"]
    );

    const [rows] = await db.query("SELECT * FROM email_templates WHERE id = ? LIMIT 1", [
      res.insertId,
    ]);

    return NextResponse.json({ success: true, template: rows[0] });
  } catch (error) {
    console.error("POST /api/admin/email-templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required." }, { status: 403 });
    }

    const body = await request.json();
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ success: false, error: "Template id is required." }, { status: 400 });
    }

    await initDatabase();
    const db = getDbPool();

    const fields = [];
    const values = [];

    if (body.name !== undefined) {
      fields.push("name = ?");
      values.push(String(body.name).trim());
    }
    if (body.subject !== undefined) {
      fields.push("subject = ?");
      values.push(String(body.subject).trim());
    }
    if (body.body !== undefined) {
      fields.push("body = ?");
      values.push(String(body.body).trim());
    }
    if (body.is_active !== undefined) {
      fields.push("is_active = ?");
      values.push(body.is_active ? 1 : 0);
    }

    if (fields.length === 0) {
      return NextResponse.json({ success: false, error: "Nothing to update." }, { status: 400 });
    }

    values.push(id);
    await db.query(`UPDATE email_templates SET ${fields.join(", ")} WHERE id = ?`, values);

    const [rows] = await db.query("SELECT * FROM email_templates WHERE id = ? LIMIT 1", [id]);
    return NextResponse.json({ success: true, template: rows[0] || null });
  } catch (error) {
    console.error("PUT /api/admin/email-templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Admin access required." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, error: "Template id is required." }, { status: 400 });
    }

    await initDatabase();
    const db = getDbPool();
    await db.query("DELETE FROM email_templates WHERE id = ?", [id]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/email-templates error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
