/**
 
 * Centralized Lead Distribution Service for LMS.
 *
 * Requirements addressed:
 * 1. Unit-level round robin lead distribution continuing across subsequent distributions.
 * 2. Excludes inactive counsellors (is_active = 1 only).
 * 3. Retains leads as unassigned if no eligible counsellors are available or if Round Robin is disabled.
 * 4. Supports "Upload Only" (unassigned) and "Upload & Distribute" modes.
 * 5. Prevents duplicate assignments and tracks duplicate lead links.
 * 6. Preserves assignment history in timeline.
 * 7. Allows distributing unassigned leads later without touching already-assigned leads.
 * 8. Compatible with future API integrations and webhooks.
 */

import { getDbPool } from "./db.js";
import { getSourceIntegrationLabel } from "./constants.js";
import { fireAndForgetLeadEmail, fireAndForgetBatchEmails } from "./mailer.js";

/**
 * Normalizes a phone number to last 10 digits for matching.
 */
export function normalizePhone(phone = "") {
  return String(phone || "").replace(/[^0-9]/g, "").slice(-10);
}

/**
 * Normalizes email for case-insensitive matching.
 */
export function normalizeEmail(email = "") {
  return String(email || "").trim().toLowerCase();
}

/**
 * Resolves unit information by ID or Name.
 * @param {object} db - MySQL connection/pool
 * @param {number|string} unitIdentifier - unit ID or unit Name
 * @returns {Promise<object|null>}
 */
export async function getUnitByIdOrName(db, unitIdentifier) {
  if (!unitIdentifier) return null;
  const isNumeric = !isNaN(Number(unitIdentifier)) && String(unitIdentifier).trim() !== "";

  if (isNumeric) {
    const [rows] = await db.query(
      "SELECT * FROM units WHERE id = ? LIMIT 1",
      [Number(unitIdentifier)]
    );
    if (rows.length > 0) return rows[0];
  }

  const [rows] = await db.query(
    "SELECT * FROM units WHERE LOWER(name) = LOWER(?) LIMIT 1",
    [String(unitIdentifier).trim()]
  );
  return rows[0] || null;
}

/**
 * Fetches eligible active counsellors for a given unit.
 * Excludes inactive counsellors.
 * @param {object} db - MySQL connection/pool
 * @param {number} unitId - Unit ID
 * @returns {Promise<Array<{id: number, name: string, employee_id: string}>>}
 */
export async function getEligibleCounsellorsForUnit(db, unitId) {
  if (!unitId) return [];
  const [rows] = await db.query(
    `SELECT id, name, employee_id, email, phone, role 
     FROM users 
     WHERE unit_id = ? AND role = 'Counsellor' AND is_active = 1
       AND COALESCE(round_robin_eligible, 1) = 1
     ORDER BY id ASC`,
    [unitId]
  );
  if (rows.length > 0) return rows;

  // Fallback: if no active Counsellor exists in the unit, allow active Unit Head
  // assigned to this unit so leads can still be distributed to the only available user.
  const [headRows] = await db.query(
    `SELECT id, name, employee_id, email, phone, role 
     FROM users 
     WHERE (unit_id = ? OR id = (SELECT head_user_id FROM units WHERE id = ? LIMIT 1))
       AND role = 'UnitHead' AND is_active = 1
       AND COALESCE(round_robin_eligible, 1) = 1
     ORDER BY id ASC`,
    [unitId, unitId]
  );
  return headRows;
}

/**
 * Checks if a lead with matching mobile or email already exists.
 * @param {object} db - MySQL connection/pool
 * @param {string} mobile - Phone number
 * @param {string} email - Email address
 * @param {string|null} excludeLeadId - Lead ID to exclude (for updates)
 * @returns {Promise<{isDuplicate: boolean, matchedLead: object|null, matchType: string|null}>}
 */
export async function checkLeadDuplicate(db, mobile, email, excludeLeadId = null) {
  const normMobile = normalizePhone(mobile);
  const normEmail = normalizeEmail(email);

  if (!normMobile && !normEmail) {
    return { isDuplicate: false, matchedLead: null, matchType: null };
  }

  // Fetch candidate leads matching mobile suffix or email
  const conditions = [];
  const params = [];

  if (normMobile) {
    conditions.push("REPLACE(REPLACE(REPLACE(mobile, ' ', ''), '-', ''), '+', '') LIKE ?");
    params.push(`%${normMobile}%`);
  }
  if (normEmail) {
    conditions.push("LOWER(TRIM(email)) = ?");
    params.push(normEmail);
  }

  let whereSql = `(${conditions.join(" OR ")})`;
  if (excludeLeadId) {
    whereSql += " AND id != ?";
    params.push(excludeLeadId);
  }

  const [rows] = await db.query(
    `SELECT id, name, mobile, email, college, course, source, counsellor, counsellor_id, center, unit_id, status, leadType, duplicateCount, timeline, notes 
     FROM leads WHERE ${whereSql} LIMIT 5`,
    params
  );

  for (const row of rows) {
    const rowMobile = normalizePhone(row.mobile);
    const rowEmail = normalizeEmail(row.email);

    const matchMobile = normMobile && rowMobile && normMobile === rowMobile;
    const matchEmail = normEmail && rowEmail && normEmail === rowEmail;

    if (matchMobile || matchEmail) {
      let matchType = "mobile";
      if (matchMobile && matchEmail) matchType = "both";
      else if (matchEmail) matchType = "email";

      return {
        isDuplicate: true,
        matchedLead: row,
        matchType,
      };
    }
  }

  return { isDuplicate: false, matchedLead: null, matchType: null };
}

/**
 * Distributes a single lead based on target unit configuration.
 * Future integration compatible (webhooks, APIs, single forms).
 *
 * @param {object} params
 * @param {object} params.db - Database pool
 * @param {object} params.leadData - The incoming lead payload
 * @param {number|string} params.unitIdentifier - Unit ID or Name
 * @param {string} [params.actor] - User who triggered the action
 * @param {string|null} [params.manualCounsellor] - Optional explicit counsellor override
 * @returns {Promise<object>}
 */
function normalizeSourceKey(s = "") {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/portel/g, "portal")
    .replace(/\.com/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export async function getPermittedUnitForSource(db, source) {
  if (!source) return null;
  const rawLower = normalizeSourceKey(source);
  const normalizedLabelLower = normalizeSourceKey(getSourceIntegrationLabel(source));

  const [units] = await db.query(
    `SELECT * FROM units WHERE is_active = 1 AND round_robin_enabled = 1 AND allowed_sources IS NOT NULL ORDER BY id ASC`
  );

  const matchingUnits = [];
  for (const u of units) {
    let list = [];
    try {
      list = typeof u.allowed_sources === "string"
        ? JSON.parse(u.allowed_sources)
        : Array.isArray(u.allowed_sources)
        ? u.allowed_sources
        : [];
    } catch {
      list = [];
    }
    const matched = list.some((allowed) => {
      const a = normalizeSourceKey(allowed);
      if (!a) return false;
      if (
        a === rawLower ||
        a === normalizedLabelLower ||
        normalizedLabelLower.includes(a) ||
        a.includes(rawLower) ||
        rawLower.includes(a)
      ) {
        return true;
      }
      if (a.includes("comparedegree") && (rawLower.includes("comparedegree") || normalizedLabelLower.includes("comparedegree"))) {
        return true;
      }
      if (a.includes("manipal") && (rawLower.includes("manipal") || normalizedLabelLower.includes("manipal"))) {
        return true;
      }
      if (a.includes("meta") && (rawLower.includes("meta") || normalizedLabelLower.includes("meta"))) {
        return true;
      }
      return false;
    });
    if (matched) {
      const counsellors = await getEligibleCounsellorsForUnit(db, u.id);
      if (counsellors.length > 0) {
        matchingUnits.push(u);
      }
    }
  }

  if (matchingUnits.length === 0) return null;
  if (matchingUnits.length === 1) return matchingUnits[0];

  // Rotate evenly across ALL matching round-robin units (so newer units like Channel Sales also receive leads)
  const settingKey = `last_rr_unit:${rawLower || "default"}`;
  let lastUnitId = null;
  try {
    const [settingRows] = await db.query(
      "SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1",
      [settingKey]
    );
    if (settingRows[0]?.setting_value) {
      lastUnitId = Number(settingRows[0].setting_value);
    }
  } catch {}

  let nextIdx = 0;
  if (lastUnitId) {
    const lastIdx = matchingUnits.findIndex((u) => u.id === lastUnitId);
    if (lastIdx !== -1) {
      nextIdx = (lastIdx + 1) % matchingUnits.length;
    }
  }

  const pickedUnit = matchingUnits[nextIdx];
  try {
    await db.query(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [settingKey, String(pickedUnit.id)]
    );
  } catch {}

  return pickedUnit;
}

/**
 * Fallback: returns the first active round-robin unit that has eligible counsellors.
 */
export async function getDefaultRoundRobinUnit(db) {
  const [units] = await db.query(
    `SELECT * FROM units WHERE is_active = 1 AND round_robin_enabled = 1 ORDER BY id ASC`
  );
  for (const u of units) {
    const counsellors = await getEligibleCounsellorsForUnit(db, u.id);
    if (counsellors.length > 0) return u;
  }
  return null;
}

function parseJsonArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function recordDuplicateOnPrimaryLead({
  db,
  primaryLead,
  incomingLead,
  matchType,
  actor,
  defaultSource = "Direct Entry",
}) {
  const now = new Date().toISOString();
  const rawSource = incomingLead?.source || defaultSource;
  const sourceLabel = getSourceIntegrationLabel(rawSource);
  const isLeadCms = String(rawSource || "").trim().toLowerCase() === "lead cms";

  const primaryTimeline = parseJsonArray(primaryLead.timeline);
  const primaryNotes = parseJsonArray(primaryLead.notes);

  const extraParts = [];
  if (incomingLead?.college && incomingLead.college !== primaryLead.college) {
    extraParts.push(`College: ${incomingLead.college}`);
  }
  if (incomingLead?.course && incomingLead.course !== primaryLead.course) {
    extraParts.push(`Course: ${incomingLead.course}`);
  }
  const extraInfo = extraParts.length > 0 ? ` (${extraParts.join(" • ")})` : "";

  const newEvent = isLeadCms
    ? {
        date: now,
        event: "Duplicate Punch Blocked",
        detail: `Duplicate punch attempt via ${sourceLabel} (matched ${matchType}) was blocked. Primary owner: ${primaryLead.counsellor || "Unassigned"}.`,
        actor,
        source: sourceLabel,
      }
    : {
        date: now,
        event: `Duplicate Inquiry Re-captured (${sourceLabel})`,
        detail: `Repeat inquiry received from ${sourceLabel} (matched ${matchType}) for ${primaryLead.counsellor || "Unassigned"}.${
          primaryLead.status && primaryLead.status !== "New Lead"
            ? ` Stage reset from '${primaryLead.status}' to 'New Lead'.`
            : " Stage set to 'New Lead'."
        }${extraInfo}`,
        actor,
        source: sourceLabel,
        recaptureDetails: {
          name: incomingLead?.name || primaryLead.name || "",
          email: incomingLead?.email || primaryLead.email || "",
          mobile: incomingLead?.mobile || primaryLead.mobile || "",
          course: incomingLead?.course || primaryLead.course || "",
          college: incomingLead?.college || primaryLead.college || "",
          websiteUrl:
            incomingLead?.pageUrl ||
            incomingLead?.websiteUrl ||
            incomingLead?.url ||
            "",
          source: sourceLabel,
          matchType,
        },
      };

  primaryTimeline.unshift(newEvent);

  if (!isLeadCms && primaryLead.status && primaryLead.status !== "New Lead") {
    primaryTimeline.unshift({
      date: now,
      event: "Status Updated (Re-captured)",
      detail: `Changed from '${primaryLead.status}' to 'New Lead' via ${sourceLabel}`,
      actor,
      source: sourceLabel,
    });
  }

  if (!isLeadCms) {
    primaryNotes.unshift({
      id: "note-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      date: now,
      author: sourceLabel,
      text: `Re-captured inquiry via ${sourceLabel}${extraInfo}. Lead status automatically set to 'New Lead' for ${primaryLead.counsellor || "Unassigned"}.`,
    });
  }

  const nextStatus = !isLeadCms ? "New Lead" : primaryLead.status || "New Lead";
  let nextCounsellor = primaryLead.counsellor || null;
  let nextCounsellorId = primaryLead.counsellor_id || null;
  let nextUnitId = primaryLead.unit_id || null;
  let nextCenter = primaryLead.center || null;

  if (!isLeadCms) {
    // If unassigned, attempt round-robin assignment ONLY when a unit has Round Robin enabled
    if (!nextCounsellor || nextCounsellor === "Unassigned") {
      let targetUnit = await getUnitByIdOrName(db, nextUnitId || nextCenter);
      if (!targetUnit && rawSource) {
        targetUnit = await getPermittedUnitForSource(db, rawSource);
      }
      if (targetUnit && Boolean(targetUnit.round_robin_enabled)) {
        const eligible = await getEligibleCounsellorsForUnit(db, targetUnit.id);
        if (eligible.length > 0) {
          let nextIdx = 0;
          if (targetUnit.last_assigned_counsellor_id) {
            const lastIdx = eligible.findIndex((c) => c.id === targetUnit.last_assigned_counsellor_id);
            if (lastIdx !== -1) nextIdx = (lastIdx + 1) % eligible.length;
          }
          const picked = eligible[nextIdx];
          nextCounsellor = picked.name;
          nextCounsellorId = picked.id;
          nextUnitId = targetUnit.id;
          nextCenter = targetUnit.name;
          await db.query(
            "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
            [picked.id, targetUnit.id]
          );
        }
      }
    }

    primaryTimeline.unshift({
      date: now,
      event: "Lead Distributed",
      detail: nextCounsellor && nextCounsellor !== "Unassigned"
        ? `Re-captured lead marked as Lead Distributed to ${nextCounsellor}${nextCenter ? ` (${nextCenter})` : ""} via ${sourceLabel}.`
        : `Re-captured lead marked as Lead Distributed via ${sourceLabel} (currently Unassigned).`,
      actor,
      source: sourceLabel,
    });
  }

  await db.query(
    `UPDATE leads 
     SET duplicateCount = COALESCE(duplicateCount, 0) + 1,
         status = ?,
         counsellor = ?,
         counsellor_id = ?,
         unit_id = ?,
         center = ?,
         ${!isLeadCms ? "punchDate = NOW()," : ""}
         timeline = ?,
         notes = ?
     WHERE id = ?`,
    [
      nextStatus,
      nextCounsellor,
      nextCounsellorId,
      nextUnitId,
      nextCenter,
      JSON.stringify(primaryTimeline),
      JSON.stringify(primaryNotes),
      primaryLead.id,
    ]
  );

  return {
    ...primaryLead,
    status: nextStatus,
    counsellor: nextCounsellor,
    counsellor_id: nextCounsellorId,
    unit_id: nextUnitId,
    center: nextCenter,
    ...(!isLeadCms ? { punchDate: now } : {}),
    duplicateCount: (Number(primaryLead.duplicateCount) || 0) + 1,
    timeline: primaryTimeline,
    notes: primaryNotes,
  };
}

export async function distributeSingleLead({
  db = getDbPool(),
  leadData,
  unitIdentifier,
  actor = "System",
  manualCounsellor = null,
}) {
  let unit = await getUnitByIdOrName(db, unitIdentifier);
  if (!unit && !manualCounsellor && leadData?.source) {
    unit = await getPermittedUnitForSource(db, leadData.source);
  }
  const now = new Date().toISOString();
  const punchDate = leadData.punchDate ? new Date(leadData.punchDate) : new Date();
  const leadId = leadData.id || `LD-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  // Duplicate Check — never insert duplicate lead; log on Primary Lead audit trail
  const dupCheck = await checkLeadDuplicate(db, leadData.mobile, leadData.email, leadData.id);

  if (dupCheck.isDuplicate && dupCheck.matchedLead) {
    const updatedPrimary = await recordDuplicateOnPrimaryLead({
      db,
      primaryLead: dupCheck.matchedLead,
      incomingLead: leadData,
      matchType: dupCheck.matchType,
      actor,
      defaultSource: "Direct Entry",
    });

    const rawSource = String(leadData?.source || "").trim().toLowerCase();
    if (rawSource !== "lead cms") {
      await fireAndForgetLeadEmail(db, {
        counsellorId: updatedPrimary.counsellor_id || null,
        counsellorName: updatedPrimary.counsellor || null,
        unitId: updatedPrimary.unit_id || null,
        eventType: "recaptured",
        lead: {
          ...updatedPrimary,
          source: getSourceIntegrationLabel(leadData?.source || updatedPrimary.source || "Direct Entry"),
          course: leadData?.course || updatedPrimary.course,
          college: leadData?.college || updatedPrimary.college,
        },
        actor,
        extraNote: `Repeat inquiry matched by ${dupCheck.matchType}. Stage set to 'New Lead'.`,
      });
    }

    return {
      success: true,
      isDuplicate: true,
      duplicateBlocked: true,
      lead: updatedPrimary,
      primaryLeadId: updatedPrimary.id,
      assignedCounsellor: updatedPrimary.counsellor,
    };
  }

  // Primary lead: Determine assignment
  let assignedCounsellor = manualCounsellor || null;
  let assignedCounsellorId = null;
  let assignmentEvent = null;

  if (!assignedCounsellor && unit && Boolean(unit.round_robin_enabled)) {
    const counsellors = await getEligibleCounsellorsForUnit(db, unit.id);
    if (counsellors.length > 0) {
      // Atomic MySQL advisory lock ensures concurrent leads strictly rotate across multiple counsellors
      const lockName = `rr_unit_${unit.id}`;
      let conn = null;
      let picked = null;
      try {
        conn = await db.getConnection();
        await conn.query("SELECT GET_LOCK(?, 5)", [lockName]);
        const [freshUnitRows] = await conn.query(
          "SELECT last_assigned_counsellor_id FROM units WHERE id = ? LIMIT 1",
          [unit.id]
        );
        const lastId = freshUnitRows[0]?.last_assigned_counsellor_id ?? unit.last_assigned_counsellor_id;

        let nextIndex = 0;
        if (lastId) {
          const lastIdx = counsellors.findIndex((c) => c.id === lastId);
          if (lastIdx !== -1) {
            nextIndex = (lastIdx + 1) % counsellors.length;
          }
        }

        picked = counsellors[nextIndex];
        await conn.query(
          "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
          [picked.id, unit.id]
        );
      } catch (lockErr) {
        console.warn("Round Robin lock fallback:", lockErr.message);
        let nextIndex = 0;
        if (unit.last_assigned_counsellor_id) {
          const lastIdx = counsellors.findIndex((c) => c.id === unit.last_assigned_counsellor_id);
          if (lastIdx !== -1) {
            nextIndex = (lastIdx + 1) % counsellors.length;
          }
        }
        picked = counsellors[nextIndex];
        await db.query(
          "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
          [picked.id, unit.id]
        );
      } finally {
        if (conn) {
          try {
            await conn.query("SELECT RELEASE_LOCK(?)", [lockName]);
          } catch {}
          conn.release();
        }
      }

      if (picked) {
        assignedCounsellor = picked.name;
        assignedCounsellorId = picked.id;

        assignmentEvent = {
          date: now,
          event: "Lead Assigned via Round Robin",
          detail: `Sequentially assigned to ${assignedCounsellor} (${unit.name}) by ${actor}`,
        };
      }
    }
  }

  const sourceLabel = getSourceIntegrationLabel(leadData.source);
  const initialTimeline = [
    {
      date: now,
      event: "Lead Punched",
      detail: `Captured via ${sourceLabel}`,
      actor,
      source: sourceLabel,
    },
  ];

  if (assignmentEvent) {
    initialTimeline.push(assignmentEvent);
  } else if (assignedCounsellor) {
    initialTimeline.push({
      date: now,
      event: "Counsellor Assigned",
      detail: `Assigned to ${assignedCounsellor} by ${actor}`,
    });
  } else {
    initialTimeline.push({
      date: now,
      event: "Lead Stored as Unassigned",
      detail: unit && !Boolean(unit.round_robin_enabled)
        ? `Round Robin is disabled for unit "${unit.name}". Lead left unassigned until Round Robin is enabled.`
        : `No round-robin unit enabled for this lead. Left unassigned until Round Robin is allowed for a unit.`,
    });
  }

  const referredByLeadId = leadData.referred_by_lead_id || leadData.referredByLeadId || null;
  const referredByName = leadData.referred_by_name || leadData.referredByName || null;

  const newLead = {
    ...leadData,
    id: leadId,
    center: unit ? unit.name : leadData.center || null,
    unit_id: unit ? unit.id : null,
    counsellor: assignedCounsellor,
    counsellor_id: assignedCounsellorId,
    referred_by_lead_id: referredByLeadId,
    referred_by_name: referredByName,
    leadType: "Primary",
    duplicateOfId: null,
    duplicateCount: 0,
    punchDate,
    notes: leadData.notes || [],
    followUps: leadData.followUps || [],
    timeline: initialTimeline,
  };

  await db.query(
    `INSERT INTO leads (
      id, name, email, mobile, college, course, center, counsellor,
      status, leadType, source, referred_by_lead_id, referred_by_name,
      duplicateOfId, duplicateCount,
      punchDate, notes, followUps, timeline, unit_id, counsellor_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newLead.id,
      newLead.name,
      newLead.email || null,
      newLead.mobile || null,
      newLead.college || null,
      newLead.course || null,
      newLead.center || null,
      newLead.counsellor || null,
      newLead.status || "New Lead",
      "Primary",
      newLead.source || null,
      newLead.referred_by_lead_id || null,
      newLead.referred_by_name || null,
      null,
      0,
      punchDate,
      JSON.stringify(newLead.notes || []),
      JSON.stringify(newLead.followUps || []),
      JSON.stringify(newLead.timeline || []),
      newLead.unit_id || null,
      newLead.counsellor_id || null,
    ]
  );

  // Append referral activity to the referrer lead's timeline if linked
  if (referredByLeadId) {
    try {
      const [refRows] = await db.query(
        "SELECT timeline FROM leads WHERE id = ? LIMIT 1",
        [referredByLeadId]
      );
      if (refRows[0]) {
        const refTimeline = Array.isArray(refRows[0].timeline)
          ? [...refRows[0].timeline]
          : typeof refRows[0].timeline === "string"
          ? JSON.parse(refRows[0].timeline || "[]")
          : [];
        refTimeline.unshift({
          event: "Referral Lead Added",
          detail: `Referred ${newLead.name} (${newLead.id})${newLead.course ? ` for ${newLead.course}` : ""} — assigned to ${assignedCounsellor || "Unassigned"}`,
          by: actor || "System",
          date: new Date().toISOString(),
          source: "Referral",
        });
        await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
          JSON.stringify(refTimeline),
          referredByLeadId,
        ]);
      }
    } catch (refErr) {
      console.warn("Could not update referrer timeline:", refErr.message);
    }
  }

  const isSourceLead =
    String(actor || "").toLowerCase().includes("webhook") ||
    (leadData?.source && String(leadData.source).trim().toLowerCase() !== "lead cms");

  await fireAndForgetLeadEmail(db, {
    counsellorId: newLead.counsellor_id || null,
    counsellorName: newLead.counsellor || null,
    unitId: newLead.unit_id || null,
    eventType: isSourceLead ? "source" : "new",
    lead: {
      ...newLead,
      source: sourceLabel,
    },
    actor,
  });

  return {
    success: true,
    isDuplicate: false,
    lead: newLead,
    assignedCounsellor,
  };
}

/**
 * Centralized Bulk Upload & Distribution Handler.
 * Supports:
 * - "distribute": Distribute sequentially via Round Robin among eligible unit counsellors.
 * - "upload_only": Store leads as unassigned for this unit.
 *
 * @param {object} params
 * @param {object} params.db - Database pool
 * @param {Array<object>} params.leads - Array of parsed lead objects {name, mobile, email, college, course, ...}
 * @param {number|string} params.unitIdentifier - Unit ID or Name
 * @param {"distribute"|"upload_only"} [params.mode="distribute"] - Distribution mode
 * @param {string} [params.actor="System"] - User who initiated the upload
 * @returns {Promise<object>} Summary of the distribution operation
 */
export async function distributeBulkLeads({
  db = getDbPool(),
  leads = [],
  unitIdentifier,
  unitIdentifiers = [],
  mode = "distribute",
  actor = "System",
  counsellorIds = [],
  counsellorNames = [],
}) {
  const rawUnitIds = Array.isArray(unitIdentifiers) && unitIdentifiers.length > 0
    ? unitIdentifiers
    : unitIdentifier
    ? [unitIdentifier]
    : [];

  const targetUnits = [];
  for (const uid of rawUnitIds) {
    const resolved = await getUnitByIdOrName(db, uid);
    if (resolved && !targetUnits.some((u) => u.id === resolved.id)) {
      targetUnits.push(resolved);
    }
  }
  const unit = targetUnits[0] || null;
  const selectedCounsellorIds = Array.isArray(counsellorIds)
    ? counsellorIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
    : [];
  const selectedCounsellors = Array.isArray(counsellorNames)
    ? counsellorNames.map((n) => String(n || "").trim()).filter(Boolean)
    : [];

  if (targetUnits.length === 0 && selectedCounsellorIds.length === 0 && selectedCounsellors.length === 0) {
    throw new Error(`Target Unit "${unitIdentifier}" not found.`);
  }

  const isDistribute = mode === "distribute";
  const hasExplicitAssignees =
    selectedCounsellorIds.length > 0 || selectedCounsellors.length > 0;
  const rrEnabled = hasExplicitAssignees
    ? true
    : targetUnits.length > 0
    ? targetUnits.some((u) => Boolean(u.round_robin_enabled))
    : true;

  // Fetch active eligible assignees (match by unique user ID when provided — never merge by name)
  let eligibleCounsellors = [];
  if (isDistribute && selectedCounsellorIds.length > 0) {
    const ph = selectedCounsellorIds.map(() => "?").join(", ");
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.employee_id, u.unit_id, un.name AS unit_name
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE u.is_active = 1
         AND u.id IN (${ph})
       ORDER BY u.id ASC`,
      selectedCounsellorIds
    );
    eligibleCounsellors = rows;
  } else if (isDistribute && selectedCounsellors.length > 0) {
    const ph = selectedCounsellors.map(() => "?").join(", ");
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.employee_id, u.unit_id, un.name AS unit_name
       FROM users u
       INNER JOIN units un ON u.unit_id = un.id
       WHERE u.role = 'Counsellor' AND u.is_active = 1
         AND un.is_active = 1 AND un.round_robin_enabled = 1
         AND u.name IN (${ph})
       ORDER BY u.id ASC`,
      selectedCounsellors
    );
    eligibleCounsellors = rows;
  } else if (isDistribute && rrEnabled && targetUnits.length > 0) {
    const rrUnitIds = targetUnits.filter((u) => Boolean(u.round_robin_enabled)).map((u) => u.id);
    if (rrUnitIds.length > 0) {
      const ph = rrUnitIds.map(() => "?").join(", ");
      const [rows] = await db.query(
        `SELECT u.id, u.name, u.employee_id, u.unit_id, un.name AS unit_name
         FROM users u
         INNER JOIN units un ON u.unit_id = un.id
         WHERE u.role = 'Counsellor' AND u.is_active = 1
           AND un.is_active = 1 AND un.round_robin_enabled = 1
           AND u.unit_id IN (${ph})
         ORDER BY u.id ASC`,
        rrUnitIds
      );
      eligibleCounsellors = rows;
    }
  }

  // Determine starting rotation index
  let currentRotationIndex = 0;
  if (eligibleCounsellors.length > 0 && unit?.last_assigned_counsellor_id) {
    const lastIdx = eligibleCounsellors.findIndex(
      (c) => c.id === unit.last_assigned_counsellor_id
    );
    if (lastIdx !== -1) {
      currentRotationIndex = (lastIdx + 1) % eligibleCounsellors.length;
    }
  }

  let totalUploaded = leads.length;
  let totalPrimary = 0;
  let totalAssigned = 0;
  let totalUnassigned = 0;
  let totalDuplicates = 0;
  const duplicateDetails = [];
  const assignmentsByCounsellor = {};
  const processedLeads = [];
  let lastAssignedId = unit?.last_assigned_counsellor_id || null;

  const now = new Date().toISOString();

  for (let i = 0; i < leads.length; i++) {
    const rawRow = leads[i] || {};
    const row = {
      ...rawRow,
      name: String(rawRow.name || "").trim().slice(0, 255),
      mobile: String(rawRow.mobile || rawRow.phone || "").trim().slice(0, 32),
      email: String(rawRow.email || "").trim().slice(0, 255),
      college: rawRow.college ? String(rawRow.college).trim().slice(0, 255) : null,
      course: rawRow.course ? String(rawRow.course).trim().slice(0, 255) : null,
    };
    if (!row.name && !row.mobile) continue;

    const parsedDate = row.punchDate ? new Date(row.punchDate) : null;
    const punchDate =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date();
    const leadId =
      row.id ||
      `LD-2026-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.floor(100 + Math.random() * 900)}-${i}`;

    // 1. Check duplicate — never insert duplicate lead; log on Primary Lead audit trail
    const dupCheck = await checkLeadDuplicate(db, row.mobile, row.email);

    if (dupCheck.isDuplicate && dupCheck.matchedLead) {
      totalDuplicates++;
      const updatedPrimary = await recordDuplicateOnPrimaryLead({
        db,
        primaryLead: dupCheck.matchedLead,
        incomingLead: row,
        matchType: dupCheck.matchType,
        actor,
        defaultSource: "CSV Import",
      });
      if (duplicateDetails.length < 25) {
        duplicateDetails.push({
          id: updatedPrimary.id,
          name: row.name || updatedPrimary.name || "",
          mobile: row.mobile || updatedPrimary.mobile || "",
          owner: updatedPrimary.counsellor || "Unassigned",
          unit: updatedPrimary.center || "Unassigned",
        });
      }
      processedLeads.push(updatedPrimary);
      continue;
    }

    // 2. Primary Lead assignment
    totalPrimary++;
    let assignedCounsellor = null;
    let assignedCounsellorId = null;
    let assignmentTimelineEvent = null;

    if (isDistribute && rrEnabled && eligibleCounsellors.length > 0) {
      const counsellor = eligibleCounsellors[currentRotationIndex];
      assignedCounsellor = counsellor.name;
      assignedCounsellorId = counsellor.id;
      lastAssignedId = counsellor.id;

      // Increment rotation
      currentRotationIndex = (currentRotationIndex + 1) % eligibleCounsellors.length;

      totalAssigned++;
      const hasDuplicateName =
        eligibleCounsellors.filter((c) => c.name === assignedCounsellor).length > 1;
      const summaryKey = hasDuplicateName
        ? `${assignedCounsellor} (${counsellor.email || counsellor.unit_name || `ID #${counsellor.id}`})`
        : assignedCounsellor;
      assignmentsByCounsellor[summaryKey] = (assignmentsByCounsellor[summaryKey] || 0) + 1;

      assignmentTimelineEvent = {
        date: now,
        event: "Lead Assigned via Round Robin",
        detail: `Sequentially assigned to ${summaryKey} (${counsellor.unit_name || unit?.name || "Round Robin"}) during bulk upload by ${actor}`,
      };
    } else {
      totalUnassigned++;
      assignmentTimelineEvent = {
        date: now,
        event: "Lead Stored as Unassigned",
        detail: isDistribute && !rrEnabled
          ? `Unit "${unit?.name || "Target"}" has Round Robin disabled; lead saved as unassigned for manual distribution.`
          : isDistribute && eligibleCounsellors.length === 0
            ? `No active eligible counsellors found; lead saved as unassigned.`
            : `Uploaded as Unassigned in "${unit?.name || "System"}" by ${actor}.`,
      };
    }

    const pickedObj =
      assignedCounsellorId && eligibleCounsellors.length > 0
        ? eligibleCounsellors.find((c) => c.id === assignedCounsellorId)
        : null;
    const roundRobinUnit = targetUnits.length > 0 ? targetUnits[i % targetUnits.length] : null;
    const resolvedUnitName = pickedObj?.unit_name || roundRobinUnit?.name || unit?.name || row.center || null;
    const resolvedUnitId = pickedObj?.unit_id || roundRobinUnit?.id || unit?.id || null;

    const bulkSourceLabel = getSourceIntegrationLabel(row.source || "CSV Import");
    const timeline = [
      {
        date: now,
        event: "Lead Uploaded",
        detail: `Uploaded from ${bulkSourceLabel} via bulk import`,
        actor,
        source: bulkSourceLabel,
      },
      assignmentTimelineEvent,
    ];

    const leadRecord = {
      ...row,
      id: leadId,
      center: resolvedUnitName,
      unit_id: resolvedUnitId,
      counsellor: assignedCounsellor,
      counsellor_id: assignedCounsellorId,
      leadType: "Primary",
      duplicateOfId: null,
      duplicateCount: 0,
      punchDate,
      notes: row.notes || [],
      followUps: row.followUps || [],
      timeline,
    };

    await db.query(
      `INSERT INTO leads (
        id, name, email, mobile, college, course, center, counsellor,
        status, leadType, source, duplicateOfId, duplicateCount,
        punchDate, notes, followUps, timeline, unit_id, counsellor_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        leadRecord.id,
        leadRecord.name,
        leadRecord.email || null,
        leadRecord.mobile || null,
        leadRecord.college || null,
        leadRecord.course || null,
        leadRecord.center,
        leadRecord.counsellor,
        leadRecord.status || "New Lead",
        "Primary",
        leadRecord.source || "CSV Import",
        null,
        0,
        punchDate,
        JSON.stringify(leadRecord.notes || []),
        JSON.stringify(leadRecord.followUps || []),
        JSON.stringify(leadRecord.timeline || []),
        resolvedUnitId,
        assignedCounsellorId,
      ]
    );

    processedLeads.push(leadRecord);
  }

  // Update unit's last assigned counsellor if any assignments were made
  if (unit && lastAssignedId !== unit.last_assigned_counsellor_id) {
    await db.query(
      "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
      [lastAssignedId, unit.id]
    );
  }

  // Send one grouped email per receiving counsellor for newly assigned leads
  const assignedGroups = {};
  for (const l of processedLeads) {
    if (l.counsellor && l.duplicateCount === 0) {
      if (!assignedGroups[l.counsellor]) assignedGroups[l.counsellor] = [];
      assignedGroups[l.counsellor].push(l);
    }
  }
  if (Object.keys(assignedGroups).length > 0) {
    fireAndForgetBatchEmails(db, {
      groupedLeads: assignedGroups,
      eventType: "assigned_batch",
      actor,
      unitName: unit?.name || "",
    });
  }

  return {
    success: true,
    unit: unit ? { id: unit.id, name: unit.name, round_robin_enabled: rrEnabled } : null,
    mode,
    totalUploaded,
    totalPrimary,
    totalAssigned,
    totalUnassigned,
    totalDuplicates,
    duplicateDetails,
    assignmentsByCounsellor,
    leads: processedLeads,
  };
}

/**
 * Distributes unassigned leads belonging to a specific unit using Round Robin.
 * Prevents unintentional reassignment of existing assigned leads!
 *
 * @param {object} params
 * @param {object} params.db - Database pool
 * @param {number|string} params.unitIdentifier - Unit ID or Name
 * @param {Array<string>|null} [params.leadIds=null] - Specific lead IDs to distribute
 * @param {string} [params.actor="System"] - User initiating distribution
 * @returns {Promise<object>} Summary of the distribution
 */
export async function distributeUnassignedLeads({
  db = getDbPool(),
  unitIdentifier,
  leadIds = null,
  actor = "System",
  includeUnassignedUnit = false,
}) {
  const unit = await getUnitByIdOrName(db, unitIdentifier);
  if (!unit) {
    throw new Error(`Unit "${unitIdentifier}" not found.`);
  }

  // Check Round Robin configuration
  if (!Boolean(unit.round_robin_enabled)) {
    throw new Error(
      `Round Robin is disabled for unit "${unit.name}". Enable Round Robin in Unit management to distribute leads automatically.`
    );
  }

  const eligibleCounsellors = await getEligibleCounsellorsForUnit(db, unit.id);
  if (eligibleCounsellors.length === 0) {
    throw new Error(`No active counsellors available in unit "${unit.name}" for distribution.`);
  }

  // Strict query: select unassigned leads in this unit (and un-united leads when Admin distributes)
  const unitCondition = includeUnassignedUnit
    ? "(unit_id = ? OR center = ? OR (unit_id IS NULL AND (center IS NULL OR center = '')))"
    : "(unit_id = ? OR center = ?)";

  let query = `
    SELECT * FROM leads 
    WHERE (counsellor IS NULL OR counsellor = '' OR counsellor = 'Unassigned')
      AND (leadType IS NULL OR leadType != 'Duplicate')
      AND ${unitCondition}
  `;
  const params = [unit.id, unit.name];

  if (Array.isArray(leadIds) && leadIds.length > 0) {
    const ph = leadIds.map(() => "?").join(", ");
    query += ` AND id IN (${ph})`;
    params.push(...leadIds);
  }

  query += " ORDER BY punchDate ASC";

  const [unassignedLeads] = await db.query(query, params);

  if (unassignedLeads.length === 0) {
    return {
      success: true,
      unitName: unit.name,
      message: "No unassigned leads found for this unit.",
      totalProcessed: 0,
      totalAssigned: 0,
      assignmentsByCounsellor: {},
    };
  }

  // Determine starting rotation index
  let currentRotationIndex = 0;
  if (unit.last_assigned_counsellor_id) {
    const lastIdx = eligibleCounsellors.findIndex(
      (c) => c.id === unit.last_assigned_counsellor_id
    );
    if (lastIdx !== -1) {
      currentRotationIndex = (lastIdx + 1) % eligibleCounsellors.length;
    }
  }

  const assignmentsByCounsellor = {};
  const assignedLeadGroups = {};
  let lastAssignedId = unit.last_assigned_counsellor_id;
  const now = new Date().toISOString();

  for (const lead of unassignedLeads) {
    const counsellor = eligibleCounsellors[currentRotationIndex];
    lastAssignedId = counsellor.id;

    // Advance rotation
    currentRotationIndex = (currentRotationIndex + 1) % eligibleCounsellors.length;

    assignmentsByCounsellor[counsellor.name] = (assignmentsByCounsellor[counsellor.name] || 0) + 1;
    if (!assignedLeadGroups[counsellor.name]) assignedLeadGroups[counsellor.name] = [];
    assignedLeadGroups[counsellor.name].push({
      ...lead,
      counsellor: counsellor.name,
      counsellor_id: counsellor.id,
      unit_id: unit.id,
      center: lead.center || unit.name,
    });

    // Parse existing timeline
    let timeline = [];
    try {
      timeline = typeof lead.timeline === "string" ? JSON.parse(lead.timeline) : (lead.timeline || []);
    } catch {
      timeline = [];
    }

    timeline.unshift({
      date: now,
      event: "Unassigned Lead Distributed",
      detail: `Assigned to ${counsellor.name} via Unit Round Robin by ${actor}`,
    });

    await db.query(
      `UPDATE leads 
       SET counsellor = ?,
           counsellor_id = ?,
           unit_id = ?,
           center = COALESCE(center, ?),
           timeline = ?
       WHERE id = ?`,
      [
        counsellor.name,
        counsellor.id,
        unit.id,
        unit.name,
        JSON.stringify(timeline),
        lead.id,
      ]
    );
  }

  // Persist updated rotation tracker
  if (lastAssignedId !== unit.last_assigned_counsellor_id) {
    await db.query(
      "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
      [lastAssignedId, unit.id]
    );
  }

  if (Object.keys(assignedLeadGroups).length > 0) {
    fireAndForgetBatchEmails(db, {
      groupedLeads: assignedLeadGroups,
      eventType: "assigned_batch",
      actor,
      unitName: unit.name,
    });
  }

  return {
    success: true,
    unitName: unit.name,
    totalProcessed: unassignedLeads.length,
    totalAssigned: unassignedLeads.length,
    assignmentsByCounsellor,
    unit: { id: unit.id, name: unit.name },
  };
}

/**
 * Automatically distributes any pending unassigned leads across active round-robin units.
 */
export async function autoDistributePendingLeads(db = getDbPool()) {
  try {
    const [[countRow]] = await db.query(
      `SELECT COUNT(*) as cnt FROM leads
       WHERE (counsellor IS NULL OR counsellor = '' OR counsellor = 'Unassigned')
         AND (leadType IS NULL OR leadType != 'Duplicate')`
    );
    if (!countRow || Number(countRow.cnt) === 0) return;

    // 1. Distribute unassigned leads that already belong to an active Round Robin unit
    const [units] = await db.query(
      `SELECT id FROM units WHERE is_active = 1 AND round_robin_enabled = 1 ORDER BY id ASC`
    );
    for (const u of units) {
      const counsellors = await getEligibleCounsellorsForUnit(db, u.id);
      if (counsellors.length > 0) {
        await distributeUnassignedLeads({
          db,
          unitIdentifier: u.id,
          actor: "Auto Round Robin",
          includeUnassignedUnit: false,
        }).catch(() => {});
      }
    }

    // 2. Distribute pending unassigned leads with NO unit yet ONLY if their source
    //    is permitted on one or more active Round Robin units (rotating across all matching units)
    const [unUnitLeads] = await db.query(
      `SELECT * FROM leads
       WHERE (counsellor IS NULL OR counsellor = '' OR counsellor = 'Unassigned')
         AND (unit_id IS NULL AND (center IS NULL OR center = ''))
         AND (leadType IS NULL OR leadType != 'Duplicate')
         AND source IS NOT NULL AND source != ''
       ORDER BY punchDate ASC
       LIMIT 100`
    );

    const now = new Date().toISOString();
    const assignedGroups = {};

    for (const lead of unUnitLeads) {
      const targetUnit = await getPermittedUnitForSource(db, lead.source);
      if (!targetUnit || !Boolean(targetUnit.round_robin_enabled)) continue;

      const eligible = await getEligibleCounsellorsForUnit(db, targetUnit.id);
      if (eligible.length === 0) continue;

      let nextIdx = 0;
      if (targetUnit.last_assigned_counsellor_id) {
        const lastIdx = eligible.findIndex(
          (c) => c.id === targetUnit.last_assigned_counsellor_id
        );
        if (lastIdx !== -1) nextIdx = (lastIdx + 1) % eligible.length;
      }
      const picked = eligible[nextIdx];

      await db.query(
        "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
        [picked.id, targetUnit.id]
      );

      let timeline = [];
      try {
        timeline = typeof lead.timeline === "string"
          ? JSON.parse(lead.timeline)
          : Array.isArray(lead.timeline)
          ? lead.timeline
          : [];
      } catch {
        timeline = [];
      }
      timeline.unshift({
        date: now,
        event: "Unassigned Lead Distributed",
        detail: `Assigned to ${picked.name} (${targetUnit.name}) via Source Round Robin (${lead.source})`,
        actor: "Auto Round Robin",
      });

      await db.query(
        `UPDATE leads
         SET counsellor = ?, counsellor_id = ?, unit_id = ?, center = ?, timeline = ?
         WHERE id = ?`,
        [picked.name, picked.id, targetUnit.id, targetUnit.name, JSON.stringify(timeline), lead.id]
      );

      if (!assignedGroups[picked.name]) assignedGroups[picked.name] = [];
      assignedGroups[picked.name].push({
        ...lead,
        counsellor: picked.name,
        counsellor_id: picked.id,
        unit_id: targetUnit.id,
        center: targetUnit.name,
      });
    }

    if (Object.keys(assignedGroups).length > 0) {
      fireAndForgetBatchEmails(db, {
        groupedLeads: assignedGroups,
        eventType: "assigned_batch",
        actor: "Auto Round Robin",
      });
    }
  } catch (err) {
    console.warn("autoDistributePendingLeads notice:", err.message);
  }
}
