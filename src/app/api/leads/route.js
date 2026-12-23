import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase, reconcileRecordsWithAdmin } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import {
  distributeSingleLead,
  distributeBulkLeads,
  distributeUnassignedLeads,
  autoDistributePendingLeads,
} from "@/lib/leadDistribution";
import {
  fireAndForgetLeadEmail,
  fireAndForgetBatchEmails,
} from "@/lib/mailer";
import { triggerUncalledLeadRemindersBackground } from "@/lib/leadReminders";
import { triggerEmailReplySyncBackground } from "@/lib/imapReplySync";

export const dynamic = "force-dynamic";

/**
 * Extracts and parses user session from request cookie or custom header.
 */
async function getSessionFromRequest(request) {
  let sessionCookieValue = request.cookies.get(SESSION_COOKIE)?.value;
  if (!sessionCookieValue) {
    try {
      const cookieStore = await cookies();
      sessionCookieValue = cookieStore.get(SESSION_COOKIE)?.value;
    } catch {}
  }

  let session = parseSessionCookie(sessionCookieValue);
  if (!session) {
    const customHeader = request.headers.get("x-user-session");
    if (customHeader) {
      try {
        session = JSON.parse(decodeURIComponent(customHeader));
      } catch {}
    }
  }
  return session;
}

/**
 * Resolves unit IDs, unit names, and mapped counsellor names for a Unit Head.
 */
async function getUnitHeadScope(db, userId, sessionUnitId) {
  const [unitRows] = await db.query(
    "SELECT id, name FROM units WHERE head_user_id = ? OR id = ?",
    [userId, sessionUnitId || 0]
  );

  const unitIds = unitRows.map((u) => u.id);
  const unitNames = unitRows.map((u) => u.name);

  let counsellorNames = [];
  if (unitIds.length > 0) {
    const [counsellorRows] = await db.query(
      `SELECT name FROM users WHERE unit_id IN (${unitIds.map(() => "?").join(", ")}) AND role IN ('Counsellor', 'UnitHead')`,
      unitIds
    );
    counsellorNames = counsellorRows.map((c) => c.name);
  }
  if (userId) {
    const [selfRows] = await db.query("SELECT name FROM users WHERE id = ? LIMIT 1", [userId]);
    if (selfRows[0]?.name && !counsellorNames.includes(selfRows[0].name)) {
      counsellorNames.push(selfRows[0].name);
    }
  }

  return { unitIds, unitNames, counsellorNames };
}

/**
 * GET /api/leads
 * Returns leads strictly scoped by user role.
 * Counsellor: strictly their own leads.
 * UnitHead: leads assigned to their unit counsellors + unassigned leads in their unit.
 * Admin: all leads.
 */
export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    await reconcileRecordsWithAdmin(db);
    await autoDistributePendingLeads(db);
    triggerUncalledLeadRemindersBackground(db, { minutesThreshold: 15 });
    triggerEmailReplySyncBackground(db);
    const session = await getSessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { role, id: userId, unit_id: sessionUnitId, name: userName } = session;

    let whereClause = "";
    let params = [];

    if (role === "Admin") {
      whereClause = "";
    } else if (role === "UnitHead") {
      const { unitIds, unitNames, counsellorNames } = await getUnitHeadScope(db, userId, sessionUnitId);
      const orConditions = [];

      if (counsellorNames.length > 0) {
        const ph = counsellorNames.map(() => "?").join(", ");
        orConditions.push(`counsellor IN (${ph})`);
        params.push(...counsellorNames);
      }

      if (unitIds.length > 0) {
        const idPh = unitIds.map(() => "?").join(", ");
        const namePh = unitNames.map(() => "?").join(", ");
        orConditions.push(
          `(unit_id IN (${idPh}) OR center IN (${namePh}))`
        );
        params.push(...unitIds, ...unitNames);
      }

      if (orConditions.length > 0) {
        whereClause = `WHERE (${orConditions.join(" OR ")})`;
      } else {
        return NextResponse.json({ success: true, leads: [] });
      }
    } else if (role === "Counsellor") {
      // Counselor lead access: strictly their own bucket only (by ID or normalized name)
      whereClause = "WHERE (counsellor_id = ? OR LOWER(TRIM(counsellor)) = LOWER(TRIM(?)))";
      params = [userId || 0, userName || ""];
    } else {
      return NextResponse.json({ success: false, error: "Forbidden role" }, { status: 403 });
    }

    const [rows] = await db.query(
      `SELECT * FROM leads ${whereClause} ORDER BY punchDate DESC`,
      params
    );

    let maskContact = false;
    if (role === "Counsellor") {
      const [uRows] = await db.query(
        "SELECT mask_contact FROM users WHERE id = ? OR name = ? LIMIT 1",
        [userId || 0, userName || ""]
      );
      maskContact = Boolean(uRows[0]?.mask_contact);
    }

    const formatted = rows.map(formatLeadRow);
    return NextResponse.json({ success: true, leads: formatted, maskContact });
  } catch (error) {
    console.error("GET /api/leads error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/leads
 * Handles:
 * 1. Single lead creation (via distributeSingleLead with round robin check)
 * 2. Bulk upload & distribution (action: "bulkUpload")
 * 3. Unassigned leads distribution (action: "distributeUnassigned")
 * 4. Sample data reset (action: "reset" - Admin only)
 */
export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    await reconcileRecordsWithAdmin(db);
    await autoDistributePendingLeads(db);
    triggerUncalledLeadRemindersBackground(db, { minutesThreshold: 15 });
    triggerEmailReplySyncBackground(db);
    const session = await getSessionFromRequest(request);
    const body = await request.json();
    const actor = session?.name || "System";

    // 1. Reset sample data (Admin only)
    if (body.action === "reset") {
      if (session?.role !== "Admin") {
        return NextResponse.json({ success: false, error: "Only Admin can reset data" }, { status: 403 });
      }
      await db.query("DELETE FROM leads");
      return NextResponse.json({ success: true, message: "Leads cleared" });
    }

    // 2. Distribute unassigned leads later (Requirement 3)
    if (body.action === "distributeUnassigned") {
      if (!session || (session.role !== "Admin" && session.role !== "UnitHead")) {
        return NextResponse.json({ success: false, error: "Unauthorized to distribute leads" }, { status: 403 });
      }

      const { unitId, unitName, leadIds } = body;
      const targetUnitIdentifier = unitId || unitName || session.unit_id;

      // If Unit Head, verify target unit belongs to them
      if (session.role === "UnitHead") {
        const { unitIds } = await getUnitHeadScope(db, session.id, session.unit_id);
        const resolvedTarget = await db.query("SELECT id FROM units WHERE id = ? OR name = ?", [targetUnitIdentifier, targetUnitIdentifier]);
        const targetId = resolvedTarget[0]?.[0]?.id;
        if (!unitIds.includes(targetId)) {
          return NextResponse.json({ success: false, error: "Cannot distribute leads for another unit" }, { status: 403 });
        }
      }

      const summary = await distributeUnassignedLeads({
        db,
        unitIdentifier: targetUnitIdentifier,
        leadIds: Array.isArray(leadIds) ? leadIds : null,
        actor,
        includeUnassignedUnit: session.role === "Admin",
      });

      return NextResponse.json({ success: true, summary });
    }

    // 3. Bulk Upload & Distribution (Requirement 3 & 5)
    if (body.action === "bulkUpload") {
      if (!session || (session.role !== "Admin" && session.role !== "UnitHead")) {
        return NextResponse.json({ success: false, error: "Unauthorized to upload leads" }, { status: 403 });
      }

      const {
        leads,
        unitIdentifier,
        unitIdentifiers = [],
        mode = "distribute",
        counsellorIds = [],
        counsellorNames = [],
      } = body;
      if (!Array.isArray(leads) || leads.length === 0) {
        return NextResponse.json({ success: false, error: "Leads must be a non-empty array" }, { status: 400 });
      }

      const targetUnit = unitIdentifier || (session.role === "UnitHead" ? session.unit_id : null);
      const targetUnitsList =
        session.role === "Admin" && Array.isArray(unitIdentifiers) && unitIdentifiers.length > 0
          ? unitIdentifiers
          : targetUnit
          ? [targetUnit]
          : [];
      const hasSelectedCounsellors =
        session.role === "Admin" &&
        ((Array.isArray(counsellorIds) && counsellorIds.length > 0) ||
          (Array.isArray(counsellorNames) && counsellorNames.length > 0));
      if (targetUnitsList.length === 0 && !hasSelectedCounsellors) {
        return NextResponse.json({ success: false, error: "Unit or counsellors must be specified for upload" }, { status: 400 });
      }

      // If Unit Head, verify target unit belongs to them (default to their own unit if omitted/unmatched)
      let effectiveUnitsList = targetUnitsList;
      let effectiveTargetUnit = targetUnitsList[0] || targetUnit;
      let effectiveCounsellorIds = session.role === "Admin" ? counsellorIds : [];
      if (session.role === "UnitHead") {
        const { unitIds } = await getUnitHeadScope(db, session.id, session.unit_id);
        if (unitIds.length === 0) {
          return NextResponse.json({ success: false, error: "No unit is assigned to your Unit Head account" }, { status: 403 });
        }
        const [targetRows] = await db.query("SELECT id FROM units WHERE id = ? OR name = ?", [targetUnit, targetUnit]);
        const targetId = targetRows[0]?.id;
        if (!targetId || !unitIds.includes(targetId)) {
          effectiveTargetUnit = unitIds[0];
          effectiveUnitsList = [unitIds[0]];
        }
        // Allow Unit Head to distribute to selected team members strictly inside their own unit
        if (Array.isArray(counsellorIds) && counsellorIds.length > 0) {
          const cleanIds = counsellorIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
          if (cleanIds.length > 0) {
            const ph = cleanIds.map(() => "?").join(", ");
            const unitPh = unitIds.map(() => "?").join(", ");
            const [allowedRows] = await db.query(
              `SELECT id FROM users
               WHERE id IN (${ph}) AND is_active = 1
                 AND (unit_id IN (${unitPh}) OR id = ?)`,
              [...cleanIds, ...unitIds, session.id]
            );
            effectiveCounsellorIds = allowedRows.map((r) => r.id);
            if (effectiveCounsellorIds.length === 0) {
              return NextResponse.json(
                { success: false, error: "Selected team members do not belong to your unit" },
                { status: 403 }
              );
            }
          }
        }
      }

      const summary = await distributeBulkLeads({
        db,
        leads,
        unitIdentifier: effectiveTargetUnit,
        unitIdentifiers: effectiveUnitsList,
        mode,
        actor,
        counsellorIds: effectiveCounsellorIds,
        counsellorNames: session.role === "Admin" ? counsellorNames : [],
      });

      return NextResponse.json({ success: true, summary });
    }

    // 4. Single lead creation
    const lead = body.lead;
    if (!lead || !lead.name) {
      return NextResponse.json({ success: false, error: "Lead name is required" }, { status: 400 });
    }

    // Determine target unit & enforce role-based punch boundaries
    let targetUnit = lead.center || lead.unit_id;
    let manualCounsellor = lead.counsellor;

    // Requirement: Referral leads added from a lead's Referrals tab are always sourced
    // as "Referral". Super Admin can choose the target unit and assignee (Admin, Unit Head,
    // or Counsellor); Unit Heads and Counsellors automatically own their added referrals.
    if (lead.isReferral || lead.referred_by_lead_id || lead.referredByLeadId) {
      lead.source = "Referral";
      if (lead.referredByLeadId && !lead.referred_by_lead_id) {
        lead.referred_by_lead_id = lead.referredByLeadId;
      }
      if (lead.referredByName && !lead.referred_by_name) {
        lead.referred_by_name = lead.referredByName;
      }
      if (session?.role === "Admin") {
        manualCounsellor = lead.counsellor || session.name || null;
        targetUnit = lead.center || lead.unit_id || null;
      } else {
        if (session?.name) {
          manualCounsellor = session.name;
        }
        if (session?.unit_id || session?.unit_name) {
          targetUnit = session.unit_id || session.unit_name;
        } else if (lead.center || lead.unit_id) {
          targetUnit = lead.center || lead.unit_id;
        }
      }
    }

    // Requirement: Counselor can only punch the lead for him
    if (session?.role === "Counsellor") {
      manualCounsellor = session.name;
      if (session.unit_id || session.unit_name) {
        targetUnit = session.unit_id || session.unit_name;
      }
    }

    // Requirement: Super Admin can own a lead without a unit,
    // but selecting a Unit Head or Counsellor requires a unit.
    if (session?.role === "Admin" && lead.counsellor && !targetUnit) {
      const [assigneeRows] = await db.query(
        "SELECT role FROM users WHERE name = ? AND is_active = 1 LIMIT 1",
        [lead.counsellor]
      );
      const assigneeRole = assigneeRows[0]?.role;
      if (assigneeRole && assigneeRole !== "Admin") {
        return NextResponse.json(
          {
            success: false,
            error: "Please select a unit before assigning a Unit Head or Counsellor.",
          },
          { status: 400 }
        );
      }
    }

    // Requirement: Unit Head can punch lead in their own unit (for themselves or counsellors in their unit)
    if (session?.role === "UnitHead") {
      targetUnit = session.unit_id || session.unit_name;
      // If a counsellor is selected, ensure they are the Unit Head themselves or belong to their unit
      if (lead.counsellor && lead.counsellor !== session.name) {
        const { counsellorNames } = await getUnitHeadScope(db, session.id, session.unit_id);
        if (!counsellorNames.includes(lead.counsellor)) {
          return NextResponse.json({
            success: false,
            error: "You can only assign yourself or counsellors within your own unit."
          }, { status: 403 });
        }
      }
    }

    const result = await distributeSingleLead({
      db,
      leadData: lead,
      unitIdentifier: targetUnit,
      actor,
      manualCounsellor,
    });

    return NextResponse.json({
      success: true,
      lead: result.lead,
      isDuplicate: result.isDuplicate,
      primaryLeadId: result.primaryLeadId,
    });
  } catch (error) {
    console.error("POST /api/leads error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/leads
 * Handles lead updates, bulk status updates, bulk counsellor assignment, and call logging.
 * Enforces role permissions and eliminates duplicate technical call events.
 */
export async function PUT(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    await reconcileRecordsWithAdmin(db);
    await autoDistributePendingLeads(db);
    triggerUncalledLeadRemindersBackground(db, { minutesThreshold: 15 });
    triggerEmailReplySyncBackground(db);
    const session = await getSessionFromRequest(request);
    const body = await request.json();

    const userRole = session?.role;
    const userName = session?.name;
    const userId = session?.id;
    const actorLabel = userName
      ? userRole
        ? `${userName} (${userRole})`
        : userName
      : "System";

    // A. Bulk update status (Admin only)
    if (body.action === "bulkUpdateStatus") {
      if (userRole !== "Admin") {
        return NextResponse.json(
          { success: false, error: "Bulk lead status updates are only allowed for Admin." },
          { status: 403 }
        );
      }

      const { leadIds, status } = body;
      if (!Array.isArray(leadIds) || leadIds.length === 0) {
        return NextResponse.json({ success: false, error: "leadIds must be a non-empty array" }, { status: 400 });
      }

      // Permissions check
      if (userRole === "Counsellor") {
        // Counsellors can only update status for their own leads
        const [counsellorLeads] = await db.query(
          `SELECT id FROM leads WHERE id IN (?) AND counsellor = ?`,
          [leadIds, userName]
        );
        if (counsellorLeads.length !== leadIds.length) {
          return NextResponse.json({ success: false, error: "Cannot modify status of leads outside your bucket" }, { status: 403 });
        }
      } else if (userRole === "UnitHead") {
        const { unitIds, counsellorNames } = await getUnitHeadScope(db, userId, session.unit_id);
        const [allowedLeads] = await db.query(
          `SELECT id FROM leads 
           WHERE id IN (?) 
             AND (
               counsellor IN (${counsellorNames.length > 0 ? counsellorNames.map(() => "?").join(",") : "NULL"})
               OR unit_id IN (${unitIds.length > 0 ? unitIds.map(() => "?").join(",") : "NULL"})
             )`,
          [leadIds, ...counsellorNames, ...unitIds]
        );
        if (allowedLeads.length !== leadIds.length) {
          return NextResponse.json({ success: false, error: "Cannot modify status of leads outside your unit" }, { status: 403 });
        }
      }

      const [bulkStatusRows] = await db.query(
        `SELECT id, status, sub_stage, timeline, revenue_locked FROM leads WHERE id IN (?)`,
        [leadIds]
      );
      if (userRole !== "Admin") {
        const lockedLeads = bulkStatusRows.filter((r) => Number(r.revenue_locked) === 1);
        if (lockedLeads.length > 0) {
          return NextResponse.json(
            {
              success: false,
              error: `Cannot change status: ${lockedLeads.length} selected lead(s) are locked after admission & revenue approval. Only Admin can edit.`,
            },
            { status: 403 }
          );
        }
      }
      const cleanSubStage = String(body.subStage || "").trim();
      const cleanNote = String(body.note || "").trim();
      const nowIso = new Date().toISOString();
      for (const row of bulkStatusRows) {
        let timeline = [];
        try {
          timeline = typeof row.timeline === "string"
            ? JSON.parse(row.timeline)
            : Array.isArray(row.timeline)
            ? row.timeline
            : [];
        } catch {
          timeline = [];
        }
        const prevLabel = `${row.status || "None"}${row.sub_stage ? ` (${row.sub_stage})` : ""}`;
        const nextLabel = `${status}${cleanSubStage ? ` (${cleanSubStage})` : ""}`;
        timeline.unshift({
          date: nowIso,
          event: "Bulk Lead Stage Updated",
          detail: `Stage changed from '${prevLabel}' to '${nextLabel}' via bulk action${cleanNote ? ` — Note: ${cleanNote}` : ""}`,
          actor: actorLabel,
        });
        await db.query(
          `UPDATE leads SET status = ?, sub_stage = ?, timeline = ? WHERE id = ?`,
          [status, cleanSubStage || null, JSON.stringify(timeline), row.id]
        );
      }
      return NextResponse.json({ success: true });
    }

    // B. Bulk assign counsellor
    if (body.action === "bulkAssignCounsellor") {
      const { leadIds, counsellor, counsellorId: explicitCounsellorId, unitId: explicitUnitId, unitName: explicitUnitName } = body;
      if (!Array.isArray(leadIds) || leadIds.length === 0) {
        return NextResponse.json({ success: false, error: "leadIds must be a non-empty array" }, { status: 400 });
      }

      // Counsellors are NEVER allowed to assign or reassign leads!
      if (userRole === "Counsellor") {
        return NextResponse.json({ success: false, error: "Counselors are not permitted to reassign leads" }, { status: 403 });
      }

      // Unit Head can only assign counsellors mapped under their unit
      if (userRole === "UnitHead") {
        const { counsellorNames } = await getUnitHeadScope(db, userId, session.unit_id);
        if (!counsellorNames.includes(counsellor)) {
          return NextResponse.json({ success: false, error: "Can only assign counsellors mapped under your unit" }, { status: 403 });
        }
      }

      // Lookup exact user by ID when provided (never merge duplicate names)
      let counsellorId = explicitCounsellorId ? Number(explicitCounsellorId) : null;
      let unitId = explicitUnitId ? Number(explicitUnitId) : null;
      let unitName = explicitUnitName || null;

      if (counsellorId) {
        const [uRows] = await db.query(
          `SELECT u.id, u.unit_id, un.name AS unit_name
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE u.id = ? LIMIT 1`,
          [counsellorId]
        );
        if (uRows[0]) {
          unitId = unitId || uRows[0].unit_id || null;
          unitName = unitName || uRows[0].unit_name || null;
        }
      } else if (counsellor && counsellor !== "Unassigned") {
        const [uRows] = await db.query(
          `SELECT u.id, u.unit_id, un.name AS unit_name
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE LOWER(TRIM(u.name)) = LOWER(TRIM(?))
           ORDER BY (u.is_active = 1) DESC, u.id ASC
           LIMIT 1`,
          [counsellor]
        );
        counsellorId = uRows[0]?.id || null;
        unitId = unitId || uRows[0]?.unit_id || null;
        unitName = unitName || uRows[0]?.unit_name || null;
      }

      const [bulkAssignRows] = await db.query(
        `SELECT id, name, mobile, email, course, college, source, center, status, counsellor, timeline FROM leads WHERE id IN (?)`,
        [leadIds]
      );
      const nowIso = new Date().toISOString();
      const transferredLeads = [];
      for (const row of bulkAssignRows) {
        let timeline = [];
        try {
          timeline = typeof row.timeline === "string"
            ? JSON.parse(row.timeline)
            : Array.isArray(row.timeline)
            ? row.timeline
            : [];
        } catch {
          timeline = [];
        }
        timeline.unshift({
          date: nowIso,
          event: "Lead Transferred (Bulk)",
          detail: `Transferred from '${row.counsellor || "Unassigned"}' to '${counsellor}'${unitName ? ` (${unitName})` : ""} via bulk action`,
          actor: actorLabel,
        });
        await db.query(
          `UPDATE leads 
           SET counsellor = ?, 
               counsellor_id = ?, 
               unit_id = COALESCE(?, unit_id),
               center = COALESCE(?, center),
               timeline = ?
           WHERE id = ?`,
          [counsellor, counsellorId, unitId, unitName, JSON.stringify(timeline), row.id]
        );
        if (row.counsellor !== counsellor) {
          transferredLeads.push({
            ...row,
            counsellor,
            counsellor_id: counsellorId,
            unit_id: unitId,
            center: unitName || row.center,
          });
        }
      }

      if (transferredLeads.length > 0) {
        fireAndForgetBatchEmails(db, {
          groupedLeads: { [counsellor]: transferredLeads },
          eventType: "transferred_batch",
          actor: actorLabel,
        });
      }
      return NextResponse.json({ success: true });
    }

    // C. Single Lead Update
    const { id, updatedFields } = body;
    if (!id || !updatedFields) {
      return NextResponse.json({ success: false, error: "id and updatedFields are required" }, { status: 400 });
    }

    // Verify existing lead ownership
    const [existingRows] = await db.query(
      "SELECT id, name, mobile, email, course, college, source, status, counsellor, counsellor_id, center, unit_id, revenue_locked FROM leads WHERE id = ? LIMIT 1",
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }
    const existingLead = existingRows[0];

    // Counsellor restrictions
    if (userRole === "Counsellor") {
      // Must be assigned to this counsellor
      if (existingLead.counsellor !== userName) {
        return NextResponse.json({ success: false, error: "Access denied. Not assigned to your bucket." }, { status: 403 });
      }
      // Counsellor cannot reassign counsellor
      if (updatedFields.counsellor && updatedFields.counsellor !== userName) {
        return NextResponse.json({ success: false, error: "Counselors cannot reassign leads" }, { status: 403 });
      }
      // Counsellor cannot edit mobile, email, or lead acquisition source, or mask setting
      delete updatedFields.mobile;
      delete updatedFields.email;
      delete updatedFields.source;
      delete updatedFields.is_masked;
    }

    // Lock lead status after admission & revenue approval (Admin can edit anytime)
    if (
      userRole !== "Admin" &&
      updatedFields.status !== undefined &&
      updatedFields.status !== existingLead.status &&
      Number(existingLead.revenue_locked) === 1
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Lead status is locked after admission & revenue approval. Only Admin can edit.",
        },
        { status: 403 }
      );
    }

    // Unit Head restrictions
    if (userRole === "UnitHead") {
      const { unitIds, unitNames, counsellorNames } = await getUnitHeadScope(db, userId, session.unit_id);
      const isLeadInUnit =
        counsellorNames.includes(existingLead.counsellor) ||
        (existingLead.counsellor_id && Number(existingLead.counsellor_id) === Number(userId)) ||
        unitIds.includes(existingLead.unit_id) ||
        (existingLead.center && unitNames.includes(existingLead.center));
      if (!isLeadInUnit) {
        return NextResponse.json({ success: false, error: "Access denied to other unit leads" }, { status: 403 });
      }
      if (updatedFields.counsellor && !counsellorNames.includes(updatedFields.counsellor)) {
        return NextResponse.json({ success: false, error: "Cannot assign to counsellor outside your unit" }, { status: 403 });
      }
      // Only Super Admin can move a lead to a different unit
      delete updatedFields.center;
      delete updatedFields.unit_id;
    }

    // Keep counsellor_id and unit_id in sync whenever counsellor or center is updated,
    // so lead transfers are never overwritten by stale IDs.
    if (Object.prototype.hasOwnProperty.call(updatedFields, "counsellor")) {
      const nextCounsellor = String(updatedFields.counsellor || "").trim();
      if (!nextCounsellor || nextCounsellor === "Unassigned") {
        updatedFields.counsellor_id = null;
      } else {
        const preferredUnitId = updatedFields.unit_id ?? existingLead.unit_id ?? null;
        const [uRows] = await db.query(
          `SELECT u.id, u.name, u.unit_id, u.role, un.name AS unit_name
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE LOWER(TRIM(u.name)) = LOWER(TRIM(?))
           ORDER BY (u.unit_id = ?) DESC, (u.is_active = 1) DESC, u.id ASC
           LIMIT 1`,
          [nextCounsellor, preferredUnitId || 0]
        );
        if (uRows[0]) {
          updatedFields.counsellor = uRows[0].name;
          updatedFields.counsellor_id = uRows[0].id;
          if (
            !Object.prototype.hasOwnProperty.call(updatedFields, "unit_id") &&
            !Object.prototype.hasOwnProperty.call(updatedFields, "center") &&
            uRows[0].unit_id
          ) {
            updatedFields.unit_id = uRows[0].unit_id;
            if (uRows[0].unit_name) {
              updatedFields.center = uRows[0].unit_name;
            }
          }
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(updatedFields, "center")) {
      const nextCenter = String(updatedFields.center || "").trim();
      if (!nextCenter) {
        updatedFields.unit_id = null;
      } else {
        const [unRows] = await db.query(
          "SELECT id, name FROM units WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1",
          [nextCenter]
        );
        if (unRows[0]) {
          updatedFields.center = unRows[0].name;
          updatedFields.unit_id = unRows[0].id;
        }
      }
    }

    const updates = [];
    const values = [];

    const immutableFields = new Set(["id", "created_at", "updated_at"]);
    const dateTimeFields = new Set(["punchDate", "reminder_sent_at"]);
    const jsonFields = ["notes", "followUps", "timeline"];
    for (const [key, val] of Object.entries(updatedFields)) {
      if (immutableFields.has(key)) continue;
      if (jsonFields.includes(key)) {
        updates.push(`\`${key}\` = ?`);
        values.push(JSON.stringify(val));
      } else if (dateTimeFields.has(key)) {
        const parsed = val ? new Date(val) : null;
        if (val && (!parsed || Number.isNaN(parsed.getTime()))) continue;
        updates.push(`\`${key}\` = ?`);
        values.push(parsed);
      } else {
        updates.push(`\`${key}\` = ?`);
        values.push(val);
      }
    }

    if (updates.length > 0) {
      values.push(id);
      await db.query(
        `UPDATE leads SET ${updates.join(", ")} WHERE id = ?`,
        values
      );

      if (
        updatedFields.counsellor &&
        updatedFields.counsellor !== "Unassigned" &&
        updatedFields.counsellor !== existingLead.counsellor
      ) {
        fireAndForgetLeadEmail(db, {
          counsellorId: updatedFields.counsellor_id || null,
          counsellorName: updatedFields.counsellor,
          unitId: updatedFields.unit_id || existingLead.unit_id || null,
          eventType: "transferred",
          lead: {
            ...existingLead,
            ...updatedFields,
            id,
          },
          actor: actorLabel,
        });
      }
    }

    // D. Call Activity Logging (Requirement 6)
    if (body.followUpLog) {
      const { counsellor, mode, outcome, notes, disposition, duration = 0 } = body.followUpLog;
      const counsellorName = counsellor || existingLead.counsellor || userName || "Unassigned";
      const callType = mode || "Phone Call";
      const callDisposition = disposition || outcome || "Call logged";

      // 1. Technical Event Deduplication (Requirement 6):
      // Exclude rapid duplicate technical events (same lead, counsellor, disposition within 5 seconds)
      const [recentDup] = await db.query(
        `SELECT id FROM call_logs 
         WHERE lead_id = ? 
           AND counsellor_name = ? 
           AND call_type = ? 
           AND disposition = ? 
           AND created_at >= DATE_SUB(NOW(), INTERVAL 5 SECOND)
         LIMIT 1`,
        [id, counsellorName, callType, callDisposition]
      );

      if (recentDup.length === 0) {
        // 2. Resolve counsellor and unit linking (Requirement 6)
        let resolvedCounsellorId = null;
        let resolvedUnitId = existingLead.unit_id || null;
        let resolvedUnitName = existingLead.center || null;

        const [cUser] = await db.query(
          "SELECT id, unit_id FROM users WHERE name = ? LIMIT 1",
          [counsellorName]
        );
        if (cUser.length > 0) {
          resolvedCounsellorId = cUser[0].id;
          if (!resolvedUnitId && cUser[0].unit_id) {
            resolvedUnitId = cUser[0].unit_id;
          }
        }

        if (resolvedUnitId && !resolvedUnitName) {
          const [uName] = await db.query("SELECT name FROM units WHERE id = ? LIMIT 1", [resolvedUnitId]);
          if (uName.length > 0) resolvedUnitName = uName[0].name;
        }

        // Insert distinct, preserved call record (never overwriting)
        await db.query(
          `INSERT INTO call_logs (
            lead_id, lead_name, lead_phone, counsellor_name, counsellor_id,
            unit_id, unit_name, call_type, disposition, notes, duration
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            existingLead.name || null,
            existingLead.mobile || null,
            counsellorName,
            resolvedCounsellorId,
            resolvedUnitId,
            resolvedUnitName,
            callType,
            callDisposition,
            notes || outcome || "",
            Number(duration) || 0,
          ]
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PUT /api/leads error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/leads
 * Enforces role permissions: Counsellors cannot delete leads.
 */
export async function DELETE(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    await reconcileRecordsWithAdmin(db);
    await autoDistributePendingLeads(db);
    triggerUncalledLeadRemindersBackground(db, { minutesThreshold: 15 });
    triggerEmailReplySyncBackground(db);
    const session = await getSessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    if (session.role === "Counsellor") {
      return NextResponse.json({ success: false, error: "Counselors are not permitted to delete leads" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const bulkIds = searchParams.get("ids");
    const idsToDelete = bulkIds ? bulkIds.split(",").filter(Boolean) : (id ? [id] : []);

    if (idsToDelete.length === 0) {
      return NextResponse.json({ success: false, error: "id parameter required" }, { status: 400 });
    }

    if (session.role === "UnitHead") {
      const { unitIds, counsellorNames } = await getUnitHeadScope(db, session.id, session.unit_id);
      const [allowedLeads] = await db.query(
        `SELECT id FROM leads 
         WHERE id IN (?) 
           AND (
             counsellor IN (${counsellorNames.length > 0 ? counsellorNames.map(() => "?").join(",") : "NULL"})
             OR unit_id IN (${unitIds.length > 0 ? unitIds.map(() => "?").join(",") : "NULL"})
           )`,
        [idsToDelete, ...counsellorNames, ...unitIds]
      );
      if (allowedLeads.length !== idsToDelete.length) {
        return NextResponse.json({ success: false, error: "Cannot delete leads outside your unit" }, { status: 403 });
      }
    }

    await db.query("DELETE FROM leads WHERE id IN (?)", [idsToDelete]);
    return NextResponse.json({ success: true, count: idsToDelete.length });
  } catch (error) {
    console.error("DELETE /api/leads error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

function formatLeadRow(row) {
  const parseJson = (val) => {
    if (!val) return [];
    if (typeof val === "object") return val;
    try {
      return JSON.parse(val);
    } catch {
      return [];
    }
  };

  return {
    ...row,
    punchDate: row.punchDate ? new Date(row.punchDate).toISOString() : new Date().toISOString(),
    notes: parseJson(row.notes),
    followUps: parseJson(row.followUps),
    timeline: parseJson(row.timeline),
  };
}
