import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getSessionFromRequest,
  getWhatsAppAccessScope,
  canAccessConversationRow,
  syncWhatsAppToLeadTimeline,
  logWhatsAppAudit,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function PATCH(request, { params }) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();
    const scope = await getWhatsAppAccessScope(db, session);
    if (!scope.allowed) {
      return NextResponse.json({ success: false, error: "WhatsApp access disabled." }, { status: 403 });
    }

    const { id } = await params;
    const convId = Number(id);
    if (!Number.isFinite(convId) || convId <= 0) {
      return NextResponse.json({ success: false, error: "Invalid conversation ID" }, { status: 400 });
    }

    const [rows] = await db.query(
      "SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1",
      [convId]
    );
    const conv = rows[0];
    if (!conv) {
      return NextResponse.json({ success: false, error: "Conversation not found" }, { status: 404 });
    }
    if (!canAccessConversationRow(scope, session, conv)) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const action = String(body.action || "").trim();

    if (action === "markRead") {
      await db.query("UPDATE whatsapp_conversations SET unread_count = 0 WHERE id = ?", [convId]);
    } else if (action === "markUnread") {
      await db.query("UPDATE whatsapp_conversations SET unread_count = GREATEST(unread_count, 1) WHERE id = ?", [convId]);
    } else if (action === "close") {
      await db.query("UPDATE whatsapp_conversations SET status = 'closed' WHERE id = ?", [convId]);
      await logWhatsAppAudit(db, { conversationId: convId, leadId: conv.lead_id, actor: session, action: "closed", details: "Conversation closed" });
      await syncWhatsAppToLeadTimeline(db, conv.lead_id, {
        event: "WhatsApp Conversation Closed",
        detail: `Closed by ${session.name || session.role}`,
        actor: session.name || session.role,
      });
    } else if (action === "reopen") {
      await db.query("UPDATE whatsapp_conversations SET status = 'open' WHERE id = ?", [convId]);
      await logWhatsAppAudit(db, { conversationId: convId, leadId: conv.lead_id, actor: session, action: "reopened", details: "Conversation reopened" });
    } else if (action === "setFollowUp") {
      const dt = body.next_followup_at ? new Date(body.next_followup_at) : null;
      await db.query("UPDATE whatsapp_conversations SET next_followup_at = ? WHERE id = ?", [dt, convId]);
      await syncWhatsAppToLeadTimeline(db, conv.lead_id, {
        event: "WhatsApp Follow-up Scheduled",
        detail: dt ? `Scheduled for ${dt.toLocaleString("en-IN")}` : "Follow-up cleared",
        actor: session.name || session.role,
      });
    } else if (action === "transfer") {
      if (scope.role === "Counsellor") {
        return NextResponse.json({ success: false, error: "Counsellors cannot transfer conversations" }, { status: 403 });
      }
      const nextUnitId = body.unit_id ? Number(body.unit_id) : conv.unit_id;
      const nextCounsellorId = body.counsellor_id ? Number(body.counsellor_id) : null;
      let nextUnitName = conv.unit_name;
      let nextCounsellorName = null;

      if (scope.role === "UnitHead" && nextUnitId && !scope.unitIds.includes(nextUnitId)) {
        return NextResponse.json({ success: false, error: "Cannot transfer outside your authorized unit" }, { status: 403 });
      }

      if (nextUnitId) {
        const [uRows] = await db.query("SELECT name FROM units WHERE id = ? LIMIT 1", [nextUnitId]);
        if (uRows[0]?.name) nextUnitName = uRows[0].name;
      }
      if (nextCounsellorId) {
        const [cRows] = await db.query("SELECT name FROM users WHERE id = ? LIMIT 1", [nextCounsellorId]);
        if (cRows[0]?.name) nextCounsellorName = cRows[0].name;
      }

      await db.query(
        `UPDATE whatsapp_conversations
         SET unit_id = ?, unit_name = ?,
             assigned_counsellor_id = ?, assigned_counsellor_name = ?
         WHERE id = ?`,
        [nextUnitId, nextUnitName, nextCounsellorId, nextCounsellorName, convId]
      );
      const detail = `Transferred to ${nextCounsellorName || "Unassigned"} (${nextUnitName || "Unit"})${body.reason ? ` — ${body.reason}` : ""}`;
      await logWhatsAppAudit(db, { conversationId: convId, leadId: conv.lead_id, actor: session, action: "transferred", details: detail });
      await syncWhatsAppToLeadTimeline(db, conv.lead_id, {
        event: "WhatsApp Conversation Transferred",
        detail,
        actor: session.name || session.role,
      });
    } else if (action === "addNote") {
      const noteText = String(body.note || "").trim();
      if (!noteText) {
        return NextResponse.json({ success: false, error: "Note text is required" }, { status: 400 });
      }
      await db.query(
        `INSERT INTO whatsapp_internal_notes
           (conversation_id, lead_id, author_id, author_name, author_role, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [convId, conv.lead_id || null, session.id, session.name || "User", session.role, noteText]
      );
      await logWhatsAppAudit(db, { conversationId: convId, leadId: conv.lead_id, actor: session, action: "internal_note", details: noteText.slice(0, 200) });
    } else if (action === "mapLead") {
      if (scope.role !== "Admin") {
        return NextResponse.json({ success: false, error: "Admin required to remap lead" }, { status: 403 });
      }
      const nextLeadId = String(body.lead_id || "").trim();
      const [lRows] = await db.query(
        "SELECT id, name, counsellor_id, counsellor, unit_id, center FROM leads WHERE id = ? LIMIT 1",
        [nextLeadId]
      );
      if (!lRows[0]) {
        return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
      }
      const lead = lRows[0];
      await db.query(
        `UPDATE whatsapp_conversations
         SET lead_id = ?, student_name = ?, ambiguous_match = 0,
             assigned_counsellor_id = COALESCE(?, assigned_counsellor_id),
             assigned_counsellor_name = COALESCE(?, assigned_counsellor_name),
             unit_id = COALESCE(?, unit_id),
             unit_name = COALESCE(?, unit_name)
         WHERE id = ?`,
        [lead.id, lead.name, lead.counsellor_id, lead.counsellor, lead.unit_id, lead.center, convId]
      );
      await logWhatsAppAudit(db, { conversationId: convId, leadId: lead.id, actor: session, action: "mapped_lead", details: `Explicitly mapped to Lead ${lead.id}` });
    } else {
      return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
    }

    const [updated] = await db.query("SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1", [convId]);
    const [notes] = await db.query(
      "SELECT * FROM whatsapp_internal_notes WHERE conversation_id = ? ORDER BY created_at DESC",
      [convId]
    );
    return NextResponse.json({ success: true, conversation: updated[0], notes });
  } catch (error) {
    console.error("PATCH /api/whatsapp/conversations/[id] error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
