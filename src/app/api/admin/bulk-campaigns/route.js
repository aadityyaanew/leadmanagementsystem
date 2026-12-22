import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";
import { sendMail } from "@/lib/mailer";
import {
  getActiveWhatsAppAccount,
  sendMetaWhatsAppMessage,
  normalizeWaPhone,
  syncWhatsAppToLeadTimeline,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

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

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function personalize(text, lead) {
  return String(text || "")
    .replace(/\{\{\s*name\s*\}\}/gi, lead?.name || "Student")
    .replace(/\{\{\s*course\s*\}\}/gi, lead?.course || "your course")
    .replace(/\{\{\s*college\s*\}\}/gi, lead?.college || "our partner university")
    .replace(/\{\{\s*source\s*\}\}/gi, lead?.source || "Compare Degree");
}

/**
 * GET /api/admin/bulk-campaigns
 * Returns filtered leads (by source, date range, stage, unit), options, approved WA templates, and campaign history.
 */
export async function GET(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can access Bulk Campaigns." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();
    const { searchParams } = new URL(request.url);

    const source = String(searchParams.get("source") || "").trim();
    const dateFrom = String(searchParams.get("dateFrom") || "").trim();
    const dateTo = String(searchParams.get("dateTo") || "").trim();
    const stage = String(searchParams.get("stage") || "").trim();
    const unitId = searchParams.get("unitId") ? Number(searchParams.get("unitId")) : null;
    const searchQ = String(searchParams.get("q") || "").trim();

    const where = [];
    const params = [];

    if (source && source !== "ALL") {
      where.push("LOWER(TRIM(COALESCE(source, ''))) = LOWER(TRIM(?))");
      params.push(source);
    }
    if (dateFrom) {
      where.push("DATE(COALESCE(punchDate, created_at)) >= ?");
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push("DATE(COALESCE(punchDate, created_at)) <= ?");
      params.push(dateTo);
    }
    if (stage && stage !== "ALL") {
      where.push("LOWER(TRIM(COALESCE(status, ''))) = LOWER(TRIM(?))");
      params.push(stage);
    }
    if (unitId) {
      where.push("unit_id = ?");
      params.push(unitId);
    }
    if (searchQ) {
      const like = `%${searchQ}%`;
      const digitsOnly = searchQ.replace(/\D/g, "");
      if (digitsOnly.length >= 4) {
        where.push(
          "(LOWER(COALESCE(name, '')) LIKE LOWER(?) OR LOWER(COALESCE(email, '')) LIKE LOWER(?) OR LOWER(COALESCE(id, '')) LIKE LOWER(?) OR REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '') LIKE ?)"
        );
        params.push(like, like, like, `%${digitsOnly}%`);
      } else {
        where.push(
          "(LOWER(COALESCE(name, '')) LIKE LOWER(?) OR LOWER(COALESCE(email, '')) LIKE LOWER(?) OR LOWER(COALESCE(id, '')) LIKE LOWER(?) OR COALESCE(mobile, '') LIKE ?)"
        );
        params.push(like, like, like, like);
      }
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [leads] = await db.query(
      `SELECT id, name, email, mobile, source, status, sub_stage, course, college, center, unit_id, counsellor, punchDate, created_at
       FROM leads
       ${whereSql}
       ORDER BY COALESCE(punchDate, created_at) DESC
       LIMIT 500`,
      params
    );

    const [sourcesRows] = await db.query(
      `SELECT DISTINCT name FROM (
         SELECT name FROM sources WHERE is_active = 1
         UNION
         SELECT DISTINCT source AS name FROM leads WHERE source IS NOT NULL AND TRIM(source) != ''
       ) s ORDER BY name ASC`
    );
    const [units] = await db.query("SELECT id, name FROM units WHERE is_active = 1 ORDER BY name ASC");
    const [stages] = await db.query("SELECT id, name FROM lead_statuses WHERE is_active = 1 ORDER BY sort_order ASC, id ASC");
    const [templates] = await db.query(
      "SELECT id, name, language, category, status, body_text, components_json FROM whatsapp_templates WHERE status = 'APPROVED' ORDER BY name ASC"
    );
    const [campaigns] = await db.query(
      "SELECT * FROM bulk_campaigns ORDER BY created_at DESC LIMIT 50"
    );

    return NextResponse.json({
      success: true,
      leads,
      sources: sourcesRows.map((r) => r.name),
      units,
      stages,
      templates,
      campaigns,
    });
  } catch (error) {
    console.error("GET /api/admin/bulk-campaigns error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/admin/bulk-campaigns
 * Executes a Bulk Email or Bulk WhatsApp campaign (with optional image) for selected leads.
 */
export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Only Admin can execute Bulk Campaigns." },
        { status: 403 }
      );
    }

    await initDatabase();
    const db = getDbPool();
    const body = await request.json();

    const channel = String(body.channel || "").toLowerCase();
    const title = String(body.title || "").trim() || `${channel.toUpperCase()} Campaign (${new Date().toLocaleDateString("en-IN")})`;
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    const imageUrl = String(body.imageUrl || "").trim();
    const templateName = String(body.templateName || "").trim();
    const templateLanguage = String(body.templateLanguage || "en_US").trim();
    const leadIds = Array.isArray(body.leadIds) ? body.leadIds.filter(Boolean) : [];
    const filters = body.filters || {};

    if (channel !== "email" && channel !== "whatsapp") {
      return NextResponse.json(
        { success: false, error: "Channel must be 'email' or 'whatsapp'." },
        { status: 400 }
      );
    }
    if (leadIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Please select at least one lead." },
        { status: 400 }
      );
    }
    if (channel === "email" && (!subject || (!message && !imageUrl))) {
      return NextResponse.json(
        { success: false, error: "Subject and message (or image) are required for Bulk Email." },
        { status: 400 }
      );
    }
    if (channel === "whatsapp" && !templateName && !message && !imageUrl) {
      return NextResponse.json(
        { success: false, error: "Select an approved WhatsApp template, or enter a message/image." },
        { status: 400 }
      );
    }

    const cappedIds = leadIds.slice(0, 200);
    const placeholders = cappedIds.map(() => "?").join(", ");
    const [leads] = await db.query(
      `SELECT id, name, email, mobile, source, course, college, timeline
       FROM leads
       WHERE id IN (${placeholders})`,
      cappedIds
    );

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    const errors = [];

    if (channel === "email") {
      for (const lead of leads) {
        const to = String(lead.email || "").trim();
        if (!to || !to.includes("@")) {
          skippedCount += 1;
          continue;
        }
        const finalSubject = personalize(subject, lead);
        const finalText = personalize(message, lead);
        const imageBlock = imageUrl
          ? `<div style="margin:0 0 16px 0;text-align:center;"><img src="${escapeHtml(imageUrl)}" alt="Compare Degree" style="max-width:100%;height:auto;border-radius:10px;border:1px solid #e2e8f0;" /></div>`
          : "";
        const html = `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
            <div style="background:#8B1E1E;color:#ffffff;padding:16px 20px;">
              <strong style="font-size:16px;">Compare Degree</strong>
            </div>
            <div style="padding:20px;color:#1e293b;font-size:14px;line-height:1.6;">
              ${imageBlock}
              ${escapeHtml(finalText).replace(/\n/g, "<br/>")}
            </div>
            <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 20px;font-size:11px;color:#64748b;">
              Sent by Compare Degree Admissions Team
            </div>
          </div>
        `;

        try {
          const mailRes = await sendMail({
            to,
            subject: finalSubject,
            text: finalText || finalSubject,
            html,
          });
          if (mailRes?.skipped) {
            skippedCount += 1;
            continue;
          }
          sentCount += 1;

          // Record in lead_emails & timeline
          try {
            await db.query(
              `INSERT INTO lead_emails (lead_id, to_email, subject, body, sent_by_id, sent_by_name, sent_by_role, message_id, direction)
               VALUES (?, ?, ?, ?, ?, ?, 'Admin', ?, 'outbound')`,
              [lead.id, to, finalSubject, finalText || "[Image Email]", admin.id, admin.name || "Admin", mailRes.messageId || null]
            );
          } catch {}

          try {
            let timeline = [];
            try {
              timeline = typeof lead.timeline === "string" ? JSON.parse(lead.timeline || "[]") : Array.isArray(lead.timeline) ? lead.timeline : [];
            } catch {}
            timeline.unshift({
              date: new Date().toISOString(),
              event: "Bulk Email Sent",
              detail: `Subject: ${finalSubject}${imageUrl ? " (with image)" : ""}`,
              actor: admin.name || "Admin",
            });
            await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [JSON.stringify(timeline), lead.id]);
          } catch {}
        } catch (err) {
          failedCount += 1;
          if (errors.length < 15) {
            errors.push(`${lead.name || lead.id}: ${err.message}`);
          }
        }
      }
    } else {
      // Bulk WhatsApp
      const account = await getActiveWhatsAppAccount(db);
      if (!account?.phone_number_id || !account?.access_token) {
        return NextResponse.json(
          { success: false, error: "WhatsApp Cloud API is not configured. Set it up in Admin → WhatsApp API." },
          { status: 400 }
        );
      }

      // Check if selected template has an IMAGE header component
      let templateHasImageHeader = false;
      if (templateName) {
        const [tplRows] = await db.query(
          "SELECT components_json FROM whatsapp_templates WHERE name = ? AND language = ? LIMIT 1",
          [templateName, templateLanguage]
        );
        try {
          const comps = tplRows[0]?.components_json
            ? JSON.parse(tplRows[0].components_json)
            : [];
          templateHasImageHeader = comps.some(
            (c) =>
              String(c?.type || "").toUpperCase() === "HEADER" &&
              String(c?.format || "").toUpperCase() === "IMAGE"
          );
        } catch {}
      }

      for (const lead of leads) {
        const phone = normalizeWaPhone(lead.mobile || "");
        if (!phone || phone.length < 10) {
          skippedCount += 1;
          continue;
        }
        const finalText = personalize(message, lead);

        try {
          let sendRes;
          if (templateName) {
            const components = [];
            if (templateHasImageHeader && imageUrl) {
              components.push({
                type: "header",
                parameters: [{ type: "image", image: { link: imageUrl } }],
              });
            }
            sendRes = await sendMetaWhatsAppMessage({
              account,
              toPhone: phone,
              type: "template",
              templateName,
              templateLanguage,
              templateComponents: components,
            });
          } else if (imageUrl) {
            sendRes = await sendMetaWhatsAppMessage({
              account,
              toPhone: phone,
              type: "image",
              mediaUrl: imageUrl,
              mediaCaption: finalText,
            });
          } else {
            sendRes = await sendMetaWhatsAppMessage({
              account,
              toPhone: phone,
              type: "text",
              body: finalText,
            });
          }

          if (sendRes.ok) {
            sentCount += 1;
            await syncWhatsAppToLeadTimeline(db, lead.id, {
              event: "Bulk WhatsApp Sent",
              detail: templateName
                ? `Template: ${templateName}${imageUrl ? " (with image)" : ""}`
                : `${finalText.slice(0, 180)}${imageUrl ? " [Image]" : ""}`,
              actor: admin.name || "Admin",
            });
          } else {
            failedCount += 1;
            if (errors.length < 15) {
              errors.push(`${lead.name || lead.id}: ${sendRes.errorMessage || "Failed"}`);
            }
          }
        } catch (err) {
          failedCount += 1;
          if (errors.length < 15) {
            errors.push(`${lead.name || lead.id}: ${err.message}`);
          }
        }
      }
    }

    const [ins] = await db.query(
      `INSERT INTO bulk_campaigns
         (channel, title, subject, message, image_url, template_name, template_language,
          filter_source, filter_date_from, filter_date_to,
          total_targeted, sent_count, failed_count, skipped_count,
          created_by_id, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        channel,
        title,
        subject || null,
        message || null,
        imageUrl || null,
        templateName || null,
        templateName ? templateLanguage : null,
        filters.source || "ALL",
        filters.dateFrom || null,
        filters.dateTo || null,
        leads.length,
        sentCount,
        failedCount,
        skippedCount,
        admin.id,
        admin.name || "Admin",
      ]
    );

    return NextResponse.json({
      success: true,
      campaignId: ins.insertId,
      totalTargeted: leads.length,
      sent: sentCount,
      failed: failedCount,
      skipped: skippedCount,
      errors,
    });
  } catch (error) {
    console.error("POST /api/admin/bulk-campaigns error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
