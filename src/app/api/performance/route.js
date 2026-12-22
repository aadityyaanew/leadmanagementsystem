import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getPerformanceAuth,
  getPerformanceConfig,
  calculatePerformance,
  getCrmAchievementsForMonth,
  logPerformanceAudit,
  round2,
} from "@/lib/performance";

export const dynamic = "force-dynamic";

function buildRow({ counsellor, snapshot, crmAgg, config, month, year }) {
  const isFinalized = Boolean(snapshot && Number(snapshot.is_finalized) === 1);
  const useCrmData = snapshot ? Boolean(Number(snapshot.use_crm_data)) : true;

  const revenueTarget = round2(snapshot?.revenue_target ?? 0);
  const admissionTarget = Number(snapshot?.admission_target ?? 0);

  const crmRev = crmAgg?.revenue_achieved ?? 0;
  const crmAdm = crmAgg?.admissions_achieved ?? 0;

  const revenueAchieved = isFinalized
    ? round2(snapshot.revenue_achieved)
    : useCrmData
      ? round2(crmRev)
      : round2(snapshot?.revenue_achieved ?? 0);

  const admissionsAchieved = isFinalized
    ? Number(snapshot.admissions_achieved)
    : useCrmData
      ? Number(crmAdm)
      : Number(snapshot?.admissions_achieved ?? 0);

  const calc = calculatePerformance({
    revenueTarget,
    revenueAchieved,
    admissionTarget,
    admissionsAchieved,
    config,
  });

  return {
    record_id: snapshot?.id || null,
    counsellor_id: Number(counsellor.id),
    counsellor_name: counsellor.name || snapshot?.counsellor_name || "Unknown",
    employee_id: counsellor.employee_id || snapshot?.employee_id || "",
    email: counsellor.email || "",
    unit_id: counsellor.unit_id ? Number(counsellor.unit_id) : snapshot?.unit_id ? Number(snapshot.unit_id) : null,
    unit_name: counsellor.unit_name || snapshot?.unit_name || "Unassigned",
    unit_head_name: counsellor.unit_head_name || snapshot?.unit_head_name || "Not Assigned",
    performance_tracking: Boolean(Number(counsellor.performance_tracking) === 1),
    period_month: month,
    period_year: year,
    revenue_target: revenueTarget,
    revenue_achieved: revenueAchieved,
    crm_revenue_achieved: crmRev,
    admission_target: admissionTarget,
    admissions_achieved: admissionsAchieved,
    crm_admissions_achieved: crmAdm,
    use_crm_data: useCrmData,
    rev_achievement_pct: isFinalized ? round2(snapshot.rev_achievement_pct) : calc.revPct,
    admission_achievement_pct: isFinalized ? round2(snapshot.admission_achievement_pct) : calc.admPct,
    overall_performance_pct: isFinalized ? round2(snapshot.overall_performance_pct) : calc.overallPct,
    performance_category: isFinalized ? snapshot.performance_category : calc.category,
    pip_status: isFinalized ? snapshot.pip_status : calc.pipStatus,
    incentive_status: isFinalized ? snapshot.incentive_status : calc.incentiveStatus,
    pip_applicable: isFinalized ? snapshot.pip_status === "PIP Applicable" : calc.pipApplicable,
    incentive_eligible: isFinalized
      ? String(snapshot.incentive_status || "").toLowerCase().includes("eligible") &&
        !String(snapshot.incentive_status || "").toLowerCase().includes("not eligible")
      : calc.incentiveEligible,
    variable_eligible: isFinalized
      ? String(snapshot.incentive_status || "").toLowerCase().includes("variable")
      : calc.variableEligible,
    color_key: calc.colorKey,
    has_valid_targets: calc.hasValidTargets,
    is_finalized: isFinalized,
    finalized_by_name: snapshot?.finalized_by_name || null,
    finalized_at: snapshot?.finalized_at || null,
    updated_at: snapshot?.updated_at || null,
  };
}

/**
 * GET /api/performance
 * Strict RBAC + unit-wise isolation.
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
    const { searchParams } = new URL(request.url);

    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(searchParams.get("month")) || now.getMonth() + 1));
    const year = Number(searchParams.get("year")) || now.getFullYear();
    const unitFilter = searchParams.get("unitId") ? Number(searchParams.get("unitId")) : null;
    const counsellorFilter = searchParams.get("counsellorId") ? Number(searchParams.get("counsellorId")) : null;
    const categoryFilter = (searchParams.get("category") || "").trim();
    const includeAudit = searchParams.get("includeAudit") === "1";

    const config = await getPerformanceConfig(db);

    // ── COUNSELLOR: strictly own data & only if performance_tracking = 1 ──
    if (user.role === "Counsellor") {
      if (!user.performance_tracking) {
        return NextResponse.json(
          {
            success: false,
            error: "Performance Calculator is not enabled for your profile. Contact your Admin.",
          },
          { status: 403 }
        );
      }

      const [snapRows] = await db.query(
        `SELECT * FROM performance_records
         WHERE counsellor_id = ? AND period_month = ? AND period_year = ?
         LIMIT 1`,
        [user.id, month, year]
      );
      const crmMap = await getCrmAchievementsForMonth(db, month, year, [user.id]);
      const current = buildRow({
        counsellor: user,
        snapshot: snapRows[0] || null,
        crmAgg: crmMap.get(user.id) || null,
        config,
        month,
        year,
      });

      // Historical snapshots for this counselor
      const [history] = await db.query(
        `SELECT * FROM performance_records
         WHERE counsellor_id = ?
         ORDER BY period_year DESC, period_month DESC
         LIMIT 24`,
        [user.id]
      );

      return NextResponse.json({
        success: true,
        role: user.role,
        period: { month, year },
        config,
        profile: {
          id: user.id,
          name: user.name,
          employee_id: user.employee_id,
          unit_id: user.unit_id,
          unit_name: user.unit_name,
          unit_head_name: user.unit_head_name,
        },
        current,
        history,
      });
    }

    // ── UNIT HEAD & ADMIN: unit-scoped or centralized view ────────────────
    if (user.role === "UnitHead" && user.unitIds.length === 0) {
      return NextResponse.json({
        success: true,
        role: user.role,
        period: { month, year },
        config,
        records: [],
        allCounsellors: [],
        units: [],
        summary: {
          totalEligible: 0,
          avgOverallPct: 0,
          pipCount: 0,
          minCount: 0,
          goodCount: 0,
          excellentCount: 0,
          totalRevenueTarget: 0,
          totalRevenueAchieved: 0,
          totalAdmissionTarget: 0,
          totalAdmissionsAchieved: 0,
        },
        auditLogs: [],
      });
    }

    // Fetch allowed units list for filter dropdown
    let unitsQuery = "SELECT id, name, location FROM units WHERE is_active = 1";
    const unitsParams = [];
    if (user.role === "UnitHead") {
      unitsQuery += ` AND id IN (${user.unitIds.map(() => "?").join(", ")})`;
      unitsParams.push(...user.unitIds);
    }
    unitsQuery += " ORDER BY name ASC";
    const [units] = await db.query(unitsQuery, unitsParams);

    // Fetch counselors & unit heads in allowed scope (both ON and OFF for Admin configuration tab)
    let cQuery = `
      SELECT u.id, u.name, u.employee_id, u.email, u.role, u.unit_id,
             u.is_active, u.performance_tracking,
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
      cQuery += ` AND u.unit_id IN (${user.unitIds.map(() => "?").join(", ")})`;
      cParams.push(...user.unitIds);
    }
    cQuery += " ORDER BY un.name ASC, u.name ASC";
    const [allCounsellors] = await db.query(cQuery, cParams);

    // Load snapshots for this month/year in allowed scope
    let snapQuery = "SELECT * FROM performance_records WHERE period_month = ? AND period_year = ?";
    const snapParams = [month, year];
    if (user.role === "UnitHead") {
      snapQuery += ` AND unit_id IN (${user.unitIds.map(() => "?").join(", ")})`;
      snapParams.push(...user.unitIds);
    }
    const [snapshots] = await db.query(snapQuery, snapParams);
    const snapByCounsellor = new Map();
    for (const s of snapshots) {
      snapByCounsellor.set(Number(s.counsellor_id), s);
    }

    // Eligible counselors = currently ON OR already have a saved snapshot for this historical month
    const eligibleMap = new Map();
    for (const c of allCounsellors) {
      if (Number(c.performance_tracking) === 1 || snapByCounsellor.has(Number(c.id))) {
        eligibleMap.set(Number(c.id), c);
      }
    }
    // Also preserve historical snapshots even if counselor was later deactivated/moved
    for (const s of snapshots) {
      if (!eligibleMap.has(Number(s.counsellor_id))) {
        eligibleMap.set(Number(s.counsellor_id), {
          id: Number(s.counsellor_id),
          name: s.counsellor_name || `Counselor #${s.counsellor_id}`,
          employee_id: s.employee_id || "",
          email: "",
          unit_id: s.unit_id,
          unit_name: s.unit_name || "Unassigned",
          unit_head_name: s.unit_head_name || "",
          performance_tracking: 0,
        });
      }
    }

    const eligibleIds = Array.from(eligibleMap.keys());
    const crmMap =
      eligibleIds.length > 0
        ? await getCrmAchievementsForMonth(db, month, year, eligibleIds)
        : new Map();

    let records = eligibleIds.map((cid) =>
      buildRow({
        counsellor: eligibleMap.get(cid),
        snapshot: snapByCounsellor.get(cid) || null,
        crmAgg: crmMap.get(cid) || null,
        config,
        month,
        year,
      })
    );

    // Apply requested filters
    if (unitFilter) {
      if (user.role === "UnitHead" && !user.unitIds.includes(unitFilter)) {
        return NextResponse.json(
          { success: false, error: "Forbidden: cannot access another unit's performance data." },
          { status: 403 }
        );
      }
      records = records.filter((r) => r.unit_id === unitFilter);
    }
    if (counsellorFilter) {
      records = records.filter((r) => r.counsellor_id === counsellorFilter);
    }
    if (categoryFilter && categoryFilter !== "ALL") {
      records = records.filter((r) => r.performance_category === categoryFilter);
    }

    records.sort((a, b) => b.overall_performance_pct - a.overall_performance_pct);

    const summary = records.reduce(
      (acc, r) => {
        acc.totalEligible += 1;
        acc.scoreSum += r.overall_performance_pct;
        if (r.performance_category === "Underperforming") acc.pipCount += 1;
        else if (r.performance_category === "Minimum Performance") acc.minCount += 1;
        else if (r.performance_category === "Good Performance") acc.goodCount += 1;
        else if (r.performance_category === "Excellent Performance") acc.excellentCount += 1;
        acc.totalRevenueTarget += r.revenue_target;
        acc.totalRevenueAchieved += r.revenue_achieved;
        acc.totalAdmissionTarget += r.admission_target;
        acc.totalAdmissionsAchieved += r.admissions_achieved;
        return acc;
      },
      {
        totalEligible: 0,
        scoreSum: 0,
        pipCount: 0,
        minCount: 0,
        goodCount: 0,
        excellentCount: 0,
        totalRevenueTarget: 0,
        totalRevenueAchieved: 0,
        totalAdmissionTarget: 0,
        totalAdmissionsAchieved: 0,
      }
    );
    summary.avgOverallPct =
      summary.totalEligible > 0 ? round2(summary.scoreSum / summary.totalEligible) : 0;
    delete summary.scoreSum;

    let auditLogs = [];
    if (includeAudit) {
      let aQuery = "SELECT * FROM performance_audit_logs";
      const aParams = [];
      if (user.role === "UnitHead") {
        aQuery += ` WHERE unit_id IN (${user.unitIds.map(() => "?").join(", ")})`;
        aParams.push(...user.unitIds);
      }
      aQuery += " ORDER BY created_at DESC LIMIT 100";
      const [aRows] = await db.query(aQuery, aParams);
      auditLogs = aRows;
    }

    return NextResponse.json({
      success: true,
      role: user.role,
      period: { month, year },
      config,
      units,
      allCounsellors: allCounsellors.map((c) => ({
        id: Number(c.id),
        name: c.name,
        employee_id: c.employee_id || "",
        role: c.role || "Counsellor",
        unit_id: c.unit_id ? Number(c.unit_id) : null,
        unit_name: c.unit_name || "Unassigned",
        unit_head_name: c.unit_head_name || "",
        performance_tracking: Boolean(Number(c.performance_tracking) === 1),
      })),
      records,
      summary,
      auditLogs,
    });
  } catch (error) {
    console.error("GET /api/performance error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/performance
 * Admin or authorized Unit Head saves/updates a counselor's monthly target & achievement snapshot.
 */
export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const auth = await getPerformanceAuth(request, db);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { user } = auth;
    if (user.role !== "Admin" && user.role !== "UnitHead") {
      return NextResponse.json(
        { success: false, error: "Only Admin or Unit Head can update targets." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const counsellorId = Number(body.counsellor_id);
    const month = Math.min(12, Math.max(1, Number(body.period_month)));
    const year = Number(body.period_year);
    const revenueTarget = Math.max(0, round2(body.revenue_target ?? 0));
    const admissionTarget = Math.max(0, Math.round(Number(body.admission_target ?? 0)));
    const useCrmData = body.use_crm_data === undefined ? true : Boolean(body.use_crm_data);

    if (!counsellorId || !month || !year) {
      return NextResponse.json(
        { success: false, error: "counsellor_id, period_month, and period_year are required." },
        { status: 400 }
      );
    }

    const [cRows] = await db.query(
      `SELECT u.id, u.name, u.employee_id, u.role, u.unit_id, u.performance_tracking,
              un.name AS unit_name,
              COALESCE(
                uh.name,
                (SELECT u2.name FROM users u2 WHERE u2.unit_id = u.unit_id AND u2.role = 'UnitHead' AND u2.is_active = 1 ORDER BY u2.id ASC LIMIT 1)
              ) AS unit_head_name
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       LEFT JOIN users uh ON un.head_user_id = uh.id
       WHERE u.id = ? AND u.role IN ('Counsellor', 'UnitHead')
       LIMIT 1`,
      [counsellorId]
    );
    const counsellor = cRows[0];
    if (!counsellor) {
      return NextResponse.json({ success: false, error: "Counsellor not found." }, { status: 404 });
    }
    if (!Number(counsellor.performance_tracking)) {
      return NextResponse.json(
        {
          success: false,
          error: "Performance Tracking is OFF for this counsellor. Enable it before setting targets.",
        },
        { status: 400 }
      );
    }
    if (user.role === "UnitHead" && !user.unitIds.includes(Number(counsellor.unit_id))) {
      return NextResponse.json(
        { success: false, error: "Unit Heads can only manage counsellors in their own unit." },
        { status: 403 }
      );
    }

    const [existingRows] = await db.query(
      `SELECT * FROM performance_records
       WHERE counsellor_id = ? AND period_month = ? AND period_year = ?
       LIMIT 1`,
      [counsellorId, month, year]
    );
    const existing = existingRows[0] || null;
    if (existing && Number(existing.is_finalized) === 1) {
      return NextResponse.json(
        {
          success: false,
          error: "This monthly performance record is finalized and locked. Admin must unfinalize it before editing.",
        },
        { status: 409 }
      );
    }

    const crmMap = await getCrmAchievementsForMonth(db, month, year, [counsellorId]);
    const crmAgg = crmMap.get(counsellorId) || { revenue_achieved: 0, admissions_achieved: 0 };

    const revenueAchieved = useCrmData
      ? crmAgg.revenue_achieved
      : Math.max(0, round2(body.revenue_achieved ?? existing?.revenue_achieved ?? 0));
    const admissionsAchieved = useCrmData
      ? crmAgg.admissions_achieved
      : Math.max(0, Math.round(Number(body.admissions_achieved ?? existing?.admissions_achieved ?? 0)));

    const config = await getPerformanceConfig(db);
    const calc = calculatePerformance({
      revenueTarget,
      revenueAchieved,
      admissionTarget,
      admissionsAchieved,
      config,
    });

    await db.query(
      `INSERT INTO performance_records
         (counsellor_id, counsellor_name, employee_id, unit_id, unit_name, unit_head_name,
          period_month, period_year, revenue_target, revenue_achieved, admission_target,
          admissions_achieved, use_crm_data, rev_achievement_pct, admission_achievement_pct,
          overall_performance_pct, performance_category, pip_status, incentive_status,
          updated_by_id, updated_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         counsellor_name = VALUES(counsellor_name),
         employee_id = VALUES(employee_id),
         unit_id = VALUES(unit_id),
         unit_name = VALUES(unit_name),
         unit_head_name = VALUES(unit_head_name),
         revenue_target = VALUES(revenue_target),
         revenue_achieved = VALUES(revenue_achieved),
         admission_target = VALUES(admission_target),
         admissions_achieved = VALUES(admissions_achieved),
         use_crm_data = VALUES(use_crm_data),
         rev_achievement_pct = VALUES(rev_achievement_pct),
         admission_achievement_pct = VALUES(admission_achievement_pct),
         overall_performance_pct = VALUES(overall_performance_pct),
         performance_category = VALUES(performance_category),
         pip_status = VALUES(pip_status),
         incentive_status = VALUES(incentive_status),
         updated_by_id = VALUES(updated_by_id),
         updated_by_name = VALUES(updated_by_name)`,
      [
        counsellorId,
        counsellor.name,
        counsellor.employee_id || null,
        counsellor.unit_id || null,
        counsellor.unit_name || null,
        counsellor.unit_head_name || null,
        month,
        year,
        revenueTarget,
        revenueAchieved,
        admissionTarget,
        admissionsAchieved,
        useCrmData ? 1 : 0,
        calc.revPct,
        calc.admPct,
        calc.overallPct,
        calc.category,
        calc.pipStatus,
        calc.incentiveStatus,
        user.id,
        user.name,
      ]
    );

    const [savedRows] = await db.query(
      `SELECT * FROM performance_records
       WHERE counsellor_id = ? AND period_month = ? AND period_year = ?
       LIMIT 1`,
      [counsellorId, month, year]
    );
    const saved = savedRows[0];

    await logPerformanceAudit(db, {
      recordId: saved?.id || null,
      counsellorId,
      counsellorName: counsellor.name,
      unitId: counsellor.unit_id || null,
      periodMonth: month,
      periodYear: year,
      action: existing ? "target_updated" : "target_created",
      oldValues: existing
        ? {
            revenue_target: Number(existing.revenue_target),
            revenue_achieved: Number(existing.revenue_achieved),
            admission_target: Number(existing.admission_target),
            admissions_achieved: Number(existing.admissions_achieved),
            overall_performance_pct: Number(existing.overall_performance_pct),
          }
        : null,
      newValues: {
        revenue_target: revenueTarget,
        revenue_achieved: revenueAchieved,
        admission_target: admissionTarget,
        admissions_achieved: admissionsAchieved,
        use_crm_data: useCrmData,
        overall_performance_pct: calc.overallPct,
        performance_category: calc.category,
      },
      actor: user,
    });

    return NextResponse.json({ success: true, record: saved, calculated: calc });
  } catch (error) {
    console.error("POST /api/performance error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/performance
 * Admin actions: toggle_tracking, finalize, unfinalize, update_config
 */
export async function PATCH(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const auth = await getPerformanceAuth(request, db);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { user } = auth;
    if (user.role !== "Admin") {
      return NextResponse.json(
        { success: false, error: "Only Super Admin can perform this action." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action = String(body.action || "");

    if (action === "toggle_tracking") {
      const counsellorId = Number(body.counsellor_id);
      const enabled = Boolean(body.enabled);
      if (!counsellorId) {
        return NextResponse.json({ success: false, error: "counsellor_id is required." }, { status: 400 });
      }
      const [cRows] = await db.query(
        "SELECT id, name, unit_id, performance_tracking FROM users WHERE id = ? AND role IN ('Counsellor', 'UnitHead') LIMIT 1",
        [counsellorId]
      );
      const c = cRows[0];
      if (!c) {
        return NextResponse.json({ success: false, error: "Counsellor not found." }, { status: 404 });
      }
      await db.query("UPDATE users SET performance_tracking = ? WHERE id = ?", [
        enabled ? 1 : 0,
        counsellorId,
      ]);
      await logPerformanceAudit(db, {
        counsellorId,
        counsellorName: c.name,
        unitId: c.unit_id || null,
        action: enabled ? "tracking_enabled" : "tracking_disabled",
        oldValues: { performance_tracking: Boolean(Number(c.performance_tracking)) },
        newValues: { performance_tracking: enabled },
        actor: user,
      });
      return NextResponse.json({ success: true, counsellor_id: counsellorId, performance_tracking: enabled });
    }

    if (action === "finalize" || action === "unfinalize") {
      const counsellorId = Number(body.counsellor_id);
      const month = Number(body.period_month);
      const year = Number(body.period_year);
      if (!counsellorId || !month || !year) {
        return NextResponse.json(
          { success: false, error: "counsellor_id, period_month, and period_year are required." },
          { status: 400 }
        );
      }

      const [existingRows] = await db.query(
        "SELECT * FROM performance_records WHERE counsellor_id = ? AND period_month = ? AND period_year = ? LIMIT 1",
        [counsellorId, month, year]
      );
      const existing = existingRows[0];
      if (!existing) {
        return NextResponse.json(
          { success: false, error: "Save a target record for this month before finalizing." },
          { status: 404 }
        );
      }

      if (action === "finalize") {
        // Refresh CRM snapshot values right before locking if use_crm_data = 1
        const crmMap = await getCrmAchievementsForMonth(db, month, year, [counsellorId]);
        const crmAgg = crmMap.get(counsellorId) || { revenue_achieved: 0, admissions_achieved: 0 };
        const useCrmData = Boolean(Number(existing.use_crm_data));
        const revAch = useCrmData ? crmAgg.revenue_achieved : round2(existing.revenue_achieved);
        const admAch = useCrmData ? crmAgg.admissions_achieved : Number(existing.admissions_achieved);
        const config = await getPerformanceConfig(db);
        const calc = calculatePerformance({
          revenueTarget: existing.revenue_target,
          revenueAchieved: revAch,
          admissionTarget: existing.admission_target,
          admissionsAchieved: admAch,
          config,
        });
        await db.query(
          `UPDATE performance_records
           SET revenue_achieved = ?, admissions_achieved = ?,
               rev_achievement_pct = ?, admission_achievement_pct = ?,
               overall_performance_pct = ?, performance_category = ?,
               pip_status = ?, incentive_status = ?,
               is_finalized = 1, finalized_by_id = ?, finalized_by_name = ?, finalized_at = NOW()
           WHERE id = ?`,
          [
            revAch,
            admAch,
            calc.revPct,
            calc.admPct,
            calc.overallPct,
            calc.category,
            calc.pipStatus,
            calc.incentiveStatus,
            user.id,
            user.name,
            existing.id,
          ]
        );
      } else {
        await db.query(
          `UPDATE performance_records
           SET is_finalized = 0, finalized_by_id = NULL, finalized_by_name = NULL, finalized_at = NULL
           WHERE id = ?`,
          [existing.id]
        );
      }

      await logPerformanceAudit(db, {
        recordId: existing.id,
        counsellorId,
        counsellorName: existing.counsellor_name,
        unitId: existing.unit_id,
        periodMonth: month,
        periodYear: year,
        action: action === "finalize" ? "month_finalized" : "month_unfinalized",
        actor: user,
      });

      return NextResponse.json({ success: true, is_finalized: action === "finalize" });
    }

    if (action === "update_config") {
      const updates = {
        revenue_weight: Math.max(0, Math.min(100, Number(body.revenue_weight ?? 50))),
        admission_weight: Math.max(0, Math.min(100, Number(body.admission_weight ?? 50))),
        pip_threshold: Math.max(0, Math.min(100, Number(body.pip_threshold ?? 50))),
        good_threshold: Math.max(0, Math.min(100, Number(body.good_threshold ?? 70))),
        excellent_threshold: Math.max(0, Math.min(100, Number(body.excellent_threshold ?? 90))),
      };
      if (updates.revenue_weight + updates.admission_weight <= 0) {
        return NextResponse.json(
          { success: false, error: "Total weightage must be greater than 0." },
          { status: 400 }
        );
      }
      if (!(updates.pip_threshold < updates.good_threshold && updates.good_threshold < updates.excellent_threshold)) {
        return NextResponse.json(
          { success: false, error: "Thresholds must satisfy: PIP < Good < Excellent." },
          { status: 400 }
        );
      }
      const oldConfig = await getPerformanceConfig(db);
      for (const [k, v] of Object.entries(updates)) {
        await db.query(
          `INSERT INTO performance_config (config_key, config_value, updated_by_id, updated_by_name)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             config_value = VALUES(config_value),
             updated_by_id = VALUES(updated_by_id),
             updated_by_name = VALUES(updated_by_name)`,
          [k, String(v), user.id, user.name]
        );
      }
      await logPerformanceAudit(db, {
        action: "config_updated",
        oldValues: oldConfig,
        newValues: updates,
        actor: user,
      });
      return NextResponse.json({ success: true, config: updates });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error) {
    console.error("PATCH /api/performance error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
