import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { autoDistributePendingLeads } from "@/lib/leadDistribution";

function toRrBit(val) {
  return val === 1 || val === "1" || val === true || val === "true" ? 1 : 0;
}

async function requireAdmin(request) {
  let cookieVal = request.cookies.get(SESSION_COOKIE)?.value;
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

function parseAllowedSources(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query(
      `SELECT u.*, usr.name AS head_name,
        (SELECT COUNT(*) FROM users c
         WHERE c.is_active = 1
           AND c.role IN ('Counsellor', 'UnitHead')
           AND (c.unit_id = u.id OR c.id = u.head_user_id)) AS eligible_counsellors_count
       FROM units u 
       LEFT JOIN users usr ON u.head_user_id = usr.id 
       ORDER BY u.name ASC`
    );
    const units = rows.map((u) => ({
      ...u,
      allowed_sources: parseAllowedSources(u.allowed_sources),
    }));
    return NextResponse.json({ success: true, units });
  } catch (error) {
    console.error("GET /api/admin/units error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Only Admin can create units." }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const body = await request.json();
    const {
      name,
      location,
      head_user_id,
      round_robin_enabled = 0,
      allow_lead_email = 0,
      allow_lead_revenue = 0,
      allow_whatsapp = 0,
      allow_sales_pitch = 0,
      whatsapp_unit_head_monitoring = 0,
      allowed_sources = [],
    } = body;

    if (!name) {
      return NextResponse.json({ success: false, error: "Unit name is required" }, { status: 400 });
    }

    const rrVal = toRrBit(round_robin_enabled);
    const emailVal = toRrBit(allow_lead_email);
    const revenueVal = toRrBit(allow_lead_revenue);
    const waVal = toRrBit(allow_whatsapp);
    const pitchVal = toRrBit(allow_sales_pitch);
    const waMonitorVal = toRrBit(whatsapp_unit_head_monitoring);
    const sourcesJson = JSON.stringify(Array.isArray(allowed_sources) ? allowed_sources : []);

    const [result] = await db.query(
      "INSERT INTO units (name, location, head_user_id, round_robin_enabled, allow_lead_email, allow_lead_revenue, allow_whatsapp, allow_sales_pitch, whatsapp_unit_head_monitoring, allowed_sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [name, location || null, head_user_id || null, rrVal, emailVal, revenueVal, waVal, pitchVal, waMonitorVal, sourcesJson]
    );
    return NextResponse.json({ success: true, id: result.insertId });
  } catch (error) {
    console.error("POST /api/admin/units error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Only Admin can update or deactivate units." }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const body = await request.json();
    const {
      id,
      name,
      location,
      head_user_id,
      is_active,
      round_robin_enabled,
      allow_lead_email,
      allow_lead_revenue,
      allow_whatsapp,
      allow_sales_pitch,
      whatsapp_unit_head_monitoring,
      allowed_sources,
    } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
    }

    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push("name = ?"); values.push(name); }
    if (location !== undefined) { updates.push("location = ?"); values.push(location); }
    if (head_user_id !== undefined) { updates.push("head_user_id = ?"); values.push(head_user_id || null); }
    if (is_active !== undefined) { updates.push("is_active = ?"); values.push(is_active); }
    if (round_robin_enabled !== undefined) {
      const rrVal = toRrBit(round_robin_enabled);
      updates.push("round_robin_enabled = ?");
      values.push(rrVal);
    }
    if (allow_lead_email !== undefined) {
      updates.push("allow_lead_email = ?");
      values.push(toRrBit(allow_lead_email));
    }
    if (allow_lead_revenue !== undefined) {
      updates.push("allow_lead_revenue = ?");
      values.push(toRrBit(allow_lead_revenue));
    }
    if (allow_whatsapp !== undefined) {
      updates.push("allow_whatsapp = ?");
      values.push(toRrBit(allow_whatsapp));
    }
    if (allow_sales_pitch !== undefined) {
      updates.push("allow_sales_pitch = ?");
      values.push(toRrBit(allow_sales_pitch));
    }
    if (whatsapp_unit_head_monitoring !== undefined) {
      updates.push("whatsapp_unit_head_monitoring = ?");
      values.push(toRrBit(whatsapp_unit_head_monitoring));
    }
    if (allowed_sources !== undefined) {
      updates.push("allowed_sources = ?");
      values.push(JSON.stringify(Array.isArray(allowed_sources) ? allowed_sources : []));
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    // Load existing unit before update so we can sync renamed unit across leads & call_logs
    const [existingRows] = await db.query(
      "SELECT id, name FROM units WHERE id = ? LIMIT 1",
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ success: false, error: "Unit not found" }, { status: 404 });
    }
    const existingUnit = existingRows[0];

    values.push(id);
    await db.query(`UPDATE units SET ${updates.join(", ")} WHERE id = ?`, values);

    const oldName = String(existingUnit.name || "").trim();
    const newName = name !== undefined ? String(name).trim() : oldName;
    const nameChanged = name !== undefined && oldName && newName && oldName !== newName;

    if (nameChanged) {
      await db.query(
        `UPDATE leads
         SET center = ?, unit_id = ?
         WHERE unit_id = ? OR LOWER(TRIM(center)) = LOWER(TRIM(?))`,
        [newName, id, id, oldName]
      );
      await db.query(
        `UPDATE call_logs
         SET unit_name = ?, unit_id = ?
         WHERE unit_id = ? OR LOWER(TRIM(unit_name)) = LOWER(TRIM(?))`,
        [newName, id, id, oldName]
      );
    }

    // Immediately trigger Round Robin distribution when enabled or permitted sources change
    const enabledNow = round_robin_enabled !== undefined && toRrBit(round_robin_enabled) === 1;
    if (enabledNow || allowed_sources !== undefined) {
      await autoDistributePendingLeads(db).catch((err) =>
        console.warn("autoDistribute after unit update warning:", err.message)
      );
    }

    return NextResponse.json({ success: true, synced: { nameChanged } });
  } catch (error) {
    console.error("PUT /api/admin/units error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json({ success: false, error: "Only Admin can delete units." }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ success: false, error: "id parameter required" }, { status: 400 });
    }

    const [existingRows] = await db.query(
      "SELECT id, name FROM units WHERE id = ? LIMIT 1",
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ success: false, error: "Unit not found" }, { status: 404 });
    }
    const deletedUnit = existingRows[0];

    // Unlink unit from leads, users, and call_logs (preserving historical call_logs.unit_name)
    await db.query(
      `UPDATE leads
       SET unit_id = NULL, center = NULL
       WHERE unit_id = ? OR LOWER(TRIM(center)) = LOWER(TRIM(?))`,
      [id, deletedUnit.name || ""]
    );
    await db.query("UPDATE users SET unit_id = NULL WHERE unit_id = ?", [id]);
    await db.query("UPDATE call_logs SET unit_id = NULL WHERE unit_id = ?", [id]);

    await db.query("DELETE FROM units WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/units error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
