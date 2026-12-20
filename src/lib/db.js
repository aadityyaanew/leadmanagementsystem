import mysql from "mysql2/promise";

let pool;
let isInitialized = false;
let initPromise = null;

export function getDbPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || "srv1676.hstgr.io",
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || "u725346955_lms",
      password: process.env.DB_PASSWORD || "Lms@2026",
      database: process.env.DB_NAME || "u725346955_lms",
      timezone: "Z",
      waitForConnections: true,
      connectionLimit: 10,
      maxIdle: 10,
      idleTimeout: 60000,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      connectTimeout: 20000,
    });
  }
  return pool;
}

export async function initDatabase() {
  if (isInitialized) {
    return getDbPool();
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const db = getDbPool();
    try {

  // Create leads table
  await db.query(`
    CREATE TABLE IF NOT EXISTS leads (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255),
      mobile VARCHAR(32),
      college VARCHAR(255),
      course VARCHAR(255),
      center VARCHAR(255),
      counsellor VARCHAR(255),
      status VARCHAR(64) DEFAULT 'New Lead',
      leadType VARCHAR(32) DEFAULT 'Primary',
      source VARCHAR(128),
      duplicateOfId VARCHAR(64),
      duplicateCount INT DEFAULT 0,
      punchDate DATETIME,
      notes JSON,
      followUps JSON,
      timeline JSON,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create users table (unit heads and counsellors managed by admin)
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255),
      employee_id VARCHAR(255),
      password VARCHAR(255) NOT NULL,
      role ENUM('Admin', 'UnitHead', 'Counsellor') NOT NULL,
      phone VARCHAR(32),
      unit_id INT,
      avatar VARCHAR(8),
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE(email),
      UNIQUE(employee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create colleges table
  await db.query(`
    CREATE TABLE IF NOT EXISTS colleges (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      location VARCHAR(255),
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create courses table
  await db.query(`
    CREATE TABLE IF NOT EXISTS courses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      college_id INT,
      duration VARCHAR(64),
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create units table (centers / unit names)
  await db.query(`
    CREATE TABLE IF NOT EXISTS units (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      location VARCHAR(255),
      head_user_id INT,
      round_robin_enabled TINYINT(1) DEFAULT 1,
      last_assigned_counsellor_id INT DEFAULT NULL,
      allowed_sources TEXT DEFAULT NULL,
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create call_logs table (records every call/outreach interaction by counsellors)
  await db.query(`
    CREATE TABLE IF NOT EXISTS call_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      lead_id VARCHAR(64) NOT NULL,
      lead_name VARCHAR(255),
      lead_phone VARCHAR(32),
      counsellor_name VARCHAR(255) NOT NULL,
      counsellor_id INT,
      unit_id INT DEFAULT NULL,
      unit_name VARCHAR(255) DEFAULT NULL,
      call_type VARCHAR(64) DEFAULT 'Phone Call',
      disposition VARCHAR(128),
      notes TEXT,
      duration INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_call_created (created_at),
      INDEX idx_call_counsellor (counsellor_name),
      INDEX idx_call_lead (lead_id),
      INDEX idx_call_unit (unit_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Create sources table (Lead acquisition sources managed by Admin)
  await db.query(`
    CREATE TABLE IF NOT EXISTS sources (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Seed default sources if sources table is empty
  try {
    const [existingSources] = await db.query("SELECT COUNT(*) as count FROM sources");
    if (existingSources[0]?.count === 0) {
      const defaultSources = [
        "CompareDegree.com Portal",
        "Google Search Ad",
        "Instagram Campaign",
        "National Edu Fair 2026",
        "Student Alumni Referral",
        "Walk-in Center Visit",
        "CompareDegree Webinar"
      ];
      for (const s of defaultSources) {
        await db.query("INSERT IGNORE INTO sources (name) VALUES (?)", [s]);
      }
    }
  } catch (seedErr) {
    console.warn("Notice: could not seed default sources:", seedErr.message);
  }

  // Safe schema migrations for existing tables
  const safeAddColumn = async (table, colDef) => {
    try {
      await db.query(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
    } catch (e) {
      // Ignore if duplicate column error (ER_DUP_FIELDNAME / 1060)
      if (e.errno !== 1060 && !e.message?.includes("Duplicate column")) {
        console.warn(`Migration notice for ${table}.${colDef}:`, e.message);
      }
    }
  };

  await safeAddColumn("units", "round_robin_enabled TINYINT(1) DEFAULT 1");
  await safeAddColumn("units", "allowed_sources TEXT DEFAULT NULL");
  await safeAddColumn("units", "last_assigned_counsellor_id INT DEFAULT NULL");
  await safeAddColumn("leads", "unit_id INT DEFAULT NULL");
  await safeAddColumn("leads", "counsellor_id INT DEFAULT NULL");
  await safeAddColumn("leads", "is_masked TINYINT(1) DEFAULT 0");
  await safeAddColumn("users", "mask_contact TINYINT(1) DEFAULT 0");
  await safeAddColumn("call_logs", "unit_id INT DEFAULT NULL");
  await safeAddColumn("call_logs", "unit_name VARCHAR(255) DEFAULT NULL");

  await db.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key VARCHAR(128) PRIMARY KEY,
      setting_value TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS login_otps (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      token VARCHAR(128) NOT NULL UNIQUE,
      otp_hash VARCHAR(255) NOT NULL,
      attempts INT DEFAULT 0,
      expires_at DATETIME NOT NULL,
      used_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_otp_token (token),
      INDEX idx_otp_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS meta_webhooks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      app_secret VARCHAR(255) DEFAULT '',
      verify_token VARCHAR(255) NOT NULL,
      page_access_token TEXT,
      page_id VARCHAR(128) DEFAULT NULL,
      source_name VARCHAR(128) DEFAULT 'meta ads',
      is_enabled TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lead_statuses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      description VARCHAR(255) DEFAULT '',
      color_key VARCHAR(32) DEFAULT 'blue',
      admin_only TINYINT(1) DEFAULT 0,
      sort_order INT DEFAULT 0,
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  try {
    const [existingStatuses] = await db.query("SELECT COUNT(*) as count FROM lead_statuses");
    if (existingStatuses[0]?.count === 0) {
      const defaults = [
        ["New Lead", "Initial lead inquiry received", "blue", 0, 1],
        ["Hot", "High intent to join", "rose", 0, 2],
        ["Warm", "Moderate interest", "amber", 0, 3],
        ["Cold", "Low interest", "slate", 0, 4],
        ["Attempting to call", "Trying to reach the lead", "yellow", 0, 5],
        ["Follow up for Next Batch", "Interested for future batch", "indigo", 0, 6],
        ["Registration Paid", "Registration / application fee paid", "purple", 0, 7],
        ["Fees Collected", "Full course / academic fees collected", "teal", 0, 8],
        ["Admission Approved", "Admission confirmed & approved", "emerald", 1, 9],
        ["Dropped Not Interested", "Lead dropped or not interested", "gray", 0, 10],
        ["Closed Lost", "Lead lost to competition or other reasons", "red", 0, 11],
      ];
      for (const row of defaults) {
        await db.query(
          "INSERT IGNORE INTO lead_statuses (name, description, color_key, admin_only, sort_order) VALUES (?, ?, ?, ?, ?)",
          row
        );
      }
    }
  } catch (seedErr) {
    console.warn("Notice: could not seed default lead_statuses:", seedErr.message);
  }

      isInitialized = true;
      return db;
    } catch (err) {
      console.warn("initDatabase warning:", err.message);
      initPromise = null;
      return db;
    }
  })();

  return initPromise;
}

