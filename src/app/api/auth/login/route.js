import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, serializeSessionCookie } from "@/lib/auth";

export async function POST(request) {
  try {
    // Non-blocking database initialization to prevent remote ECONNRESET
    await initDatabase().catch((err) => console.warn("Init DB warning during login:", err.message));
    const db = getDbPool();
    const body = await request.json();
    const { identifier, password, isAdmin } = body;

    const cleanIdentifier = String(identifier || "").trim();
    const cleanPassword = String(password || "").trim();

    if (!cleanIdentifier || !cleanPassword) {
      return NextResponse.json(
        { success: false, error: "Identifier and password are required" },
        { status: 400 }
      );
    }

    // Flexible identifier lookup (supports email OR employee_id, case-insensitive)
    // Also joins units to fetch unit_name for Unit Heads and Counsellors
    const query = `
      SELECT u.*, un.name AS unit_name 
      FROM users u
      LEFT JOIN units un ON u.unit_id = un.id
      WHERE (LOWER(u.employee_id) = LOWER(?) OR LOWER(u.email) = LOWER(?)) 
        AND u.password = ? 
        AND u.is_active = 1
    `;
    const params = [cleanIdentifier, cleanIdentifier, cleanPassword];

    const [rows] = await db.query(query, params);

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Invalid Login ID or password." },
        { status: 401 }
      );
    }

    const user = rows[0];

    // Map DB role to USER_ROLES key (legacy compat for useLeads hook)
    let roleKey = "";
    switch (user.role) {
      case "Admin": roleKey = "ADMIN"; break;
      case "UnitHead": roleKey = "UNIT_HEAD"; break;
      case "Counsellor": roleKey = "COUNSELLOR"; break;
      default: roleKey = "COUNSELLOR";
    }

    // Build safe session object (no password)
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
    };

    const response = NextResponse.json({ success: true, user: session, roleKey });

    // Set a server-readable cookie for middleware + server components
    response.cookies.set(SESSION_COOKIE, serializeSessionCookie(session), {
      httpOnly: false, // Intentionally readable from JS so client can sync state
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE() {
  // Logout: clear the session cookie
  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
