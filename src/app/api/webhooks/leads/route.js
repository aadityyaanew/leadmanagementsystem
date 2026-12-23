import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { distributeSingleLead } from "@/lib/leadDistribution";

export const dynamic = "force-dynamic";

const COMPAREDEGREE_SOURCE = "comparedegree portel";

function verifyWebhookSecret(request) {
  const expected = process.env.CMS_WEBHOOK_SECRET;
  if (!expected) {
    return { ok: false, status: 500, error: "CMS_WEBHOOK_SECRET is not configured on CMS server" };
  }

  const headerSecret =
    request.headers.get("x-webhook-secret") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";

  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(headerSecret);

  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false, status: 401, error: "Unauthorized webhook request" };
  }

  return { ok: true };
}

function buildInitialNotes(body) {
  const details = [];
  if (body.originalSource) details.push(`Form Source: ${body.originalSource}`);
  if (body.city || body.state) {
    const loc = [body.city, body.state].filter((v) => v && v !== "Not specified").join(", ");
    if (loc) details.push(`Location: ${loc}`);
  }
  if (body.education) details.push(`Education: ${body.education}`);
  if (body.stream) details.push(`Stream: ${body.stream}`);
  if (body.percentage) details.push(`Percentage: ${body.percentage}`);
  if (body.workingStatus) details.push(`Working Status: ${body.workingStatus}`);
  if (body.budget) details.push(`Budget: ${body.budget}`);
  if (body.externalId) details.push(`CompareDegree ID: ${body.externalId}`);

  if (details.length === 0) return [];

  return [
    {
      date: new Date().toISOString(),
      author: "CompareDegree Portal",
      text: details.join(" | "),
    },
  ];
}

/**
 * POST /api/webhooks/leads
 * Authenticated server-to-server endpoint for ingesting leads from CompareDegree.
 */
export async function POST(request) {
  try {
    const auth = verifyWebhookSecret(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const name = String(body.name || "").trim();
    const mobile = String(body.mobile || body.phone || "").trim();

    if (!name || !mobile) {
      return NextResponse.json(
        { success: false, error: "Lead name and mobile/phone are required" },
        { status: 400 }
      );
    }

    await initDatabase();
    const db = getDbPool();

    const resolvedSource = body.source ? String(body.source).trim() : COMPAREDEGREE_SOURCE;
    const isMeta = resolvedSource.toLowerCase().includes("meta");

    const leadData = {
      name,
      mobile,
      email: String(body.email || "").trim().toLowerCase(),
      course: String(body.course || body.preferredCourse || "").trim(),
      college: String(body.college || body.university || "").trim() || null,
      center: body.center ? String(body.center).trim() : null,
      source: resolvedSource,
      pageUrl:
        String(body.pageUrl || body.websiteUrl || body.url || "").trim() ||
        (resolvedSource.toLowerCase().includes("comparedegree")
          ? "https://comparedegree.com"
          : ""),
      status: "New Lead",
      punchDate: body.createdAt || body.submittedAt || new Date().toISOString(),
      notes: buildInitialNotes(body),
    };

    const result = await distributeSingleLead({
      db,
      leadData,
      unitIdentifier: body.unit_id || body.center || null,
      actor: isMeta ? "Meta Integration Webhook" : "CompareDegree Webhook",
    });

    return NextResponse.json({
      success: true,
      leadId: result.primaryLeadId || result.lead?.id || null,
      isDuplicate: Boolean(result.isDuplicate),
      assignedCounsellor: result.assignedCounsellor || result.lead?.counsellor || null,
    });
  } catch (error) {
    console.error("POST /api/webhooks/leads error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to ingest lead" },
      { status: 500 }
    );
  }
}
