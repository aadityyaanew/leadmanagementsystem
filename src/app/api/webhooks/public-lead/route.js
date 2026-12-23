import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { distributeSingleLead } from "@/lib/leadDistribution";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * POST /api/webhooks/public-lead
 * CORS-enabled public endpoint for static landing pages (e.g. onlinemanipaladmission.com)
 * so website forms can submit leads directly into the CMS without exposing secrets.
 */
export async function POST(request) {
  try {
    const rawText = await request.text();
    const body = rawText ? JSON.parse(rawText) : {};

    // Honeypot check to quietly ignore simple bot submissions
    if (body.website_url && String(body.website_url).trim() !== "") {
      return NextResponse.json({ success: true, ignored: true }, { headers: CORS_HEADERS });
    }

    const name = String(body.name || "").trim();
    const rawMobile = String(body.mobile || body.phone || "").trim();
    const digits = rawMobile.replace(/\D/g, "");
    const email = String(body.email || "").trim().toLowerCase();

    if (!name || digits.length < 10) {
      return NextResponse.json(
        { success: false, error: "Valid name and 10-digit mobile number are required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    await initDatabase();
    const db = getDbPool();

    const source = String(body.source || "Online Manipal Website").trim();
    const college = String(body.college || body.university || "Online Manipal").trim();
    const course = String(body.course || body.program || "").trim();
    const pageUrl = String(body.pageUrl || "").trim();
    const formName = String(body.formName || "").trim();

    const noteParts = [];
    if (source) noteParts.push(`Source: ${source}`);
    if (formName) noteParts.push(`Form: ${formName}`);
    if (pageUrl) noteParts.push(`Page: ${pageUrl}`);
    if (college) noteParts.push(`University: ${college}`);
    if (course) noteParts.push(`Course: ${course}`);

    const leadData = {
      name,
      mobile: rawMobile,
      email,
      college,
      course,
      source,
      pageUrl,
      status: "New Lead",
      punchDate: new Date().toISOString(),
      notes: noteParts.length
        ? [
            {
              date: new Date().toISOString(),
              author: source,
              text: noteParts.join(" | "),
            },
          ]
        : [],
    };

    const result = await distributeSingleLead({
      db,
      leadData,
      actor: `${source} Form`,
    });

    return NextResponse.json(
      {
        success: true,
        leadId: result.primaryLeadId || result.lead?.id || null,
        isDuplicate: Boolean(result.isDuplicate),
        assignedCounsellor: result.assignedCounsellor || result.lead?.counsellor || null,
      },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    console.error("POST /api/webhooks/public-lead error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to submit lead." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
