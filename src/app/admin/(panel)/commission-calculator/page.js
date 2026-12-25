"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Percent,
  Plus,
  Trash2,
  Download,
  Copy,
  Check,
  RotateCcw,
  BookmarkCheck,
  Award,
  GraduationCap,
} from "lucide-react";

const STORAGE_KEY = "cms_commission_sheets_v1";

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

function createUniversity(name = "", fullFees = "", commissionPct = "") {
  return {
    id: `uni_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    fullFees,
    commissionPct,
  };
}

const DEFAULT_UNIVERSITIES = [
  createUniversity("Manipal University Jaipur", "175000", "20"),
  createUniversity("Amity University", "199000", "18"),
  createUniversity("Jain University", "160000", "22"),
];

export default function CommissionCalculatorPage() {
  const [courseName, setCourseName] = useState("Online MBA");
  const [durationYears, setDurationYears] = useState("2");
  const [universities, setUniversities] = useState(DEFAULT_UNIVERSITIES);
  const [savedSheets, setSavedSheets] = useState([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setTimeout(() => setSavedSheets(parsed), 0);
        }
      }
    } catch {}
  }, []);

  const persistSheets = (next) => {
    setSavedSheets(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const years = Math.max(0.5, Number(durationYears) || 0);
  const totalSemesters = Math.max(1, Math.round(years * 2));

  const computedColumns = useMemo(() => {
    return universities.map((uni) => {
      const fullFees = Math.max(0, Number(uni.fullFees) || 0);
      const commissionPct = Math.max(0, Number(uni.commissionPct) || 0);

      const annualFees = years > 0 ? fullFees / years : 0;
      const semFees = totalSemesters > 0 ? fullFees / totalSemesters : 0;

      const fullCommission = fullFees * (commissionPct / 100);
      const annualCommission = annualFees * (commissionPct / 100);
      const semCommission = semFees * (commissionPct / 100);

      return {
        ...uni,
        fullFeesNum: fullFees,
        commissionPctNum: commissionPct,
        annualFees,
        semFees,
        fullCommission,
        annualCommission,
        semCommission,
      };
    });
  }, [universities, years, totalSemesters]);

  const maxFullCommission = useMemo(() => {
    return Math.max(0, ...computedColumns.map((c) => c.fullCommission));
  }, [computedColumns]);

  const handleAddUniversity = () => {
    setUniversities((prev) => [
      ...prev,
      createUniversity(`University ${prev.length + 1}`, "", ""),
    ]);
  };

  const handleRemoveUniversity = (id) => {
    setUniversities((prev) => (prev.length > 1 ? prev.filter((u) => u.id !== id) : prev));
  };

  const handleUpdateUniversity = (id, field, value) => {
    setUniversities((prev) =>
      prev.map((u) => (u.id === id ? { ...u, [field]: value } : u))
    );
  };

  const handleReset = () => {
    setCourseName("");
    setDurationYears("2");
    setUniversities([
      createUniversity("University 1", "", ""),
      createUniversity("University 2", "", ""),
    ]);
  };

  const handleSaveSheet = () => {
    const title = courseName.trim() || "Untitled Course";
    const sheet = {
      id: `sheet_${Date.now()}`,
      courseName: title,
      durationYears: String(years),
      universities,
      updatedAt: new Date().toISOString(),
    };
    const filtered = savedSheets.filter(
      (s) => s.courseName.toLowerCase() !== title.toLowerCase()
    );
    persistSheets([sheet, ...filtered].slice(0, 30));
  };

  const handleLoadSheet = (sheet) => {
    setCourseName(sheet.courseName || "");
    setDurationYears(sheet.durationYears || "2");
    if (Array.isArray(sheet.universities) && sheet.universities.length > 0) {
      setUniversities(sheet.universities);
    }
  };

  const handleDeleteSheet = (id) => {
    persistSheets(savedSheets.filter((s) => s.id !== id));
  };

  const handleCopySummary = async () => {
    const lines = [
      `Commission Comparison — ${courseName || "Course"} (${years} Year${years === 1 ? "" : "s"} / ${totalSemesters} Semesters)`,
      "--------------------------------------------------",
      ...computedColumns.map((c) => {
        const label = c.name || "University";
        return `${label}\n  Full Fees: ${formatINR(c.fullFeesNum)} | Annual: ${formatINR(c.annualFees)} | Sem: ${formatINR(c.semFees)}\n  Commission (${c.commissionPctNum}%): Full ${formatINR(c.fullCommission)} | Annual ${formatINR(c.annualCommission)} | Sem ${formatINR(c.semCommission)}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headerRow = ["Metric", ...computedColumns.map((c) => c.name || "University")];
    const bodyRows = [
      ["Course", ...computedColumns.map(() => courseName || "—")],
      ["Duration (Years)", ...computedColumns.map(() => years)],
      ["Total Semesters", ...computedColumns.map(() => totalSemesters)],
      ["Full Course Fees (INR)", ...computedColumns.map((c) => c.fullFeesNum.toFixed(2))],
      ["Annual Fees (INR)", ...computedColumns.map((c) => c.annualFees.toFixed(2))],
      ["Semester Fees (INR)", ...computedColumns.map((c) => c.semFees.toFixed(2))],
      ["Commission (%)", ...computedColumns.map((c) => `${c.commissionPctNum}%`)],
      ["Semester Commission (INR)", ...computedColumns.map((c) => c.semCommission.toFixed(2))],
      ["Annual Commission (INR)", ...computedColumns.map((c) => c.annualCommission.toFixed(2))],
      ["Full Course Commission (INR)", ...computedColumns.map((c) => c.fullCommission.toFixed(2))],
    ];
    const csv = [headerRow, ...bodyRows].map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = (courseName || "course").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.download = `commission-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Percent className="h-5 w-5 text-[#8B1E1E]" />
            <span>Commission Calculator</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Compare 1 course across multiple universities — auto-calculates semester, annual &amp; full course fees and commission amounts.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleAddUniversity}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8B1E1E] hover:bg-[#6d1414] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add University</span>
          </button>
          <button
            type="button"
            onClick={handleSaveSheet}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <BookmarkCheck className="h-3.5 w-3.5 text-[#8B1E1E]" />
            <span>Save Course</span>
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
            title="Reset fields"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Course Setup Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
        <div className="sm:col-span-2">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5">
            <GraduationCap className="h-3.5 w-3.5 text-[#8B1E1E]" />
            <span>Course Name</span>
          </label>
          <input
            type="text"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="e.g. Online MBA, Online MCA, Online BBA"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Full Duration (Years)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0.5"
              max="10"
              step="0.5"
              value={durationYears}
              onChange={(e) => setDurationYears(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
            <span className="shrink-0 px-2.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 whitespace-nowrap">
              {totalSemesters} Sem{totalSemesters === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </div>

      {/* Side-by-Side Comparison Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="sticky left-0 z-10 bg-slate-50 text-left px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 w-[220px] min-w-[200px] border-r border-slate-200">
                  {courseName || "Course"} ({years} Yr / {totalSemesters} Sem)
                </th>
                {computedColumns.map((uni) => {
                  const isBest =
                    maxFullCommission > 0 && uni.fullCommission === maxFullCommission;
                  return (
                    <th
                      key={uni.id}
                      className={`px-3 py-3 text-left min-w-[220px] align-top border-r border-slate-100 last:border-r-0 ${
                        isBest ? "bg-emerald-50/70" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={uni.name}
                          onChange={(e) =>
                            handleUpdateUniversity(uni.id, "name", e.target.value)
                          }
                          placeholder="University name"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                        />
                        {universities.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveUniversity(uni.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                            title="Remove university column"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {isBest && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          <Award className="h-3 w-3" />
                          <span>Highest Commission</span>
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {/* Section: Fee Inputs & Breakdown */}
              <tr className="bg-slate-50/60">
                <td
                  colSpan={computedColumns.length + 1}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                >
                  Fee Structure
                </td>
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-bold text-slate-700 border-r border-slate-200">
                  Full Course Fees (₹)
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-2.5 border-r border-slate-100 last:border-r-0">
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={uni.fullFees}
                      onChange={(e) =>
                        handleUpdateUniversity(uni.id, "fullFees", e.target.value)
                      }
                      placeholder="e.g. 175000"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                    />
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-medium text-slate-600 border-r border-slate-200">
                  Annual Fees <span className="text-[10px] text-slate-400">(auto)</span>
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-3 text-xs font-semibold text-slate-800 border-r border-slate-100 last:border-r-0">
                    {formatINR(uni.annualFees)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-medium text-slate-600 border-r border-slate-200">
                  Semester Fees <span className="text-[10px] text-slate-400">(auto)</span>
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-3 text-xs font-semibold text-slate-800 border-r border-slate-100 last:border-r-0">
                    {formatINR(uni.semFees)}
                  </td>
                ))}
              </tr>

              {/* Section: Commission Input & Amounts */}
              <tr className="bg-rose-50/50">
                <td
                  colSpan={computedColumns.length + 1}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8B1E1E]"
                >
                  Commission Breakdown
                </td>
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-bold text-slate-700 border-r border-slate-200">
                  Full Course Commission (%)
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-2.5 border-r border-slate-100 last:border-r-0">
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={uni.commissionPct}
                        onChange={(e) =>
                          handleUpdateUniversity(uni.id, "commissionPct", e.target.value)
                        }
                        placeholder="e.g. 20"
                        className="w-full h-9 pl-3 pr-7 rounded-lg border border-rose-200 bg-rose-50/30 text-xs font-bold text-[#8B1E1E] focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8B1E1E]/70">
                        %
                      </span>
                    </div>
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-semibold text-slate-700 border-r border-slate-200">
                  Semester Commission (₹)
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-3 text-xs font-bold text-slate-900 border-r border-slate-100 last:border-r-0">
                    {formatINR(uni.semCommission)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky left-0 z-10 bg-white px-4 py-3 text-xs font-semibold text-slate-700 border-r border-slate-200">
                  Annual Commission (₹)
                </td>
                {computedColumns.map((uni) => (
                  <td key={uni.id} className="px-3 py-3 text-xs font-bold text-slate-900 border-r border-slate-100 last:border-r-0">
                    {formatINR(uni.annualCommission)}
                  </td>
                ))}
              </tr>

              <tr className="bg-emerald-50/50">
                <td className="sticky left-0 z-10 bg-emerald-50 px-4 py-3.5 text-xs font-extrabold text-emerald-900 border-r border-emerald-100">
                  Full Course Commission (₹)
                </td>
                {computedColumns.map((uni) => {
                  const isBest =
                    maxFullCommission > 0 && uni.fullCommission === maxFullCommission;
                  return (
                    <td
                      key={uni.id}
                      className={`px-3 py-3.5 text-sm font-extrabold border-r border-emerald-100 last:border-r-0 ${
                        isBest ? "text-emerald-700 bg-emerald-100/60" : "text-slate-900"
                      }`}
                    >
                      {formatINR(uni.fullCommission)}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Course Comparisons */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookmarkCheck className="h-4 w-4 text-[#8B1E1E]" />
            <span>Saved Course Sheets ({savedSheets.length})</span>
          </h2>
          {savedSheets.length > 0 && (
            <button
              type="button"
              onClick={() => persistSheets([])}
              className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
            >
              Clear All
            </button>
          )}
        </div>

        {savedSheets.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            No saved course sheets yet. Click <strong>Save Course</strong> above to keep comparisons for MBA, MCA, BBA, etc.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedSheets.map((sheet) => (
              <div
                key={sheet.id}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {sheet.courseName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {sheet.durationYears} yr · {sheet.universities?.length || 0} universities
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleLoadSheet(sheet)}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-[#8B1E1E] text-xs font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSheet(sheet.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete saved sheet"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
