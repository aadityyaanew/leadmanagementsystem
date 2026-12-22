import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function getSession(request) {
  let cookieVal = request.cookies.get(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const { searchParams } = new URL(request.url);
    const month = String(searchParams.get("month") || "").trim();

    const where = [];
    const params = [];
    if (month) {
      where.push("period_month = ?");
      params.push(month);
    }

    if (session.role === "UnitHead") {
      const [unitRows] = await db.query(
        "SELECT id FROM units WHERE head_user_id = ? OR id = ?",
        [session.id, session.unit_id || 0]
      );
      const unitIds = unitRows.map((u) => u.id);
      if (unitIds.length > 0) {
        where.push(`unit_id IN (${unitIds.map(() => "?").join(", ")})`);
        params.push(...unitIds);
      } else {
        where.push("counsellor_id = ?");
        params.push(session.id);
      }
    } else if (session.role === "Counsellor") {
      where.push("counsellor_id = ?");
      params.push(session.id);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [rows] = await db.query(
      `SELECT * FROM counsellor_targets ${whereSql} ORDER BY period_month DESC, counsellor_name ASC`,
      params
    );

    return NextResponse.json({ success: true, targets: rows });
  } catch (error) {
    console.error("GET /api/crm/achievements/targets error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json(
        { success: false, error: "Only Admin can assign counsellor targets." },
        { status: 403 }
      );
    }
    await initDatabase();
    const db = getDbPool();

    const body = await request.json();
    const rawIds = Array.isArray(body.counsellor_ids)
      ? body.counsellor_ids
      : body.counsellor_id
        ? [body.counsellor_id]
        : [];
    const counsellorIds = Array.from(
      new Set(
        rawIds
          .map((x) => Number(x))
          .filter((n) => Number.isFinite(n) && n > 0)
      )
    );
    const periodMonth = String(body.period_month || "").trim();
    const targetRevenue = Math.max(0, Number(body.target_revenue) || 0);
    const targetAdmissions = Math.max(0, Math.floor(Number(body.target_admissions) || 0));

    if (counsellorIds.length === 0) {
      return NextResponse.json({ success: false, error: "Please select at least one counsellor." }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      return NextResponse.json({ success: false, error: "Valid month (YYYY-MM) is required." }, { status: 400 });
    }

    const placeholders = counsellorIds.map(() => "?").join(", ");
    const [uRows] = await db.query(
      `SELECT u.id, u.name, u.unit_id, un.name AS unit_name,
              GREATEST(
                COALESCE(un.allow_lead_revenue, 0),
                COALESCE((SELECT MAX(un2.allow_lead_revenue) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
              ) AS unit_allow_lead_revenue
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE u.id IN (${placeholders})`,
      counsellorIds
    );
    if (uRows.length === 0) {
      return NextResponse.json({ success: false, error: "No matching counsellors found." }, { status: 404 });
    }

    const blocked = uRows.filter((u) => Number(u.unit_allow_lead_revenue) !== 1);
    if (blocked.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Targets can only be assigned to counsellors in permitted units (Achievements enabled). Blocked: ${blocked.map((b) => b.name).join(", ")}`,
        },
        { status: 400 }
      );
    }

    for (const u of uRows) {
      await db.query(
        `INSERT INTO counsellor_targets
           (counsellor_id, counsellor_name, unit_id, unit_name, period_month, target_revenue, target_admissions, set_by_id, set_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           counsellor_name = VALUES(counsellor_name),
           unit_id = VALUES(unit_id),
           unit_name = VALUES(unit_name),
           target_revenue = VALUES(target_revenue),
           target_admissions = VALUES(target_admissions),
           set_by_id = VALUES(set_by_id),
           set_by_name = VALUES(set_by_name)`,
        [
          u.id,
          u.name,
          u.unit_id || null,
          u.unit_name || null,
          periodMonth,
          targetRevenue,
          targetAdmissions,
          session.id,
          session.name || "Admin",
        ]
      );
    }

    const savedIds = uRows.map((u) => u.id);
    const [savedRows] = await db.query(
      `SELECT * FROM counsellor_targets WHERE counsellor_id IN (${savedIds.map(() => "?").join(", ")}) AND period_month = ?`,
      [...savedIds, periodMonth]
    );

    return NextResponse.json({
      success: true,
      count: savedRows.length,
      target: savedRows[0] || null,
      targets: savedRows,
    });
  } catch (error) {
    console.error("POST /api/crm/achievements/targets error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json({ success: false, error: "Only Admin can delete targets." }, { status: 403 });
    }
    await initDatabase();
    const db = getDbPool();

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ success: false, error: "Valid id is required" }, { status: 400 });
    }

    await db.query("DELETE FROM counsellor_targets WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/crm/achievements/targets error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
