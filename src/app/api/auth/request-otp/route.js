import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { maskEmail, sendOtpEmail } from "@/lib/mailer";
import { sendWhatsAppOtp } from "@/lib/whatsapp";

const OTP_EXPIRY_MINUTES = 10;
const REQUEST_COOLDOWN_SECONDS = 30;

export async function POST(request) {
  try {
    await initDatabase().catch((err) =>
      console.warn("Init DB warning during request-otp:", err.message)
    );
    const db = getDbPool();
    const body = await request.json();
    const cleanIdentifier = String(body?.identifier || "").trim();
    const requestedChannel = String(body?.channel || "auto").trim().toLowerCase();
    const digitsOnly = cleanIdentifier.replace(/\D/g, "");
    const phoneLast10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : "";

    if (!cleanIdentifier) {
      return NextResponse.json(
        {
          success: false,
          error:
            requestedChannel === "whatsapp"
              ? "Please enter your registered WhatsApp phone number."
              : "Please enter your Email or Employee ID.",
        },
        { status: 400 }
      );
    }

    const [rows] = phoneLast10
      ? await db.query(
          `SELECT u.*, un.name AS unit_name, un.is_active AS unit_is_active
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE (LOWER(u.employee_id) = LOWER(?)
                  OR LOWER(u.email) = LOWER(?)
                  OR RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', ''), 10) = ?)
           LIMIT 1`,
          [cleanIdentifier, cleanIdentifier, phoneLast10]
        )
      : await db.query(
          `SELECT u.*, un.name AS unit_name, un.is_active AS unit_is_active
           FROM users u
           LEFT JOIN units un ON u.unit_id = un.id
           WHERE (LOWER(u.employee_id) = LOWER(?) OR LOWER(u.email) = LOWER(?))
           LIMIT 1`,
          [cleanIdentifier, cleanIdentifier]
        );

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "No account found for that Login ID, Email, or Phone number." },
        { status: 404 }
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

    const hasEmail = Boolean(user.email && String(user.email).includes("@"));
    const hasPhone = Boolean(user.phone && String(user.phone).replace(/\D/g, "").length >= 10);
    if (!hasEmail && !hasPhone) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No valid email or WhatsApp phone number is registered for this account. Please contact your Administrator.",
        },
        { status: 400 }
      );
    }

    // Ensure login_otps table exists even if initDatabase hit a transient warning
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

    // Basic cooldown to prevent email flooding
    const [recent] = await db.query(
      `SELECT created_at FROM login_otps
       WHERE user_id = ? AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [user.id]
    );
    if (recent.length > 0) {
      const elapsedSeconds = (Date.now() - new Date(recent[0].created_at).getTime()) / 1000;
      if (elapsedSeconds < REQUEST_COOLDOWN_SECONDS) {
        const wait = Math.ceil(REQUEST_COOLDOWN_SECONDS - elapsedSeconds);
        return NextResponse.json(
          { success: false, error: `Please wait ${wait}s before requesting another OTP.` },
          { status: 429 }
        );
      }
    }

    // Invalidate previous unused OTPs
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

    // Route OTP by requested channel: "whatsapp" | "email" | "auto"
    let channel = "email";
    let maskedDestination = hasEmail ? maskEmail(user.email) : "";
    let waError = null;

    if (requestedChannel === "whatsapp") {
      if (!hasPhone) {
        return NextResponse.json(
          { success: false, error: "No valid WhatsApp phone number is registered for this account." },
          { status: 400 }
        );
      }
      const waRes = await sendWhatsAppOtp({ db, toPhone: user.phone, otp });
      if (!waRes.ok) {
        return NextResponse.json(
          {
            success: false,
            error: waRes.errorMessage || "Could not send WhatsApp OTP. Ensure an approved AUTHENTICATION template is synced.",
          },
          { status: 400 }
        );
      }
      channel = "whatsapp";
      maskedDestination = waRes.maskedPhone;
    } else if (requestedChannel === "email") {
      if (!hasEmail) {
        return NextResponse.json(
          { success: false, error: "No valid email address is registered for this account." },
          { status: 400 }
        );
      }
      try {
        await sendOtpEmail({
          to: user.email,
          name: user.name,
          otp,
          expiresMinutes: OTP_EXPIRY_MINUTES,
        });
        channel = "email";
        maskedDestination = maskEmail(user.email);
      } catch (mailError) {
        console.error("Failed to send passwordless OTP email:", mailError);
        return NextResponse.json(
          {
            success: false,
            error: "Could not send OTP email. Please verify SMTP settings or try again shortly.",
          },
          { status: 500 }
        );
      }
    } else {
      // Auto: try WhatsApp first, fallback to Email
      if (hasPhone) {
        const waRes = await sendWhatsAppOtp({ db, toPhone: user.phone, otp });
        if (waRes.ok) {
          channel = "whatsapp";
          maskedDestination = waRes.maskedPhone;
        } else if (!waRes.skipped) {
          waError = waRes.errorMessage;
          console.warn("WhatsApp OTP failed, falling back to email:", waRes.errorMessage);
        }
      }

      if (channel !== "whatsapp") {
        if (!hasEmail) {
          return NextResponse.json(
            {
              success: false,
              error: waError || "Could not send WhatsApp OTP and no email address is registered.",
            },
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
          console.error("Failed to send passwordless OTP email:", mailError);
          return NextResponse.json(
            {
              success: false,
              error: "Could not send OTP via WhatsApp or Email. Please try again shortly.",
            },
            { status: 500 }
          );
        }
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
    console.error("POST /api/auth/request-otp error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
