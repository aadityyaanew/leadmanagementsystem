import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

function extractEmail(raw = "") {
  const str = String(raw || "").trim();
  const angleMatch = str.match(/<([^>]+@[^>]+)>/);
  return (angleMatch ? angleMatch[1] : str).trim().toLowerCase();
}

function stripQuotedReply(text = "") {
  const lines = String(text || "").split(/\r?\n/);
  const cleaned = [];
  for (const line of lines) {
    if (/^on .+ wrote:\s*$/i.test(line.trim())) break;
    if (/^>/.test(line.trim())) break;
    cleaned.push(line);
  }
  const result = cleaned.join("\n").trim();
  return result || String(text || "").trim();
}

/**
 * POST /api/webhooks/email-reply
 * Inbound email webhook for recording customer email replies directly into
 * `lead_emails` and the matched lead's Activity History timeline.
 *
 * Accepts JSON payloads like:
 * { from, subject, text, body, html, inReplyTo, messageId, leadId }
 *
 * Optional security: if EMAIL_REPLY_WEBHOOK_SECRET is set in env, callers must
 * pass header `x-webhook-secret` matching it.
 */
export async function POST(request) {
  try {
    const secret = process.env.EMAIL_REPLY_WEBHOOK_SECRET || "";
    if (secret) {
      const provided = request.headers.get("x-webhook-secret") || "";
      if (provided !== secret) {
        return NextResponse.json(
          { success: false, error: "Invalid webhook secret" },
          { status: 401 }
        );
      }
    }

    const body = await request.json();
    const fromEmail = extractEmail(body.from || body.sender || "");
    const subject = String(body.subject || "Email Reply").trim();
    const rawReply = String(body.text || body.body || body.plain || "").trim();
    const cleanReply = stripQuotedReply(rawReply);
    const inReplyTo = String(body.inReplyTo || body.in_reply_to || "").trim();
    const incomingMsgId = String(body.messageId || body.message_id || "").trim();
    const explicitLeadId = String(body.leadId || "").trim();

    if (!fromEmail && !inReplyTo && !explicitLeadId) {
      return NextResponse.json(
        { success: false, error: "Sender email, inReplyTo, or leadId is required." },
        { status: 400 }
      );
    }
    if (!cleanReply) {
      return NextResponse.json(
        { success: false, error: "Reply message text is empty." },
        { status: 400 }
      );
    }

    await initDatabase();
    const db = getDbPool();

    let lead = null;

    // 1. Match by explicit leadId
    if (explicitLeadId) {
      const [rows] = await db.query(
        "SELECT id, name, email, timeline FROM leads WHERE id = ? LIMIT 1",
        [explicitLeadId]
      );
      lead = rows[0] || null;
    }

    // 2. Match by inReplyTo → original outbound lead_emails.message_id
    if (!lead && inReplyTo) {
      const [emailRows] = await db.query(
        "SELECT lead_id FROM lead_emails WHERE message_id = ? LIMIT 1",
        [inReplyTo]
      );
      if (emailRows[0]?.lead_id) {
        const [rows] = await db.query(
          "SELECT id, name, email, timeline FROM leads WHERE id = ? LIMIT 1",
          [emailRows[0].lead_id]
        );
        lead = rows[0] || null;
      }
    }

    // 3. Fallback match by sender email === leads.email
    if (!lead && fromEmail) {
      const [rows] = await db.query(
        "SELECT id, name, email, timeline FROM leads WHERE LOWER(TRIM(COALESCE(email, ''))) = ? ORDER BY punchDate DESC LIMIT 1",
        [fromEmail]
      );
      lead = rows[0] || null;
    }

    if (!lead) {
      return NextResponse.json(
        { success: false, error: "No matching lead found for this reply." },
        { status: 404 }
      );
    }

    await db.query(
      `INSERT INTO lead_emails (
        lead_id, to_email, subject, body,
        sent_by_name, sent_by_email, sent_by_role,
        message_id, direction, in_reply_to
      ) VALUES (?, ?, ?, ?, ?, ?, 'Lead', ?, 'inbound', ?)`,
      [
        lead.id,
        fromEmail || lead.email || "",
        subject,
        cleanReply,
        lead.name || fromEmail || "Lead",
        fromEmail || lead.email || null,
        incomingMsgId || null,
        inReplyTo || null,
      ]
    );

    let timeline = [];
    try {
      timeline = Array.isArray(lead.timeline)
        ? [...lead.timeline]
        : typeof lead.timeline === "string"
        ? JSON.parse(lead.timeline || "[]")
        : [];
    } catch {
      timeline = [];
    }

    timeline.unshift({
      date: new Date().toISOString(),
      event: "Email Reply Received",
      detail: `From: ${fromEmail || lead.email}\nSubject: ${subject}\n\n${cleanReply}`,
      actor: lead.name || fromEmail || "Lead",
      source: "SMTP Email",
    });

    if (timeline.length > 200) {
      timeline = timeline.slice(0, 200);
    }

    await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
      JSON.stringify(timeline),
      lead.id,
    ]);

    return NextResponse.json({ success: true, leadId: lead.id });
  } catch (error) {
    console.error("POST /api/webhooks/email-reply error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process reply." },
      { status: 500 }
    );
  }
}
