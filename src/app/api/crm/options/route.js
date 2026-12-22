import { NextResponse } from "next/server";
import { getDbPool, initDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await initDatabase();
    const db = getDbPool();

    // Fetch active colleges, courses, units, counsellors, and sources
    const [colleges] = await db.query(
      "SELECT id, name FROM colleges WHERE is_active = 1 ORDER BY name ASC"
    );
    const [courses] = await db.query(
      "SELECT id, name, college_id FROM courses WHERE is_active = 1 ORDER BY name ASC"
    );
    const [units] = await db.query(
      `SELECT u.id, u.name, u.round_robin_enabled, u.head_user_id, usr.name AS head_name
       FROM units u
       LEFT JOIN users usr ON u.head_user_id = usr.id
       WHERE u.is_active = 1
       ORDER BY u.name ASC`
    );
    const [counsellors] = await db.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         COALESCE(
           u.unit_id,
           (SELECT un2.id FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1 ORDER BY un2.id ASC LIMIT 1)
         ) AS unit_id,
         COALESCE(
           un.name,
           (SELECT GROUP_CONCAT(un2.name ORDER BY un2.name ASC SEPARATOR ', ') FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1)
         ) AS unit_name,
         u.role,
         GREATEST(
           COALESCE(un.allow_lead_revenue, 0),
           COALESCE((SELECT MAX(un2.allow_lead_revenue) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
         ) AS unit_allow_lead_revenue,
         COALESCE(u.performance_tracking, 0) AS performance_tracking
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id
       WHERE u.role IN ('Admin', 'UnitHead', 'Counsellor') AND u.is_active = 1
       ORDER BY FIELD(u.role, 'Admin', 'UnitHead', 'Counsellor'), u.name ASC, u.id ASC`
    );
    let sources = [];
    try {
      const [sourcesRows] = await db.query(
        "SELECT id, name FROM sources WHERE is_active = 1 ORDER BY name ASC"
      );
      sources = sourcesRows;
    } catch (err) {
      console.warn("Could not fetch sources:", err.message);
    }
    let statuses = [];
    try {
      const [statusRows] = await db.query(
        "SELECT id, name, description, color_key, admin_only, sort_order FROM lead_statuses WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"
      );
      let subRows = [];
      try {
        const [subs] = await db.query(
          "SELECT id, stage_id, name, sort_order FROM lead_sub_stages WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"
        );
        subRows = subs;
      } catch {}
      const subMap = new Map();
      for (const s of subRows) {
        const sid = Number(s.stage_id);
        if (!subMap.has(sid)) subMap.set(sid, []);
        subMap.get(sid).push(s);
      }
      statuses = statusRows.map((st) => ({
        ...st,
        sub_stages: subMap.get(Number(st.id)) || [],
      }));
    } catch (err) {
      console.warn("Could not fetch lead_statuses:", err.message);
    }

    return NextResponse.json({
      success: true,
      colleges: colleges.map((c) => c.name),
      courses: courses.map((c) => c.name),
      rawCourses: courses, // { id, name, college_id } for college-specific filtering if needed
      rawColleges: colleges,
      units: units.map((u) => u.name),
      rawUnits: units,
      counsellors: counsellors.map((c) => c.name),
      rawCounsellors: counsellors,
      sources: sources.map((s) => s.name),
      rawSources: sources,
      statuses: statuses.map((s) => s.name),
      rawStatuses: statuses,
    });
  } catch (error) {
    console.error("GET /api/crm/options error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
