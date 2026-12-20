import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query(
      "SELECT * FROM lead_statuses ORDER BY sort_order ASC, id ASC"
    );
    return NextResponse.json({ success: true, statuses: rows });
  } catch (error) {
    console.error("GET /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const body = await request.json();
    const name = String(body.name || "").trim();

    if (!name) {
      return NextResponse.json(
        { success: false, error: "Status name is required" },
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
        { success: false, error: "This status name already exists" },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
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
      return NextResponse.json({ success: false, error: "Status not found" }, { status: 404 });
    }

    const updates = [];
    const values = [];
    let renamedTo = null;

    if (name !== undefined) {
      const cleanName = String(name || "").trim();
      if (!cleanName) {
        return NextResponse.json(
          { success: false, error: "Status name cannot be empty" },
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
        { success: false, error: "This status name already exists" },
        { status: 409 }
      );
    }
    console.error("PUT /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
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

    await db.query("DELETE FROM lead_statuses WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/statuses error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
