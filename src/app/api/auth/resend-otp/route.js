import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { maskEmail, sendOtpEmail } from "@/lib/mailer";

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 30;

export async function POST(request) {
  try {
    await initDatabase().catch((err) => console.warn("Init DB warning during resend-otp:", err.message));
    const db = getDbPool();
    const body = await request.json();
    const tempToken = String(body?.tempToken || "").trim();

    if (!tempToken) {
      return NextResponse.json(
        { success: false, error: "Invalid login session. Please sign in again." },
        { status: 400 }
      );
    }

    const [rows] = await db.query(
      `SELECT o.*, u.name, u.email, u.role, u.unit_id, u.is_active,
              un.name AS unit_name, un.is_active AS unit_is_active
       FROM login_otps o
       JOIN users u ON o.user_id = u.id
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE o.token = ?
       LIMIT 1`,
      [tempToken]
    );

    if (rows.length === 0 || rows[0].used_at) {
      return NextResponse.json(
        { success: false, error: "Login session expired. Please sign in again." },
        { status: 401 }
      );
    }

    const record = rows[0];
    if (!Number(record.is_active) || !record.email) {
      return NextResponse.json(
        { success: false, error: "Your account is inactive or missing an email address." },
        { status: 403 }
      );
    }

    if (record.role !== "Admin" && record.unit_id && Number(record.unit_is_active) === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Your unit "${record.unit_name || "assigned unit"}" is currently inactive. Login is blocked.`,
        },
        { status: 403 }
      );
    }

    const elapsedSeconds = (Date.now() - new Date(record.created_at).getTime()) / 1000;
    if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
      const wait = Math.ceil(RESEND_COOLDOWN_SECONDS - elapsedSeconds);
      return NextResponse.json(
        { success: false, error: `Please wait ${wait}s before requesting another OTP.` },
        { status: 429 }
      );
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await db.query(
      `UPDATE login_otps
       SET otp_hash = ?, attempts = 0, expires_at = ?, created_at = NOW()
       WHERE id = ?`,
      [otpHash, expiresAt, record.id]
    );

    await sendOtpEmail({
      to: record.email,
      name: record.name,
      otp,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });

    return NextResponse.json({
      success: true,
      maskedEmail: maskEmail(record.email),
      expiresInMinutes: OTP_EXPIRY_MINUTES,
    });
  } catch (error) {
    console.error("POST /api/auth/resend-otp error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to resend OTP email. Please try again." },
      { status: 500 }
    );
  }
}
