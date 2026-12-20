import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { distributeSingleLead } from "@/lib/leadDistribution";
import { getMetaSettings } from "@/lib/metaSettings";

export const dynamic = "force-dynamic";

const META_GRAPH_VERSION = "v21.0";

function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) {
    return { ok: false, error: "META_APP_SECRET is not configured" };
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return { ok: false, error: "Missing or invalid X-Hub-Signature-256 header" };
  }

  const expectedSig =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");

  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const actualBuf = Buffer.from(signatureHeader, "utf8");

  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false, error: "Invalid Meta webhook signature" };
  }

  return { ok: true };
}

function parseMetaFieldData(fieldData = []) {
  const map = {};
  for (const field of fieldData) {
    const key = String(field?.name || "").trim().toLowerCase();
    const val = Array.isArray(field?.values) ? field.values.join(", ").trim() : "";
    if (key && val) {
      map[key] = val;
    }
  }
  return map;
}

function buildMetaNotes(fields, metaInfo) {
  const parts = [];
  if (metaInfo.leadgenId) parts.push(`Meta Leadgen ID: ${metaInfo.leadgenId}`);
  if (metaInfo.formId) parts.push(`Form ID: ${metaInfo.formId}`);
  if (metaInfo.campaignName) parts.push(`Campaign: ${metaInfo.campaignName}`);
  if (metaInfo.adName) parts.push(`Ad: ${metaInfo.adName}`);
  if (fields.city || fields.state) {
    const loc = [fields.city, fields.state].filter(Boolean).join(", ");
    if (loc) parts.push(`Location: ${loc}`);
  }

  const standardKeys = new Set([
    "full_name",
    "first_name",
    "last_name",
    "name",
    "phone_number",
    "phone",
    "mobile",
    "email",
    "city",
    "state",
    "course",
    "preferred_course",
    "program",
  ]);
  for (const [k, v] of Object.entries(fields)) {
    if (!standardKeys.has(k) && v) {
      parts.push(`${k}: ${v}`);
    }
  }

  if (parts.length === 0) return [];
  return [
    {
      date: new Date().toISOString(),
      author: "meta ads",
      text: parts.join(" | "),
    },
  ];
}

/**
 * GET /api/webhooks/meta
 * Meta Webhook verification endpoint (hub.mode, hub.verify_token, hub.challenge).
 */
export async function GET(request) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  await initDatabase();
  const db = getDbPool();
  const settings = await getMetaSettings(db);

  if (mode === "subscribe" && settings.verifyToken && token === settings.verifyToken) {
    return new NextResponse(challenge || "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { success: false, error: "Webhook verification failed" },
    { status: 403 }
  );
}

/**
 * POST /api/webhooks/meta
 * Receives Meta Lead Ads leadgen events, fetches lead details via Graph API,
 * and distributes them into CMS via distributeSingleLead.
 */
export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const settings = await getMetaSettings(db);

    if (!settings.enabled) {
      return NextResponse.json({ success: true, disabled: true });
    }

    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256") || "";
    const sigCheck = verifyMetaSignature(rawBody, signature, settings.appSecret);

    if (!sigCheck.ok) {
      return NextResponse.json(
        { success: false, error: sigCheck.error },
        { status: 401 }
      );
    }

    const body = JSON.parse(rawBody || "{}");
    if (body.object !== "page") {
      return NextResponse.json({ success: true, ignored: true });
    }

    const pageAccessToken = settings.pageAccessToken;
    if (!pageAccessToken) {
      console.error("POST /api/webhooks/meta: META_PAGE_ACCESS_TOKEN is not configured");
      return NextResponse.json(
        { success: false, error: "META_PAGE_ACCESS_TOKEN is not configured" },
        { status: 500 }
      );
    }

    const results = [];

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== "leadgen") continue;
        const leadgenId = change.value?.leadgen_id;
        if (!leadgenId) continue;

        const graphUrl =
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(leadgenId)}` +
          `?fields=id,created_time,field_data,ad_id,ad_name,adset_name,campaign_name,form_id` +
          `&access_token=${encodeURIComponent(pageAccessToken)}`;

        const graphRes = await fetch(graphUrl, { signal: AbortSignal.timeout(8000) });
        const graphData = await graphRes.json().catch(() => ({}));

        if (!graphRes.ok || graphData.error) {
          console.error(
            `Meta Graph API error for leadgen_id ${leadgenId}:`,
            graphData.error || graphRes.status
          );
          results.push({ leadgenId, success: false, error: graphData.error?.message || "Graph API error" });
          continue;
        }

        const fields = parseMetaFieldData(graphData.field_data || []);
        const fullName =
          fields.full_name ||
          fields.name ||
          [fields.first_name, fields.last_name].filter(Boolean).join(" ").trim() ||
          "Meta Lead";
        const mobile = fields.phone_number || fields.mobile || fields.phone || "";
        const email = (fields.email || "").trim().toLowerCase();
        const course =
          fields.course ||
          fields.preferred_course ||
          fields.program ||
          graphData.campaign_name ||
          "";

        const leadData = {
          name: fullName,
          mobile,
          email,
          course,
          source: settings.sourceName || "meta ads",
          status: "New Lead",
          punchDate: graphData.created_time || new Date().toISOString(),
          notes: buildMetaNotes(fields, {
            leadgenId,
            formId: graphData.form_id || change.value?.form_id,
            campaignName: graphData.campaign_name,
            adName: graphData.ad_name,
          }),
        };

        const distResult = await distributeSingleLead({
          db,
          leadData,
          actor: "Meta Lead Ads Webhook",
        });

        results.push({
          leadgenId,
          success: true,
          leadId: distResult.primaryLeadId || distResult.lead?.id || null,
          isDuplicate: Boolean(distResult.isDuplicate),
          assignedCounsellor:
            distResult.assignedCounsellor || distResult.lead?.counsellor || null,
        });
      }
    }

    return NextResponse.json({ success: true, processed: results.length, results });
  } catch (error) {
    console.error("POST /api/webhooks/meta error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process Meta webhook" },
      { status: 500 }
    );
  }
}
