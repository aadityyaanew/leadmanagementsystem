import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

/**
 * GET /api/auth/session
 * Returns the current server-side session from the cookie.
 * Validates against the database so inactive users or users belonging
 * to an inactive unit are immediately signed out.
 */
export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE);
    const session = parseSessionCookie(sessionCookie?.value);

    if (!session || !session.id) {
      return NextResponse.json({ authenticated: false, session: null });
    }

    // Live check that the user and their unit (for non-Admin roles) remain active
    try {
      const db = getDbPool();
      const [rows] = await db.query(
        `SELECT u.id, u.is_active, u.role, u.unit_id, u.phone, u.can_access_payout,
                u.performance_tracking,
                un.is_active AS unit_is_active, un.name AS unit_name,
                un.allow_lead_email AS unit_allow_lead_email,
                GREATEST(
                  COALESCE(un.allow_lead_revenue, 0),
                  COALESCE((SELECT MAX(un2.allow_lead_revenue) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
                ) AS unit_allow_lead_revenue,
                GREATEST(
                  COALESCE(un.allow_whatsapp, 0),
                  COALESCE((SELECT MAX(un2.allow_whatsapp) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
                ) AS unit_allow_whatsapp,
                GREATEST(
                  COALESCE(un.allow_sales_pitch, 0),
                  COALESCE((SELECT MAX(un2.allow_sales_pitch) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
                ) AS unit_allow_sales_pitch,
                GREATEST(
                  COALESCE(un.whatsapp_unit_head_monitoring, 0),
                  COALESCE((SELECT MAX(un2.whatsapp_unit_head_monitoring) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
                ) AS unit_wa_monitoring
         FROM users u
         LEFT JOIN units un ON u.unit_id = un.id
         WHERE u.id = ?
         LIMIT 1`,
        [session.id]
      );

      const user = rows[0];
      const userBlocked = !user || !Number(user.is_active);
      const unitBlocked =
        user &&
        user.role !== "Admin" &&
        user.unit_id &&
        Number(user.unit_is_active) === 0;

      if (userBlocked || unitBlocked) {
        const res = NextResponse.json({
          authenticated: false,
          session: null,
          blocked: true,
          reason: userBlocked ? "account_inactive" : "unit_inactive",
        });
        res.cookies.set(SESSION_COOKIE, "", {
          httpOnly: false,
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
        return res;
      }

      const freshSession = {
        ...session,
        role: user.role || session.role,
        unit_id: user.unit_id ?? session.unit_id,
        unit_name: user.unit_name ?? session.unit_name,
        phone: user.phone ?? session.phone ?? "",
        can_access_payout: Boolean(
          user.role === "Admin" ||
            (user.role === "UnitHead" && Number(user.can_access_payout))
        ),
        allow_lead_email: Boolean(
          user.role === "Admin" || Number(user.unit_allow_lead_email) === 1
        ),
        allow_lead_revenue: Boolean(
          user.role === "Admin" || Number(user.unit_allow_lead_revenue) === 1
        ),
        allow_whatsapp: Boolean(
          user.role === "Admin" || Number(user.unit_allow_whatsapp) === 1
        ),
        allow_sales_pitch: Boolean(
          user.role === "Admin" || Number(user.unit_allow_sales_pitch) === 1
        ),
        whatsapp_unit_head_monitoring: Boolean(
          user.role === "Admin" ||
            (user.role === "UnitHead" && Number(user.unit_wa_monitoring) === 1)
        ),
        performance_tracking: Boolean(
          user.role === "Counsellor" && Number(user.performance_tracking) === 1
        ),
      };
      return NextResponse.json({ authenticated: true, session: freshSession });
    } catch (dbErr) {
      console.warn("Session live validation warning:", dbErr.message);
    }

    return NextResponse.json({ authenticated: true, session });
  } catch (error) {
    console.error("GET /api/auth/session error:", error);
    return NextResponse.json({ authenticated: false, session: null });
  }
}
