import { NextResponse } from "next/server";
import crypto from "crypto";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { sendLeadDirectEmail } from "@/lib/mailer";
import { syncInboundEmailReplies } from "@/lib/imapReplySync";

export const dynamic = "force-dynamic";

async function getSession(request) {
  let session = null;
  try {
    const val = request.cookies?.get?.(SESSION_COOKIE)?.value;
    if (val) session = parseSessionCookie(val);
  } catch {}
  if (!session) {
    try {
      const store = await cookies();
      const val = store.get(SESSION_COOKIE)?.value;
      if (val) session = parseSessionCookie(val);
    } catch {}
  }
  return session;
}

async function isUnitEmailAllowed(db, session) {
  if (!session) return false;
  if (session.role === "Admin") return true;
  const [rows] = await db.query(
    `SELECT un.allow_lead_email
     FROM units un
     WHERE (un.id = ? OR un.head_user_id = ?)
       AND un.is_active = 1
       AND un.allow_lead_email = 1
     LIMIT 1`,
    [session.unit_id || 0, session.id || 0]
  );
  return Boolean(rows[0]);
}

async function canAccessLead(db, session, lead) {
  if (!session || !lead) return false;
  if (session.role === "Admin") return true;
  if (session.role === "Counsellor") {
    return (
      lead.counsellor === session.name ||
      (session.id && Number(lead.counsellor_id) === Number(session.id))
    );
  }
  if (session.role === "UnitHead") {
    if (
      lead.counsellor === session.name ||
      (session.id && Number(lead.counsellor_id) === Number(session.id))
    ) {
      return true;
    }
    const [unitRows] = await db.query(
      "SELECT id FROM units WHERE head_user_id = ? OR id = ?",
      [session.id || 0, session.unit_id || 0]
    );
    const unitIds = unitRows.map((u) => Number(u.id));
    if (lead.unit_id && unitIds.includes(Number(lead.unit_id))) return true;
    if (unitIds.length > 0 && lead.counsellor) {
      const [cRows] = await db.query(
        `SELECT name FROM users WHERE unit_id IN (${unitIds.map(() => "?").join(", ")})`,
        unitIds
      );
      if (cRows.some((c) => c.name === lead.counsellor)) return true;
    }
    return false;
  }
  return false;
}

/**
 * GET /api/crm/send-email?leadId=<id>
 * Returns sent email history for the specified lead.
 */
export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const leadId = (searchParams.get("leadId") || "").trim();
    const forceSync = searchParams.get("sync") === "1";
    if (!leadId) {
      return NextResponse.json({ success: false, error: "leadId is required" }, { status: 400 });
    }

    await initDatabase();
    const db = getDbPool();

    const [leadRows] = await db.query(
      "SELECT id, counsellor, counsellor_id, unit_id FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    if (!leadRows[0]) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }
    const emailAllowed = await isUnitEmailAllowed(db, session);
    if (!emailAllowed) {
      return NextResponse.json(
        { success: false, error: "Email tab is not enabled for your unit." },
        { status: 403 }
      );
    }
    const allowed = await canAccessLead(db, session, leadRows[0]);
    if (!allowed) {
      return NextResponse.json({ success: false, error: "Access denied" }, { status: 403 });
    }

    // Automatically check IMAP inbox for new customer replies (throttled unless ?sync=1)
    let syncResult = null;
    try {
      syncResult = await syncInboundEmailReplies(db, { force: forceSync });
    } catch {}

    const [emails] = await db.query(
      `SELECT id, lead_id, to_email, subject, body, sent_by_name, sent_by_email,
              sent_by_role, message_id, opened_at, open_count, direction, in_reply_to, created_at
       FROM lead_emails
       WHERE lead_id = ?
       ORDER BY created_at DESC`,
      [leadId]
    );

    return NextResponse.json({
      success: true,
      emails,
      importedReplies: Number(syncResult?.imported || 0),
    });
  } catch (error) {
    console.error("GET /api/crm/send-email error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

function applyPlaceholders(text = "", lead = {}, sender = {}) {
  const senderName = typeof sender === "string" ? sender : sender.name;
  const senderPhone = typeof sender === "object" ? sender.phone || "" : "";
  const senderEmail = typeof sender === "object" ? sender.email || "" : "";
  return String(text || "")
    .replace(/\{\{\s*name\s*\}\}/gi, lead.name || "Student")
    .replace(/\{\{\s*course\s*\}\}/gi, lead.course || "your preferred program")
    .replace(/\{\{\s*college\s*\}\}/gi, lead.college || "our partner universities")
    .replace(/\{\{\s*counsellor\s*\}\}/gi, senderName || lead.counsellor || "Compare Degree Team")
    .replace(/\{\{\s*counsellor_phone\s*\}\}/gi, senderPhone)
    .replace(/\{\{\s*counsellor_email\s*\}\}/gi, senderEmail)
    .replace(/\{\{\s*email\s*\}\}/gi, lead.email || "")
    .replace(/\{\{\s*mobile\s*\}\}/gi, lead.mobile || "");
}

/**
 * POST /api/crm/send-email
 * Sends an email directly to a lead via the configured SMTP server.
 * - Recipient is ALWAYS locked to the lead's stored email address (`leads.email`).
 * - Non-Admin users (Counsellor / Unit Head) MUST select an active Admin-approved
 *   template; subject and body are rendered server-side from the database template.
 * - Admin users may use a template or write a fresh custom email.
 */
export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const leadId = String(body.leadId || "").trim();
    const templateId = Number(body.templateId || 0);
    const isAdmin = session.role === "Admin";

    if (!leadId) {
      return NextResponse.json({ success: false, error: "leadId is required." }, { status: 400 });
    }

    await initDatabase();
    const db = getDbPool();

    const [leadRows] = await db.query(
      "SELECT id, name, email, mobile, course, college, counsellor, counsellor_id, unit_id, timeline FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    const lead = leadRows[0];
    if (!lead) {
      return NextResponse.json({ success: false, error: "Lead not found." }, { status: 404 });
    }

    const emailAllowed = await isUnitEmailAllowed(db, session);
    if (!emailAllowed) {
      return NextResponse.json(
        { success: false, error: "Email tab is not enabled for your unit." },
        { status: 403 }
      );
    }

    const allowed = await canAccessLead(db, session, lead);
    if (!allowed) {
      return NextResponse.json({ success: false, error: "You do not have access to email this lead." }, { status: 403 });
    }

    // Recipient is strictly locked to the lead's saved email address
    const toEmail = String(lead.email || "").trim().toLowerCase();
    if (!toEmail || !toEmail.includes("@")) {
      return NextResponse.json(
        { success: false, error: "This lead does not have a valid email address on file." },
        { status: 400 }
      );
    }

    // Look up sender's name, email, and mobile number from users table for closing signature & reply-to
    let senderName = session.name || "Compare Degree Team";
    let senderEmail = session.email || "";
    let senderPhone = session.phone || "";
    if (session.id) {
      const [uRows] = await db.query(
        "SELECT name, email, phone FROM users WHERE id = ? LIMIT 1",
        [session.id]
      );
      if (uRows[0]) {
        if (uRows[0].name) senderName = uRows[0].name;
        if (uRows[0].email) senderEmail = uRows[0].email;
        if (uRows[0].phone) senderPhone = uRows[0].phone;
      }
    }

    const senderInfo = { name: senderName, email: senderEmail, phone: senderPhone };

    let subject = "";
    let message = "";

    if (!isAdmin) {
      // Non-Admin users can ONLY send locked Admin-approved templates
      if (!templateId) {
        return NextResponse.json(
          {
            success: false,
            error: "Please select an Admin-approved email template. Only Admins can write fresh emails.",
          },
          { status: 403 }
        );
      }
      const [tplRows] = await db.query(
        "SELECT id, name, subject, body FROM email_templates WHERE id = ? AND is_active = 1 LIMIT 1",
        [templateId]
      );
      const tpl = tplRows[0];
      if (!tpl) {
        return NextResponse.json(
          { success: false, error: "Selected email template is not available or has been disabled by Admin." },
          { status: 400 }
        );
      }
      subject = applyPlaceholders(tpl.subject, lead, senderInfo);
      message = applyPlaceholders(tpl.body, lead, senderInfo);
    } else {
      subject = String(body.subject || "").trim();
      message = String(body.message || "").trim();
      if (!subject) {
        return NextResponse.json({ success: false, error: "Email subject is required." }, { status: 400 });
      }
      if (!message) {
        return NextResponse.json({ success: false, error: "Email message cannot be empty." }, { status: 400 });
      }
    }

    const trackingToken = crypto.randomBytes(18).toString("hex");
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      new URL(request.url).origin ||
      "https://cms.comparedegree.com"
    ).replace(/\/+$/, "");
    const trackingPixelUrl = `${baseUrl}/api/track/email-open?t=${trackingToken}`;

    const sendRes = await sendLeadDirectEmail({
      to: toEmail,
      subject,
      message,
      leadName: lead.name,
      senderName,
      trackingPixelUrl,
    });

    if (sendRes.skipped) {
      return NextResponse.json(
        { success: false, error: "Could not send email: invalid recipient address." },
        { status: 400 }
      );
    }

    const [insertRes] = await db.query(
      `INSERT INTO lead_emails (
        lead_id, to_email, subject, body,
        sent_by_id, sent_by_name, sent_by_email, sent_by_role, message_id,
        tracking_token, direction
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'outbound')`,
      [
        lead.id,
        toEmail,
        subject,
        message,
        session.id || null,
        session.name || "Team",
        senderEmail || null,
        session.role || null,
        sendRes.messageId || null,
        trackingToken,
      ]
    );

    // Append to lead's Activity History timeline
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
      event: "Email Sent",
      detail: `To: ${toEmail}\nSubject: ${subject}\n\n${message}`,
      actor: session.name
        ? `${session.name} (${session.role || "User"})`
        : "System",
      source: "SMTP Email",
    });

    await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
      JSON.stringify(timeline),
      lead.id,
    ]);

    return NextResponse.json({
      success: true,
      messageId: sendRes.messageId || null,
      email: {
        id: insertRes.insertId,
        lead_id: lead.id,
        to_email: toEmail,
        subject,
        body: message,
        sent_by_name: session.name || "Team",
        sent_by_email: senderEmail || "",
        sent_by_role: session.role || "",
        message_id: sendRes.messageId || null,
        created_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("POST /api/crm/send-email error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to send email via SMTP." },
      { status: 500 }
    );
  }
}
