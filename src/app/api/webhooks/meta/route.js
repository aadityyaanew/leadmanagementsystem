import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { distributeSingleLead } from "@/lib/leadDistribution";
import {
  listMetaWebhooks,
  verifyMetaSignatureWithSecret,
} from "@/lib/metaSettings";

export const dynamic = "force-dynamic";

const META_GRAPH_VERSION = "v21.0";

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

function extractMetaCourse(fields = {}) {
  const exactKeys = [
    "course",
    "preferred_course",
    "course_interested_in",
    "course_intrested_in",
    "course_interested",
    "interested_course",
    "selected_course",
    "select_course",
    "which_course",
    "online_degree",
    "preferred_degree",
    "degree",
    "program",
    "preferred_program",
    "interested_in",
  ];
  for (const key of exactKeys) {
    if (fields[key]) return fields[key];
  }

  // Fuzzy match Meta form question labels (e.g. "which_online_degree...", "course_interested_in?")
  const entries = Object.entries(fields);
  const fuzzyPatterns = [
    (k) => k.includes("online") && k.includes("degree"),
    (k) => k.includes("course") && (k.includes("interest") || k.includes("intrest")),
    (k) => k.includes("course") && !k.includes("fee") && !k.includes("duration") && !k.includes("mode"),
    (k) => k.includes("degree") || k.includes("program"),
  ];

  for (const matcher of fuzzyPatterns) {
    for (const [k, v] of entries) {
      if (v && matcher(k.toLowerCase())) return v;
    }
  }

  return "";
}

function buildMetaNotes(fields, metaInfo, accountName) {
  const parts = [];
  if (accountName) parts.push(`Meta Account: ${accountName}`);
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
 * Meta Webhook verification endpoint (supports optional ?id=<webhookId> or matches any configured account).
 */
export async function GET(request) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  const accountId = searchParams.get("id");

  await initDatabase();
  const db = getDbPool();
  const webhooks = await listMetaWebhooks(db);

  const matched = accountId
    ? webhooks.find((w) => String(w.id) === String(accountId) && w.verify_token === token)
    : webhooks.find((w) => w.verify_token === token);

  if (mode === "subscribe" && matched) {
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
 * Receives Meta Lead Ads leadgen events for any configured Meta webhook account.
 */
export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const webhooks = await listMetaWebhooks(db);
    const enabledHooks = webhooks.filter((w) => Boolean(w.is_enabled));

    if (enabledHooks.length === 0) {
      return NextResponse.json({ success: true, disabled: true });
    }

    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256") || "";
    const accountId = request.nextUrl.searchParams.get("id");

    let matchedAccount = null;
    if (accountId) {
      const target = enabledHooks.find((w) => String(w.id) === String(accountId));
      if (target && verifyMetaSignatureWithSecret(rawBody, signature, target.app_secret)) {
        matchedAccount = target;
      }
    } else {
      const bodyPreview = JSON.parse(rawBody || "{}");
      const entryPageId = String(bodyPreview?.entry?.[0]?.id || "");
      const ordered = entryPageId
        ? [
            ...enabledHooks.filter((w) => String(w.page_id || "") === entryPageId),
            ...enabledHooks.filter((w) => String(w.page_id || "") !== entryPageId),
          ]
        : enabledHooks;

      matchedAccount = ordered.find((w) =>
        verifyMetaSignatureWithSecret(rawBody, signature, w.app_secret)
      );
    }

    if (!matchedAccount) {
      return NextResponse.json(
        { success: false, error: "Invalid Meta webhook signature or disabled account" },
        { status: 401 }
      );
    }

    const body = JSON.parse(rawBody || "{}");
    if (body.object !== "page") {
      return NextResponse.json({ success: true, ignored: true });
    }

    const pageAccessToken = matchedAccount.page_access_token;
    if (!pageAccessToken) {
      console.error(`POST /api/webhooks/meta: missing page_access_token for account ${matchedAccount.id}`);
      return NextResponse.json(
        { success: false, error: "Page Access Token is not configured for this Meta account" },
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
        const course = extractMetaCourse(fields);

        const leadData = {
          name: fullName,
          mobile,
          email,
          course,
          source: matchedAccount.source_name || "meta ads",
          status: "New Lead",
          punchDate: graphData.created_time || new Date().toISOString(),
          notes: buildMetaNotes(
            fields,
            {
              leadgenId,
              formId: graphData.form_id || change.value?.form_id,
              campaignName: graphData.campaign_name,
              adName: graphData.ad_name,
            },
            matchedAccount.name
          ),
        };

        const distResult = await distributeSingleLead({
          db,
          leadData,
          actor: `Meta Webhook (${matchedAccount.name})`,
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
