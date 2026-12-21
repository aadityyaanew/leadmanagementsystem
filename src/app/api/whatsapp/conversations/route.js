import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";
import {
  getSessionFromRequest,
  getWhatsAppAccessScope,
  normalizeWaPhone,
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
    const category = String(searchParams.get("category") || "all").toLowerCase();
    const search = String(searchParams.get("search") || "").trim().toLowerCase();
    const unitFilter = String(searchParams.get("unitId") || "ALL");
    const counsellorFilter = String(searchParams.get("counsellorId") || "ALL");
    const statusFilter = String(searchParams.get("status") || "ALL");
    const readFilter = String(searchParams.get("read") || "ALL");

    const where = [];
    const params = [];

    if (scope.role === "UnitHead") {
      if (scope.monitoring && scope.unitIds.length > 0) {
        where.push(
          `(c.unit_id IN (${scope.unitIds.map(() => "?").join(", ")}) OR c.assigned_counsellor_id = ?)`
        );
        params.push(...scope.unitIds, session.id);
      } else {
        where.push("c.assigned_counsellor_id = ?");
        params.push(session.id);
      }
    } else if (scope.role === "Counsellor") {
      where.push("c.assigned_counsellor_id = ?");
      params.push(session.id);
    }

    if (unitFilter !== "ALL") {
      where.push("c.unit_id = ?");
      params.push(Number(unitFilter));
    }
    if (counsellorFilter !== "ALL") {
      where.push("c.assigned_counsellor_id = ?");
      params.push(Number(counsellorFilter));
    }
    if (statusFilter !== "ALL") {
      where.push("c.status = ?");
      params.push(statusFilter);
    }
    if (readFilter === "unread") {
      where.push("c.unread_count > 0");
    } else if (readFilter === "read") {
      where.push("c.unread_count = 0");
    }

    if (category === "mine") {
      where.push("c.assigned_counsellor_id = ?");
      params.push(session.id);
    } else if (category === "unassigned") {
      where.push("(c.assigned_counsellor_id IS NULL OR c.assigned_counsellor_id = 0)");
    } else if (category === "team") {
      where.push("c.assigned_counsellor_id IS NOT NULL AND c.assigned_counsellor_id != ?");
      params.push(session.id);
    } else if (category === "unread") {
      where.push("c.unread_count > 0");
    } else if (category === "open") {
      where.push("c.status = 'open'");
    } else if (category === "pending") {
      where.push("c.next_followup_at IS NOT NULL");
    } else if (category === "closed") {
      where.push("c.status = 'closed'");
    }

    if (search) {
      const like = `%${search}%`;
      where.push(
        `(LOWER(COALESCE(c.student_name, '')) LIKE ?
          OR LOWER(COALESCE(c.phone_normalized, '')) LIKE ?
          OR LOWER(COALESCE(c.lead_id, '')) LIKE ?
          OR LOWER(COALESCE(c.assigned_counsellor_name, '')) LIKE ?)`
      );
      params.push(like, like, like, like);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [rows] = await db.query(
      `SELECT c.*,
              l.status AS lead_status,
              l.college AS lead_college,
              l.course AS lead_course,
              ct.opted_in AS contact_opted_in,
              ct.profile_name AS contact_profile_name
       FROM whatsapp_conversations c
       LEFT JOIN leads l ON c.lead_id = l.id
       LEFT JOIN whatsapp_contacts ct ON c.contact_id = ct.id
       ${whereSql}
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC
       LIMIT 200`,
      params
    );

    const nowMs = Date.now();
    const conversations = rows.map((r) => ({
      ...r,
      window_open: Boolean(r.window_expires_at && new Date(r.window_expires_at).getTime() > nowMs),
    }));

    return NextResponse.json({
      success: true,
      conversations,
      scope: { role: scope.role, monitoring: scope.monitoring },
    });
  } catch (error) {
    console.error("GET /api/whatsapp/conversations error:", error);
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
    const leadId = String(body.lead_id || "").trim();
    if (!leadId) {
      return NextResponse.json({ success: false, error: "lead_id is required" }, { status: 400 });
    }

    const [leadRows] = await db.query(
      "SELECT id, name, mobile, counsellor, counsellor_id, unit_id, center FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    const lead = leadRows[0];
    if (!lead) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }

    const phone = normalizeWaPhone(body.phone || lead.mobile || "");
    if (!phone) {
      return NextResponse.json({ success: false, error: "Valid WhatsApp mobile number is required" }, { status: 400 });
    }

    const [existing] = await db.query(
      "SELECT * FROM whatsapp_conversations WHERE lead_id = ? ORDER BY id DESC LIMIT 1",
      [lead.id]
    );
    if (existing[0]) {
      return NextResponse.json({ success: true, conversation: existing[0] });
    }

    await db.query(
      `INSERT INTO whatsapp_contacts (phone_normalized, display_phone, profile_name)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE profile_name = IF(profile_name IS NULL OR profile_name = '', VALUES(profile_name), profile_name)`,
      [phone, `+${phone}`, lead.name || ""]
    );
    const [contactRows] = await db.query(
      "SELECT * FROM whatsapp_contacts WHERE phone_normalized = ? LIMIT 1",
      [phone]
    );

    const [ins] = await db.query(
      `INSERT INTO whatsapp_conversations
         (contact_id, phone_normalized, lead_id, student_name,
          assigned_counsellor_id, assigned_counsellor_name, unit_id, unit_name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
      [
        contactRows[0].id,
        phone,
        lead.id,
        lead.name || `+${phone}`,
        lead.counsellor_id || (session.role === "Counsellor" ? session.id : null),
        lead.counsellor || session.name || null,
        lead.unit_id || session.unit_id || null,
        lead.center || session.unit_name || null,
      ]
    );
    const [created] = await db.query(
      "SELECT * FROM whatsapp_conversations WHERE id = ? LIMIT 1",
      [ins.insertId]
    );
    return NextResponse.json({ success: true, conversation: created[0] });
  } catch (error) {
    console.error("POST /api/whatsapp/conversations error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
