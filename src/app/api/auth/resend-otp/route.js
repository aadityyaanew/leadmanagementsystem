import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { maskEmail, sendOtpEmail } from "@/lib/mailer";
import { sendWhatsAppOtp } from "@/lib/whatsapp";

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 30;

export async function POST(request) {
  try {
    await initDatabase().catch((err) => console.warn("Init DB warning during resend-otp:", err.message));
    const db = getDbPool();
    const body = await request.json();
    const tempToken = String(body?.tempToken || "").trim();
    const requestedChannel = String(body?.channel || "auto").trim().toLowerCase();

    if (!tempToken) {
      return NextResponse.json(
        { success: false, error: "Invalid login session. Please sign in again." },
        { status: 400 }
      );
    }

    const [rows] = await db.query(
      `SELECT o.*, u.name, u.email, u.phone, u.role, u.unit_id, u.is_active,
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
    const hasEmail = Boolean(record.email && String(record.email).includes("@"));
    const hasPhone = Boolean(record.phone && String(record.phone).replace(/\D/g, "").length >= 10);
    if (!Number(record.is_active) || (!hasEmail && !hasPhone)) {
      return NextResponse.json(
        { success: false, error: "Your account is inactive or missing an email/phone number." },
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

    let channel = "email";
    let maskedDestination = hasEmail ? maskEmail(record.email) : "";

    if (requestedChannel === "whatsapp") {
      if (!hasPhone) {
        return NextResponse.json(
          { success: false, error: "No valid WhatsApp phone number is registered for this account." },
          { status: 400 }
        );
      }
      const waRes = await sendWhatsAppOtp({ db, toPhone: record.phone, otp });
      if (!waRes.ok) {
        return NextResponse.json(
          { success: false, error: waRes.errorMessage || "Failed to resend WhatsApp OTP." },
          { status: 500 }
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
      await sendOtpEmail({
        to: record.email,
        name: record.name,
        otp,
        expiresMinutes: OTP_EXPIRY_MINUTES,
      });
      channel = "email";
      maskedDestination = maskEmail(record.email);
    } else {
      if (hasPhone) {
        const waRes = await sendWhatsAppOtp({ db, toPhone: record.phone, otp });
        if (waRes.ok) {
          channel = "whatsapp";
          maskedDestination = waRes.maskedPhone;
        }
      }

      if (channel !== "whatsapp") {
        if (!hasEmail) {
          return NextResponse.json(
            { success: false, error: "Failed to resend WhatsApp OTP and no email address is registered." },
            { status: 500 }
          );
        }
        await sendOtpEmail({
          to: record.email,
          name: record.name,
          otp,
          expiresMinutes: OTP_EXPIRY_MINUTES,
        });
      }
    }

    return NextResponse.json({
      success: true,
      channel,
      maskedEmail: maskedDestination,
      maskedPhone: channel === "whatsapp" ? maskedDestination : null,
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
