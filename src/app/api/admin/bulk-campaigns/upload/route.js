import path from "path";
import crypto from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Map([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5MB

async function requireAdmin(request) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  const session = parseSessionCookie(cookieVal);
  if (!session || session.role !== "Admin") {
    return null;
  }
  return session;
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can upload campaign images." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, error: "Please select an image file to upload." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_TYPES.get(String(file.type || "").toLowerCase());
    if (!ext) {
      return NextResponse.json(
        { success: false, error: "Only JPG, PNG, and WEBP images are supported." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: "Image must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    const filename = `campaign_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
    const uploadDir = path.join(process.cwd(), "public", "uploads", "campaigns");
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, filename), Buffer.from(bytes));

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const proto = request.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const relativeUrl = `/uploads/campaigns/${filename}`;
    const absoluteUrl = host ? `${proto}://${host}${relativeUrl}` : relativeUrl;

    return NextResponse.json({
      success: true,
      url: absoluteUrl,
      relativeUrl,
      filename,
    });
  } catch (error) {
    console.error("POST /api/admin/bulk-campaigns/upload error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
