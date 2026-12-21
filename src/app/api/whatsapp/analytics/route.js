import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import { getSessionFromRequest, getWhatsAppAccessScope } from "@/lib/whatsapp";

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
      return NextResponse.json({ success: false, error: "WhatsApp access disabled." }, { status: 403 });
    }

    const where = [];
    const params = [];
    if (scope.role === "UnitHead") {
      if (scope.monitoring && scope.unitIds.length > 0) {
        where.push(`unit_id IN (${scope.unitIds.map(() => "?").join(", ")})`);
        params.push(...scope.unitIds);
      } else {
        where.push("assigned_counsellor_id = ?");
        params.push(session.id);
      }
    } else if (scope.role === "Counsellor") {
      where.push("assigned_counsellor_id = ?");
      params.push(session.id);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    const [convSummary] = await db.query(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed,
         SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread,
         SUM(CASE WHEN assigned_counsellor_id IS NULL OR assigned_counsellor_id = 0 THEN 1 ELSE 0 END) AS unassigned,
         SUM(CASE WHEN next_followup_at IS NOT NULL THEN 1 ELSE 0 END) AS followups_pending,
         SUM(CASE WHEN last_message_direction = 'inbound' AND status = 'open' THEN 1 ELSE 0 END) AS unanswered,
         AVG(CASE WHEN first_response_at IS NOT NULL AND last_inbound_at IS NOT NULL AND first_response_at >= last_inbound_at
             THEN TIMESTAMPDIFF(MINUTE, last_inbound_at, first_response_at) ELSE NULL END) AS avg_first_response_mins
       FROM whatsapp_conversations ${whereSql}`,
      params
    );

    const [msgSummary] = await db.query(
      `SELECT
         SUM(CASE WHEN m.direction = 'outbound' THEN 1 ELSE 0 END) AS sent,
         SUM(CASE WHEN m.direction = 'inbound' THEN 1 ELSE 0 END) AS received,
         SUM(CASE WHEN m.status = 'failed' THEN 1 ELSE 0 END) AS failed
       FROM whatsapp_messages m
       INNER JOIN whatsapp_conversations c ON m.conversation_id = c.id
       ${whereSql.replace(/\b(unit_id|assigned_counsellor_id)\b/g, "c.$1")}`,
      params
    );

    const [byCounsellor] = await db.query(
      `SELECT COALESCE(assigned_counsellor_name, 'Unassigned') AS name,
              COUNT(*) AS conversations,
              SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread
       FROM whatsapp_conversations ${whereSql}
       GROUP BY COALESCE(assigned_counsellor_name, 'Unassigned')
       ORDER BY conversations DESC
       LIMIT 20`,
      params
    );

    const [byUnit] = await db.query(
      `SELECT COALESCE(unit_name, 'Unassigned') AS name,
              COUNT(*) AS conversations,
              SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread
       FROM whatsapp_conversations ${whereSql}
       GROUP BY COALESCE(unit_name, 'Unassigned')
       ORDER BY conversations DESC
       LIMIT 20`,
      params
    );

    return NextResponse.json({
      success: true,
      summary: {
        totalConversations: Number(convSummary[0]?.total || 0),
        activeConversations: Number(convSummary[0]?.active || 0),
        closedConversations: Number(convSummary[0]?.closed || 0),
        unreadConversations: Number(convSummary[0]?.unread || 0),
        unassignedConversations: Number(convSummary[0]?.unassigned || 0),
        followupsPending: Number(convSummary[0]?.followups_pending || 0),
        unanswered: Number(convSummary[0]?.unanswered || 0),
        avgFirstResponseMins: Math.round(Number(convSummary[0]?.avg_first_response_mins || 0)),
        messagesSent: Number(msgSummary[0]?.sent || 0),
        messagesReceived: Number(msgSummary[0]?.received || 0),
        messagesFailed: Number(msgSummary[0]?.failed || 0),
      },
      byCounsellor,
      byUnit,
    });
  } catch (error) {
    console.error("GET /api/whatsapp/analytics error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
