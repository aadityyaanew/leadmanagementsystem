import { cookies } from "next/headers";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const DEFAULT_PERFORMANCE_CONFIG = {
  revenue_weight: 50,
  admission_weight: 50,
  pip_threshold: 50,
  good_threshold: 70,
  excellent_threshold: 90,
};

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function round2(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function safePercent(achieved, target) {
  const a = Number(achieved);
  const t = Number(target);
  if (!Number.isFinite(a) || !Number.isFinite(t) || t <= 0) return 0;
  return round2((a / t) * 100);
}

/**
 * Loads configurable performance formula & thresholds from `performance_config`.
 */
export async function getPerformanceConfig(db) {
  const cfg = { ...DEFAULT_PERFORMANCE_CONFIG };
  try {
    const [rows] = await db.query(
      "SELECT config_key, config_value FROM performance_config"
    );
    for (const r of rows) {
      if (r.config_key in cfg) {
        const parsed = Number(r.config_value);
        if (Number.isFinite(parsed)) {
          cfg[r.config_key] = parsed;
        }
      }
    }
  } catch {}
  return cfg;
}

/**
 * Calculates Revenue TGT %, Admission TGT %, Overall Performance %,
 * Performance Category, PIP Status, and Incentive Eligibility.
 */
export function calculatePerformance({
  revenueTarget = 0,
  revenueAchieved = 0,
  admissionTarget = 0,
  admissionsAchieved = 0,
  config = DEFAULT_PERFORMANCE_CONFIG,
}) {
  const revWeightRaw = Number(config.revenue_weight ?? 50);
  const admWeightRaw = Number(config.admission_weight ?? 50);
  const totalWeight = revWeightRaw + admWeightRaw;
  const revWeight = totalWeight > 0 ? revWeightRaw / totalWeight : 0.5;
  const admWeight = totalWeight > 0 ? admWeightRaw / totalWeight : 0.5;

  const pipThreshold = Number(config.pip_threshold ?? 50);
  const goodThreshold = Number(config.good_threshold ?? 70);
  const excellentThreshold = Number(config.excellent_threshold ?? 90);

  const revPct = safePercent(revenueAchieved, revenueTarget);
  const admPct = safePercent(admissionsAchieved, admissionTarget);
  const overallPct = round2(revPct * revWeight + admPct * admWeight);

  let category = "Underperforming";
  let statusLabel = "Underperforming";
  let eligibility = "PIP Applicable";
  let pipStatus = "PIP Applicable";
  let incentiveStatus = "Not Eligible";
  let pipApplicable = true;
  let incentiveEligible = false;
  let variableEligible = false;
  let colorKey = "red";

  if (overallPct >= excellentThreshold) {
    category = "Excellent Performance";
    statusLabel = "Excellent Performance";
    eligibility = "Incentive Eligible as per Policy + Variables";
    pipStatus = "Not Applicable";
    incentiveStatus = "Incentive Eligible as per Policy + Variables";
    pipApplicable = false;
    incentiveEligible = true;
    variableEligible = true;
    colorKey = "gold";
  } else if (overallPct >= goodThreshold) {
    category = "Good Performance";
    statusLabel = "Good Performance";
    eligibility = "Incentive Eligible";
    pipStatus = "Not Applicable";
    incentiveStatus = "Incentive Eligible";
    pipApplicable = false;
    incentiveEligible = true;
    variableEligible = false;
    colorKey = "emerald";
  } else if (overallPct >= pipThreshold) {
    category = "Minimum Performance";
    statusLabel = "Minimum Performance";
    eligibility = "Job Survival Threshold Met";
    pipStatus = "Not Applicable";
    incentiveStatus = "Not Eligible (Threshold Met)";
    pipApplicable = false;
    incentiveEligible = false;
    variableEligible = false;
    colorKey = "blue";
  }

  return {
    revPct,
    admPct,
    overallPct,
    category,
    statusLabel,
    eligibility,
    pipStatus,
    incentiveStatus,
    pipApplicable,
    incentiveEligible,
    variableEligible,
    colorKey,
    hasValidTargets: Number(revenueTarget) > 0 || Number(admissionTarget) > 0,
  };
}

/**
 * Fetches server-side authenticated session and refreshes role/unit/performance_tracking from DB.
 */
export async function getPerformanceAuth(request, db) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  const session = parseSessionCookie(cookieVal);
  if (!session?.id) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const [rows] = await db.query(
    `SELECT u.id, u.name, u.employee_id, u.email, u.role, u.unit_id,
            u.is_active, u.performance_tracking,
            un.name AS unit_name, un.is_active AS unit_is_active,
            COALESCE(
              uh.name,
              (SELECT u2.name FROM users u2 WHERE u2.unit_id = u.unit_id AND u2.role = 'UnitHead' AND u2.is_active = 1 ORDER BY u2.id ASC LIMIT 1)
            ) AS unit_head_name
     FROM users u
     LEFT JOIN units un ON u.unit_id = un.id
     LEFT JOIN users uh ON un.head_user_id = uh.id
     WHERE u.id = ?
     LIMIT 1`,
    [session.id]
  );

  const user = rows[0];
  if (!user || !Number(user.is_active)) {
    return { ok: false, status: 401, error: "Account is inactive or not found." };
  }
  if (user.role !== "Admin" && user.unit_id && Number(user.unit_is_active) === 0) {
    return { ok: false, status: 403, error: "Your assigned unit is currently inactive." };
  }

  let unitIds = [];
  if (user.role === "UnitHead") {
    const [headUnits] = await db.query(
      "SELECT id FROM units WHERE is_active = 1 AND (head_user_id = ? OR id = ?)",
      [user.id, user.unit_id || 0]
    );
    unitIds = headUnits.map((u) => Number(u.id));
  } else if (user.role === "Counsellor" && user.unit_id) {
    unitIds = [Number(user.unit_id)];
  }

  return {
    ok: true,
    user: {
      id: Number(user.id),
      name: user.name,
      employee_id: user.employee_id || "",
      email: user.email || "",
      role: user.role,
      unit_id: user.unit_id ? Number(user.unit_id) : null,
      unit_name: user.unit_name || "",
      unit_head_name: user.unit_head_name || "",
      performance_tracking: Boolean(Number(user.performance_tracking) === 1),
      unitIds,
    },
  };
}

/**
 * Fetches live approved CRM revenue & admissions for a month/year grouped by counsellor_id.
 */
export async function getCrmAchievementsForMonth(db, month, year, counsellorIds = null) {
  const m = Number(month);
  const y = Number(year);
  const startDate = `${y}-${String(m).padStart(2, "0")}-01 00:00:00`;
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  const endDate = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01 00:00:00`;

  const params = [startDate, endDate];
  let filterSql = "";
  if (Array.isArray(counsellorIds) && counsellorIds.length > 0) {
    filterSql = ` AND counsellor_id IN (${counsellorIds.map(() => "?").join(", ")})`;
    params.push(...counsellorIds);
  }

  const [rows] = await db.query(
    `SELECT counsellor_id,
            COALESCE(SUM(amount_inr), 0) AS revenue_achieved,
            COUNT(DISTINCT CASE WHEN admission_approved = 1 THEN lead_id ELSE NULL END) AS admissions_achieved
     FROM lead_revenues
     WHERE status = 'Approved'
       AND COALESCE(approved_at, created_at) >= ?
       AND COALESCE(approved_at, created_at) < ?
       ${filterSql}
     GROUP BY counsellor_id`,
    params
  );

  const map = new Map();
  for (const r of rows) {
    map.set(Number(r.counsellor_id), {
      revenue_achieved: round2(r.revenue_achieved || 0),
      admissions_achieved: Number(r.admissions_achieved || 0),
    });
  }
  return map;
}

/**
 * Logs changes to targets, achievements, finalization, or tracking toggles.
 */
export async function logPerformanceAudit(
  db,
  {
    recordId = null,
    counsellorId = null,
    counsellorName = null,
    unitId = null,
    periodMonth = null,
    periodYear = null,
    action,
    oldValues = null,
    newValues = null,
    actor,
  }
) {
  try {
    await db.query(
      `INSERT INTO performance_audit_logs
         (record_id, counsellor_id, counsellor_name, unit_id, period_month, period_year,
          action, old_values, new_values, actor_id, actor_name, actor_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        recordId,
        counsellorId,
        counsellorName,
        unitId,
        periodMonth,
        periodYear,
        action,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        actor?.id || null,
        actor?.name || "System",
        actor?.role || "Admin",
      ]
    );
  } catch (err) {
    console.warn("Performance audit log warning:", err.message);
  }
}
