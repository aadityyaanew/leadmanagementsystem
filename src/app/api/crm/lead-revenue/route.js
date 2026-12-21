import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ALLOWED_FEES_TYPES = ["Semester", "Annual", "Total Fees"];
const ALLOWED_PAYMENT_MODES = ["Self Payment", "Loan"];
const ALLOWED_INTAKES = ["Jan Intake", "July Intake"];

async function getSession(request) {
  let cookieVal = request.cookies.get(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

async function canUseRevenueTab(db, session) {
  if (!session?.id) return false;
  if (session.role === "Admin") return true;
  const [rows] = await db.query(
    `SELECT
       GREATEST(
         COALESCE(un.allow_lead_revenue, 0),
         COALESCE((SELECT MAX(un2.allow_lead_revenue) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
       ) AS allowed
     FROM users u
     LEFT JOIN units un ON u.unit_id = un.id
     WHERE u.id = ? AND u.is_active = 1
     LIMIT 1`,
    [session.id]
  );
  return Number(rows[0]?.allowed) === 1;
}

async function appendLeadTimeline(db, leadId, entry) {
  try {
    const [rows] = await db.query(
      "SELECT timeline FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    if (!rows[0]) return;
    let timeline = [];
    try {
      timeline = typeof rows[0].timeline === "string"
        ? JSON.parse(rows[0].timeline || "[]")
        : Array.isArray(rows[0].timeline)
          ? rows[0].timeline
          : [];
    } catch {
      timeline = [];
    }
    timeline.unshift(entry);
    await db.query(
      "UPDATE leads SET timeline = ?, last_activity = ? WHERE id = ?",
      [JSON.stringify(timeline), new Date().toISOString(), leadId]
    );
  } catch (err) {
    console.warn("Could not append revenue timeline event:", err.message);
  }
}

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const allowed = await canUseRevenueTab(db, session);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Revenue tab is not enabled for your unit." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const leadId = String(searchParams.get("leadId") || "").trim();
    if (!leadId) {
      return NextResponse.json({ success: false, error: "leadId is required" }, { status: 400 });
    }

    const [rows] = await db.query(
      `SELECT * FROM lead_revenues
       WHERE lead_id = ?
       ORDER BY created_at DESC, id DESC`,
      [leadId]
    );

    return NextResponse.json({ success: true, revenues: rows });
  } catch (error) {
    console.error("GET /api/crm/lead-revenue error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const allowed = await canUseRevenueTab(db, session);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Revenue tab is not enabled for your unit." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const leadId = String(body.lead_id || body.leadId || "").trim();
    const college = String(body.college || "").trim();
    const course = String(body.course || "").trim();
    const feesType = String(body.fees_type || body.feesType || "").trim();
    const paymentMode = String(body.payment_mode || body.paymentMode || "").trim();
    const amountInr = Number(body.amount_inr ?? body.amountInr ?? 0);
    const intake = String(body.intake || "").trim();
    const intakeYear = Number(body.intake_year || body.intakeYear || new Date().getFullYear());
    const notes = String(body.notes || "").trim();

    if (!leadId) {
      return NextResponse.json({ success: false, error: "lead_id is required" }, { status: 400 });
    }
    if (!college) {
      return NextResponse.json({ success: false, error: "College is required" }, { status: 400 });
    }
    if (!course) {
      return NextResponse.json({ success: false, error: "Course is required" }, { status: 400 });
    }
    if (!ALLOWED_FEES_TYPES.includes(feesType)) {
      return NextResponse.json({ success: false, error: "Fees type must be Semester, Annual, or Total Fees" }, { status: 400 });
    }
    if (!ALLOWED_PAYMENT_MODES.includes(paymentMode)) {
      return NextResponse.json({ success: false, error: "Payment mode must be Self Payment or Loan" }, { status: 400 });
    }
    if (!Number.isFinite(amountInr) || amountInr <= 0) {
      return NextResponse.json({ success: false, error: "Amount (INR) must be greater than 0" }, { status: 400 });
    }
    if (!ALLOWED_INTAKES.includes(intake)) {
      return NextResponse.json({ success: false, error: "Intake must be Jan Intake or July Intake" }, { status: 400 });
    }
    if (!Number.isFinite(intakeYear) || intakeYear < 2020 || intakeYear > 2100) {
      return NextResponse.json({ success: false, error: "Valid intake year is required" }, { status: 400 });
    }

    const [leadRows] = await db.query(
      "SELECT id, name, unit_id, center, counsellor, counsellor_id FROM leads WHERE id = ? LIMIT 1",
      [leadId]
    );
    if (!leadRows[0]) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }
    const lead = leadRows[0];

    const [result] = await db.query(
      `INSERT INTO lead_revenues
        (lead_id, lead_name, unit_id, unit_name, counsellor_id, counsellor_name,
         college, course, fees_type, payment_mode, amount_inr, intake, intake_year,
         notes, status, admission_approved,
         submitted_by_id, submitted_by_name, submitted_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 0, ?, ?, ?)`,
      [
        lead.id,
        lead.name || null,
        lead.unit_id || session.unit_id || null,
        lead.center || session.unit_name || null,
        lead.counsellor_id || (session.role === "Counsellor" ? session.id : null),
        lead.counsellor || session.name || null,
        college,
        course,
        feesType,
        paymentMode,
        amountInr,
        intake,
        intakeYear,
        notes || null,
        session.id,
        session.name || "User",
        session.role || "Counsellor",
      ]
    );

    const formattedAmt = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(amountInr);

    await appendLeadTimeline(db, lead.id, {
      date: new Date().toISOString(),
      event: "Revenue Submitted for Approval",
      detail: `${formattedAmt} (${feesType} · ${paymentMode}) for ${college} - ${course} · ${intake} ${intakeYear}`,
      actor: session.name || session.role,
    });

    const [createdRows] = await db.query(
      "SELECT * FROM lead_revenues WHERE id = ? LIMIT 1",
      [result.insertId]
    );

    return NextResponse.json({ success: true, revenue: createdRows[0] });
  } catch (error) {
    console.error("POST /api/crm/lead-revenue error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const session = await getSession(request);
    if (!session || session.role !== "Admin") {
      return NextResponse.json(
        { success: false, error: "Only Super Admin can approve or reject revenue details." },
        { status: 403 }
      );
    }
    await initDatabase();
    const db = getDbPool();

    const body = await request.json();
    const id = Number(body.id);
    const action = String(body.action || "").toLowerCase(); // "approve" | "reject"
    const rejectionReason = String(body.rejection_reason || body.rejectionReason || "").trim();
    const admissionApproved = body.admission_approved === undefined ? 1 : (body.admission_approved ? 1 : 0);

    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ success: false, error: "Valid id is required" }, { status: 400 });
    }
    if (action !== "approve" && action !== "reject" && action !== "cancel") {
      return NextResponse.json({ success: false, error: "action must be 'approve', 'reject', or 'cancel'" }, { status: 400 });
    }

    const [rows] = await db.query("SELECT * FROM lead_revenues WHERE id = ? LIMIT 1", [id]);
    if (!rows[0]) {
      return NextResponse.json({ success: false, error: "Revenue record not found" }, { status: 404 });
    }
    const record = rows[0];

    if (action === "approve") {
      await db.query(
        `UPDATE lead_revenues
         SET status = 'Approved',
             admission_approved = ?,
             approved_by_id = ?,
             approved_by_name = ?,
             approved_at = NOW(),
             rejection_reason = NULL
         WHERE id = ?`,
        [admissionApproved, session.id, session.name || "Super Admin", id]
      );

      if (admissionApproved) {
        let approvedStatusName = "Admission Approved";
        try {
          const [stRows] = await db.query(
            "SELECT name FROM lead_statuses WHERE LOWER(TRIM(name)) = 'admission approved' LIMIT 1"
          );
          if (stRows[0]?.name) approvedStatusName = stRows[0].name;
        } catch {}

        await db.query(
          "UPDATE leads SET revenue_locked = 1, status = ? WHERE id = ?",
          [approvedStatusName, record.lead_id]
        );
      }

      await appendLeadTimeline(db, record.lead_id, {
        date: new Date().toISOString(),
        event: admissionApproved ? "Admission & Revenue Approved" : "Revenue Approved",
        detail: `₹${Number(record.amount_inr).toLocaleString("en-IN")} (${record.fees_type} · ${record.payment_mode}) · ${record.intake} ${record.intake_year}${admissionApproved ? " — counted in Achievements" : ""}`,
        actor: session.name || "Super Admin",
      });
    } else if (action === "cancel") {
      const cancelNote = rejectionReason || "Cancelled / Refunded by Admin";
      await db.query(
        `UPDATE lead_revenues
         SET status = 'Cancelled',
             admission_approved = 0,
             approved_by_id = ?,
             approved_by_name = ?,
             rejection_reason = ?
         WHERE id = ?`,
        [session.id, session.name || "Super Admin", cancelNote, id]
      );

      const [remainingApproved] = await db.query(
        "SELECT COUNT(*) AS cnt FROM lead_revenues WHERE lead_id = ? AND status = 'Approved' AND admission_approved = 1",
        [record.lead_id]
      );
      if (Number(remainingApproved[0]?.cnt || 0) === 0) {
        await db.query("UPDATE leads SET revenue_locked = 0 WHERE id = ?", [record.lead_id]);
      }

      await appendLeadTimeline(db, record.lead_id, {
        date: new Date().toISOString(),
        event: "Revenue Cancelled / Refunded",
        detail: `₹${Number(record.amount_inr).toLocaleString("en-IN")} (${record.intake} ${record.intake_year}) — ${cancelNote}`,
        actor: session.name || "Super Admin",
      });
    } else {
      await db.query(
        `UPDATE lead_revenues
         SET status = 'Rejected',
             admission_approved = 0,
             approved_by_id = ?,
             approved_by_name = ?,
             approved_at = NULL,
             rejection_reason = ?
         WHERE id = ?`,
        [session.id, session.name || "Super Admin", rejectionReason || "Rejected by Admin", id]
      );

      await appendLeadTimeline(db, record.lead_id, {
        date: new Date().toISOString(),
        event: "Revenue Rejected",
        detail: `₹${Number(record.amount_inr).toLocaleString("en-IN")} (${record.intake} ${record.intake_year})${rejectionReason ? ` — Reason: ${rejectionReason}` : ""}`,
        actor: session.name || "Super Admin",
      });
    }

    const [updatedRows] = await db.query("SELECT * FROM lead_revenues WHERE id = ? LIMIT 1", [id]);
    return NextResponse.json({ success: true, revenue: updatedRows[0] });
  } catch (error) {
    console.error("PATCH /api/crm/lead-revenue error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ success: false, error: "Valid id is required" }, { status: 400 });
    }

    const [rows] = await db.query("SELECT * FROM lead_revenues WHERE id = ? LIMIT 1", [id]);
    if (!rows[0]) {
      return NextResponse.json({ success: false, error: "Revenue record not found" }, { status: 404 });
    }
    const record = rows[0];
    const isOwnerPending =
      Number(record.submitted_by_id) === Number(session.id) && record.status === "Pending";

    if (session.role !== "Admin" && !isOwnerPending) {
      return NextResponse.json({ success: false, error: "Unauthorized to delete this revenue entry" }, { status: 403 });
    }

    await db.query("DELETE FROM lead_revenues WHERE id = ?", [id]);
    const [remainingApproved] = await db.query(
      "SELECT COUNT(*) AS cnt FROM lead_revenues WHERE lead_id = ? AND status = 'Approved' AND admission_approved = 1",
      [record.lead_id]
    );
    if (Number(remainingApproved[0]?.cnt || 0) === 0) {
      await db.query("UPDATE leads SET revenue_locked = 0 WHERE id = ?", [record.lead_id]);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/crm/lead-revenue error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
