import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getActiveWhatsAppAccount,
  normalizeWaPhone,
  verifyWhatsAppSignature,
  syncWhatsAppToLeadTimeline,
  logWhatsAppAudit,
} from "@/lib/whatsapp";
import { distributeSingleLead } from "@/lib/leadDistribution";

export const dynamic = "force-dynamic";

/**
 * GET /api/webhooks/whatsapp
 * Official Meta webhook verification handshake.
 */
export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("hub.mode");
    const token = searchParams.get("hub.verify_token");
    const challenge = searchParams.get("hub.challenge");

    const account = await getActiveWhatsAppAccount(db);
    const expectedToken = account?.verify_token || process.env.WHATSAPP_VERIFY_TOKEN || "";

    if (mode === "subscribe" && token && expectedToken && token === expectedToken) {
      return new NextResponse(challenge || "", { status: 200 });
    }
    return NextResponse.json({ error: "Verification failed" }, { status: 403 });
  } catch (error) {
    console.error("GET /api/webhooks/whatsapp error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/webhooks/whatsapp
 * Handles incoming WhatsApp messages and outbound message status updates.
 */
export async function POST(request) {
  try {
    await initDatabase();
    const db = getDbPool();

    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256") || "";
    const account = await getActiveWhatsAppAccount(db);

    if (account?.app_secret && !verifyWhatsAppSignature(rawBody, signature, account.app_secret)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 403 });
    }

    let payload = {};
    try {
      payload = JSON.parse(rawBody || "{}");
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value || {};
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const contactNameMap = new Map();
        for (const c of contacts) {
          if (c?.wa_id) {
            contactNameMap.set(normalizeWaPhone(c.wa_id), c?.profile?.name || "");
          }
        }

        // 1. Handle delivery / read / failed status updates
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const st of statuses) {
          const metaMsgId = st?.id;
          const nextStatus = String(st?.status || "").toLowerCase();
          if (!metaMsgId || !nextStatus) continue;

          const eventKey = `status:${metaMsgId}:${nextStatus}`;
          try {
            await db.query(
              "INSERT INTO whatsapp_webhook_events (event_key, event_type, payload_json) VALUES (?, 'status', ?)",
              [eventKey, JSON.stringify(st)]
            );
          } catch {
            continue; // Duplicate webhook delivery — skip idempotently
          }

          const errInfo = Array.isArray(st.errors) && st.errors[0] ? st.errors[0] : null;
          await db.query(
            `UPDATE whatsapp_messages
             SET status = ?,
                 error_code = COALESCE(?, error_code),
                 error_message = COALESCE(?, error_message)
             WHERE meta_message_id = ?`,
            [
              nextStatus,
              errInfo?.code ? String(errInfo.code) : null,
              errInfo?.title || errInfo?.message || null,
              metaMsgId,
            ]
          );

          if (nextStatus === "failed") {
            const [mRows] = await db.query(
              "SELECT lead_id, body FROM whatsapp_messages WHERE meta_message_id = ? LIMIT 1",
              [metaMsgId]
            );
            if (mRows[0]?.lead_id) {
              await syncWhatsAppToLeadTimeline(db, mRows[0].lead_id, {
                event: "WhatsApp Message Failed",
                detail: `${errInfo?.title || errInfo?.message || "Delivery failed"}`,
              });
            }
          }
        }

        // 2. Handle incoming student messages
        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const msg of messages) {
          const metaMsgId = msg?.id;
          if (!metaMsgId) continue;

          const eventKey = `msg:${metaMsgId}`;
          try {
            await db.query(
              "INSERT INTO whatsapp_webhook_events (event_key, event_type, payload_json) VALUES (?, 'message', ?)",
              [eventKey, JSON.stringify(msg)]
            );
          } catch {
            continue; // Duplicate message webhook — skip
          }

          const phone = normalizeWaPhone(msg.from || "");
          if (!phone) continue;
          const profileName = contactNameMap.get(phone) || "";
          const msgType = String(msg.type || "text").toLowerCase();

          let bodyText = "";
          let mediaId = null;
          let mediaMime = null;
          let mediaFilename = null;

          if (msgType === "text") {
            bodyText = msg.text?.body || "";
          } else if (msgType === "image") {
            bodyText = msg.image?.caption || "[Image received]";
            mediaId = msg.image?.id || null;
            mediaMime = msg.image?.mime_type || null;
          } else if (msgType === "document") {
            mediaFilename = msg.document?.filename || "document";
            bodyText = msg.document?.caption || `[Document: ${mediaFilename}]`;
            mediaId = msg.document?.id || null;
            mediaMime = msg.document?.mime_type || null;
          } else if (msgType === "audio") {
            bodyText = "[Audio / Voice message]";
            mediaId = msg.audio?.id || null;
            mediaMime = msg.audio?.mime_type || null;
          } else if (msgType === "button") {
            bodyText = msg.button?.text || "[Button reply]";
          } else if (msgType === "interactive") {
            bodyText =
              msg.interactive?.button_reply?.title ||
              msg.interactive?.list_reply?.title ||
              "[Interactive reply]";
          } else {
            bodyText = `[${msgType} message]`;
          }

          // Upsert contact
          await db.query(
            `INSERT INTO whatsapp_contacts (phone_normalized, display_phone, profile_name)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE
               profile_name = IF(VALUES(profile_name) != '', VALUES(profile_name), profile_name)`,
            [phone, `+${phone}`, profileName]
          );
          const [contactRows] = await db.query(
            "SELECT * FROM whatsapp_contacts WHERE phone_normalized = ? LIMIT 1",
            [phone]
          );
          const contact = contactRows[0];

          // Respect opt-out keywords ("STOP")
          if (/^\s*(stop|unsubscribe)\s*$/i.test(bodyText)) {
            await db.query(
              "UPDATE whatsapp_contacts SET opted_in = 0, opted_out_at = NOW() WHERE id = ?",
              [contact.id]
            );
          }

          // Match existing CRM lead(s) by normalized phone (last 10 digits)
          const last10 = phone.slice(-10);
          const [matchedLeads] = await db.query(
            `SELECT id, name, mobile, counsellor, counsellor_id, unit_id, center
             FROM leads
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', ''), 10) = ?
             ORDER BY created_at DESC
             LIMIT 5`,
            [last10]
          );

          const isAmbiguous = matchedLeads.length > 1 ? 1 : 0;
          let primaryLead = matchedLeads[0] || null;

          // Auto-create a new CRM lead for unique WhatsApp numbers (respects Admin setting)
          const autoCreateEnabled =
            account?.auto_create_lead === undefined || account?.auto_create_lead === null
              ? true
              : Boolean(Number(account.auto_create_lead));

          if (!primaryLead && autoCreateEnabled) {
            try {
              await db.query(
                "INSERT IGNORE INTO sources (name, is_active) VALUES ('WhatsApp', 1)"
              );
              const distResult = await distributeSingleLead({
                db,
                leadData: {
                  name: profileName || `WhatsApp ${phone.slice(-4)}`,
                  mobile: `+${phone}`,
                  source: "WhatsApp",
                  status: "New Lead",
                  punchDate: new Date().toISOString(),
                  notes: bodyText
                    ? [
                        {
                          text: `First WhatsApp message: ${bodyText.slice(0, 500)}`,
                          date: new Date().toISOString(),
                          author: "WhatsApp Cloud API",
                        },
                      ]
                    : [],
                },
                actor: "WhatsApp Webhook",
              });
              if (distResult?.lead?.id) {
                primaryLead = {
                  id: distResult.lead.id,
                  name: distResult.lead.name,
                  mobile: distResult.lead.mobile,
                  counsellor: distResult.lead.counsellor || null,
                  counsellor_id: distResult.lead.counsellor_id || null,
                  unit_id: distResult.lead.unit_id || null,
                  center: distResult.lead.center || null,
                };
              }
            } catch (createErr) {
              console.warn("WhatsApp auto-create lead warning:", createErr.message);
            }
          }

          // Find or create conversation (never duplicate)
          const [existingConvs] = await db.query(
            "SELECT * FROM whatsapp_conversations WHERE phone_normalized = ? ORDER BY id DESC LIMIT 1",
            [phone]
          );

          let conversation = existingConvs[0] || null;
          const windowExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

          if (!conversation) {
            const [insConv] = await db.query(
              `INSERT INTO whatsapp_conversations
                 (account_id, contact_id, phone_normalized, lead_id, student_name,
                  assigned_counsellor_id, assigned_counsellor_name, unit_id, unit_name,
                  status, unread_count, last_message_preview, last_message_direction,
                  last_message_at, last_inbound_at, window_expires_at, ambiguous_match)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, 'inbound', NOW(), NOW(), ?, ?)`,
              [
                account?.id || null,
                contact.id,
                phone,
                primaryLead?.id || null,
                primaryLead?.name || profileName || `+${phone}`,
                primaryLead?.counsellor_id || null,
                primaryLead?.counsellor || null,
                primaryLead?.unit_id || null,
                primaryLead?.center || null,
                bodyText.slice(0, 300),
                windowExpires,
                isAmbiguous,
              ]
            );
            const [newConvRows] = await db.query(
              "SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1",
              [insConv.insertId]
            );
            conversation = newConvRows[0];

            await logWhatsAppAudit(db, {
              conversationId: conversation.id,
              leadId: primaryLead?.id || null,
              action: "conversation_created",
              details: primaryLead
                ? `Auto-mapped to Lead ${primaryLead.id}${isAmbiguous ? " (ambiguous phone match — Admin review)" : ""}`
                : "Created in unassigned Admin queue (no matching lead)",
            });
          } else {
            await db.query(
              `UPDATE whatsapp_conversations
               SET status = IF(status = 'closed', 'open', status),
                   unread_count = unread_count + 1,
                   lead_id = COALESCE(lead_id, ?),
                   assigned_counsellor_id = COALESCE(assigned_counsellor_id, ?),
                   assigned_counsellor_name = COALESCE(assigned_counsellor_name, ?),
                   unit_id = COALESCE(unit_id, ?),
                   unit_name = COALESCE(unit_name, ?),
                   last_message_preview = ?,
                   last_message_direction = 'inbound',
                   last_message_at = NOW(),
                   last_inbound_at = NOW(),
                   window_expires_at = ?,
                   ambiguous_match = GREATEST(ambiguous_match, ?)
               WHERE id = ?`,
              [
                primaryLead?.id || null,
                primaryLead?.counsellor_id || null,
                primaryLead?.counsellor || null,
                primaryLead?.unit_id || null,
                primaryLead?.center || null,
                bodyText.slice(0, 300),
                windowExpires,
                isAmbiguous,
                conversation.id,
              ]
            );
          }

          // Save message record
          await db.query(
            `INSERT INTO whatsapp_messages
               (meta_message_id, conversation_id, lead_id, direction, message_type,
                body, media_id, media_mime, media_filename, sender_name, sender_role,
                status, raw_payload)
             VALUES (?, ?, ?, 'inbound', ?, ?, ?, ?, ?, ?, 'Student', 'received', ?)`,
            [
              metaMsgId,
              conversation.id,
              conversation.lead_id || primaryLead?.id || null,
              msgType,
              bodyText,
              mediaId,
              mediaMime,
              mediaFilename,
              primaryLead?.name || profileName || `+${phone}`,
              JSON.stringify(msg),
            ]
          );

          // Automatically sync into CRM Lead Activity timeline
          const linkedLeadId = conversation.lead_id || primaryLead?.id || null;
          if (linkedLeadId) {
            await syncWhatsAppToLeadTimeline(db, linkedLeadId, {
              event: "Incoming WhatsApp Message",
              detail: bodyText.slice(0, 280),
              actor: primaryLead?.name || profileName || `+${phone}`,
            });
          }
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/webhooks/whatsapp error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
