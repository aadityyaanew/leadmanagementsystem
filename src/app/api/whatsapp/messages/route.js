import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getSessionFromRequest,
  getWhatsAppAccessScope,
  canAccessConversationRow,
  getActiveWhatsAppAccount,
  sendMetaWhatsAppMessage,
  normalizeWaPhone,
  syncWhatsAppToLeadTimeline,
  logWhatsAppAudit,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();
    const scope = await getWhatsAppAccessScope(db, session);
    if (!scope.allowed) {
      return NextResponse.json(
        { success: false, error: "WhatsApp Business access is disabled for your unit." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get("conversationId");
    const leadId = searchParams.get("leadId");

    let conversation = null;
    if (conversationId) {
      const [rows] = await db.query(
        "SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1",
        [Number(conversationId)]
      );
      conversation = rows[0] || null;
      if (conversation && !canAccessConversationRow(scope, session, conversation)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    } else if (leadId) {
      const [rows] = await db.query(
        "SELECT * FROM whatsapp_conversations WHERE lead_id = ? ORDER BY id DESC LIMIT 1",
        [String(leadId)]
      );
      conversation = rows[0] || null;
      if (conversation && !canAccessConversationRow(scope, session, conversation)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    } else {
      return NextResponse.json(
        { success: false, error: "conversationId or leadId is required" },
        { status: 400 }
      );
    }

    if (!conversation) {
      return NextResponse.json({
        success: true,
        conversation: null,
        messages: [],
        notes: [],
        windowOpen: false,
      });
    }

    const [messages] = await db.query(
      "SELECT * FROM whatsapp_messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC LIMIT 500",
      [conversation.id]
    );
    const [notes] = await db.query(
      "SELECT * FROM whatsapp_internal_notes WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT 100",
      [conversation.id]
    );
    const [contactRows] = await db.query(
      "SELECT opted_in, opted_out_at, profile_name FROM whatsapp_contacts WHERE id = ? LIMIT 1",
      [conversation.contact_id]
    );

    const windowOpen = Boolean(
      conversation.window_expires_at &&
        new Date(conversation.window_expires_at).getTime() > Date.now()
    );

    return NextResponse.json({
      success: true,
      conversation: {
        ...conversation,
        contact_opted_in: contactRows[0] ? Boolean(contactRows[0].opted_in) : true,
        window_open: windowOpen,
      },
      messages,
      notes,
      windowOpen,
    });
  } catch (error) {
    console.error("GET /api/whatsapp/messages error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();
    const scope = await getWhatsAppAccessScope(db, session);
    if (!scope.allowed) {
      return NextResponse.json(
        { success: false, error: "WhatsApp Business access is disabled for your unit." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action = String(body.action || "send");

    // Retry failed message
    if (action === "retry") {
      const msgId = Number(body.message_id);
      const [mRows] = await db.query("SELECT * FROM whatsapp_messages WHERE id = ? LIMIT 1", [msgId]);
      const msg = mRows[0];
      if (!msg) return NextResponse.json({ success: false, error: "Message not found" }, { status: 404 });
      const [cRows] = await db.query("SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1", [msg.conversation_id]);
      const conv = cRows[0];
      if (!conv || !canAccessConversationRow(scope, session, conv)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
      const account = await getActiveWhatsAppAccount(db);
      const sendRes = await sendMetaWhatsAppMessage({
        account,
        toPhone: conv.phone_normalized,
        type: msg.message_type,
        body: msg.body,
        mediaUrl: msg.media_url,
        filename: msg.media_filename,
        templateName: msg.template_name,
        templateLanguage: msg.template_language || "en",
      });
      await db.query(
        "UPDATE whatsapp_messages SET meta_message_id = COALESCE(?, meta_message_id), status = ?, error_code = ?, error_message = ? WHERE id = ?",
        [
          sendRes.metaMessageId || null,
          sendRes.ok ? "sent" : "failed",
          sendRes.ok ? null : sendRes.errorCode,
          sendRes.ok ? null : sendRes.errorMessage,
          msg.id,
        ]
      );
      const [updated] = await db.query("SELECT * FROM whatsapp_messages WHERE id = ? LIMIT 1", [msg.id]);
      return NextResponse.json({ success: sendRes.ok, message: updated[0], error: sendRes.ok ? undefined : sendRes.errorMessage });
    }

    // Resolve or create conversation
    let conversation = null;
    if (body.conversation_id) {
      const [rows] = await db.query(
        "SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1",
        [Number(body.conversation_id)]
      );
      conversation = rows[0] || null;
    } else if (body.lead_id) {
      const [rows] = await db.query(
        "SELECT * FROM whatsapp_conversations WHERE lead_id = ? ORDER BY id DESC LIMIT 1",
        [String(body.lead_id)]
      );
      conversation = rows[0] || null;
      if (!conversation) {
        const [lRows] = await db.query(
          "SELECT id, name, mobile, counsellor_id, counsellor, unit_id, center FROM leads WHERE id = ? LIMIT 1",
          [String(body.lead_id)]
        );
        const lead = lRows[0];
        if (!lead) return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
        const phone = normalizeWaPhone(body.phone || lead.mobile || "");
        if (!phone) return NextResponse.json({ success: false, error: "Lead has no valid phone number" }, { status: 400 });
        await db.query(
          `INSERT INTO whatsapp_contacts (phone_normalized, display_phone, profile_name)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE profile_name = IF(profile_name IS NULL OR profile_name = '', VALUES(profile_name), profile_name)`,
          [phone, `+${phone}`, lead.name || ""]
        );
        const [ctRows] = await db.query("SELECT id FROM whatsapp_contacts WHERE phone_normalized = ? LIMIT 1", [phone]);
        const [ins] = await db.query(
          `INSERT INTO whatsapp_conversations
             (contact_id, phone_normalized, lead_id, student_name,
              assigned_counsellor_id, assigned_counsellor_name, unit_id, unit_name, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
          [
            ctRows[0].id,
            phone,
            lead.id,
            lead.name || `+${phone}`,
            lead.counsellor_id || (session.role === "Counsellor" ? session.id : null),
            lead.counsellor || session.name || null,
            lead.unit_id || session.unit_id || null,
            lead.center || session.unit_name || null,
          ]
        );
        const [newConv] = await db.query("SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1", [ins.insertId]);
        conversation = newConv[0];
      }
    }

    if (!conversation) {
      return NextResponse.json({ success: false, error: "Conversation not found" }, { status: 404 });
    }
    if (!canAccessConversationRow(scope, session, conversation)) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    // Opt-out check
    const [ctRows] = await db.query("SELECT opted_in FROM whatsapp_contacts WHERE id = ? LIMIT 1", [conversation.contact_id]);
    if (ctRows[0] && Number(ctRows[0].opted_in) === 0) {
      return NextResponse.json(
        { success: false, error: "Student has opted out of WhatsApp messages." },
        { status: 400 }
      );
    }

    const msgType = String(body.type || "text").toLowerCase();
    const textBody = String(body.body || "").trim();
    const mediaUrl = String(body.media_url || "").trim();
    const mediaFilename = String(body.media_filename || "").trim();
    const templateName = String(body.template_name || "").trim();
    const templateLanguage = String(body.template_language || "en").trim();
    const templateComponents = Array.isArray(body.template_components) ? body.template_components : [];

    // Enforce Meta 24-hour customer service window for free-form messages
    const windowOpen = Boolean(
      conversation.window_expires_at &&
        new Date(conversation.window_expires_at).getTime() > Date.now()
    );
    if (msgType !== "template" && !windowOpen) {
      return NextResponse.json(
        {
          success: false,
          code: "WINDOW_CLOSED",
          error:
            "24-hour WhatsApp customer service window is closed. Send an approved template message to re-open the conversation.",
        },
        { status: 400 }
      );
    }

    if (msgType === "text" && !textBody) {
      return NextResponse.json({ success: false, error: "Message text is required" }, { status: 400 });
    }
    if (msgType === "template" && !templateName) {
      return NextResponse.json({ success: false, error: "Template name is required" }, { status: 400 });
    }
    if ((msgType === "image" || msgType === "document" || msgType === "audio") && !mediaUrl) {
      return NextResponse.json({ success: false, error: "Media URL is required" }, { status: 400 });
    }

    const account = await getActiveWhatsAppAccount(db);
    const sendRes = await sendMetaWhatsAppMessage({
      account,
      toPhone: conversation.phone_normalized,
      type: msgType,
      body: textBody,
      mediaUrl,
      mediaCaption: textBody,
      filename: mediaFilename,
      templateName,
      templateLanguage,
      templateComponents,
    });

    const preview =
      msgType === "template"
        ? `[Template: ${templateName}]${textBody ? ` ${textBody}` : ""}`
        : textBody || `[${msgType} sent]`;

    const [insMsg] = await db.query(
      `INSERT INTO whatsapp_messages
         (meta_message_id, conversation_id, lead_id, direction, message_type,
          body, media_url, media_filename, template_name, template_language,
          sender_user_id, sender_name, sender_role, status, error_code, error_message, raw_payload)
       VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sendRes.metaMessageId || null,
        conversation.id,
        conversation.lead_id || null,
        msgType,
        preview,
        mediaUrl || null,
        mediaFilename || null,
        templateName || null,
        templateName ? templateLanguage : null,
        session.id,
        session.name || "User",
        session.role || "Counsellor",
        sendRes.ok ? "sent" : "failed",
        sendRes.ok ? null : sendRes.errorCode,
        sendRes.ok ? null : sendRes.errorMessage,
        JSON.stringify(sendRes.raw || {}),
      ]
    );

    await db.query(
      `UPDATE whatsapp_conversations
       SET last_message_preview = ?,
           last_message_direction = 'outbound',
           last_message_at = NOW(),
           first_response_at = COALESCE(first_response_at, NOW()),
           unread_count = 0
       WHERE id = ?`,
      [preview.slice(0, 300), conversation.id]
    );

    if (conversation.lead_id) {
      await syncWhatsAppToLeadTimeline(db, conversation.lead_id, {
        event: sendRes.ok
          ? msgType === "template"
            ? `WhatsApp Template Sent (${templateName})`
            : `WhatsApp Reply Sent by ${session.name || session.role}`
          : "WhatsApp Message Failed",
        detail: sendRes.ok ? preview.slice(0, 280) : sendRes.errorMessage,
        actor: session.name || session.role,
      });
    }

    await logWhatsAppAudit(db, {
      conversationId: conversation.id,
      leadId: conversation.lead_id,
      actor: session,
      action: sendRes.ok ? "message_sent" : "message_failed",
      details: sendRes.ok ? preview.slice(0, 200) : sendRes.errorMessage,
    });

    const [createdRows] = await db.query(
      "SELECT * FROM whatsapp_messages WHERE id = ? LIMIT 1",
      [insMsg.insertId]
    );

    return NextResponse.json(
      {
        success: sendRes.ok,
        message: createdRows[0],
        error: sendRes.ok ? undefined : sendRes.errorMessage,
      },
      { status: sendRes.ok ? 200 : 502 }
    );
  } catch (error) {
    console.error("POST /api/whatsapp/messages error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
