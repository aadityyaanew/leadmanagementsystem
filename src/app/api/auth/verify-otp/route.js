import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, serializeSessionCookie } from "@/lib/auth";

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request) {
  try {
    await initDatabase().catch((err) => console.warn("Init DB warning during verify-otp:", err.message));
    const db = getDbPool();
    const body = await request.json();
    const tempToken = String(body?.tempToken || "").trim();
    const otp = String(body?.otp || "").replace(/\D/g, "").trim();

    if (!tempToken || otp.length !== 6) {
      return NextResponse.json(
        { success: false, error: "Please enter the valid 6-digit OTP code." },
        { status: 400 }
      );
    }

    const [rows] = await db.query(
      `SELECT o.*, u.name, u.email, u.employee_id, u.role, u.unit_id, u.avatar, u.phone, u.is_active,
              u.can_access_payout, un.name AS unit_name, un.is_active AS unit_is_active
       FROM login_otps o
       JOIN users u ON o.user_id = u.id
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE o.token = ?
       LIMIT 1`,
      [tempToken]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired login session. Please sign in again." },
        { status: 401 }
      );
    }

    const record = rows[0];

    if (record.used_at) {
      return NextResponse.json(
        { success: false, error: "This OTP has already been used. Please sign in again." },
        { status: 401 }
      );
    }

    if (!Number(record.is_active)) {
      return NextResponse.json(
        { success: false, error: "Your account is inactive. Login is blocked — please contact your Administrator." },
        { status: 403 }
      );
    }

    if (record.role !== "Admin" && record.unit_id && Number(record.unit_is_active) === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Your unit "${record.unit_name || "assigned unit"}" is currently inactive. Login is blocked — please contact your Administrator.`,
        },
        { status: 403 }
      );
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { success: false, error: "OTP has expired. Please click Resend OTP to get a new code." },
        { status: 401 }
      );
    }

    if (Number(record.attempts) >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { success: false, error: "Too many invalid attempts. Please sign in again to request a new OTP." },
        { status: 429 }
      );
    }

    const isMatch = await bcrypt.compare(otp, record.otp_hash);
    if (!isMatch) {
      const nextAttempts = Number(record.attempts) + 1;
      await db.query("UPDATE login_otps SET attempts = ? WHERE id = ?", [
        nextAttempts,
        record.id,
      ]);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      return NextResponse.json(
        {
          success: false,
          error:
            remaining > 0
              ? `Invalid OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Too many invalid attempts. Please sign in again to request a new OTP.",
        },
        { status: 401 }
      );
    }

    // Mark OTP used
    await db.query("UPDATE login_otps SET used_at = NOW() WHERE id = ?", [record.id]);

    let roleKey = "COUNSELLOR";
    switch (record.role) {
      case "Admin": roleKey = "ADMIN"; break;
      case "UnitHead": roleKey = "UNIT_HEAD"; break;
      case "Counsellor": roleKey = "COUNSELLOR"; break;
      default: roleKey = "COUNSELLOR";
    }

    const session = {
      id: record.user_id,
      name: record.name,
      email: record.email || null,
      employee_id: record.employee_id || null,
      role: record.role,
      roleKey,
      unit_id: record.unit_id || null,
      unit_name: record.unit_name || null,
      avatar: record.avatar || null,
      phone: record.phone || null,
      can_access_payout: Boolean(
        record.role === "Admin" ||
          (record.role === "UnitHead" && Number(record.can_access_payout))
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
    console.error("POST /api/auth/verify-otp error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
