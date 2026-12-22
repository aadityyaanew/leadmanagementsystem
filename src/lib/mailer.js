import nodemailer from "nodemailer";

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST || "smtp.hostinger.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure =
    String(process.env.SMTP_SECURE || (port === 465 ? "true" : "false")).toLowerCase() === "true";
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!user || !pass) {
    throw new Error("SMTP_USER and SMTP_PASSWORD must be configured in environment variables.");
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  return transporter;
}

function getFromAddress() {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || "info@comparedegree.com";
  return from.includes("<") ? from : `CompareDegree CMS <${from}>`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function maskEmail(email = "") {
  const clean = String(email || "").trim();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(Math.max(local.length - 2, 2), 6))}@${domain}`;
}

export { maskEmail };

export async function sendMail({ to, bcc, replyTo, subject, html, text, attachments }) {
  if (!to || !String(to).includes("@")) {
    return { skipped: true, reason: "missing_email" };
  }
  const client = getTransporter();
  const payload = {
    from: getFromAddress(),
    to: String(to).trim(),
    subject,
    text,
    html,
  };
  if (replyTo && String(replyTo).includes("@")) {
    payload.replyTo = String(replyTo).trim();
  }
  if (Array.isArray(bcc) && bcc.length > 0) {
    payload.bcc = bcc;
  } else if (typeof bcc === "string" && bcc.includes("@")) {
    payload.bcc = bcc.trim();
  }
  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments;
  }
  const info = await client.sendMail(payload);
  return { success: true, messageId: info.messageId };
}

/**
 * Sends a direct counsellor-written email to a lead via the configured SMTP server.
 */
export async function sendLeadDirectEmail({
  to,
  replyTo,
  subject,
  message,
  leadName,
  senderName,
  trackingPixelUrl,
}) {
  const safeMsgHtml = escapeHtml(message).replace(/\r?\n/g, "<br/>");

  const signature = senderName
    ? `<p style="margin:20px 0 0; padding-top:14px; border-top:1px solid #e2e8f0; font-size:13px; line-height:1.6; color:#475569;">
         Regards,<br/>
         <strong style="color:#0f172a;">${escapeHtml(senderName)}</strong><br/>
         <span style="color:#8B1E1E; font-weight:600;">Compare Degree</span>
       </p>`
    : "";

  const pixelHtml = trackingPixelUrl
    ? `<img src="${escapeHtml(trackingPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0;" />`
    : "";

  const html = wrapEmailLayout({
    title: subject || "Message from Compare Degree",
    subtitle: leadName ? `Hello ${leadName}` : "Academic Counselling Support",
    bodyHtml: `<div style="font-size:14px; line-height:1.65; color:#1e293b;">${safeMsgHtml}</div>${signature}${pixelHtml}`,
  });

  const textParts = [
    message,
    "",
    "Regards,",
    senderName || "Compare Degree Team",
    "Compare Degree",
  ];

  return sendMail({ to, replyTo, subject, html, text: textParts.join("\n") });
}

function wrapEmailLayout({ title, subtitle, bodyHtml }) {
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#f8fafc; padding:24px; color:#0f172a;">
      <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:16px; overflow:hidden; border:1px solid #e2e8f0; box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="background:linear-gradient(135deg,#8B1E1E,#5e1010); padding:22px 26px; color:#ffffff;">
          <h1 style="margin:0; font-size:18px; font-weight:700; letter-spacing:0.2px;">${escapeHtml(title)}</h1>
          ${subtitle ? `<p style="margin:6px 0 0; font-size:13px; color:#ffe4e6;">${escapeHtml(subtitle)}</p>` : ""}
        </div>
        <div style="padding:24px 26px; font-size:14px; line-height:1.6; color:#334155;">
          ${bodyHtml}
        </div>
        <div style="padding:14px 26px; background:#f8fafc; border-top:1px solid #e2e8f0; font-size:11px; color:#64748b; text-align:center;">
          CompareDegree CMS · Automated Notification
        </div>
      </div>
    </div>
  `;
}

export async function sendOtpEmail({ to, name, otp, expiresMinutes = 10 }) {
  const safeName = name || "User";
  const subject = `Your CMS Login OTP: ${otp}`;
  const text = `Hello ${safeName},\n\nYour one-time verification code (OTP) to sign in to CompareDegree CMS is: ${otp}\n\nThis code expires in ${expiresMinutes} minutes. If you did not request this login, please ignore this email or contact your administrator.\n\n- CompareDegree CMS`;
  const html = wrapEmailLayout({
    title: "Login Verification Code",
    subtitle: "CompareDegree CMS Security",
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
      <p style="margin:0 0 18px;">Use the following 6-digit One-Time Password (OTP) to complete your sign in:</p>
      <div style="background:#fef2f2; border:1px dashed #8B1E1E; border-radius:12px; padding:18px; text-align:center; margin:0 0 18px;">
        <span style="font-size:32px; font-weight:800; letter-spacing:10px; color:#8B1E1E; font-family:'Courier New',monospace;">${escapeHtml(otp)}</span>
      </div>
      <p style="margin:0 0 8px; font-size:13px; color:#475569;">This code will expire in <strong>${escapeHtml(expiresMinutes)} minutes</strong>. Do not share this code with anyone.</p>
      <p style="margin:0; font-size:12px; color:#64748b;">If you did not attempt to sign in, please notify your administrator immediately.</p>
    `,
  });

  return sendMail({ to, subject, html, text });
}

export async function resolveLeadRecipient(db, { counsellorId, counsellorName, unitId }) {
  try {
    if (counsellorId) {
      const [rows] = await db.query(
        "SELECT id, name, email, role FROM users WHERE id = ? AND is_active = 1 LIMIT 1",
        [counsellorId]
      );
      if (rows[0]?.email) return rows[0];
    }

    if (counsellorName && counsellorName !== "Unassigned") {
      const [rows] = await db.query(
        "SELECT id, name, email, role FROM users WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND is_active = 1 LIMIT 1",
        [counsellorName]
      );
      if (rows[0]?.email) return rows[0];
    }

    if (unitId) {
      const [unitRows] = await db.query(
        `SELECT u.id, u.name, u.email, u.role
         FROM units un
         JOIN users u ON un.head_user_id = u.id
         WHERE un.id = ? AND u.is_active = 1
         LIMIT 1`,
        [unitId]
      );
      if (unitRows[0]?.email) return unitRows[0];
    }

    return null;
  } catch (err) {
    console.warn("resolveLeadRecipient notice:", err.message);
    return null;
  }
}

function buildLeadDetailsTable(lead = {}) {
  const rows = [
    ["Lead ID", lead.id],
    ["Name", lead.name],
    ["Mobile", lead.mobile],
    ["Email", lead.email],
    ["College", lead.college],
    ["Course", lead.course],
    ["Source", lead.source],
    ["Unit / Center", lead.center],
    ["Status", lead.status || "New Lead"],
  ].filter(([, val]) => val !== undefined && val !== null && String(val).trim() !== "");

  return `
    <table style="width:100%; border-collapse:collapse; margin:14px 0; font-size:13px;">
      ${rows
        .map(
          ([label, value]) => `
        <tr>
          <td style="padding:8px 10px; border-bottom:1px solid #e2e8f0; color:#64748b; width:36%; font-weight:600;">${escapeHtml(label)}</td>
          <td style="padding:8px 10px; border-bottom:1px solid #e2e8f0; color:#0f172a;">${escapeHtml(value)}</td>
        </tr>`
        )
        .join("")}
    </table>
  `;
}

export async function resolveAdminBccEmails(db, excludeEmail = "") {
  try {
    const [rows] = await db.query(
      "SELECT email FROM users WHERE role = 'Admin' AND is_active = 1 AND email IS NOT NULL AND email LIKE '%@%'"
    );
    const excludeLower = String(excludeEmail || "").trim().toLowerCase();
    const seen = new Set();
    const bcc = [];
    for (const row of rows) {
      const clean = String(row.email || "").trim();
      const lower = clean.toLowerCase();
      if (clean && lower !== excludeLower && !seen.has(lower)) {
        seen.add(lower);
        bcc.push(clean);
      }
    }
    return bcc;
  } catch (err) {
    console.warn("resolveAdminBccEmails notice:", err.message);
    return [];
  }
}

export async function sendLeadNotificationEmail({
  to,
  bcc,
  recipientName,
  eventType = "new",
  lead = {},
  actor = "System",
  extraNote = "",
}) {
  const meta = {
    new: {
      subject: `New Lead Assigned: ${lead.name || lead.id || "Inquiry"}`,
      title: "New Lead Assigned",
      intro: `A new lead has been added by ${actor} and assigned to you.`,
    },
    source: {
      subject: `New ${lead.source || "Source"} Lead: ${lead.name || lead.id || "Inquiry"}`,
      title: "New Lead Received from Source",
      intro: `A new lead has been captured from ${lead.source || "an external source"} and assigned to you.`,
    },
    recaptured: {
      subject: `Lead Recaptured: ${lead.name || lead.id || "Inquiry"}`,
      title: "Lead Recaptured (Repeat Inquiry)",
      intro: `An existing lead owned by you has submitted a repeat inquiry${lead.source ? ` via ${lead.source}` : ""}.`,
    },
    transferred: {
      subject: `Lead Transferred to You: ${lead.name || lead.id || "Inquiry"}`,
      title: "Lead Transferred",
      intro: `${actor} has transferred a lead to your bucket.`,
    },
  }[eventType] || {
    subject: `Lead Update: ${lead.name || lead.id || "Inquiry"}`,
    title: "Lead Notification",
    intro: `There is an update on a lead assigned to you.`,
  };

  const text = `Hello ${recipientName || "User"},\n\n${meta.intro}\n${extraNote ? `${extraNote}\n` : ""}\nLead ID: ${lead.id || "-"}\nName: ${lead.name || "-"}\nMobile: ${lead.mobile || "-"}\nEmail: ${lead.email || "-"}\nCourse: ${lead.course || "-"}\nCollege: ${lead.college || "-"}\nSource: ${lead.source || "-"}\nStatus: ${lead.status || "New Lead"}\n\nPlease log in to CompareDegree CMS to follow up.`;

  const html = wrapEmailLayout({
    title: meta.title,
    subtitle: lead.source ? `Source: ${lead.source}` : "CompareDegree CMS Lead Alert",
    bodyHtml: `
      <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(recipientName || "User")}</strong>,</p>
      <p style="margin:0 0 10px;">${escapeHtml(meta.intro)}</p>
      ${extraNote ? `<p style="margin:0 0 12px; padding:10px 12px; background:#fef2f2; border-left:3px solid #8B1E1E; border-radius:6px; font-size:13px; color:#7f1d1d;">${escapeHtml(extraNote)}</p>` : ""}
      ${buildLeadDetailsTable(lead)}
      <p style="margin:14px 0 0; font-size:13px; color:#475569;">Please log in to the CMS portal to review and follow up on this lead.</p>
    `,
  });

  return sendMail({ to, bcc, subject: meta.subject, html, text });
}

export async function sendLeadBatchEmail({
  to,
  bcc,
  recipientName,
  eventType = "assigned_batch",
  leads = [],
  actor = "System",
  unitName = "",
}) {
  if (!Array.isArray(leads) || leads.length === 0) {
    return { skipped: true, reason: "no_leads" };
  }

  if (leads.length === 1) {
    return sendLeadNotificationEmail({
      to,
      bcc,
      recipientName,
      eventType: eventType === "transferred_batch" ? "transferred" : "new",
      lead: leads[0],
      actor,
    });
  }

  const isTransfer = eventType === "transferred_batch";
  const subject = isTransfer
    ? `${leads.length} Leads Transferred to You`
    : `${leads.length} New Leads Assigned to You`;
  const title = isTransfer ? "Leads Transferred" : "New Leads Assigned";
  const intro = isTransfer
    ? `${actor} has transferred ${leads.length} leads to your bucket.`
    : `${leads.length} new leads${unitName ? ` in ${unitName}` : ""} have been assigned to you by ${actor}.`;

  const preview = leads.slice(0, 15);
  const remaining = leads.length - preview.length;

  const listHtml = `
    <table style="width:100%; border-collapse:collapse; margin:14px 0; font-size:12px;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="text-align:left; padding:8px; border-bottom:1px solid #cbd5e1; color:#475569;">Name</th>
          <th style="text-align:left; padding:8px; border-bottom:1px solid #cbd5e1; color:#475569;">Mobile</th>
          <th style="text-align:left; padding:8px; border-bottom:1px solid #cbd5e1; color:#475569;">Course</th>
          <th style="text-align:left; padding:8px; border-bottom:1px solid #cbd5e1; color:#475569;">Source</th>
        </tr>
      </thead>
      <tbody>
        ${preview
          .map(
            (l) => `
          <tr>
            <td style="padding:7px 8px; border-bottom:1px solid #e2e8f0; color:#0f172a; font-weight:600;">${escapeHtml(l.name || l.id || "-")}</td>
            <td style="padding:7px 8px; border-bottom:1px solid #e2e8f0; color:#334155;">${escapeHtml(l.mobile || "-")}</td>
            <td style="padding:7px 8px; border-bottom:1px solid #e2e8f0; color:#334155;">${escapeHtml(l.course || "-")}</td>
            <td style="padding:7px 8px; border-bottom:1px solid #e2e8f0; color:#334155;">${escapeHtml(l.source || "-")}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>
    ${remaining > 0 ? `<p style="font-size:12px; color:#64748b; margin:6px 0 0;">...and ${remaining} more lead(s). Log in to CompareDegree CMS to view all.</p>` : ""}
  `;

  const text = `Hello ${recipientName || "User"},\n\n${intro}\n\n${preview
    .map((l) => `- ${l.name || l.id} (${l.mobile || "N/A"}) - ${l.source || "Direct"}`)
    .join("\n")}${remaining > 0 ? `\n...and ${remaining} more.` : ""}\n\nPlease log in to CompareDegree CMS to view and follow up.`;

  const html = wrapEmailLayout({
    title,
    subtitle: `${leads.length} lead(s) in your bucket`,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(recipientName || "User")}</strong>,</p>
      <p style="margin:0 0 10px;">${escapeHtml(intro)}</p>
      ${listHtml}
      <p style="margin:14px 0 0; font-size:13px; color:#475569;">Please log in to CompareDegree CMS to follow up on these leads.</p>
    `,
  });

  return sendMail({ to, bcc, subject, html, text });
}

export async function sendUncalledLeadReminderEmail({
  to,
  bcc,
  recipientName,
  lead = {},
  minutesWaiting = 15,
}) {
  const subject = `Reminder: Fresh Lead Not Called (${minutesWaiting}+ mins) — ${lead.name || lead.id || "Inquiry"}`;
  const text = `Hello ${recipientName || "User"},\n\nThis is a reminder that the fresh lead below was added over ${minutesWaiting} minutes ago and no call has been logged yet.\n\nLead ID: ${lead.id || "-"}\nName: ${lead.name || "-"}\nMobile: ${lead.mobile || "-"}\nEmail: ${lead.email || "-"}\nCourse: ${lead.course || "-"}\nCollege: ${lead.college || "-"}\nSource: ${lead.source || "-"}\nStatus: ${lead.status || "New Lead"}\n\nPlease call this lead and log your call update in CompareDegree CMS as soon as possible.`;

  const html = wrapEmailLayout({
    title: "Follow-up Reminder: Call Not Logged",
    subtitle: `Pending for ${minutesWaiting}+ minutes`,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(recipientName || "User")}</strong>,</p>
      <p style="margin:0 0 12px; padding:10px 12px; background:#fef2f2; border-left:3px solid #8B1E1E; border-radius:6px; font-size:13px; color:#7f1d1d;">
        This fresh lead was added more than <strong>${escapeHtml(minutesWaiting)} minutes ago</strong> and <strong>no call has been logged yet</strong>.
      </p>
      ${buildLeadDetailsTable(lead)}
      <p style="margin:14px 0 0; font-size:13px; color:#475569;">Please reach out to this candidate and log the call outcome in CompareDegree CMS right away.</p>
    `,
  });

  return sendMail({ to, bcc, subject, html, text });
}

export async function fireAndForgetLeadEmail(db, { counsellorId, counsellorName, unitId, eventType, lead, actor, extraNote }) {
  try {
    const recipient = await resolveLeadRecipient(db, { counsellorId, counsellorName, unitId });
    let toEmail = recipient?.email || null;
    let recipientName = recipient?.name || counsellorName || "Team";
    let bcc = [];

    if (toEmail) {
      bcc = await resolveAdminBccEmails(db, toEmail);
    } else {
      // Fallback: never silently drop a lead email — send to active Super Admin(s)
      const admins = await resolveAdminBccEmails(db, "");
      if (admins.length === 0) {
        console.warn(`Lead email (${eventType}) skipped: no recipient or active Admin email found.`);
        return { skipped: true, reason: "no_recipient" };
      }
      toEmail = admins[0];
      recipientName = "Super Admin";
      bcc = admins.slice(1);
    }

    const res = await sendLeadNotificationEmail({
      to: toEmail,
      bcc,
      recipientName,
      eventType,
      lead,
      actor,
      extraNote,
    });
    return res;
  } catch (err) {
    console.error(`Lead email notification (${eventType}) failed:`, err.message);
    return { success: false, error: err.message };
  }
}

export async function fireAndForgetBatchEmails(db, { groupedLeads, eventType, actor, unitName }) {
  const results = [];
  for (const [key, leads] of Object.entries(groupedLeads || {})) {
    if (!Array.isArray(leads) || leads.length === 0) continue;
    try {
      const first = leads[0];
      const recipient = await resolveLeadRecipient(db, {
        counsellorId: first.counsellor_id || null,
        counsellorName: first.counsellor || key,
        unitId: first.unit_id || null,
      });

      let toEmail = recipient?.email || null;
      let recipientName = recipient?.name || key || "Team";
      let bcc = [];

      if (toEmail) {
        bcc = await resolveAdminBccEmails(db, toEmail);
      } else {
        const admins = await resolveAdminBccEmails(db, "");
        if (admins.length === 0) continue;
        toEmail = admins[0];
        recipientName = "Super Admin";
        bcc = admins.slice(1);
      }

      const res = await sendLeadBatchEmail({
        to: toEmail,
        bcc,
        recipientName,
        eventType,
        leads,
        actor,
        unitName,
      });
      results.push(res);
    } catch (err) {
      console.error(`Batch lead email notification (${eventType}) failed for ${key}:`, err.message);
    }
  }
  return results;
}
