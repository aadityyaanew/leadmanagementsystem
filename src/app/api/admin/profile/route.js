import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie, serializeSessionCookie } from "@/lib/auth";

async function getAuthenticatedUser(request) {
  let sessionCookieValue = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!sessionCookieValue) {
    try {
      const cookieStore = await cookies();
      sessionCookieValue = cookieStore.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(sessionCookieValue);
}

export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getAuthenticatedUser(request);

    let rows;
    if (session?.id) {
      [rows] = await db.query(
        "SELECT id, name, email, employee_id, role, avatar, unit_id FROM users WHERE id = ?",
        [session.id]
      );
    } else {
      [rows] = await db.query(
        "SELECT id, name, email, employee_id, role, avatar, unit_id FROM users WHERE role = 'Admin' LIMIT 1"
      );
    }

    if (!rows || rows.length === 0) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, admin: rows[0], user: rows[0] });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getAuthenticatedUser(request);
    const body = await request.json();
    const targetId = session?.id || body.id;
    const { name, email, password } = body;

    if (!targetId || !name || !email) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const updates = ["name = ?", "email = ?"];
    const values = [name, email];

    if (password && String(password).trim()) {
      updates.push("password = ?");
      values.push(String(password).trim());
    }
    
    values.push(targetId);

    await db.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, values);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
