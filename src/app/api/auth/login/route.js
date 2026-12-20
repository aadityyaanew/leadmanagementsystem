import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, serializeSessionCookie } from "@/lib/auth";

export async function POST(request) {
  try {
    await initDatabase().catch((err) =>
      console.warn("Init DB warning during login:", err.message)
    );
    const db = getDbPool();
    const body = await request.json();
    const { identifier, password } = body;

    const cleanIdentifier = String(identifier || "").trim();
    const cleanPassword = String(password || "").trim();

    if (!cleanIdentifier || !cleanPassword) {
      return NextResponse.json(
        { success: false, error: "Identifier and password are required" },
        { status: 400 }
      );
    }

    const query = `
      SELECT u.*, un.name AS unit_name, un.is_active AS unit_is_active
      FROM users u
      LEFT JOIN units un ON u.unit_id = un.id
      WHERE (LOWER(u.employee_id) = LOWER(?) OR LOWER(u.email) = LOWER(?))
        AND u.password = ?
      LIMIT 1
    `;
    const [rows] = await db.query(query, [cleanIdentifier, cleanIdentifier, cleanPassword]);

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Invalid Login ID or password." },
        { status: 401 }
      );
    }

    const user = rows[0];

    if (!Number(user.is_active)) {
      return NextResponse.json(
        {
          success: false,
          error: "Your account is inactive. Login is blocked — please contact your Administrator.",
        },
        { status: 403 }
      );
    }

    if (user.role !== "Admin" && user.unit_id && Number(user.unit_is_active) === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Your unit "${user.unit_name || "assigned unit"}" is currently inactive. Login is blocked — please contact your Administrator.`,
        },
        { status: 403 }
      );
    }

    let roleKey = "COUNSELLOR";
    switch (user.role) {
      case "Admin": roleKey = "ADMIN"; break;
      case "UnitHead": roleKey = "UNIT_HEAD"; break;
      case "Counsellor": roleKey = "COUNSELLOR"; break;
      default: roleKey = "COUNSELLOR";
    }

    const session = {
      id: user.id,
      name: user.name,
      email: user.email || null,
      employee_id: user.employee_id || null,
      role: user.role,
      roleKey,
      unit_id: user.unit_id || null,
      unit_name: user.unit_name || null,
      avatar: user.avatar || null,
      phone: user.phone || null,
      can_access_payout: Boolean(
        user.role === "Admin" ||
          (user.role === "UnitHead" && Number(user.can_access_payout))
      ),
    };

    const response = NextResponse.json({ success: true, user: session, roleKey });
    response.cookies.set(SESSION_COOKIE, serializeSessionCookie(session), {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
