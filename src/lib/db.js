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
      referred_by_lead_id VARCHAR(64) DEFAULT NULL,
      referred_by_name VARCHAR(255) DEFAULT NULL,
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
      round_robin_enabled TINYINT(1) DEFAULT 0,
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

  // Ensure core website/ad integration sources always exist for Round Robin selection
  try {
    const coreIntegrationSources = [
      "CompareDegree Portal",
      "Online Manipal Website",
      "meta ads",
      "WhatsApp",
    ];
    for (const s of coreIntegrationSources) {
      await db.query("INSERT IGNORE INTO sources (name) VALUES (?)", [s]);
    }
  } catch (seedErr) {
    console.warn("Notice: could not ensure integration sources:", seedErr.message);
  }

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

  await safeAddColumn("units", "round_robin_enabled TINYINT(1) DEFAULT 0");
  await safeAddColumn("units", "allowed_sources TEXT DEFAULT NULL");
  await safeAddColumn("units", "last_assigned_counsellor_id INT DEFAULT NULL");
  await safeAddColumn("leads", "unit_id INT DEFAULT NULL");
  await safeAddColumn("leads", "counsellor_id INT DEFAULT NULL");
  await safeAddColumn("leads", "is_masked TINYINT(1) DEFAULT 0");
  await safeAddColumn("leads", "reminder_sent_at DATETIME DEFAULT NULL");
  await safeAddColumn("leads", "sub_stage VARCHAR(128) DEFAULT NULL");
  await safeAddColumn("users", "mask_contact TINYINT(1) DEFAULT 0");
  await safeAddColumn("users", "can_access_payout TINYINT(1) DEFAULT 0");
  await safeAddColumn("users", "performance_tracking TINYINT(1) DEFAULT 0");
  await safeAddColumn("users", "round_robin_eligible TINYINT(1) DEFAULT 1");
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
    CREATE TABLE IF NOT EXISTS lead_sub_stages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      stage_id INT NOT NULL,
      name VARCHAR(128) NOT NULL,
      sort_order INT DEFAULT 0,
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_stage_sub (stage_id, name),
      INDEX idx_sub_stage_stage (stage_id)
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

  try {
    const [[subCount]] = await db.query("SELECT COUNT(*) as count FROM lead_sub_stages");
    if (Number(subCount?.count || 0) === 0) {
      const [allStages] = await db.query("SELECT id, name FROM lead_statuses");
      const defaultSubMap = {
        "New Lead": ["Uncontacted", "Fresh Inquiry", "Callback Scheduled"],
        "Hot": ["Ready to Enroll", "Fee Shared", "EMI Discussion", "Documents Pending"],
        "Warm": ["Brochure Shared", "Comparing Universities", "Discussing with Family", "Follow-up Scheduled"],
        "Cold": ["Budget Issue", "No Immediate Plan", "Not Responsive"],
        "Attempting to call": ["Ringing / No Answer", "Switch Off", "Busy / Call Back", "Wrong Number"],
        "Follow up for Next Batch": ["Next Intake", "Awaiting Final Results", "Financial Planning"],
        "Registration Paid": ["KYC Pending", "Enrollment Form Pending", "Verified"],
        "Fees Collected": ["Full Fee Paid", "Semester Fee Paid", "Loan Disbursed"],
        "Admission Approved": ["Offer Letter Issued", "Enrolled & Confirmed"],
        "Dropped Not Interested": ["Joined Competitor", "Not Eligible", "No Requirement", "Invalid Lead"],
        "Closed Lost": ["Fee Too High", "Location / Mode Issue", "Lost to Competitor", "Unreachable"],
      };
      for (const st of allStages) {
        const subs = defaultSubMap[st.name] || ["General"];
        for (let i = 0; i < subs.length; i++) {
          await db.query(
            "INSERT IGNORE INTO lead_sub_stages (stage_id, name, sort_order) VALUES (?, ?, ?)",
            [st.id, subs[i], i + 1]
          );
        }
      }
    }
  } catch (subErr) {
    console.warn("Notice: could not seed default lead_sub_stages:", subErr.message);
  }

      await reconcileRecordsWithAdmin(db);

      // Ensure referral and visitor tracking columns exist on pre-existing leads tables
      for (const colSql of [
        "ALTER TABLE leads ADD COLUMN referred_by_lead_id VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE leads ADD COLUMN referred_by_name VARCHAR(255) DEFAULT NULL",
        "ALTER TABLE leads ADD COLUMN visitor_id VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE leads ADD INDEX idx_leads_visitor_id (visitor_id)",
        "ALTER TABLE leads ADD COLUMN revenue_locked TINYINT(1) DEFAULT 0",
        "ALTER TABLE units ADD COLUMN allow_lead_email TINYINT(1) DEFAULT 0",
        "ALTER TABLE units ADD COLUMN allow_lead_revenue TINYINT(1) DEFAULT 0",
        "ALTER TABLE units ADD COLUMN allow_whatsapp TINYINT(1) DEFAULT 0",
        "ALTER TABLE units ADD COLUMN allow_sales_pitch TINYINT(1) DEFAULT 0",
        "ALTER TABLE units ADD COLUMN whatsapp_unit_head_monitoring TINYINT(1) DEFAULT 0",
      ]) {
        try {
          await db.query(colSql);
        } catch (colErr) {
          const msg = String(colErr?.message || "").toLowerCase();
          if (!msg.includes("duplicate column") && !msg.includes("duplicate key")) {
            console.warn("Notice: leads column migration warning:", colErr.message);
          }
        }
      }

      // Lead revenue submissions & Super Admin approval table (Achievements)
      await db.query(`
        CREATE TABLE IF NOT EXISTS lead_revenues (
          id INT AUTO_INCREMENT PRIMARY KEY,
          lead_id VARCHAR(64) NOT NULL,
          lead_name VARCHAR(255) DEFAULT NULL,
          unit_id INT DEFAULT NULL,
          unit_name VARCHAR(255) DEFAULT NULL,
          counsellor_id INT DEFAULT NULL,
          counsellor_name VARCHAR(255) DEFAULT NULL,
          college VARCHAR(255) NOT NULL,
          course VARCHAR(255) NOT NULL,
          fees_type VARCHAR(32) NOT NULL,
          payment_mode VARCHAR(32) NOT NULL,
          amount_inr DECIMAL(14,2) NOT NULL DEFAULT 0,
          intake VARCHAR(32) NOT NULL,
          intake_year INT NOT NULL,
          notes TEXT DEFAULT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'Pending',
          admission_approved TINYINT(1) NOT NULL DEFAULT 0,
          submitted_by_id INT DEFAULT NULL,
          submitted_by_name VARCHAR(255) DEFAULT NULL,
          submitted_by_role VARCHAR(32) DEFAULT NULL,
          approved_by_id INT DEFAULT NULL,
          approved_by_name VARCHAR(255) DEFAULT NULL,
          approved_at DATETIME DEFAULT NULL,
          rejection_reason TEXT DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_rev_lead (lead_id),
          INDEX idx_rev_status (status),
          INDEX idx_rev_unit (unit_id),
          INDEX idx_rev_intake (intake, intake_year),
          INDEX idx_rev_approved_at (approved_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Monthly targets per counsellor (Admin sets -> Target vs Achievement)
      await db.query(`
        CREATE TABLE IF NOT EXISTS counsellor_targets (
          id INT AUTO_INCREMENT PRIMARY KEY,
          counsellor_id INT NOT NULL,
          counsellor_name VARCHAR(255) DEFAULT NULL,
          unit_id INT DEFAULT NULL,
          unit_name VARCHAR(255) DEFAULT NULL,
          period_month VARCHAR(7) NOT NULL,
          target_revenue DECIMAL(14,2) NOT NULL DEFAULT 0,
          target_admissions INT NOT NULL DEFAULT 0,
          set_by_id INT DEFAULT NULL,
          set_by_name VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uniq_counsellor_month (counsellor_id, period_month),
          INDEX idx_target_month (period_month)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // ─── Admin Bulk Email & WhatsApp Campaigns ───────────────────────────
      await db.query(`
        CREATE TABLE IF NOT EXISTS bulk_campaigns (
          id INT AUTO_INCREMENT PRIMARY KEY,
          channel VARCHAR(16) NOT NULL,
          title VARCHAR(255) NOT NULL,
          subject VARCHAR(255) DEFAULT NULL,
          message TEXT DEFAULT NULL,
          image_url TEXT DEFAULT NULL,
          template_name VARCHAR(255) DEFAULT NULL,
          template_language VARCHAR(32) DEFAULT NULL,
          filter_source VARCHAR(255) DEFAULT NULL,
          filter_date_from VARCHAR(32) DEFAULT NULL,
          filter_date_to VARCHAR(32) DEFAULT NULL,
          total_targeted INT NOT NULL DEFAULT 0,
          sent_count INT NOT NULL DEFAULT 0,
          failed_count INT NOT NULL DEFAULT 0,
          skipped_count INT NOT NULL DEFAULT 0,
          created_by_id INT DEFAULT NULL,
          created_by_name VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_bc_created (created_at),
          INDEX idx_bc_channel (channel)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // ─── Unit-Wise Notifications (Admin Push → Everyone Receives) ──────────
      await db.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id INT AUTO_INCREMENT PRIMARY KEY,
          title VARCHAR(255) NOT NULL,
          message TEXT NOT NULL,
          priority VARCHAR(32) NOT NULL DEFAULT 'info',
          target_type VARCHAR(16) NOT NULL DEFAULT 'all',
          target_unit_ids TEXT DEFAULT NULL,
          target_user_ids TEXT DEFAULT NULL,
          created_by_id INT DEFAULT NULL,
          created_by_name VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_notif_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS notification_reads (
          notification_id INT NOT NULL,
          user_id INT NOT NULL,
          read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (notification_id, user_id),
          INDEX idx_nr_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // ─── Unit-Wise Counselor Performance Calculator Tables ────────────────
      await db.query(`
        CREATE TABLE IF NOT EXISTS performance_config (
          config_key VARCHAR(64) PRIMARY KEY,
          config_value TEXT NOT NULL,
          updated_by_id INT DEFAULT NULL,
          updated_by_name VARCHAR(255) DEFAULT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS performance_records (
          id INT AUTO_INCREMENT PRIMARY KEY,
          counsellor_id INT NOT NULL,
          counsellor_name VARCHAR(255) DEFAULT NULL,
          employee_id VARCHAR(128) DEFAULT NULL,
          unit_id INT DEFAULT NULL,
          unit_name VARCHAR(255) DEFAULT NULL,
          unit_head_name VARCHAR(255) DEFAULT NULL,
          period_month INT NOT NULL,
          period_year INT NOT NULL,
          revenue_target DECIMAL(14,2) NOT NULL DEFAULT 0,
          revenue_achieved DECIMAL(14,2) NOT NULL DEFAULT 0,
          admission_target INT NOT NULL DEFAULT 0,
          admissions_achieved INT NOT NULL DEFAULT 0,
          use_crm_data TINYINT(1) NOT NULL DEFAULT 1,
          rev_achievement_pct DECIMAL(8,2) NOT NULL DEFAULT 0,
          admission_achievement_pct DECIMAL(8,2) NOT NULL DEFAULT 0,
          overall_performance_pct DECIMAL(8,2) NOT NULL DEFAULT 0,
          performance_category VARCHAR(64) NOT NULL DEFAULT 'Underperforming',
          pip_status VARCHAR(64) NOT NULL DEFAULT 'PIP Applicable',
          incentive_status VARCHAR(128) NOT NULL DEFAULT 'Not Eligible',
          is_finalized TINYINT(1) NOT NULL DEFAULT 0,
          finalized_by_id INT DEFAULT NULL,
          finalized_by_name VARCHAR(255) DEFAULT NULL,
          finalized_at DATETIME DEFAULT NULL,
          updated_by_id INT DEFAULT NULL,
          updated_by_name VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uniq_perf_counsellor_period (counsellor_id, period_month, period_year),
          INDEX idx_perf_unit_period (unit_id, period_year, period_month),
          INDEX idx_perf_category (performance_category)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS performance_audit_logs (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          record_id INT DEFAULT NULL,
          counsellor_id INT DEFAULT NULL,
          counsellor_name VARCHAR(255) DEFAULT NULL,
          unit_id INT DEFAULT NULL,
          period_month INT DEFAULT NULL,
          period_year INT DEFAULT NULL,
          action VARCHAR(64) NOT NULL,
          old_values TEXT DEFAULT NULL,
          new_values TEXT DEFAULT NULL,
          actor_id INT DEFAULT NULL,
          actor_name VARCHAR(255) DEFAULT NULL,
          actor_role VARCHAR(32) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_perf_audit_counsellor (counsellor_id, created_at),
          INDEX idx_perf_audit_unit (unit_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // ─── Official Meta WhatsApp Business Cloud API Tables ──────────────────
      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_accounts (
          id INT AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(255) NOT NULL DEFAULT 'Compare Degree Official',
          waba_id VARCHAR(128) DEFAULT NULL,
          phone_number_id VARCHAR(128) DEFAULT NULL,
          display_phone_number VARCHAR(64) DEFAULT NULL,
          access_token TEXT DEFAULT NULL,
          verify_token VARCHAR(255) DEFAULT NULL,
          app_secret VARCHAR(255) DEFAULT NULL,
          auto_create_lead TINYINT(1) DEFAULT 1,
          is_active TINYINT(1) DEFAULT 1,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_contacts (
          id INT AUTO_INCREMENT PRIMARY KEY,
          phone_normalized VARCHAR(32) NOT NULL UNIQUE,
          display_phone VARCHAR(32) DEFAULT NULL,
          profile_name VARCHAR(255) DEFAULT NULL,
          opted_in TINYINT(1) DEFAULT 1,
          opted_out_at DATETIME DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_wa_contact_phone (phone_normalized)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_conversations (
          id INT AUTO_INCREMENT PRIMARY KEY,
          account_id INT DEFAULT NULL,
          contact_id INT NOT NULL,
          phone_normalized VARCHAR(32) NOT NULL,
          lead_id VARCHAR(64) DEFAULT NULL,
          student_name VARCHAR(255) DEFAULT NULL,
          assigned_counsellor_id INT DEFAULT NULL,
          assigned_counsellor_name VARCHAR(255) DEFAULT NULL,
          unit_id INT DEFAULT NULL,
          unit_name VARCHAR(255) DEFAULT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'open',
          unread_count INT NOT NULL DEFAULT 0,
          last_message_preview TEXT DEFAULT NULL,
          last_message_direction VARCHAR(16) DEFAULT NULL,
          last_message_at DATETIME DEFAULT NULL,
          last_inbound_at DATETIME DEFAULT NULL,
          first_response_at DATETIME DEFAULT NULL,
          window_expires_at DATETIME DEFAULT NULL,
          next_followup_at DATETIME DEFAULT NULL,
          tags TEXT DEFAULT NULL,
          ambiguous_match TINYINT(1) DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_wa_conv_lead (lead_id),
          INDEX idx_wa_conv_phone (phone_normalized),
          INDEX idx_wa_conv_counsellor (assigned_counsellor_id),
          INDEX idx_wa_conv_unit (unit_id),
          INDEX idx_wa_conv_status (status),
          INDEX idx_wa_conv_last_msg (last_message_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_messages (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          meta_message_id VARCHAR(191) DEFAULT NULL UNIQUE,
          conversation_id INT NOT NULL,
          lead_id VARCHAR(64) DEFAULT NULL,
          direction VARCHAR(16) NOT NULL,
          message_type VARCHAR(32) NOT NULL DEFAULT 'text',
          body TEXT DEFAULT NULL,
          media_url TEXT DEFAULT NULL,
          media_id VARCHAR(128) DEFAULT NULL,
          media_mime VARCHAR(128) DEFAULT NULL,
          media_filename VARCHAR(255) DEFAULT NULL,
          template_name VARCHAR(255) DEFAULT NULL,
          template_language VARCHAR(32) DEFAULT NULL,
          sender_user_id INT DEFAULT NULL,
          sender_name VARCHAR(255) DEFAULT NULL,
          sender_role VARCHAR(32) DEFAULT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'sent',
          error_code VARCHAR(64) DEFAULT NULL,
          error_message TEXT DEFAULT NULL,
          raw_payload LONGTEXT DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_wa_msg_conv (conversation_id, created_at),
          INDEX idx_wa_msg_lead (lead_id, created_at),
          INDEX idx_wa_msg_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_templates (
          id INT AUTO_INCREMENT PRIMARY KEY,
          meta_template_id VARCHAR(128) DEFAULT NULL,
          name VARCHAR(255) NOT NULL,
          language VARCHAR(32) NOT NULL DEFAULT 'en',
          category VARCHAR(64) DEFAULT 'UTILITY',
          status VARCHAR(32) DEFAULT 'APPROVED',
          components_json LONGTEXT DEFAULT NULL,
          body_text TEXT DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uniq_wa_tpl (name, language)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_internal_notes (
          id INT AUTO_INCREMENT PRIMARY KEY,
          conversation_id INT NOT NULL,
          lead_id VARCHAR(64) DEFAULT NULL,
          author_id INT DEFAULT NULL,
          author_name VARCHAR(255) DEFAULT NULL,
          author_role VARCHAR(32) DEFAULT NULL,
          note TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_wa_note_conv (conversation_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_audit_logs (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          conversation_id INT DEFAULT NULL,
          lead_id VARCHAR(64) DEFAULT NULL,
          actor_id INT DEFAULT NULL,
          actor_name VARCHAR(255) DEFAULT NULL,
          actor_role VARCHAR(32) DEFAULT NULL,
          action VARCHAR(64) NOT NULL,
          details TEXT DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_wa_audit_conv (conversation_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          event_key VARCHAR(191) NOT NULL UNIQUE,
          event_type VARCHAR(64) DEFAULT NULL,
          payload_json LONGTEXT DEFAULT NULL,
          processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Ensure "Referral" source exists in sources table for reporting/filtering
      try {
        await db.query(
          "INSERT IGNORE INTO sources (name, is_active) VALUES ('Referral', 1)"
        );
      } catch {}

      // Website visitor tracking & attribution table (CompareDegree Insights)
      await db.query(`
        CREATE TABLE IF NOT EXISTS website_visits (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          visitor_id VARCHAR(64) NOT NULL,
          session_id VARCHAR(64) NOT NULL,
          event_type VARCHAR(32) DEFAULT 'pageview',
          page_path VARCHAR(512) NOT NULL,
          landing_page VARCHAR(512) DEFAULT NULL,
          referrer VARCHAR(512) DEFAULT NULL,
          referrer_domain VARCHAR(255) DEFAULT NULL,
          channel VARCHAR(64) DEFAULT 'Direct',
          source VARCHAR(128) DEFAULT 'direct',
          medium VARCHAR(128) DEFAULT NULL,
          campaign VARCHAR(255) DEFAULT NULL,
          utm_term VARCHAR(255) DEFAULT NULL,
          utm_content VARCHAR(255) DEFAULT NULL,
          click_id_type VARCHAR(32) DEFAULT NULL,
          device_type VARCHAR(32) DEFAULT 'Desktop',
          browser VARCHAR(64) DEFAULT 'Other',
          os VARCHAR(64) DEFAULT 'Other',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_wv_created (created_at),
          INDEX idx_wv_channel (channel),
          INDEX idx_wv_source (source),
          INDEX idx_wv_visitor (visitor_id),
          INDEX idx_wv_session (session_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Direct emails sent from CMS lead panel to leads
      await db.query(`
        CREATE TABLE IF NOT EXISTS lead_emails (
          id INT AUTO_INCREMENT PRIMARY KEY,
          lead_id VARCHAR(64) NOT NULL,
          to_email VARCHAR(255) NOT NULL,
          subject VARCHAR(255) NOT NULL,
          body TEXT NOT NULL,
          sent_by_id INT DEFAULT NULL,
          sent_by_name VARCHAR(255) DEFAULT NULL,
          sent_by_email VARCHAR(255) DEFAULT NULL,
          sent_by_role VARCHAR(64) DEFAULT NULL,
          message_id VARCHAR(255) DEFAULT NULL,
          tracking_token VARCHAR(64) DEFAULT NULL,
          opened_at DATETIME DEFAULT NULL,
          open_count INT DEFAULT 0,
          direction VARCHAR(16) DEFAULT 'outbound',
          in_reply_to VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_lead_emails_lead_id (lead_id),
          INDEX idx_lead_emails_token (tracking_token)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Idempotent migrations for pre-existing lead_emails tables
      for (const colSql of [
        "ALTER TABLE lead_emails ADD COLUMN tracking_token VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE lead_emails ADD COLUMN opened_at DATETIME DEFAULT NULL",
        "ALTER TABLE lead_emails ADD COLUMN open_count INT DEFAULT 0",
        "ALTER TABLE lead_emails ADD COLUMN direction VARCHAR(16) DEFAULT 'outbound'",
        "ALTER TABLE lead_emails ADD COLUMN in_reply_to VARCHAR(255) DEFAULT NULL",
        "ALTER TABLE lead_emails ADD INDEX idx_lead_emails_token (tracking_token)",
      ]) {
        try {
          await db.query(colSql);
        } catch (colErr) {
          const msg = String(colErr?.message || "").toLowerCase();
          if (!msg.includes("duplicate column") && !msg.includes("duplicate key")) {
            console.warn("Notice: lead_emails column migration warning:", colErr.message);
          }
        }
      }

      // Admin-managed email templates for counsellor lead emails
      await db.query(`
        CREATE TABLE IF NOT EXISTS email_templates (
          id INT AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          subject VARCHAR(255) NOT NULL,
          body TEXT NOT NULL,
          is_active TINYINT(1) DEFAULT 1,
          created_by VARCHAR(255) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      try {
        const [[tplCount]] = await db.query(
          "SELECT COUNT(*) AS cnt FROM email_templates"
        );
        if (Number(tplCount?.cnt || 0) === 0) {
          const starterTemplates = [
            [
              "Course Details",
              "Course Details for {{course}} — Compare Degree",
              "Hi {{name}},\n\nThank you for showing interest in {{course}} at {{college}}.\n\nI would be happy to share the complete syllabus, fee structure, eligibility criteria, and scholarship options with you.\n\nPlease let me know a convenient time for a quick call to discuss this in detail.",
              "System",
            ],
            [
              "Follow-up",
              "Following up on your {{course}} inquiry",
              "Hi {{name}},\n\nI tried reaching out to you regarding your inquiry for {{course}}.\n\nIf you have any questions about admissions, EMI plans, or comparing universities, feel free to reply to this email or share a suitable time to connect.",
              "System",
            ],
            [
              "Fee & EMI Plan",
              "Fee Structure & No-Cost EMI Options for {{course}}",
              "Hi {{name}},\n\nHere is a quick update regarding flexible payment options for {{course}} at {{college}}.\n\nNo-cost EMI and semester-wise payment plans are available to make your admission smooth and affordable. Reply to this email and I will share the exact monthly breakdown for you.",
              "System",
            ],
          ];
          for (const row of starterTemplates) {
            await db.query(
              "INSERT INTO email_templates (name, subject, body, created_by) VALUES (?, ?, ?, ?)",
              row
            );
          }
        }
      } catch (tplErr) {
        console.warn("Notice: could not seed email_templates:", tplErr.message);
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

let lastReconcileAt = 0;

/**
 * Reconciles existing leads & call_logs against the current Admin `users` and `units` tables.
 * - Updates stale renamed counsellor/unit names by ID.
 * - Links missing counsellor_id / unit_id where the name still matches an active record.
 * - Resets orphaned/deleted counsellors to Unassigned (NULL) and clears deleted unit references.
 */
export async function reconcileRecordsWithAdmin(db = getDbPool(), { force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastReconcileAt < 15000) return;
  lastReconcileAt = now;

  try {
    // 1. Sync existing lead counsellor names from users table by ID
    await db.query(`
      UPDATE leads l
      INNER JOIN users u ON l.counsellor_id = u.id
      SET l.counsellor = u.name
      WHERE l.counsellor IS NULL OR l.counsellor != u.name
    `);

    // 2. Backfill counsellor_id on leads where counsellor name matches an existing user
    await db.query(`
      UPDATE leads l
      INNER JOIN users u ON LOWER(TRIM(l.counsellor)) = LOWER(TRIM(u.name))
      SET l.counsellor_id = u.id, l.counsellor = u.name
      WHERE l.counsellor_id IS NULL
        AND l.counsellor IS NOT NULL
        AND l.counsellor != ''
        AND l.counsellor != 'Unassigned'
    `);

    // 3. Reset leads pointing to deleted/non-existent users to Unassigned
    await db.query(`
      UPDATE leads l
      LEFT JOIN users u ON l.counsellor_id = u.id
      SET l.counsellor = NULL, l.counsellor_id = NULL
      WHERE l.counsellor_id IS NOT NULL AND u.id IS NULL
    `);
    await db.query(`
      UPDATE leads l
      LEFT JOIN users u ON LOWER(TRIM(l.counsellor)) = LOWER(TRIM(u.name))
      SET l.counsellor = NULL, l.counsellor_id = NULL
      WHERE l.counsellor IS NOT NULL
        AND l.counsellor != ''
        AND l.counsellor != 'Unassigned'
        AND u.id IS NULL
    `);

    // 4. Sync existing lead unit names from units table by ID
    await db.query(`
      UPDATE leads l
      INNER JOIN units un ON l.unit_id = un.id
      SET l.center = un.name
      WHERE l.center IS NULL OR l.center != un.name
    `);

    // 5. Backfill unit_id on leads where center name matches an existing unit
    await db.query(`
      UPDATE leads l
      INNER JOIN units un ON LOWER(TRIM(l.center)) = LOWER(TRIM(un.name))
      SET l.unit_id = un.id, l.center = un.name
      WHERE l.unit_id IS NULL
        AND l.center IS NOT NULL
        AND l.center != ''
    `);

    // 6. Clear deleted/non-existent unit references on leads
    await db.query(`
      UPDATE leads l
      LEFT JOIN units un ON l.unit_id = un.id
      SET l.unit_id = NULL, l.center = NULL
      WHERE l.unit_id IS NOT NULL AND un.id IS NULL
    `);
    await db.query(`
      UPDATE leads l
      LEFT JOIN units un ON LOWER(TRIM(l.center)) = LOWER(TRIM(un.name))
      SET l.unit_id = NULL, l.center = NULL
      WHERE l.center IS NOT NULL
        AND l.center != ''
        AND un.id IS NULL
    `);

    // 7. Reconcile unit reference for leads whose valid counsellor belongs to an existing unit
    await db.query(`
      UPDATE leads l
      INNER JOIN users u ON l.counsellor_id = u.id
      INNER JOIN units un ON u.unit_id = un.id
      SET l.unit_id = un.id, l.center = un.name
      WHERE l.unit_id IS NULL AND u.role = 'Counsellor'
    `);

    // 8. Sync call_logs names from active users/units and clear broken ID pointers (keeping historical names)
    await db.query(`
      UPDATE call_logs c
      INNER JOIN users u ON c.counsellor_id = u.id
      SET c.counsellor_name = u.name
      WHERE c.counsellor_name IS NULL OR c.counsellor_name != u.name
    `);
    await db.query(`
      UPDATE call_logs c
      LEFT JOIN users u ON c.counsellor_id = u.id
      SET c.counsellor_id = NULL
      WHERE c.counsellor_id IS NOT NULL AND u.id IS NULL
    `);
    await db.query(`
      UPDATE call_logs c
      INNER JOIN units un ON c.unit_id = un.id
      SET c.unit_name = un.name
      WHERE c.unit_name IS NULL OR c.unit_name != un.name
    `);
    await db.query(`
      UPDATE call_logs c
      LEFT JOIN units un ON c.unit_id = un.id
      SET c.unit_id = NULL
      WHERE c.unit_id IS NOT NULL AND un.id IS NULL
    `);

    // 9. Fix existing Meta Ads leads where course was saved as campaign_name
    const [metaLeads] = await db.query(`
      SELECT id, course, notes FROM leads
      WHERE LOWER(COALESCE(source, '')) LIKE '%meta%'
        AND course IS NOT NULL AND course != ''
        AND notes IS NOT NULL
    `);
    for (const ml of metaLeads) {
      let notesArr = [];
      try {
        notesArr = typeof ml.notes === "string" ? JSON.parse(ml.notes) : ml.notes;
      } catch {
        continue;
      }
      if (!Array.isArray(notesArr) || notesArr.length === 0) continue;

      const metaNote = notesArr.find((n) => String(n?.text || "").includes("Campaign:"));
      if (!metaNote?.text) continue;

      const parts = String(metaNote.text).split("|").map((p) => p.trim());
      let campaignName = "";
      const fieldMap = {};
      for (const part of parts) {
        const colonIdx = part.indexOf(":");
        if (colonIdx === -1) continue;
        const k = part.slice(0, colonIdx).trim().toLowerCase();
        const v = part.slice(colonIdx + 1).trim();
        if (!k || !v) continue;
        if (k === "campaign") campaignName = v;
        else if (!["meta account", "meta leadgen id", "form id", "ad", "location"].includes(k)) {
          fieldMap[k] = v;
        }
      }

      if (!campaignName || String(ml.course).trim().toLowerCase() !== campaignName.toLowerCase()) {
        continue;
      }

      const entries = Object.entries(fieldMap);
      const matchers = [
        (k) => k.includes("online") && k.includes("degree"),
        (k) => k.includes("course") && (k.includes("interest") || k.includes("intrest")),
        (k) => k.includes("course") && !k.includes("fee") && !k.includes("duration") && !k.includes("mode"),
        (k) => k.includes("degree") || k.includes("program"),
      ];
      let realCourse = "";
      for (const m of matchers) {
        const hit = entries.find(([k, v]) => v && m(k));
        if (hit) {
          realCourse = hit[1];
          break;
        }
      }

      await db.query("UPDATE leads SET course = ? WHERE id = ?", [realCourse || null, ml.id]);
    }
  } catch (err) {
    console.warn("reconcileRecordsWithAdmin notice:", err.message);
  }
}

