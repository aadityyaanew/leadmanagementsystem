import {
  resolveLeadRecipient,
  resolveAdminBccEmails,
  sendUncalledLeadReminderEmail,
} from "./mailer.js";

let lastReminderCheckAt = 0;

/**
 * Finds fresh leads ("New Lead") created between `minutesThreshold` and `maxMinutes`
 * ago (default: 15–20 mins, i.e., the 16th–20th minute window) that have no logged
 * calls or follow-ups yet, and sends a single reminder email to the lead owner
 * (or Unit Head if unassigned) with active Super Admin(s) in BCC.
 */
export async function checkAndSendUncalledLeadReminders(
  db,
  { minutesThreshold = 15, maxMinutes = 20, force = false } = {}
) {
  const now = Date.now();
  if (!force && now - lastReminderCheckAt < 30000) {
    return { skipped: true, reason: "throttled", checked: 0, remindersSent: 0 };
  }
  lastReminderCheckAt = now;

  try {
    const [pendingLeads] = await db.query(
      `SELECT l.id, l.name, l.email, l.mobile, l.college, l.course, l.center,
              l.counsellor, l.counsellor_id, l.unit_id, l.status, l.source,
              l.created_at, l.punchDate, l.timeline,
              TIMESTAMPDIFF(MINUTE, l.created_at, NOW()) AS minutes_waiting
       FROM leads l
       WHERE l.reminder_sent_at IS NULL
         AND l.status = 'New Lead'
         AND l.created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
         AND l.created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
         AND (l.followUps IS NULL OR l.followUps = '[]' OR l.followUps = '')
         AND NOT EXISTS (
           SELECT 1 FROM call_logs c WHERE c.lead_id = l.id
         )
       ORDER BY l.created_at ASC
       LIMIT 25`,
      [minutesThreshold, maxMinutes]
    );

    if (pendingLeads.length === 0) {
      return { success: true, checked: 0, remindersSent: 0 };
    }

    let remindersSent = 0;
    const nowIso = new Date().toISOString();

    for (const lead of pendingLeads) {
      // Atomically claim this lead so concurrent calls never send duplicate reminders
      const [claim] = await db.query(
        `UPDATE leads SET reminder_sent_at = NOW() WHERE id = ? AND reminder_sent_at IS NULL`,
        [lead.id]
      );
      if (!claim || claim.affectedRows === 0) continue;

      try {
        const recipient = await resolveLeadRecipient(db, {
          counsellorId: lead.counsellor_id || null,
          counsellorName: lead.counsellor || null,
          unitId: lead.unit_id || null,
        });

        let recipientEmail = recipient?.email || null;
        let recipientName = recipient?.name || lead.counsellor || "Team";
        let bcc = [];

        if (recipientEmail) {
          bcc = await resolveAdminBccEmails(db, recipientEmail);
        } else {
          // If no counsellor/unit head email exists, notify Super Admin directly
          const admins = await resolveAdminBccEmails(db, "");
          if (admins.length === 0) continue;
          recipientEmail = admins[0];
          recipientName = "Super Admin";
          bcc = admins.slice(1);
        }

        const minutesWaiting = Math.max(minutesThreshold, Number(lead.minutes_waiting) || minutesThreshold);

        await sendUncalledLeadReminderEmail({
          to: recipientEmail,
          bcc,
          recipientName,
          lead,
          minutesWaiting,
        });

        let timeline = [];
        try {
          timeline = typeof lead.timeline === "string"
            ? JSON.parse(lead.timeline)
            : Array.isArray(lead.timeline)
            ? lead.timeline
            : [];
        } catch {
          timeline = [];
        }
        timeline.unshift({
          date: nowIso,
          event: "15-Min Follow-up Reminder Sent",
          detail: `No call logged within ${minutesWaiting} mins. Reminder emailed to ${recipientName} (${recipientEmail}).`,
          actor: "Auto Reminder",
        });
        await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
          JSON.stringify(timeline),
          lead.id,
        ]);

        remindersSent++;
      } catch (err) {
        console.warn(`Uncalled lead reminder failed for lead ${lead.id}:`, err.message);
        // Release claim so a later run can retry sending
        await db.query("UPDATE leads SET reminder_sent_at = NULL WHERE id = ?", [lead.id]).catch(() => {});
      }
    }

    return {
      success: true,
      checked: pendingLeads.length,
      remindersSent,
    };
  } catch (err) {
    console.warn("checkAndSendUncalledLeadReminders notice:", err.message);
    return { success: false, error: err.message, checked: 0, remindersSent: 0 };
  }
}

export function triggerUncalledLeadRemindersBackground(db, options = {}) {
  void checkAndSendUncalledLeadReminders(db, options).catch((err) => {
    console.warn("Background reminder trigger notice:", err.message);
  });
}
