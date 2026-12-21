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
      "SELECT id, name, round_robin_enabled FROM units WHERE is_active = 1 ORDER BY name ASC"
    );
    const [counsellors] = await db.query(
      "SELECT id, name, unit_id, role FROM users WHERE role IN ('Admin', 'UnitHead', 'Counsellor') AND is_active = 1 ORDER BY FIELD(role, 'Admin', 'UnitHead', 'Counsellor'), name ASC"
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
      statuses = statusRows;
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
