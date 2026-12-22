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

function getIsoWeekKey(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return {
    key: `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`,
    label: `W${String(weekNo).padStart(2, "0")} ${d.getUTCFullYear()}`,
  };
}

function getMonthKey(date) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const y = date.getFullYear();
  const m = date.getMonth();
  return {
    key: `${y}-${String(m + 1).padStart(2, "0")}`,
    label: `${months[m]} ${y}`,
  };
}

function getQuarterKey(date) {
  const y = date.getFullYear();
  const q = Math.floor(date.getMonth() / 3) + 1;
  return {
    key: `${y}-Q${q}`,
    label: `Q${q} ${y}`,
  };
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
    const intakeFilter = String(searchParams.get("intake") || "ALL");
    const yearFilter = String(searchParams.get("year") || "ALL");
    const unitFilter = String(searchParams.get("unitId") || "ALL");
    const nowDt = new Date();
    const defaultMonth = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, "0")}`;
    const targetMonth = String(searchParams.get("month") || defaultMonth).trim();

    const where = [];
    const params = [];

    // Enforce unit-level allow_lead_revenue permission for non-Admin roles
    if (session.role !== "Admin") {
      const [permRows] = await db.query(
        `SELECT GREATEST(
                  COALESCE(un.allow_lead_revenue, 0),
                  COALESCE((SELECT MAX(un2.allow_lead_revenue) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
                ) AS allowed
         FROM users u
         LEFT JOIN units un ON u.unit_id = un.id AND un.is_active = 1
         WHERE u.id = ?
         LIMIT 1`,
        [session.id]
      );
      if (!permRows[0] || Number(permRows[0].allowed) !== 1) {
        return NextResponse.json(
          { success: false, error: "Achievements access is not enabled for your unit." },
          { status: 403 }
        );
      }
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
        where.push("submitted_by_id = ?");
        params.push(session.id);
      }
    } else if (session.role === "Counsellor") {
      where.push("(counsellor_id = ? OR submitted_by_id = ? OR counsellor_name = ?)");
      params.push(session.id, session.id, session.name || "");
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [allRows] = await db.query(
      `SELECT lr.*,
              l.mobile AS lead_mobile,
              l.email AS lead_email,
              l.status AS lead_status,
              l.source AS lead_source
       FROM lead_revenues lr
       LEFT JOIN leads l ON lr.lead_id = l.id
       ${whereSql.replace(/\b(unit_id|submitted_by_id|counsellor_id|counsellor_name)\b/g, "lr.$1")}
       ORDER BY COALESCE(lr.approved_at, lr.created_at) DESC, lr.id DESC`,
      params
    );

    const pending = allRows.filter((r) => r.status === "Pending");
    const rejected = allRows.filter((r) => r.status === "Rejected");
    const approvedAll = allRows.filter(
      (r) => r.status === "Approved" && Number(r.admission_approved) === 1
    );

    const approvedFiltered = approvedAll.filter((r) => {
      if (intakeFilter !== "ALL" && r.intake !== intakeFilter) return false;
      if (yearFilter !== "ALL" && String(r.intake_year) !== yearFilter) return false;
      if (unitFilter !== "ALL" && String(r.unit_id) !== unitFilter) return false;
      return true;
    });

    const addBucket = (map, key, label, amount) => {
      if (!map.has(key)) {
        map.set(key, { key, label, revenue: 0, count: 0 });
      }
      const entry = map.get(key);
      entry.revenue += amount;
      entry.count += 1;
    };

    const weeklyMap = new Map();
    const monthlyMap = new Map();
    const quarterlyMap = new Map();
    const intakeMap = new Map();
    const annualMap = new Map();
    const unitMap = new Map();
    const counsellorMap = new Map();

    let totalRevenue = 0;
    let janRevenue = 0;
    let janCount = 0;
    let julyRevenue = 0;
    let julyCount = 0;

    for (const r of approvedFiltered) {
      const amount = Number(r.amount_inr) || 0;
      const dt = new Date(r.approved_at || r.created_at);
      totalRevenue += amount;

      if (r.intake === "Jan Intake") {
        janRevenue += amount;
        janCount += 1;
      } else if (r.intake === "July Intake") {
        julyRevenue += amount;
        julyCount += 1;
      }

      const wk = getIsoWeekKey(dt);
      addBucket(weeklyMap, wk.key, wk.label, amount);

      const mo = getMonthKey(dt);
      addBucket(monthlyMap, mo.key, mo.label, amount);

      const qt = getQuarterKey(dt);
      addBucket(quarterlyMap, qt.key, qt.label, amount);

      const intakeKey = `${r.intake_year}-${r.intake}`;
      addBucket(intakeMap, intakeKey, `${r.intake} ${r.intake_year}`, amount);

      const yr = String(r.intake_year || dt.getFullYear());
      addBucket(annualMap, yr, yr, amount);

      const uKey = String(r.unit_id || r.unit_name || "Unassigned");
      addBucket(unitMap, uKey, r.unit_name || "Unassigned Unit", amount);

      const cKey = String(r.counsellor_id || r.counsellor_name || "Unassigned");
      addBucket(counsellorMap, cKey, r.counsellor_name || "Unassigned", amount);
    }

    const sortDescByKey = (map) => Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
    const sortDescByRev = (map) => Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);

    const yearsAvailable = Array.from(
      new Set(approvedAll.map((r) => String(r.intake_year)).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));

    const unitsAvailable = Array.from(
      new Map(
        allRows
          .filter((r) => r.unit_id && r.unit_name)
          .map((r) => [String(r.unit_id), { id: r.unit_id, name: r.unit_name }])
      ).values()
    ).sort((a, b) => a.name.localeCompare(b.name));

    // Target vs Achievement for the selected month
    const tWhere = ["period_month = ?"];
    const tParams = [targetMonth];
    if (session.role === "UnitHead") {
      const [unitRows] = await db.query(
        "SELECT id FROM units WHERE head_user_id = ? OR id = ?",
        [session.id, session.unit_id || 0]
      );
      const unitIds = unitRows.map((u) => u.id);
      if (unitIds.length > 0) {
        tWhere.push(`unit_id IN (${unitIds.map(() => "?").join(", ")})`);
        tParams.push(...unitIds);
      } else {
        tWhere.push("counsellor_id = ?");
        tParams.push(session.id);
      }
    } else if (session.role === "Counsellor") {
      tWhere.push("counsellor_id = ?");
      tParams.push(session.id);
    }
    if (unitFilter !== "ALL") {
      tWhere.push("unit_id = ?");
      tParams.push(unitFilter);
    }

    let targetRows = [];
    try {
      const [tr] = await db.query(
        `SELECT * FROM counsellor_targets WHERE ${tWhere.join(" AND ")}`,
        tParams
      );
      targetRows = tr;
    } catch {}

    const tgtAchMap = new Map();
    const ensureRow = (key, info) => {
      if (!tgtAchMap.has(key)) {
        tgtAchMap.set(key, {
          key,
          target_id: null,
          counsellor_id: info.counsellor_id || null,
          counsellor_name: info.counsellor_name || "Unassigned",
          unit_name: info.unit_name || "—",
          target_revenue: 0,
          achieved_revenue: 0,
          target_admissions: 0,
          achieved_admissions: 0,
        });
      }
      return tgtAchMap.get(key);
    };

    for (const t of targetRows) {
      const key = String(t.counsellor_id || t.counsellor_name);
      const entry = ensureRow(key, t);
      entry.target_id = t.id;
      entry.counsellor_name = t.counsellor_name || entry.counsellor_name;
      entry.unit_name = t.unit_name || entry.unit_name;
      entry.target_revenue = Number(t.target_revenue) || 0;
      entry.target_admissions = Number(t.target_admissions) || 0;
    }

    for (const r of approvedFiltered) {
      const dt = new Date(r.approved_at || r.created_at);
      const rowMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (rowMonth !== targetMonth) continue;
      const key = String(r.counsellor_id || r.counsellor_name || "Unassigned");
      const entry = ensureRow(key, r);
      entry.achieved_revenue += Number(r.amount_inr) || 0;
      entry.achieved_admissions += 1;
    }

    const targetVsAch = Array.from(tgtAchMap.values())
      .map((item) => ({
        ...item,
        revenue_pct:
          item.target_revenue > 0
            ? Math.round((item.achieved_revenue / item.target_revenue) * 100)
            : 0,
        admissions_pct:
          item.target_admissions > 0
            ? Math.round((item.achieved_admissions / item.target_admissions) * 100)
            : 0,
      }))
      .sort((a, b) => b.achieved_revenue - a.achieved_revenue || b.target_revenue - a.target_revenue);

    const targetTotals = targetVsAch.reduce(
      (acc, r) => ({
        targetRevenue: acc.targetRevenue + r.target_revenue,
        achievedRevenue: acc.achievedRevenue + r.achieved_revenue,
        targetAdmissions: acc.targetAdmissions + r.target_admissions,
        achievedAdmissions: acc.achievedAdmissions + r.achieved_admissions,
      }),
      { targetRevenue: 0, achievedRevenue: 0, targetAdmissions: 0, achievedAdmissions: 0 }
    );

    return NextResponse.json({
      success: true,
      targetMonth,
      targetVsAch,
      targetTotals,
      summary: {
        totalRevenue,
        totalAdmissions: approvedFiltered.length,
        avgDealSize: approvedFiltered.length > 0 ? totalRevenue / approvedFiltered.length : 0,
        pendingCount: pending.length,
        rejectedCount: rejected.length,
        janRevenue,
        janCount,
        julyRevenue,
        julyCount,
      },
      breakdowns: {
        weekly: sortDescByKey(weeklyMap),
        monthly: sortDescByKey(monthlyMap),
        quarterly: sortDescByKey(quarterlyMap),
        intake: sortDescByKey(intakeMap),
        annual: sortDescByKey(annualMap),
        byUnit: sortDescByRev(unitMap),
        byCounsellor: sortDescByRev(counsellorMap),
      },
      pending,
      records: approvedFiltered,
      filters: {
        years: yearsAvailable,
        units: unitsAvailable,
      },
    });
  } catch (error) {
    console.error("GET /api/crm/achievements error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
