import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function getSession(request) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

function parseIdList(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return arr.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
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
    const countOnly = searchParams.get("countOnly") === "1";

    // Get live user record & unit membership
    const [uRows] = await db.query(
      "SELECT id, role, unit_id, is_active FROM users WHERE id = ? LIMIT 1",
      [session.id]
    );
    const liveUser = uRows[0];
    if (!liveUser || !Number(liveUser.is_active)) {
      return NextResponse.json({ success: false, error: "Account inactive" }, { status: 403 });
    }

    const userId = Number(liveUser.id);
    const isAdmin = liveUser.role === "Admin";
    let userUnitIds = [];
    if (liveUser.unit_id) userUnitIds.push(Number(liveUser.unit_id));
    if (liveUser.role === "UnitHead") {
      const [headUnits] = await db.query(
        "SELECT id FROM units WHERE is_active = 1 AND head_user_id = ?",
        [userId]
      );
      for (const hu of headUnits) {
        if (!userUnitIds.includes(Number(hu.id))) userUnitIds.push(Number(hu.id));
      }
    }

    const [rows] = await db.query(
      `SELECT n.*,
              nr.read_at AS user_read_at,
              (SELECT COUNT(*) FROM notification_reads r WHERE r.notification_id = n.id) AS read_count
       FROM notifications n
       LEFT JOIN notification_reads nr
         ON nr.notification_id = n.id AND nr.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT 100`,
      [userId]
    );

    const visible = rows
      .map((n) => {
        const targetUnitIds = parseIdList(n.target_unit_ids);
        const targetUserIds = parseIdList(n.target_user_ids);
        return {
          ...n,
          target_unit_ids: targetUnitIds,
          target_user_ids: targetUserIds,
          is_read: Boolean(n.user_read_at),
          read_count: Number(n.read_count || 0),
        };
      })
      .filter((n) => {
        if (isAdmin) return true;
        if (n.target_type === "all") return true;
        if (n.target_type === "units") {
          return n.target_unit_ids.some((uid) => userUnitIds.includes(uid));
        }
        if (n.target_type === "users") {
          return n.target_user_ids.includes(userId);
        }
        return false;
      });

    const unreadCount = visible.filter((n) => !n.is_read).length;

    if (countOnly) {
      return NextResponse.json({ success: true, unreadCount });
    }

    let units = [];
    let users = [];
    if (isAdmin) {
      const [unitRows] = await db.query(
        "SELECT id, name FROM units WHERE is_active = 1 ORDER BY name ASC"
      );
      const [userRows] = await db.query(
        `SELECT u.id, u.name, u.role, u.unit_id, un.name AS unit_name
         FROM users u
         LEFT JOIN units un ON u.unit_id = un.id
         WHERE u.role IN ('Counsellor', 'UnitHead') AND u.is_active = 1
         ORDER BY FIELD(u.role, 'UnitHead', 'Counsellor'), u.name ASC`
      );
      units = unitRows;
      users = userRows;
    }

    return NextResponse.json({
      success: true,
      role: liveUser.role,
      canPush: isAdmin,
      unreadCount,
      notifications: visible,
      units,
      users,
    });
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    // Server-side Admin-only enforcement for pushing notifications
    const [uRows] = await db.query(
      "SELECT id, name, role, is_active FROM users WHERE id = ? LIMIT 1",
      [session.id]
    );
    const liveUser = uRows[0];
    if (!liveUser || !Number(liveUser.is_active) || liveUser.role !== "Admin") {
      return NextResponse.json(
        { success: false, error: "Only Admin can push notifications." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const title = String(body.title || "").trim();
    const message = String(body.message || "").trim();
    const priority = ["info", "warning", "urgent"].includes(String(body.priority || "info").toLowerCase())
      ? String(body.priority || "info").toLowerCase()
      : "info";
    const targetType = ["all", "units", "users"].includes(String(body.target_type || "all").toLowerCase())
      ? String(body.target_type || "all").toLowerCase()
      : "all";
    const targetUnitIds = targetType === "units" ? parseIdList(body.target_unit_ids) : [];
    const targetUserIds = targetType === "users" ? parseIdList(body.target_user_ids) : [];

    if (!title || !message) {
      return NextResponse.json(
        { success: false, error: "Title and message are required." },
        { status: 400 }
      );
    }
    if (targetType === "units" && targetUnitIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Please select at least one unit." },
        { status: 400 }
      );
    }
    if (targetType === "users" && targetUserIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Please select at least one counsellor or unit head." },
        { status: 400 }
      );
    }

    const [ins] = await db.query(
      `INSERT INTO notifications
         (title, message, priority, target_type, target_unit_ids, target_user_ids, created_by_id, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title,
        message,
        priority,
        targetType,
        targetUnitIds.length > 0 ? JSON.stringify(targetUnitIds) : null,
        targetUserIds.length > 0 ? JSON.stringify(targetUserIds) : null,
        liveUser.id,
        liveUser.name || "Admin",
      ]
    );

    return NextResponse.json({ success: true, id: ins.insertId });
  } catch (error) {
    console.error("POST /api/notifications error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const body = await request.json().catch(() => ({}));
    if (body.action === "mark_all_read") {
      const ids = parseIdList(body.notification_ids);
      for (const nid of ids) {
        await db.query(
          "INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)",
          [nid, session.id]
        );
      }
      return NextResponse.json({ success: true });
    }

    const notificationId = Number(body.notification_id);
    if (!notificationId) {
      return NextResponse.json({ success: false, error: "notification_id is required" }, { status: 400 });
    }
    await db.query(
      "INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)",
      [notificationId, session.id]
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const [uRows] = await db.query("SELECT role, is_active FROM users WHERE id = ? LIMIT 1", [session.id]);
    if (!uRows[0] || !Number(uRows[0].is_active) || uRows[0].role !== "Admin") {
      return NextResponse.json({ success: false, error: "Only Admin can delete notifications." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, error: "Valid notification id is required" }, { status: 400 });
    }
    await db.query("DELETE FROM notification_reads WHERE notification_id = ?", [id]);
    await db.query("DELETE FROM notifications WHERE id = ?", [id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/notifications error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
