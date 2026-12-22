import crypto from "crypto";
import { cookies } from "next/headers";
import { getDbPool } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v21.0";

export function normalizeWaPhone(raw = "") {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function maskSecret(val = "") {
  if (!val) return "";
  const s = String(val);
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}

export async function getSessionFromRequest(request) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

/**
 * Live DB-backed authorization scope for WhatsApp Business CRM.
 * Enforces unit-wise access control at the API & DB level.
 */
export async function getWhatsAppAccessScope(db, session) {
  if (!session?.id) {
    return { allowed: false, role: null, unitIds: [], monitoring: false };
  }
  if (session.role === "Admin") {
    return { allowed: true, role: "Admin", unitIds: null, monitoring: true };
  }

  const [rows] = await db.query(
    `SELECT u.id, u.role, u.is_active, u.unit_id,
            un.allow_whatsapp AS user_unit_wa,
            un.whatsapp_unit_head_monitoring AS user_unit_monitor
     FROM users u
     LEFT JOIN units un ON u.unit_id = un.id AND un.is_active = 1
     WHERE u.id = ?
     LIMIT 1`,
    [session.id]
  );
  const user = rows[0];
  if (!user || !Number(user.is_active)) {
    return { allowed: false, role: null, unitIds: [], monitoring: false };
  }

  if (user.role === "UnitHead") {
    const [headUnits] = await db.query(
      `SELECT id, allow_whatsapp, whatsapp_unit_head_monitoring
       FROM units
       WHERE is_active = 1 AND (head_user_id = ? OR id = ?)`,
      [user.id, user.unit_id || 0]
    );
    const enabledUnits = headUnits.filter((u) => Number(u.allow_whatsapp) === 1);
    const monitoring = enabledUnits.some(
      (u) => Number(u.whatsapp_unit_head_monitoring) === 1
    );
    return {
      allowed: enabledUnits.length > 0,
      role: "UnitHead",
      unitIds: enabledUnits.map((u) => Number(u.id)),
      monitoring,
    };
  }

  // Counsellor: access strictly follows their current unit membership
  const allowed = Boolean(user.unit_id && Number(user.user_unit_wa) === 1);
  return {
    allowed,
    role: "Counsellor",
    unitIds: allowed ? [Number(user.unit_id)] : [],
    monitoring: false,
  };
}

export function canAccessConversationRow(scope, session, conv) {
  if (!scope?.allowed || !conv) return false;
  if (scope.role === "Admin") return true;
  if (scope.role === "UnitHead") {
    if (conv.unit_id && scope.unitIds.includes(Number(conv.unit_id))) {
      return scope.monitoring || Number(conv.assigned_counsellor_id) === Number(session.id);
    }
    return Number(conv.assigned_counsellor_id) === Number(session.id);
  }
  // Counsellor can only access conversations assigned to them inside their enabled unit
  return Number(conv.assigned_counsellor_id) === Number(session.id);
}

export async function getActiveWhatsAppAccount(db = getDbPool()) {
  const [rows] = await db.query(
    "SELECT * FROM whatsapp_accounts WHERE is_active = 1 ORDER BY id ASC LIMIT 1"
  );
  if (rows[0]) {
    return {
      ...rows[0],
      access_token: rows[0].access_token || process.env.WHATSAPP_ACCESS_TOKEN || "",
      phone_number_id: rows[0].phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || "",
      waba_id: rows[0].waba_id || process.env.WHATSAPP_WABA_ID || "",
      verify_token: rows[0].verify_token || process.env.WHATSAPP_VERIFY_TOKEN || "",
      app_secret: rows[0].app_secret || process.env.WHATSAPP_APP_SECRET || "",
    };
  }
  // Env-only fallback if admin hasn't saved row yet
  if (process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_ACCESS_TOKEN) {
    return {
      id: null,
      name: "Compare Degree Official",
      waba_id: process.env.WHATSAPP_WABA_ID || "",
      phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
      display_phone_number: process.env.WHATSAPP_DISPLAY_PHONE || "",
      access_token: process.env.WHATSAPP_ACCESS_TOKEN || "",
      verify_token: process.env.WHATSAPP_VERIFY_TOKEN || "",
      app_secret: process.env.WHATSAPP_APP_SECRET || "",
      auto_create_lead: 1,
      is_active: 1,
    };
  }
  return null;
}

export function verifyWhatsAppSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true; // skip only if app secret not configured yet
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");
  const provided = signatureHeader.slice(7);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(provided, "hex")
    );
  } catch {
    return false;
  }
}

export async function logWhatsAppAudit(db, { conversationId, leadId, actor, action, details }) {
  try {
    await db.query(
      `INSERT INTO whatsapp_audit_logs
         (conversation_id, lead_id, actor_id, actor_name, actor_role, action, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        conversationId || null,
        leadId || null,
        actor?.id || null,
        actor?.name || "System",
        actor?.role || "System",
        action,
        details || null,
      ]
    );
  } catch (err) {
    console.warn("WhatsApp audit log warning:", err.message);
  }
}

/**
 * Automatically sync every WhatsApp event directly into the existing CRM Lead Activity timeline.
 */
export async function syncWhatsAppToLeadTimeline(db, leadId, entry) {
  if (!leadId) return;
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
    timeline.unshift({
      date: entry.date || new Date().toISOString(),
      event: entry.event,
      detail: entry.detail || "",
      actor: entry.actor || "WhatsApp Cloud API",
      source: "WhatsApp",
    });
    await db.query(
      "UPDATE leads SET timeline = ? WHERE id = ?",
      [JSON.stringify(timeline), leadId]
    );
  } catch (err) {
    console.warn("Could not sync WhatsApp event to lead timeline:", err.message);
  }
}

/**
 * Send a WhatsApp message via the official Meta Cloud API.
 */
export async function sendMetaWhatsAppMessage({
  account,
  toPhone,
  type = "text",
  body = "",
  mediaUrl = "",
  mediaCaption = "",
  filename = "",
  templateName = "",
  templateLanguage = "en",
  templateComponents = [],
}) {
  if (!account?.phone_number_id || !account?.access_token) {
    return {
      ok: false,
      errorCode: "NOT_CONFIGURED",
      errorMessage:
        "WhatsApp Business API is not configured yet. Set Phone Number ID & Access Token in Admin → WhatsApp Settings.",
    };
  }

  const normalizedTo = normalizeWaPhone(toPhone);
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: normalizedTo,
    type,
  };

  if (type === "text") {
    payload.text = { preview_url: false, body: String(body || "") };
  } else if (type === "image") {
    payload.image = { link: mediaUrl, ...(mediaCaption ? { caption: mediaCaption } : {}) };
  } else if (type === "document") {
    payload.document = {
      link: mediaUrl,
      ...(mediaCaption ? { caption: mediaCaption } : {}),
      ...(filename ? { filename } : {}),
    };
  } else if (type === "audio") {
    payload.audio = { link: mediaUrl };
  } else if (type === "template") {
    payload.template = {
      name: templateName,
      language: { code: templateLanguage || "en" },
      ...(Array.isArray(templateComponents) && templateComponents.length > 0
        ? { components: templateComponents }
        : {}),
    };
  }

  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.phone_number_id}/messages`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      return {
        ok: false,
        errorCode: String(data?.error?.code || res.status),
        errorMessage: data?.error?.message || `Meta API HTTP ${res.status}`,
        raw: data,
      };
    }
    return {
      ok: true,
      metaMessageId: data?.messages?.[0]?.id || null,
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "NETWORK_ERROR",
      errorMessage: err.message || "Failed to reach Meta Cloud API",
    };
  }
}

/**
 * Sync approved message templates from Meta WABA.
 */
export async function syncMetaTemplates(db, account) {
  if (!account?.waba_id || !account?.access_token) {
    throw new Error("WABA ID and Access Token are required to sync templates.");
  }
  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.waba_id}/message_templates?limit=100`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${account.access_token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data?.error?.message || `Meta template sync failed (HTTP ${res.status})`);
  }

  const templates = Array.isArray(data.data) ? data.data : [];
  let synced = 0;
  for (const tpl of templates) {
    const components = Array.isArray(tpl.components) ? tpl.components : [];
    const bodyComp = components.find((c) => String(c.type || "").toUpperCase() === "BODY");
    await db.query(
      `INSERT INTO whatsapp_templates
         (meta_template_id, name, language, category, status, components_json, body_text)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         meta_template_id = VALUES(meta_template_id),
         category = VALUES(category),
         status = VALUES(status),
         components_json = VALUES(components_json),
         body_text = VALUES(body_text)`,
      [
        tpl.id || null,
        tpl.name,
        tpl.language || "en",
        tpl.category || "UTILITY",
        tpl.status || "APPROVED",
        JSON.stringify(components),
        bodyComp?.text || "",
      ]
    );
    synced += 1;
  }
  return { synced, total: templates.length };
}

/**
 * Create & submit a new message template directly to Meta WABA for approval.
 */
export async function createMetaTemplate(
  account,
  { name, language = "en_US", category = "UTILITY", bodyText = "" }
) {
  if (!account?.waba_id || !account?.access_token) {
    return {
      ok: false,
      errorMessage: "WABA ID and Access Token are required to submit templates to Meta.",
    };
  }

  const isAuth = String(category || "").toUpperCase() === "AUTHENTICATION";
  const components = isAuth
    ? [
        {
          type: "BODY",
          add_security_recommendation: true,
        },
        {
          type: "FOOTER",
          code_expiration_minutes: 10,
        },
        {
          type: "BUTTONS",
          buttons: [
            {
              type: "OTP",
              otp_type: "COPY_CODE",
              text: "Copy code",
            },
          ],
        },
      ]
    : [
        {
          type: "BODY",
          text: bodyText,
        },
      ];

  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.waba_id}/message_templates`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name,
        language,
        category,
        components,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      const msg =
        data?.error?.error_user_msg ||
        data?.error?.message ||
        `Meta template submission failed (HTTP ${res.status})`;
      return { ok: false, errorMessage: msg, raw: data };
    }
    return {
      ok: true,
      metaTemplateId: data.id || null,
      status: String(data.status || "PENDING").toUpperCase(),
      category: String(data.category || category).toUpperCase(),
      components,
    };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err.message || "Failed to reach Meta Cloud API",
    };
  }
}

export function maskPhone(phone = "") {
  const digits = normalizeWaPhone(phone);
  if (!digits) return "";
  if (digits.length <= 4) return `****${digits}`;
  const last4 = digits.slice(-4);
  const country = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : "";
  return `${country}••••••${last4}`;
}

/**
 * Send a 6-digit login OTP via an approved Meta WhatsApp AUTHENTICATION template.
 * Returns { ok, skipped, errorMessage } so callers can gracefully fall back to email OTP.
 */
export async function sendWhatsAppOtp({ db, toPhone, otp }) {
  const normalizedPhone = normalizeWaPhone(toPhone);
  if (!normalizedPhone || normalizedPhone.length < 10) {
    return { ok: false, skipped: true, errorMessage: "No valid WhatsApp phone number on file." };
  }

  const account = await getActiveWhatsAppAccount(db);
  if (!account?.phone_number_id || !account?.access_token) {
    return { ok: false, skipped: true, errorMessage: "WhatsApp Cloud API is not configured." };
  }

  // Find an approved AUTHENTICATION template synced from Meta
  const [tplRows] = await db.query(
    `SELECT name, language, components_json
     FROM whatsapp_templates
     WHERE status = 'APPROVED' AND UPPER(category) = 'AUTHENTICATION'
     ORDER BY (name = ?) DESC, id ASC
     LIMIT 1`,
    [process.env.WHATSAPP_OTP_TEMPLATE_NAME || "login_otp"]
  );
  const tpl = tplRows[0];
  if (!tpl) {
    return {
      ok: false,
      skipped: true,
      errorMessage: "No approved WhatsApp AUTHENTICATION template found.",
    };
  }

  let hasCopyCodeBtn = false;
  try {
    const comps = typeof tpl.components_json === "string"
      ? JSON.parse(tpl.components_json || "[]")
      : Array.isArray(tpl.components_json)
        ? tpl.components_json
        : [];
    const btnComp = comps.find((c) => String(c?.type || "").toUpperCase() === "BUTTONS");
    if (btnComp && Array.isArray(btnComp.buttons)) {
      hasCopyCodeBtn = btnComp.buttons.some(
        (b) => String(b?.type || "").toUpperCase() === "URL" || String(b?.type || "").toUpperCase() === "OTP"
      );
    }
  } catch {}

  const templateComponents = [
    {
      type: "body",
      parameters: [{ type: "text", text: String(otp) }],
    },
  ];
  if (hasCopyCodeBtn) {
    templateComponents.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: String(otp) }],
    });
  }

  const sendRes = await sendMetaWhatsAppMessage({
    account,
    toPhone: normalizedPhone,
    type: "template",
    templateName: tpl.name,
    templateLanguage: tpl.language || "en_US",
    templateComponents,
  });

  if (!sendRes.ok) {
    return { ok: false, errorMessage: sendRes.errorMessage, errorCode: sendRes.errorCode };
  }
  return { ok: true, maskedPhone: maskPhone(normalizedPhone), templateName: tpl.name };
}
