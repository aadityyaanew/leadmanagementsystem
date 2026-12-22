import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE } from "@/lib/auth";
import { maskEmail, sendOtpEmail } from "@/lib/mailer";
import { sendWhatsAppOtp } from "@/lib/whatsapp";

const OTP_EXPIRY_MINUTES = 10;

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

    // Password verified — now issue 2-step OTP (WhatsApp first if configured, else Email)
    const hasEmail = Boolean(user.email && String(user.email).includes("@"));
    const hasPhone = Boolean(user.phone && String(user.phone).replace(/\D/g, "").length >= 10);

    if (!hasEmail && !hasPhone) {
      return NextResponse.json(
        {
          success: false,
          error: "No valid email or WhatsApp phone number is registered for 2-step OTP verification.",
        },
        { status: 400 }
      );
    }

    await db.query(`
      CREATE TABLE IF NOT EXISTS login_otps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        token VARCHAR(128) NOT NULL UNIQUE,
        otp_hash VARCHAR(255) NOT NULL,
        attempts INT DEFAULT 0,
        expires_at DATETIME NOT NULL,
        used_at DATETIME DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_otp_token (token),
        INDEX idx_otp_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await db.query(
      "UPDATE login_otps SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL",
      [user.id]
    );

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = await bcrypt.hash(otp, 10);
    const tempToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await db.query(
      `INSERT INTO login_otps (user_id, token, otp_hash, attempts, expires_at)
       VALUES (?, ?, ?, 0, ?)`,
      [user.id, tempToken, otpHash, expiresAt]
    );

    let channel = "email";
    let maskedDestination = hasEmail ? maskEmail(user.email) : "";

    if (hasPhone) {
      const waRes = await sendWhatsAppOtp({ db, toPhone: user.phone, otp });
      if (waRes.ok) {
        channel = "whatsapp";
        maskedDestination = waRes.maskedPhone;
      }
    }

    if (channel !== "whatsapp") {
      if (!hasEmail) {
        return NextResponse.json(
          { success: false, error: "Could not send OTP via WhatsApp and no email address is registered." },
          { status: 500 }
        );
      }
      try {
        await sendOtpEmail({
          to: user.email,
          name: user.name,
          otp,
          expiresMinutes: OTP_EXPIRY_MINUTES,
        });
      } catch (mailError) {
        console.error("Failed to send login 2FA OTP email:", mailError);
        return NextResponse.json(
          { success: false, error: "Could not send OTP email. Please verify SMTP settings or try again." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      otpRequired: true,
      tempToken,
      channel,
      maskedEmail: maskedDestination,
      maskedPhone: channel === "whatsapp" ? maskedDestination : null,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
    });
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
