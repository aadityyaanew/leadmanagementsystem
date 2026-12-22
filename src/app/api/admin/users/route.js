import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { fireAndForgetBatchEmails } from "@/lib/mailer";

async function getSessionFromRequest(request) {
  let cookieVal = request.cookies.get(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  let session = parseSessionCookie(cookieVal);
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

async function getUnitHeadUnitIds(db, session) {
  const [rows] = await db.query(
    "SELECT id FROM units WHERE head_user_id = ? OR id = ?",
    [session.id || 0, session.unit_id || 0]
  );
  return rows.map((r) => r.id);
}

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();
    const [rows] = await db.query(
      `SELECT u.*, un.name AS unit_name 
       FROM users u 
       LEFT JOIN units un ON u.unit_id = un.id 
       WHERE u.role != 'Admin'
       ORDER BY u.created_at DESC`
    );
    return NextResponse.json({ success: true, users: rows });
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getSessionFromRequest(request);
    if (!session || (session.role !== "Admin" && session.role !== "UnitHead")) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const { name, email, employee_id, password, role, phone, unit_id, mask_contact, can_access_payout, performance_tracking, round_robin_eligible } = body;

    if (session.role === "UnitHead") {
      if (role !== "Counsellor") {
        return NextResponse.json(
          { success: false, error: "Only Super Admin can create Unit Head or Admin accounts." },
          { status: 403 }
        );
      }
      const allowedUnitIds = await getUnitHeadUnitIds(db, session);
      if (!unit_id || !allowedUnitIds.includes(Number(unit_id))) {
        return NextResponse.json(
          { success: false, error: "Unit Heads can only add counsellors inside their own unit." },
          { status: 403 }
        );
      }
    }

    if (!name || (!email && !employee_id) || !password || !role) {
      return NextResponse.json(
        { success: false, error: "Name, email/employee_id, password and role are required" },
        { status: 400 }
      );
    }

    if ((role === "Counsellor" || role === "UnitHead") && !unit_id) {
      return NextResponse.json(
        { success: false, error: `Unit assignment is required for ${role === "UnitHead" ? "Unit Head" : "Counsellor"}` },
        { status: 400 }
      );
    }

    // Generate avatar from initials
    const parts = name.trim().split(" ");
    const avatar = parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : name.slice(0, 2).toUpperCase();

    const [result] = await db.query(
      `INSERT INTO users (name, email, employee_id, password, role, phone, unit_id, avatar, mask_contact, can_access_payout, performance_tracking, round_robin_eligible) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name,
        email || null,
        employee_id || null,
        password,
        role,
        phone || null,
        unit_id || null,
        avatar,
        role === "Counsellor" && mask_contact ? 1 : 0,
        role === "UnitHead" && can_access_payout ? 1 : 0,
        session.role === "Admin" && (role === "Counsellor" || role === "UnitHead") && performance_tracking ? 1 : 0,
        session.role === "Admin" && round_robin_eligible !== undefined ? (round_robin_eligible ? 1 : 0) : 1,
      ]
    );

    return NextResponse.json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        { success: false, error: "A user with this email or employee ID already exists" },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/users error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getSessionFromRequest(request);
    if (!session || (session.role !== "Admin" && session.role !== "UnitHead")) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const { id, name, email, employee_id, password, role, phone, unit_id, is_active, mask_contact, can_access_payout, performance_tracking, round_robin_eligible } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
    }

    // Load existing user before update so we can enforce permissions & sync related records
    const [existingRows] = await db.query(
      "SELECT id, name, role, unit_id, is_active FROM users WHERE id = ? LIMIT 1",
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    const existingUser = existingRows[0];

    // Unit Head can only manage/deactivate Counsellors inside their own unit
    if (session.role === "UnitHead") {
      if (existingUser.role !== "Counsellor") {
        return NextResponse.json(
          { success: false, error: "Unit Heads can only manage counsellors in their unit." },
          { status: 403 }
        );
      }
      const allowedUnitIds = await getUnitHeadUnitIds(db, session);
      if (!allowedUnitIds.includes(existingUser.unit_id)) {
        return NextResponse.json(
          { success: false, error: "You can only manage counsellors within your own unit." },
          { status: 403 }
        );
      }
      if (unit_id !== undefined && unit_id && !allowedUnitIds.includes(Number(unit_id))) {
        return NextResponse.json(
          { success: false, error: "Unit Heads cannot move counsellors to another unit." },
          { status: 403 }
        );
      }
      if (role !== undefined && role !== "Counsellor") {
        return NextResponse.json(
          { success: false, error: "Unit Heads cannot change user roles." },
          { status: 403 }
        );
      }
    }

    if (unit_id !== undefined && !unit_id && (role === "Counsellor" || role === "UnitHead")) {
      return NextResponse.json(
        { success: false, error: `Unit assignment is required for ${role === "UnitHead" ? "Unit Head" : "Counsellor"}` },
        { status: 400 }
      );
    }

    const updates = [];
    const values = [];

    if (name !== undefined) {
      const parts = name.trim().split(" ");
      const avatar = parts.length >= 2
        ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
        : name.slice(0, 2).toUpperCase();
      updates.push("name = ?", "avatar = ?");
      values.push(name, avatar);
    }
    if (email !== undefined) { updates.push("email = ?"); values.push(email || null); }
    if (employee_id !== undefined) { updates.push("employee_id = ?"); values.push(employee_id || null); }
    if (password !== undefined && password !== "") { updates.push("password = ?"); values.push(password); }
    if (role !== undefined) { updates.push("role = ?"); values.push(role); }
    if (phone !== undefined) { updates.push("phone = ?"); values.push(phone); }
    if (unit_id !== undefined) { updates.push("unit_id = ?"); values.push(unit_id || null); }
    if (is_active !== undefined) { updates.push("is_active = ?"); values.push(is_active); }
    if (mask_contact !== undefined) { updates.push("mask_contact = ?"); values.push(mask_contact ? 1 : 0); }
    if (session.role === "Admin" && can_access_payout !== undefined) {
      updates.push("can_access_payout = ?");
      values.push(can_access_payout ? 1 : 0);
    }
    if (session.role === "Admin" && performance_tracking !== undefined) {
      updates.push("performance_tracking = ?");
      values.push(performance_tracking ? 1 : 0);
    }
    if (session.role === "Admin" && round_robin_eligible !== undefined) {
      updates.push("round_robin_eligible = ?");
      values.push(round_robin_eligible ? 1 : 0);
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    values.push(id);
    await db.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, values);

    const newName = name !== undefined ? String(name).trim() : existingUser.name;
    const oldName = String(existingUser.name || "").trim();
    const nameChanged = name !== undefined && oldName && newName && oldName !== newName;
    const unitChanged =
      unit_id !== undefined && String(unit_id || "") !== String(existingUser.unit_id || "");

    // Sync renamed user across leads & call_logs so records stay linked
    if (nameChanged) {
      await db.query(
        `UPDATE leads
         SET counsellor = ?, counsellor_id = ?
         WHERE counsellor_id = ? OR LOWER(TRIM(counsellor)) = LOWER(TRIM(?))`,
        [newName, id, id, oldName]
      );
      await db.query(
        `UPDATE call_logs
         SET counsellor_name = ?, counsellor_id = ?
         WHERE counsellor_id = ? OR LOWER(TRIM(counsellor_name)) = LOWER(TRIM(?))`,
        [newName, id, id, oldName]
      );
    }

    // Sync unit change onto leads assigned to this counsellor
    if (unitChanged && (role || existingUser.role) === "Counsellor") {
      let newUnitName = null;
      if (unit_id) {
        const [unitRows] = await db.query("SELECT name FROM units WHERE id = ? LIMIT 1", [unit_id]);
        newUnitName = unitRows[0]?.name || null;
      }
      await db.query(
        `UPDATE leads
         SET unit_id = ?, center = ?
         WHERE counsellor_id = ? OR LOWER(TRIM(counsellor)) = LOWER(TRIM(?))`,
        [unit_id || null, newUnitName, id, newName]
      );
    }

    // If user moved off UnitHead role or became inactive, clear unit head / round-robin pointers
    const nextRole = role !== undefined ? role : existingUser.role;
    const nextActive = is_active !== undefined ? Number(is_active) : Number(existingUser.is_active);
    if (nextRole !== "UnitHead" || nextActive === 0) {
      await db.query("UPDATE units SET head_user_id = NULL WHERE head_user_id = ?", [id]);
    }
    if (nextActive === 0 || unitChanged) {
      await db.query(
        "UPDATE units SET last_assigned_counsellor_id = NULL WHERE last_assigned_counsellor_id = ?",
        [id]
      );
    }
    if (nextActive === 0) {
      await db.query("DELETE FROM login_otps WHERE user_id = ?", [id]);
    }

    return NextResponse.json({
      success: true,
      synced: { nameChanged, unitChanged },
    });
  } catch (error) {
    console.error("PUT /api/admin/users error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getSessionFromRequest(request);

    // Only Super Admin can permanently delete users; Unit Heads can only deactivate
    if (!session || session.role !== "Admin") {
      return NextResponse.json(
        {
          success: false,
          error: "Only Super Admin can delete users. Unit Heads can deactivate counsellors instead.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const reassignTo = String(searchParams.get("reassignTo") || "unassigned").trim();

    if (!id) {
      return NextResponse.json({ success: false, error: "id parameter required" }, { status: 400 });
    }

    const [existingRows] = await db.query(
      "SELECT id, name, role, unit_id FROM users WHERE id = ? LIMIT 1",
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    const deletedUser = existingRows[0];

    // Resolve reassignment target when Admin selects Unit Owner, Super Admin, or Round Robin
    let targetOwner = null;
    let roundRobinPool = [];
    let roundRobinUnit = null;
    let roundRobinIndex = 0;

    if (reassignTo === "round_robin" && deletedUser.unit_id) {
      const [uRows] = await db.query(
        "SELECT id, name, last_assigned_counsellor_id FROM units WHERE id = ? LIMIT 1",
        [deletedUser.unit_id]
      );
      roundRobinUnit = uRows[0] || null;

      const [cRows] = await db.query(
        `SELECT u.id, u.name, u.unit_id, un.name AS unit_name
         FROM users u
         LEFT JOIN units un ON u.unit_id = un.id
         WHERE u.unit_id = ? AND u.role = 'Counsellor' AND u.is_active = 1 AND u.id != ?
         ORDER BY u.id ASC`,
        [deletedUser.unit_id, id]
      );
      roundRobinPool = cRows;

      if (roundRobinPool.length === 0) {
        const [hRows] = await db.query(
          `SELECT u.id, u.name, u.unit_id, un.name AS unit_name
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE (u.unit_id = ? OR u.id = (SELECT head_user_id FROM units WHERE id = ? LIMIT 1))
             AND u.role = 'UnitHead' AND u.is_active = 1 AND u.id != ?
           ORDER BY u.id ASC`,
          [deletedUser.unit_id, deletedUser.unit_id, id]
        );
        roundRobinPool = hRows;
      }

      if (roundRobinPool.length > 0 && roundRobinUnit?.last_assigned_counsellor_id) {
        const lastIdx = roundRobinPool.findIndex(
          (c) => c.id === roundRobinUnit.last_assigned_counsellor_id
        );
        if (lastIdx !== -1) {
          roundRobinIndex = (lastIdx + 1) % roundRobinPool.length;
        }
      }
    } else if (reassignTo === "unit_head" && deletedUser.unit_id) {
      const [headRows] = await db.query(
        `SELECT u.id, u.name, u.unit_id, un.name AS unit_name
         FROM units un
         JOIN users u ON un.head_user_id = u.id
         WHERE un.id = ? AND u.is_active = 1 AND u.id != ?
         LIMIT 1`,
        [deletedUser.unit_id, id]
      );
      targetOwner = headRows[0] || null;
      if (!targetOwner) {
        const [unitHeadRows] = await db.query(
          `SELECT u.id, u.name, u.unit_id, un.name AS unit_name
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE u.unit_id = ? AND u.role = 'UnitHead' AND u.is_active = 1 AND u.id != ?
           LIMIT 1`,
          [deletedUser.unit_id, id]
        );
        targetOwner = unitHeadRows[0] || null;
      }
    } else if (reassignTo === "admin") {
      const [adminRows] = await db.query(
        `SELECT id, name, unit_id, NULL AS unit_name
         FROM users
         WHERE (id = ? OR role = 'Admin') AND is_active = 1 AND id != ?
         ORDER BY (id = ?) DESC, id ASC
         LIMIT 1`,
        [session.id || 0, id, session.id || 0]
      );
      targetOwner = adminRows[0] || null;
    } else if (/^\d+$/.test(reassignTo)) {
      const [specificRows] = await db.query(
        `SELECT u.id, u.name, u.unit_id, un.name AS unit_name
         FROM users u
         LEFT JOIN units un ON u.unit_id = un.id
         WHERE u.id = ? AND u.is_active = 1 AND u.id != ?
         LIMIT 1`,
        [Number(reassignTo), id]
      );
      targetOwner = specificRows[0] || null;
    }

    // Reassign or unassign leads owned by the deleted user
    const [ownedLeads] = await db.query(
      `SELECT id, name, mobile, email, course, college, source, center, unit_id, status, timeline
       FROM leads
       WHERE counsellor_id = ? OR LOWER(TRIM(counsellor)) = LOWER(TRIM(?))`,
      [id, deletedUser.name || ""]
    );
    const nowIso = new Date().toISOString();
    const groupedTransferred = {};
    let lastRoundRobinUserId = roundRobinUnit?.last_assigned_counsellor_id || null;

    for (const lead of ownedLeads) {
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

      let assignedTarget = targetOwner;
      let isRoundRobinPick = false;
      if (!assignedTarget && reassignTo === "round_robin" && roundRobinPool.length > 0) {
        assignedTarget = roundRobinPool[roundRobinIndex];
        lastRoundRobinUserId = assignedTarget.id;
        roundRobinIndex = (roundRobinIndex + 1) % roundRobinPool.length;
        isRoundRobinPick = true;
      }

      if (assignedTarget) {
        timeline.unshift({
          date: nowIso,
          event: isRoundRobinPick
            ? "Lead Redistributed (Round Robin)"
            : "Lead Reassigned (User Deleted)",
          detail: isRoundRobinPick
            ? `Previous owner '${deletedUser.name}' was deleted by ${session.name || "Super Admin"}. Lead distributed via Round Robin to '${assignedTarget.name}'.`
            : `Previous owner '${deletedUser.name}' was deleted by ${session.name || "Super Admin"}. Lead reassigned to '${assignedTarget.name}'.`,
          actor: session.name || "Super Admin",
        });
        await db.query(
          `UPDATE leads
           SET counsellor = ?,
               counsellor_id = ?,
               unit_id = COALESCE(?, unit_id),
               center = COALESCE(?, center),
               timeline = ?
           WHERE id = ?`,
          [
            assignedTarget.name,
            assignedTarget.id,
            assignedTarget.unit_id || null,
            assignedTarget.unit_name || null,
            JSON.stringify(timeline),
            lead.id,
          ]
        );
        if (!groupedTransferred[assignedTarget.name]) {
          groupedTransferred[assignedTarget.name] = [];
        }
        groupedTransferred[assignedTarget.name].push({
          ...lead,
          counsellor: assignedTarget.name,
          counsellor_id: assignedTarget.id,
          unit_id: assignedTarget.unit_id || lead.unit_id,
          center: assignedTarget.unit_name || lead.center,
        });
      } else {
        timeline.unshift({
          date: nowIso,
          event: "Owner Removed (User Deleted)",
          detail: `Previous owner '${deletedUser.name}' was deleted by ${session.name || "Super Admin"}. Lead reset to Unassigned.`,
          actor: session.name || "Super Admin",
        });
        await db.query(
          `UPDATE leads
           SET counsellor = NULL, counsellor_id = NULL, timeline = ?
           WHERE id = ?`,
          [JSON.stringify(timeline), lead.id]
        );
      }
    }

    if (
      roundRobinUnit &&
      reassignTo === "round_robin" &&
      lastRoundRobinUserId !== roundRobinUnit.last_assigned_counsellor_id
    ) {
      await db.query(
        "UPDATE units SET last_assigned_counsellor_id = ? WHERE id = ?",
        [lastRoundRobinUserId, roundRobinUnit.id]
      );
    }

    // Preserve historical call_logs names while clearing broken user ID reference
    await db.query("UPDATE call_logs SET counsellor_id = NULL WHERE counsellor_id = ?", [id]);

    // Clear unit head & round-robin references
    await db.query("UPDATE units SET head_user_id = NULL WHERE head_user_id = ?", [id]);
    await db.query(
      "UPDATE units SET last_assigned_counsellor_id = NULL WHERE last_assigned_counsellor_id = ?",
      [id]
    );

    // Delete any pending OTPs for this user
    await db.query("DELETE FROM login_otps WHERE user_id = ?", [id]);

    // Finally delete the user record
    await db.query("DELETE FROM users WHERE id = ?", [id]);

    const transferredCount = Object.values(groupedTransferred).reduce(
      (sum, arr) => sum + arr.length,
      0
    );

    if (transferredCount > 0) {
      fireAndForgetBatchEmails(db, {
        groupedLeads: groupedTransferred,
        eventType: "transferred_batch",
        actor: session.name || "Super Admin",
        unitName: targetOwner?.unit_name || roundRobinUnit?.name || "",
      });
    }

    return NextResponse.json({
      success: true,
      leadsCount: ownedLeads.length,
      reassignedTo: targetOwner
        ? targetOwner.name
        : reassignTo === "round_robin" && transferredCount > 0
        ? `Round Robin (${roundRobinPool.length} user${roundRobinPool.length === 1 ? "" : "s"} in ${roundRobinUnit?.name || "unit"})`
        : null,
      unassignedLeadsCount: ownedLeads.length - transferredCount,
    });
  } catch (error) {
    console.error("DELETE /api/admin/users error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
