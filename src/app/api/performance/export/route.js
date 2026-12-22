import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getPerformanceAuth,
  getPerformanceConfig,
  calculatePerformance,
  getCrmAchievementsForMonth,
  MONTH_NAMES,
  round2,
} from "@/lib/performance";

export const dynamic = "force-dynamic";

function csvCell(val) {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

/**
 * GET /api/performance/export
 * Excel-compatible CSV export (with UTF-8 BOM so ₹ renders properly in Microsoft Excel).
 */
export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const auth = await getPerformanceAuth(request, db);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { user } = auth;
    if (user.role === "Counsellor") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(searchParams.get("month")) || now.getMonth() + 1));
    const year = Number(searchParams.get("year")) || now.getFullYear();
    const unitFilter = searchParams.get("unitId") ? Number(searchParams.get("unitId")) : null;
    const counsellorFilter = searchParams.get("counsellorId") ? Number(searchParams.get("counsellorId")) : null;
    const categoryFilter = (searchParams.get("category") || "").trim();
    const reportType = (searchParams.get("reportType") || "all").trim();

    if (user.role === "UnitHead" && unitFilter && !user.unitIds.includes(unitFilter)) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const config = await getPerformanceConfig(db);

    let cQuery = `
      SELECT u.id, u.name, u.employee_id, u.unit_id, u.performance_tracking,
             un.name AS unit_name,
             COALESCE(
               uh.name,
               (SELECT u2.name FROM users u2 WHERE u2.unit_id = u.unit_id AND u2.role = 'UnitHead' AND u2.is_active = 1 ORDER BY u2.id ASC LIMIT 1)
             ) AS unit_head_name
      FROM users u
      LEFT JOIN units un ON u.unit_id = un.id
      LEFT JOIN users uh ON un.head_user_id = uh.id
      WHERE u.role IN ('Counsellor', 'UnitHead') AND u.is_active = 1
    `;
    const cParams = [];
    if (user.role === "UnitHead") {
      if (user.unitIds.length === 0) {
        return new NextResponse("\uFEFFNo eligible counsellors found", {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="performance_${year}_${month}.csv"`,
          },
        });
      }
      cQuery += ` AND u.unit_id IN (${user.unitIds.map(() => "?").join(", ")})`;
      cParams.push(...user.unitIds);
    }
    const [counsellors] = await db.query(cQuery, cParams);

    let snapQuery = "SELECT * FROM performance_records WHERE period_month = ? AND period_year = ?";
    const snapParams = [month, year];
    if (user.role === "UnitHead") {
      snapQuery += ` AND unit_id IN (${user.unitIds.map(() => "?").join(", ")})`;
      snapParams.push(...user.unitIds);
    }
    const [snapshots] = await db.query(snapQuery, snapParams);
    const snapMap = new Map(snapshots.map((s) => [Number(s.counsellor_id), s]));

    const eligible = counsellors.filter(
      (c) => Number(c.performance_tracking) === 1 || snapMap.has(Number(c.id))
    );
    const crmMap =
      eligible.length > 0
        ? await getCrmAchievementsForMonth(db, month, year, eligible.map((c) => Number(c.id)))
        : new Map();

    let rows = eligible.map((c) => {
      const snap = snapMap.get(Number(c.id)) || null;
      const crm = crmMap.get(Number(c.id)) || { revenue_achieved: 0, admissions_achieved: 0 };
      const isFinalized = Boolean(snap && Number(snap.is_finalized) === 1);
      const useCrm = snap ? Boolean(Number(snap.use_crm_data)) : true;
      const revTarget = round2(snap?.revenue_target ?? 0);
      const admTarget = Number(snap?.admission_target ?? 0);
      const revAch = isFinalized ? round2(snap.revenue_achieved) : useCrm ? crm.revenue_achieved : round2(snap?.revenue_achieved ?? 0);
      const admAch = isFinalized ? Number(snap.admissions_achieved) : useCrm ? crm.admissions_achieved : Number(snap?.admissions_achieved ?? 0);
      const calc = calculatePerformance({
        revenueTarget: revTarget,
        revenueAchieved: revAch,
        admissionTarget: admTarget,
        admissionsAchieved: admAch,
        config,
      });

      return {
        counsellor_id: Number(c.id),
        counsellor_name: c.name,
        employee_id: c.employee_id || "",
        unit_id: c.unit_id ? Number(c.unit_id) : null,
        unit_name: c.unit_name || "Unassigned",
        unit_head_name: c.unit_head_name || "",
        month: `${MONTH_NAMES[month - 1]} ${year}`,
        revenue_target: revTarget,
        revenue_achieved: revAch,
        rev_pct: isFinalized ? round2(snap.rev_achievement_pct) : calc.revPct,
        admission_target: admTarget,
        admissions_achieved: admAch,
        adm_pct: isFinalized ? round2(snap.admission_achievement_pct) : calc.admPct,
        overall_pct: isFinalized ? round2(snap.overall_performance_pct) : calc.overallPct,
        category: isFinalized ? snap.performance_category : calc.category,
        pip_status: isFinalized ? snap.pip_status : calc.pipStatus,
        incentive_status: isFinalized ? snap.incentive_status : calc.incentiveStatus,
        finalized: isFinalized ? "Yes" : "No",
      };
    });

    if (unitFilter) rows = rows.filter((r) => r.unit_id === unitFilter);
    if (counsellorFilter) rows = rows.filter((r) => r.counsellor_id === counsellorFilter);
    if (categoryFilter && categoryFilter !== "ALL") {
      rows = rows.filter((r) => r.category === categoryFilter);
    }

    if (reportType === "pip") {
      rows = rows.filter((r) => r.overall_pct < config.pip_threshold);
    } else if (reportType === "incentive") {
      rows = rows.filter((r) => r.overall_pct >= config.good_threshold);
    } else if (reportType === "top_90") {
      rows = rows.filter((r) => r.overall_pct >= config.excellent_threshold);
    }

    rows.sort((a, b) => b.overall_pct - a.overall_pct);

    const header = [
      "Counselor Name",
      "Employee ID",
      "Unit Name",
      "Unit Head",
      "Period",
      "Revenue Target (INR)",
      "Revenue Achieved (INR)",
      "Revenue TGT %",
      "Admission Target",
      "Admissions Achieved",
      "Admission TGT %",
      "Overall Performance %",
      "Performance Category",
      "PIP Status",
      "Incentive Eligibility",
      "Finalized",
    ];

    const csvLines = [
      header.map(csvCell).join(","),
      ...rows.map((r) =>
        [
          r.counsellor_name,
          r.employee_id,
          r.unit_name,
          r.unit_head_name,
          r.month,
          r.revenue_target.toFixed(2),
          r.revenue_achieved.toFixed(2),
          `${r.rev_pct.toFixed(2)}%`,
          r.admission_target,
          r.admissions_achieved,
          `${r.adm_pct.toFixed(2)}%`,
          `${r.overall_pct.toFixed(2)}%`,
          r.category,
          r.pip_status,
          r.incentive_status,
          r.finalized,
        ]
          .map(csvCell)
          .join(",")
      ),
    ];

    const filename = `counselor_performance_${reportType}_${year}_${String(month).padStart(2, "0")}.csv`;
    return new NextResponse("\uFEFF" + csvLines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("GET /api/performance/export error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
