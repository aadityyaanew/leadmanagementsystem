import crypto from "crypto";

const SETTING_KEYS = [
  "meta_app_secret",
  "meta_verify_token",
  "meta_page_access_token",
  "meta_page_id",
  "meta_source_name",
  "meta_enabled",
];

/**
 * Reads Meta webhook settings from `app_settings`, falling back to env vars.
 */
export async function getMetaSettings(db) {
  let rows = [];
  try {
    const [res] = await db.query(
      `SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (${SETTING_KEYS.map(() => "?").join(", ")})`,
      SETTING_KEYS
    );
    rows = res;
  } catch {
    rows = [];
  }

  const map = {};
  for (const r of rows) {
    map[r.setting_key] = r.setting_value;
  }

  return {
    appSecret: map.meta_app_secret || process.env.META_APP_SECRET || "",
    verifyToken:
      map.meta_verify_token ||
      process.env.META_VERIFY_TOKEN ||
      `cd_meta_${crypto.createHash("sha256").update(process.env.JWT_SECRET || "cms").digest("hex").slice(0, 16)}`,
    pageAccessToken: map.meta_page_access_token || process.env.META_PAGE_ACCESS_TOKEN || "",
    pageId: map.meta_page_id || "",
    sourceName: map.meta_source_name || "meta ads",
    enabled: map.meta_enabled === undefined ? true : map.meta_enabled === "1" || map.meta_enabled === "true",
  };
}

/**
 * Persists Meta webhook settings in `app_settings`.
 */
export async function saveMetaSettings(db, updates) {
  const entries = Object.entries(updates).filter(([, v]) => v !== undefined);
  for (const [key, val] of entries) {
    await db.query(
      `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [key, String(val ?? "")]
    );
  }
}
