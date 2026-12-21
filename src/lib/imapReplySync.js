import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

let lastSyncAt = 0;
let isSyncing = false;

function resolveImapConfig() {
  const user = process.env.IMAP_USER || process.env.SMTP_USER;
  const pass = process.env.IMAP_PASSWORD || process.env.SMTP_PASSWORD;
  if (!user || !pass) return null;

  let host = process.env.IMAP_HOST || "";
  if (!host) {
    const smtpHost = (process.env.SMTP_HOST || "smtp.hostinger.com").trim();
    if (/^smtp\./i.test(smtpHost)) {
      host = smtpHost.replace(/^smtp\./i, "imap.");
    } else {
      host = smtpHost;
    }
  }

  const port = Number(process.env.IMAP_PORT) || 993;
  const secure =
    String(process.env.IMAP_SECURE || (port === 993 ? "true" : "false")).toLowerCase() === "true";

  return { host, port, secure, auth: { user, pass } };
}

function extractEmail(raw = "") {
  const str = String(raw || "").trim();
  const match = str.match(/<([^>]+@[^>]+)>/);
  return (match ? match[1] : str).trim().toLowerCase();
}

function stripQuotedReply(text = "") {
  const lines = String(text || "").split(/\r?\n/);
  const cleaned = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^on .+ wrote:\s*$/i.test(trimmed)) break;
    if (/^from:\s+.+@.+/i.test(trimmed)) break;
    if (/^>/.test(trimmed)) break;
    if (/^-{3,}\s*original message\s*-{3,}$/i.test(trimmed)) break;
    cleaned.push(line);
  }
  const result = cleaned.join("\n").trim();
  return result || String(text || "").trim();
}

/**
 * Connects to the configured IMAP inbox (auto-derived from SMTP_HOST/USER/PASSWORD),
 * fetches recent replies (last 3 days), matches them to leads, stores them in
 * `lead_emails` (`direction = 'inbound'`), and prepends "Email Reply Received"
 * to `leads.timeline`.
 */
export async function syncInboundEmailReplies(
  db,
  { force = false, lookbackDays = 3, maxMessages = 30 } = {}
) {
  const now = Date.now();
  if (isSyncing) {
    return { skipped: true, reason: "already_running", imported: 0 };
  }
  if (!force && now - lastSyncAt < 30_000) {
    return { skipped: true, reason: "throttled", imported: 0 };
  }

  const imapConfig = resolveImapConfig();
  if (!imapConfig) {
    return { skipped: true, reason: "imap_not_configured", imported: 0 };
  }

  isSyncing = true;
  lastSyncAt = now;
  let client = null;
  let imported = 0;

  try {
    client = new ImapFlow({
      ...imapConfig,
      logger: false,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    await client.connect();
    const lock = await client.getMailboxLock("INBOX");

    try {
      const sinceDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
      const uids = await client.search({ since: sinceDate }, { uid: true });

      if (!uids || uids.length === 0) {
        return { success: true, checked: 0, imported: 0 };
      }

      const targetUids = uids.slice(-maxMessages).reverse();
      const ownEmail = String(imapConfig.auth.user || "").trim().toLowerCase();

      for (const uid of targetUids) {
        try {
          const msg = await client.fetchOne(
            uid,
            { uid: true, source: true },
            { uid: true }
          );
          if (!msg?.source) continue;

          const parsed = await simpleParser(msg.source);
          const msgId = String(parsed.messageId || "").trim();
          const fromAddress = extractEmail(
            parsed.from?.value?.[0]?.address || parsed.from?.text || ""
          );

          // Skip our own outgoing emails
          if (!fromAddress || fromAddress === ownEmail) continue;

          // Deduplicate by message_id
          if (msgId) {
            const [existing] = await db.query(
              "SELECT id FROM lead_emails WHERE message_id = ? LIMIT 1",
              [msgId]
            );
            if (existing[0]) continue;
          }

          const inReplyTo = String(parsed.inReplyTo || "").trim();
          const references = Array.isArray(parsed.references)
            ? parsed.references.map((r) => String(r).trim()).filter(Boolean)
            : parsed.references
            ? [String(parsed.references).trim()]
            : [];
          const allRefIds = Array.from(
            new Set([inReplyTo, ...references].filter(Boolean))
          );

          let lead = null;

          // 1. Match strictly by In-Reply-To / References → outbound lead_emails.message_id
          if (allRefIds.length > 0) {
            const ph = allRefIds.map(() => "?").join(", ");
            const [outRows] = await db.query(
              `SELECT lead_id FROM lead_emails
               WHERE direction = 'outbound' AND message_id IN (${ph})
               ORDER BY created_at DESC LIMIT 1`,
              allRefIds
            );
            if (outRows[0]?.lead_id) {
              const [lRows] = await db.query(
                "SELECT id, name, email, timeline FROM leads WHERE id = ? LIMIT 1",
                [outRows[0].lead_id]
              );
              lead = lRows[0] || null;
            }
          }

          // 2. Fallback: match by sender email ONLY if an outbound email was sent to them
          if (!lead && fromAddress) {
            const [outByEmail] = await db.query(
              `SELECT lead_id FROM lead_emails
               WHERE direction = 'outbound' AND LOWER(TRIM(to_email)) = ?
               ORDER BY created_at DESC LIMIT 1`,
              [fromAddress]
            );
            if (outByEmail[0]?.lead_id) {
              const [lRows] = await db.query(
                "SELECT id, name, email, timeline FROM leads WHERE id = ? LIMIT 1",
                [outByEmail[0].lead_id]
              );
              lead = lRows[0] || null;
            }
          }

          if (!lead) continue;

          const subject = String(parsed.subject || "Email Reply").trim();
          const rawBody = String(parsed.text || "").trim();
          const cleanReply = stripQuotedReply(rawBody);
          if (!cleanReply) continue;

          const sentAt = parsed.date ? new Date(parsed.date) : new Date();
          const sentAtIso = Number.isNaN(sentAt.getTime())
            ? new Date().toISOString()
            : sentAt.toISOString();

          // Fallback dedupe if messageId was empty (same lead, subject, body)
          if (!msgId) {
            const [dupRows] = await db.query(
              `SELECT id FROM lead_emails
               WHERE lead_id = ? AND direction = 'inbound' AND subject = ? AND body = ?
               LIMIT 1`,
              [lead.id, subject, cleanReply]
            );
            if (dupRows[0]) continue;
          }

          await db.query(
            `INSERT INTO lead_emails (
              lead_id, to_email, subject, body,
              sent_by_name, sent_by_email, sent_by_role,
              message_id, direction, in_reply_to, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'Lead', ?, 'inbound', ?, ?)`,
            [
              lead.id,
              fromAddress,
              subject,
              cleanReply,
              lead.name || fromAddress,
              fromAddress,
              msgId || null,
              inReplyTo || null,
              sentAt,
            ]
          );

          let timeline = [];
          try {
            timeline = Array.isArray(lead.timeline)
              ? [...lead.timeline]
              : typeof lead.timeline === "string"
              ? JSON.parse(lead.timeline || "[]")
              : [];
          } catch {
            timeline = [];
          }

          timeline.unshift({
            date: sentAtIso,
            event: "Email Reply Received",
            detail: `From: ${fromAddress}\nSubject: ${subject}\n\n${cleanReply}`,
            actor: lead.name || fromAddress,
            source: "SMTP Email",
          });

          if (timeline.length > 200) {
            timeline = timeline.slice(0, 200);
          }

          await db.query("UPDATE leads SET timeline = ? WHERE id = ?", [
            JSON.stringify(timeline),
            lead.id,
          ]);

          imported++;
        } catch (msgErr) {
          console.warn("IMAP message parse notice:", msgErr.message);
        }
      }

      return { success: true, checked: targetUids.length, imported };
    } finally {
      lock.release();
    }
  } catch (err) {
    console.warn("syncInboundEmailReplies notice:", err.message);
    return { success: false, error: err.message, imported };
  } finally {
    isSyncing = false;
    if (client) {
      await client.logout().catch(() => {});
    }
  }
}

export function triggerEmailReplySyncBackground(db, options = {}) {
  void syncInboundEmailReplies(db, options).catch((err) => {
    console.warn("Background email reply sync notice:", err.message);
  });
}
