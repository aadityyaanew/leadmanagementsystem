import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie, serializeSessionCookie } from "@/lib/auth";

async function getAuthenticatedUser(request) {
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

export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getAuthenticatedUser(request);

    if (!session || !session.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const [rows] = await db.query(
      `SELECT u.id, u.name, u.email, u.employee_id, u.role, u.phone, u.avatar, u.unit_id, un.name AS unit_name
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE u.id = ? AND u.is_active = 1`,
      [session.id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, user: rows[0] });
  } catch (error) {
    console.error("GET /api/auth/profile error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getAuthenticatedUser(request);

    if (!session || !session.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { name, email, password, phone } = body;

    // Fetch live role from DB to enforce that only Admin can edit profile identity fields
    const [roleRows] = await db.query(
      "SELECT role FROM users WHERE id = ? LIMIT 1",
      [session.id]
    );
    const liveRole = roleRows[0]?.role || session.role;
    const isAdmin = liveRole === "Admin";

    const updates = [];
    const values = [];

    if (isAdmin) {
      if (name !== undefined && String(name).trim()) {
        updates.push("name = ?");
        values.push(String(name).trim());
      }

      if (email !== undefined && String(email).trim()) {
        updates.push("email = ?");
        values.push(String(email).trim());
      }

      if (phone !== undefined) {
        updates.push("phone = ?");
        values.push(phone ? String(phone).trim() : null);
      }
    }

    if (password !== undefined && String(password).trim()) {
      const cleanPassword = String(password).trim();
      if (cleanPassword.length < 4) {
        return NextResponse.json(
          { success: false, error: "Password must be at least 4 characters long" },
          { status: 400 }
        );
      }
      updates.push("password = ?");
      values.push(cleanPassword);
    }

    if (updates.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: isAdmin
            ? "No fields provided to update"
            : "Only password changes are allowed for Counsellors and Unit Heads. Contact Admin to update your name, email, or phone.",
        },
        { status: 400 }
      );
    }

    values.push(session.id);
    await db.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, values);

    // Fetch refreshed user record
    const [refreshedRows] = await db.query(
      `SELECT u.id, u.name, u.email, u.employee_id, u.role, u.phone, u.avatar, u.unit_id, un.name AS unit_name
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE u.id = ?`,
      [session.id]
    );

    const updatedUser = refreshedRows[0] || session;
    let roleKey = session.roleKey;
    if (!roleKey) {
      switch (updatedUser.role) {
        case "Admin": roleKey = "ADMIN"; break;
        case "UnitHead": roleKey = "UNIT_HEAD"; break;
        case "Counsellor": roleKey = "COUNSELLOR"; break;
        default: roleKey = "COUNSELLOR";
      }
    }

    const newSession = {
      ...session,
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      unit_name: updatedUser.unit_name,
      roleKey,
    };

    const response = NextResponse.json({
      success: true,
      message: "Profile and password updated successfully",
      user: updatedUser,
      session: newSession,
    });

    // Update session cookie with latest name/email
    response.cookies.set(SESSION_COOKIE, serializeSessionCookie(newSession), {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        { success: false, error: "This email address is already in use by another account" },
        { status: 409 }
      );
    }
    console.error("PUT /api/auth/profile error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

