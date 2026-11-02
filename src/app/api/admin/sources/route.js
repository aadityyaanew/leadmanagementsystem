import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query("SELECT * FROM sources ORDER BY name ASC");
    return NextResponse.json({ success: true, sources: rows });
  } catch (error) {
    console.error("GET /api/admin/sources error:", error);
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
      return NextResponse.json({ success: false, error: "Source name is required" }, { status: 400 });
    }

    const [result] = await db.query(
      "INSERT INTO sources (name) VALUES (?)",
      [name]
    );

    return NextResponse.json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ success: false, error: "This source name already exists" }, { status: 409 });
    }
    console.error("POST /api/admin/sources error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const body = await request.json();
    const { id, name, is_active } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
    }

    const updates = [];
    const values = [];

    if (name !== undefined) {
      const cleanName = String(name || "").trim();
      if (!cleanName) {
        return NextResponse.json({ success: false, error: "Source name cannot be empty" }, { status: 400 });
      }
      updates.push("name = ?");
      values.push(cleanName);
    }

    if (is_active !== undefined) {
      updates.push("is_active = ?");
      values.push(Number(is_active) ? 1 : 0);
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    values.push(id);
    await db.query(`UPDATE sources SET ${updates.join(", ")} WHERE id = ?`, values);

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ success: false, error: "A source with this name already exists" }, { status: 409 });
    }
    console.error("PUT /api/admin/sources error:", error);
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
      return NextResponse.json({ success: false, error: "id parameter required" }, { status: 400 });
    }

    await db.query("DELETE FROM sources WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/sources error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

