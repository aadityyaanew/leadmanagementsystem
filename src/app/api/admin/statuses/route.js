import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function requireAdmin(request) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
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

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query(
      "SELECT * FROM lead_statuses ORDER BY sort_order ASC, id ASC"
    );
    let subRows = [];
    try {
      const [subs] = await db.query(
        "SELECT * FROM lead_sub_stages ORDER BY sort_order ASC, id ASC"
      );
      subRows = subs;
    } catch {}

    const subMap = new Map();
    for (const s of subRows) {
      const sid = Number(s.stage_id);
      if (!subMap.has(sid)) subMap.set(sid, []);
      subMap.get(sid).push(s);
    }

    const enriched = rows.map((r) => ({
      ...r,
      sub_stages: subMap.get(Number(r.id)) || [],
    }));

    return NextResponse.json({ success: true, statuses: enriched });
  } catch (error) {
    console.error("GET /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can modify Lead Stages and Sub-Stages." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();
    const body = await request.json();

    // Sub-stage actions
    if (body.action === "addSubStage") {
      const stageId = Number(body.stage_id);
      const subName = String(body.name || "").trim();
      const sortOrder = Number(body.sort_order) || 0;
      if (!stageId || !subName) {
        return NextResponse.json(
          { success: false, error: "Stage and sub-stage name are required" },
          { status: 400 }
        );
      }
      const [ins] = await db.query(
        "INSERT INTO lead_sub_stages (stage_id, name, sort_order) VALUES (?, ?, ?)",
        [stageId, subName, sortOrder]
      );
      return NextResponse.json({ success: true, id: ins.insertId });
    }

    if (body.action === "toggleSubStage") {
      const subId = Number(body.id);
      const isActive = body.is_active ? 1 : 0;
      if (!subId) {
        return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
      }
      await db.query("UPDATE lead_sub_stages SET is_active = ? WHERE id = ?", [isActive, subId]);
      return NextResponse.json({ success: true });
    }

    if (body.action === "deleteSubStage") {
      const subId = Number(body.id);
      if (!subId) {
        return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
      }
      await db.query("DELETE FROM lead_sub_stages WHERE id = ?", [subId]);
      return NextResponse.json({ success: true });
    }

    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json(
        { success: false, error: "Lead stage name is required" },
        { status: 400 }
      );
    }

    const description = String(body.description || "").trim();
    const colorKey = String(body.color_key || "blue").trim() || "blue";
    const adminOnly = body.admin_only ? 1 : 0;
    const sortOrder = Number(body.sort_order) || 0;

    const [result] = await db.query(
      `INSERT INTO lead_statuses (name, description, color_key, admin_only, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      [name, description, colorKey, adminOnly, sortOrder]
    );

    return NextResponse.json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        { success: false, error: "This stage or sub-stage name already exists" },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can modify Lead Stages and Sub-Stages." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();
    const body = await request.json();
    const { id, name, description, color_key, admin_only, sort_order, is_active } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
    }

    const [existingRows] = await db.query(
      "SELECT * FROM lead_statuses WHERE id = ? LIMIT 1",
      [id]
    );
    const existing = existingRows[0];
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lead stage not found" }, { status: 404 });
    }

    const updates = [];
    const values = [];
    let renamedTo = null;

    if (name !== undefined) {
      const cleanName = String(name || "").trim();
      if (!cleanName) {
        return NextResponse.json(
          { success: false, error: "Lead stage name cannot be empty" },
          { status: 400 }
        );
      }
      updates.push("name = ?");
      values.push(cleanName);
      if (cleanName !== existing.name) {
        renamedTo = cleanName;
      }
    }
    if (description !== undefined) {
      updates.push("description = ?");
      values.push(String(description || "").trim());
    }
    if (color_key !== undefined) {
      updates.push("color_key = ?");
      values.push(String(color_key || "blue").trim() || "blue");
    }
    if (admin_only !== undefined) {
      updates.push("admin_only = ?");
      values.push(admin_only ? 1 : 0);
    }
    if (sort_order !== undefined) {
      updates.push("sort_order = ?");
      values.push(Number(sort_order) || 0);
    }
    if (is_active !== undefined) {
      updates.push("is_active = ?");
      values.push(is_active ? 1 : 0);
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    values.push(id);
    await db.query(`UPDATE lead_statuses SET ${updates.join(", ")} WHERE id = ?`, values);

    if (renamedTo) {
      await db.query("UPDATE leads SET status = ? WHERE status = ?", [renamedTo, existing.name]);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        { success: false, error: "This stage name already exists" },
        { status: 409 }
      );
    }
    console.error("PUT /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can delete Lead Stages." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "id parameter required" },
        { status: 400 }
      );
    }

    await db.query("DELETE FROM lead_sub_stages WHERE stage_id = ?", [id]);
    await db.query("DELETE FROM lead_statuses WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
