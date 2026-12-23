/**
 * csvUtils.js – Pure CSV import / export helpers.
 *
 * Extracted from CRMPage.jsx where they were bloating the component.
 * These are dependency-free functions that can be unit-tested in isolation.
 */

// ─── Export ──────────────────────────────────────────────────────────────────

const EXPORT_HEADERS = [
  "Lead ID", "Name", "Mobile", "Email", "Lead Type", "Status",
  "College", "Course", "Unit", "Counsellor", "Source", "Punching Date",
];

/**
 * Convert an array of lead objects to a downloadable CSV file.
 * @param {object[]} leads
 * @param {string}   filename
 */
export function exportLeadsToCSV(leads, filename) {
  const esc = (v) => {
    if (v == null) return "";
    const s = String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const rows = [
    EXPORT_HEADERS.join(","),
    ...leads.map((l) =>
      [
        l.id, l.name, l.mobile, l.email, l.leadType, l.status,
        l.college, l.course, l.center, l.counsellor, l.source,
        l.punchDate ? new Date(l.punchDate).toLocaleString("en-IN") : "",
      ].map(esc).join(",")
    ),
  ];

  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename || `Leads_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ─── Import ──────────────────────────────────────────────────────────────────

/**
 * Auto-detects delimiter (comma, semicolon, or tab) from the header line.
 */
function detectDelimiter(headerLine = "") {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  if (tabCount > commaCount && tabCount > semiCount) return "\t";
  if (semiCount > commaCount) return ";";
  return ",";
}

/**
 * Properly parses a single RFC-4180 CSV line (handles quoted delimiters, escaped
 * quotes, spaces in unquoted cells, and empty cells without shifting columns).
 */
function parseCSVLine(line, delimiter = ",") {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Maps a 2D array of rows (first row = headers) into structured lead objects.
 */
function rowsFromMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { rows: [], error: "File is empty or missing headers." };
  }

  const headers = (matrix[0] || []).map((h) => String(h ?? "").trim());
  const normalizedHeaders = headers.map((h) =>
    h.toLowerCase().replace(/[_-]+/g, " ").trim()
  );

  const findIdx = (...keywords) =>
    normalizedHeaders.findIndex((h) =>
      keywords.some((k) => h.includes(k))
    );

  const excludedForName = [
    "unit",
    "counsellor",
    "counselor",
    "college",
    "university",
    "course",
    "program",
    "source",
    "form",
    "campaign",
    "ad name",
    "page",
    "file",
    "center",
  ];

  const nameIdx = normalizedHeaders.findIndex(
    (h) =>
      (h.includes("name") ||
        h.includes("student") ||
        h.includes("candidate") ||
        h === "lead") &&
      !excludedForName.some((ex) => h.includes(ex))
  );
  const mobileIdx = findIdx(
    "mobile",
    "phone",
    "contact",
    "whatsapp",
    "number",
    "mob",
    "tel",
    "cell"
  );
  const emailIdx = findIdx("email", "e mail", "mail");
  const collegeIdx = findIdx("college", "university", "univ", "institute");
  const courseIdx = findIdx("course", "program", "degree");

  if (nameIdx === -1 || mobileIdx === -1) {
    const found = headers.filter(Boolean).slice(0, 8).join(", ");
    return {
      rows: [],
      error: `File must contain Name and Mobile/Phone columns.${
        found ? ` Found: ${found}` : ""
      }`,
    };
  }

  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const name = String(row[nameIdx] ?? "").trim();
    const mobile = String(row[mobileIdx] ?? "").trim();

    if (!name || !mobile) continue;

    rows.push({
      name,
      mobile,
      email: emailIdx !== -1 ? String(row[emailIdx] ?? "").trim() : "",
      college: collegeIdx !== -1 ? String(row[collegeIdx] ?? "").trim() : "",
      course: courseIdx !== -1 ? String(row[courseIdx] ?? "").trim() : "",
    });
  }

  if (rows.length === 0) {
    return {
      rows: [],
      error: "No valid rows found. Ensure each row has both Name and Mobile/Phone values.",
    };
  }

  return { rows };
}

/**
 * Checks if an ArrayBuffer starts with XLSX (ZIP PK\x03\x04) or XLS (OLE2) magic bytes.
 */
function isExcelBuffer(buffer) {
  const bytes = new Uint8Array(buffer.slice(0, 8));
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  return isZip || isOle;
}

/**
 * Parse a CSV or Excel (.xlsx/.xls) file and return structured lead data rows.
 * Handles Excel files even if they were renamed to .csv.
 * Resolves with { rows: object[], error?: string }.
 *
 * @param {File}   file
 * @returns {Promise<{ rows: object[], error?: string }>}
 */
export function parseLeadsCSV(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const buffer = e.target.result;
        const lowerName = String(file?.name || "").toLowerCase();
        const looksLikeExcel =
          isExcelBuffer(buffer) ||
          lowerName.endsWith(".xlsx") ||
          lowerName.endsWith(".xls");

        if (looksLikeExcel) {
          const XLSX = await import("xlsx");
          const workbook = XLSX.read(buffer, { type: "array" });
          const firstSheetName = workbook.SheetNames?.[0];
          if (!firstSheetName) {
            resolve({ rows: [], error: "Excel file has no sheets." });
            return;
          }
          const sheet = workbook.Sheets[firstSheetName];
          const matrix = XLSX.utils.sheet_to_json(sheet, {
            header: 1,
            defval: "",
            raw: false,
          });
          resolve(rowsFromMatrix(matrix));
          return;
        }

        const decoder = new TextDecoder("utf-8");
        const rawText = decoder
          .decode(buffer)
          .replace(/^\uFEFF/, "")
          .replace(/\0/g, "");
        const lines = rawText.split(/\r?\n/).filter((l) => l.trim());

        if (lines.length < 2) {
          resolve({ rows: [], error: "CSV file is empty or missing headers." });
          return;
        }

        const delimiter = detectDelimiter(lines[0]);
        const matrix = lines.map((line) => parseCSVLine(line, delimiter));
        resolve(rowsFromMatrix(matrix));
      } catch (err) {
        resolve({ rows: [], error: err.message || "Failed to parse file." });
      }
    };

    reader.onerror = () => resolve({ rows: [], error: "Failed to read file." });
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Assign counsellors to an array of lead rows using Round Robin.
 * Mutates a copy; returns a new array.
 *
 * @param {object[]} rows
 * @param {string[]} counsellors
 * @returns {object[]}
 */
export function assignRoundRobin(rows, counsellors) {
  if (!counsellors || counsellors.length === 0) return rows;
  return rows.map((row, i) => ({
    ...row,
    counsellor: counsellors[i % counsellors.length],
  }));
}
