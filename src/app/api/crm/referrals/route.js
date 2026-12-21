import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function getSessionFromRequest(request) {
  let session = null;
  try {
    const cookieVal = request.cookies?.get?.(SESSION_COOKIE)?.value;
    if (cookieVal) session = parseSessionCookie(cookieVal);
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

/**
 * GET /api/crm/referrals
 * - ?leadId=<id>  : returns referee leads under a specific referrer lead
 * - ?all=1        : (Admin only) returns full referral tracking data across
 *                   all units, counsellors, unit heads, admins, and statuses
 */
export async function GET(request) {
  try {
    await initDatabase();
    const db = getDbPool();
    const session = await getSessionFromRequest(request);

    if (!session) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const leadId = (searchParams.get("leadId") || "").trim();
    const wantsAll = searchParams.get("all") === "1";

    if (wantsAll) {
      if (session.role !== "Admin") {
        return NextResponse.json(
          { success: false, error: "Admin access required" },
          { status: 403 }
        );
      }

      const [rows] = await db.query(
        `SELECT
           l.id,
           l.name,
           l.email,
           l.mobile,
           l.college,
           l.course,
           l.center,
           l.unit_id,
           l.counsellor,
           l.counsellor_id,
           l.status,
           l.source,
           l.referred_by_lead_id,
           l.referred_by_name,
           l.punchDate,
           COALESCE(
             NULLIF(l.center, ''),
             un.name,
             (SELECT ou.name FROM units ou WHERE ou.id = u_id.unit_id LIMIT 1),
             ''
           ) AS resolved_unit_name,
           COALESCE(NULLIF(l.counsellor, ''), u_id.name, 'Unassigned') AS owner_live_name,
           CASE
             WHEN u_id.id IS NOT NULL AND LOWER(TRIM(COALESCE(l.counsellor, u_id.name))) = LOWER(TRIM(u_id.name))
               THEN u_id.role
             ELSE (
               SELECT u2.role
               FROM users u2
               WHERE LOWER(TRIM(u2.name)) = LOWER(TRIM(l.counsellor))
               ORDER BY (u2.unit_id = l.unit_id) DESC, (u2.is_active = 1) DESC, u2.id ASC
               LIMIT 1
             )
           END AS owner_role,
           ref.name AS referrer_live_name,
           ref.mobile AS referrer_mobile
         FROM leads l
         LEFT JOIN units un ON l.unit_id = un.id
         LEFT JOIN users u_id ON l.counsellor_id = u_id.id
         LEFT JOIN leads ref ON l.referred_by_lead_id = ref.id
         WHERE LOWER(COALESCE(l.source, '')) = 'referral'
            OR (l.referred_by_lead_id IS NOT NULL AND l.referred_by_lead_id != '')
         ORDER BY l.punchDate DESC`
      );

      const referrals = rows.map((r) => {
        const ownerName = r.owner_live_name || r.counsellor || "Unassigned";
        const ownerRole = r.owner_role || (r.counsellor ? "Counsellor" : "");
        const isAdminOwner = ownerRole === "Admin" && ownerName !== "Unassigned";
        const hasUnit = !isAdminOwner && Boolean(r.resolved_unit_name);
        // Admins are not aligned under any unit — show the Admin's name as the unit.
        const unitName = isAdminOwner
          ? ownerName
          : hasUnit
          ? r.resolved_unit_name
          : "Unassigned";

        return {
          id: r.id,
          name: r.name,
          email: r.email || "",
          mobile: r.mobile || "",
          college: r.college || "",
          course: r.course || "",
          status: r.status || "New Lead",
          source: r.source || "Referral",
          unitName,
          hasActualUnit: hasUnit,
          ownerName,
          ownerRole,
          referredByLeadId: r.referred_by_lead_id || "",
          referredByName: r.referrer_live_name || r.referred_by_name || "",
          referredByMobile: r.referrer_mobile || "",
          punchDate: r.punchDate,
        };
      });

      const referrerSet = new Set();
      const unitSet = new Set();
      const actualUnitSet = new Set();
      const ownerSet = new Set();
      const statusCounts = {};

      for (const r of referrals) {
        if (r.referredByLeadId) referrerSet.add(r.referredByLeadId);
        else if (r.referredByName) referrerSet.add(r.referredByName);
        if (r.unitName) unitSet.add(r.unitName);
        if (r.hasActualUnit && r.unitName) actualUnitSet.add(r.unitName);
        if (r.ownerName) ownerSet.add(r.ownerName);
        statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
      }

      return NextResponse.json({
        success: true,
        referrals,
        stats: {
          totalReferrals: referrals.length,
          totalReferrers: referrerSet.size,
          totalUnits: actualUnitSet.size,
          totalOwners: Array.from(ownerSet).filter((o) => o !== "Unassigned").length,
          statusCounts,
        },
        filters: {
          units: Array.from(unitSet).sort(),
          owners: Array.from(ownerSet).sort(),
          statuses: Object.keys(statusCounts).sort(),
        },
      });
    }

    let referrals = [];
    if (leadId) {
      const [rows] = await db.query(
        `SELECT id, name, email, mobile, college, course, center, counsellor,
                status, source, referred_by_lead_id, referred_by_name, punchDate
         FROM leads
         WHERE referred_by_lead_id = ?
         ORDER BY punchDate DESC`,
        [leadId]
      );
      referrals = rows;
    }

    const [[totalRow]] = await db.query(
      `SELECT
         COUNT(*) AS totalReferrals,
         COUNT(DISTINCT NULLIF(referred_by_lead_id, '')) AS totalReferrers
       FROM leads
       WHERE LOWER(COALESCE(source, '')) = 'referral'
          OR (referred_by_lead_id IS NOT NULL AND referred_by_lead_id != '')`
    );

    return NextResponse.json({
      success: true,
      referrals,
      stats: {
        totalReferrals: Number(totalRow?.totalReferrals || 0),
        totalReferrers: Number(totalRow?.totalReferrers || 0),
      },
    });
  } catch (error) {
    console.error("GET /api/crm/referrals error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
