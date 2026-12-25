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
  Award,
  GraduationCap,
  Search,
  LayoutList,
  Columns3,
  ArrowUpDown,
  ListPlus,
  X,
  FolderPlus,
} from "lucide-react";

const STORAGE_KEY = "cms_commission_workspace_v2";
const LEGACY_STORAGE_KEY = "cms_commission_sheets_v1";

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function emptyEntry() {
  return {
    fullFees: "",
    additionalFees: "",
    subventionPct: "",
    commissionPct: "",
  };
}

function createInitialWorkspace() {
  const u1 = { id: "uni_muj", name: "Manipal University Jaipur" };
  const u2 = { id: "uni_amity", name: "Amity University" };
  const u3 = { id: "uni_jain", name: "Jain University" };
  const c1 = {
    id: "course_mba",
    name: "Online MBA",
    durationYears: "2",
    entries: {
      [u1.id]: {
        fullFees: "175000",
        additionalFees: "5000",
        subventionPct: "0",
        commissionPct: "20",
      },
      [u2.id]: {
        fullFees: "199000",
        additionalFees: "6000",
        subventionPct: "2",
        commissionPct: "18",
      },
      [u3.id]: {
        fullFees: "160000",
        additionalFees: "4000",
        subventionPct: "0",
        commissionPct: "22",
      },
    },
  };
  return {
    universities: [u1, u2, u3],
    courses: [c1],
    activeCourseId: c1.id,
  };
}

function computeMetrics(entry, years, totalSemesters) {
  const fullFees = Math.max(0, Number(entry?.fullFees) || 0);
  const additionalFees = Math.max(0, Number(entry?.additionalFees) || 0);
  const subventionPct = Math.min(100, Math.max(0, Number(entry?.subventionPct) || 0));
  const commissionPct = Math.max(0, Number(entry?.commissionPct) || 0);

  const annualFees = years > 0 ? fullFees / years : 0;
  const semFees = totalSemesters > 0 ? fullFees / totalSemesters : 0;

  // Non-commissionable additional fees (exam, alumni, etc.) excluded before subvention & commission
  const afterAdditionalFees = Math.max(0, fullFees - additionalFees);
  const subventionAmount = afterAdditionalFees * (subventionPct / 100);
  const eligibleBase = Math.max(0, afterAdditionalFees - subventionAmount);

  const fullCommission = eligibleBase * (commissionPct / 100);
  const annualCommission = years > 0 ? fullCommission / years : 0;
  const semCommission = totalSemesters > 0 ? fullCommission / totalSemesters : 0;

  return {
    fullFeesNum: fullFees,
    additionalFeesNum: additionalFees,
    subventionPctNum: subventionPct,
    commissionPctNum: commissionPct,
    annualFees,
    semFees,
    afterAdditionalFees,
    subventionAmount,
    eligibleBase,
    fullCommission,
    annualCommission,
    semCommission,
  };
}

export default function CommissionCalculatorPage() {
  const [universities, setUniversities] = useState([]);
  const [courses, setCourses] = useState([]);
  const [activeCourseId, setActiveCourseId] = useState("");
  const [hydrated, setHydrated] = useState(false);

  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState("rows"); // "rows" | "columns"
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [bulkText, setBulkText] = useState("");

  // Add Course modal/inline bar
  const [showAddCourse, setShowAddCourse] = useState(false);
  const [newCourseName, setNewCourseName] = useState("");
  const [newCourseDuration, setNewCourseDuration] = useState("2");

  // Load workspace from localStorage (with graceful fallback to legacy v1 or defaults)
  useEffect(() => {
    let initial = null;
    try {
      const savedV2 = localStorage.getItem(STORAGE_KEY);
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (
          parsed &&
          Array.isArray(parsed.universities) &&
          Array.isArray(parsed.courses) &&
          parsed.courses.length > 0
        ) {
          initial = parsed;
        }
      } else {
        const savedV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (savedV1) {
          const sheets = JSON.parse(savedV1);
          if (Array.isArray(sheets) && sheets.length > 0) {
            const uniMap = new Map();
            const migratedCourses = sheets.map((s) => {
              const entries = {};
              for (const u of s.universities || []) {
                const key = (u.name || "").trim().toLowerCase();
                if (!key) continue;
                let existing = uniMap.get(key);
                if (!existing) {
                  existing = { id: u.id || makeId("uni"), name: u.name };
                  uniMap.set(key, existing);
                }
                entries[existing.id] = {
                  fullFees: u.fullFees || "",
                  additionalFees: "",
                  subventionPct: "",
                  commissionPct: u.commissionPct || "",
                };
              }
              return {
                id: s.id || makeId("course"),
                name: s.courseName || "Untitled Course",
                durationYears: s.durationYears || "2",
                entries,
              };
            });
            const migratedUnis = Array.from(uniMap.values());
            if (migratedUnis.length > 0 && migratedCourses.length > 0) {
              initial = {
                universities: migratedUnis,
                courses: migratedCourses,
                activeCourseId: migratedCourses[0].id,
              };
            }
          }
        }
      }
    } catch {}

    const chosen = initial || createInitialWorkspace();
    setTimeout(() => {
      setUniversities(chosen.universities);
      setCourses(chosen.courses);
      setActiveCourseId(
        chosen.courses.some((c) => c.id === chosen.activeCourseId)
          ? chosen.activeCourseId
          : chosen.courses[0].id
      );
      setHydrated(true);
    }, 0);
  }, []);

  // Auto-save workspace whenever universities, courses, or active course changes
  useEffect(() => {
    if (!hydrated || courses.length === 0) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ universities, courses, activeCourseId })
      );
    } catch {}
  }, [hydrated, universities, courses, activeCourseId]);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) || courses[0] || null,
    [courses, activeCourseId]
  );

  const years = Math.max(0.5, Number(activeCourse?.durationYears) || 0);
  const totalSemesters = Math.max(1, Math.round(years * 2));

  const computedAll = useMemo(() => {
    const entries = activeCourse?.entries || {};
    return universities.map((uni) => {
      const entry = entries[uni.id] || emptyEntry();
      return {
        ...uni,
        entry,
        ...computeMetrics(entry, years, totalSemesters),
      };
    });
  }, [universities, activeCourse, years, totalSemesters]);

  const computedList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = q
      ? computedAll.filter((u) => (u.name || "").toLowerCase().includes(q))
      : [...computedAll];

    switch (sortBy) {
      case "name":
        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        break;
      case "fees_asc":
        list.sort((a, b) => a.fullFeesNum - b.fullFeesNum);
        break;
      case "fees_desc":
        list.sort((a, b) => b.fullFeesNum - a.fullFeesNum);
        break;
      case "comm_desc":
        list.sort((a, b) => b.fullCommission - a.fullCommission);
        break;
      case "pct_desc":
        list.sort((a, b) => b.commissionPctNum - a.commissionPctNum);
        break;
      default:
        break;
    }
    return list;
  }, [computedAll, searchQuery, sortBy]);

  const stats = useMemo(() => {
    const filled = computedAll.filter((c) => c.fullFeesNum > 0);
    const maxFullComm = Math.max(0, ...computedAll.map((c) => c.fullCommission));
    const bestUni =
      maxFullComm > 0 ? computedAll.find((c) => c.fullCommission === maxFullComm) : null;
    const avgPct =
      filled.length > 0
        ? filled.reduce((sum, c) => sum + c.commissionPctNum, 0) / filled.length
        : 0;
    const minFees =
      filled.length > 0 ? Math.min(...filled.map((c) => c.fullFeesNum)) : 0;
    return { maxFullComm, bestUni, avgPct, minFees };
  }, [computedAll]);

  // ── Course handlers ──────────────────────────────────────────────────────
  const updateActiveCourse = (patch) => {
    if (!activeCourse) return;
    setCourses((prev) =>
      prev.map((c) => (c.id === activeCourse.id ? { ...c, ...patch } : c))
    );
  };

  const handleAddCourse = (e) => {
    e?.preventDefault?.();
    const name = newCourseName.trim();
    if (!name) return;
    const newCourse = {
      id: makeId("course"),
      name,
      durationYears: String(Math.max(0.5, Number(newCourseDuration) || 2)),
      // Automatically inherits all existing universities with blank fee/commission entries
      entries: {},
    };
    setCourses((prev) => [...prev, newCourse]);
    setActiveCourseId(newCourse.id);
    setNewCourseName("");
    setNewCourseDuration("2");
    setShowAddCourse(false);
  };

  const handleDeleteCourse = () => {
    if (courses.length <= 1 || !activeCourse) return;
    const remaining = courses.filter((c) => c.id !== activeCourse.id);
    setCourses(remaining);
    setActiveCourseId(remaining[0].id);
  };

  // ── University handlers (shared across all courses) ──────────────────────
  const handleAddUniversity = () => {
    setUniversities((prev) => [
      ...prev,
      { id: makeId("uni"), name: `University ${prev.length + 1}` },
    ]);
  };

  const handleBulkAdd = () => {
    const names = bulkText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;

    const existingLower = new Set(
      universities.map((u) => (u.name || "").trim().toLowerCase())
    );
    const newItems = names
      .filter((name) => !existingLower.has(name.toLowerCase()))
      .map((name) => ({ id: makeId("uni"), name }));

    if (newItems.length > 0) {
      setUniversities((prev) => [...prev, ...newItems]);
      if (universities.length + newItems.length > 6) {
        setViewMode("rows");
      }
    }
    setBulkText("");
    setShowBulkAdd(false);
  };

  const handleRenameUniversity = (uniId, name) => {
    setUniversities((prev) =>
      prev.map((u) => (u.id === uniId ? { ...u, name } : u))
    );
  };

  const handleRemoveUniversity = (uniId) => {
    if (universities.length <= 1) return;
    setUniversities((prev) => prev.filter((u) => u.id !== uniId));
    setCourses((prev) =>
      prev.map((c) => {
        if (!c.entries || !(uniId in c.entries)) return c;
        const nextEntries = { ...c.entries };
        delete nextEntries[uniId];
        return { ...c, entries: nextEntries };
      })
    );
  };

  const handleUpdateEntry = (uniId, field, value) => {
    if (!activeCourse) return;
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== activeCourse.id) return c;
        const prevEntry = c.entries?.[uniId] || emptyEntry();
        return {
          ...c,
          entries: {
            ...(c.entries || {}),
            [uniId]: { ...prevEntry, [field]: value },
          },
        };
      })
    );
  };

  const handleResetCourseEntries = () => {
    if (!activeCourse) return;
    updateActiveCourse({ entries: {} });
  };

  const handleCopySummary = async () => {
    const courseLabel = activeCourse?.name || "Course";
    const lines = [
      `Commission Comparison — ${courseLabel} (${years} Year${years === 1 ? "" : "s"} / ${totalSemesters} Semesters)`,
      "--------------------------------------------------",
      ...computedList.map((c) => {
        const label = c.name || "University";
        return `${label}
  Full Fees: ${formatINR(c.fullFeesNum)} | Annual: ${formatINR(c.annualFees)} | Sem: ${formatINR(c.semFees)}
  Non-Comm. Fees (Exam/Alumni): ${formatINR(c.additionalFeesNum)} | Subvention (${c.subventionPctNum}%): ${formatINR(c.subventionAmount)}
  Commissionable Base: ${formatINR(c.eligibleBase)}
  Commission (${c.commissionPctNum}%): Full ${formatINR(c.fullCommission)} | Annual ${formatINR(c.annualCommission)} | Sem ${formatINR(c.semCommission)}`;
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
    const courseLabel = activeCourse?.name || "Course";
    const list = computedList;
    let csv = "";

    if (viewMode === "rows") {
      const headers = [
        "University",
        "Course",
        "Duration (Years)",
        "Total Semesters",
        "Full Course Fees (INR)",
        "Annual Fees (INR)",
        "Semester Fees (INR)",
        "Additional Fees - Exam/Alumni (INR)",
        "Subvention (%)",
        "Subvention Deducted (INR)",
        "Eligible Commissionable Base (INR)",
        "Commission (%)",
        "Semester Commission (INR)",
        "Annual Commission (INR)",
        "Full Course Commission (INR)",
      ];
      const rows = list.map((c) => [
        c.name || "University",
        courseLabel,
        years,
        totalSemesters,
        c.fullFeesNum.toFixed(2),
        c.annualFees.toFixed(2),
        c.semFees.toFixed(2),
        c.additionalFeesNum.toFixed(2),
        `${c.subventionPctNum}%`,
        c.subventionAmount.toFixed(2),
        c.eligibleBase.toFixed(2),
        `${c.commissionPctNum}%`,
        c.semCommission.toFixed(2),
        c.annualCommission.toFixed(2),
        c.fullCommission.toFixed(2),
      ]);
      csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    } else {
      const headerRow = ["Metric", ...list.map((c) => c.name || "University")];
      const bodyRows = [
        ["Course", ...list.map(() => courseLabel)],
        ["Duration (Years)", ...list.map(() => years)],
        ["Total Semesters", ...list.map(() => totalSemesters)],
        ["Full Course Fees (INR)", ...list.map((c) => c.fullFeesNum.toFixed(2))],
        ["Annual Fees (INR)", ...list.map((c) => c.annualFees.toFixed(2))],
        ["Semester Fees (INR)", ...list.map((c) => c.semFees.toFixed(2))],
        ["Additional Fees - Exam/Alumni (INR)", ...list.map((c) => c.additionalFeesNum.toFixed(2))],
        ["Subvention (%)", ...list.map((c) => `${c.subventionPctNum}%`)],
        ["Subvention Deducted (INR)", ...list.map((c) => c.subventionAmount.toFixed(2))],
        ["Eligible Commissionable Base (INR)", ...list.map((c) => c.eligibleBase.toFixed(2))],
        ["Commission (%)", ...list.map((c) => `${c.commissionPctNum}%`)],
        ["Semester Commission (INR)", ...list.map((c) => c.semCommission.toFixed(2))],
        ["Annual Commission (INR)", ...list.map((c) => c.annualCommission.toFixed(2))],
        ["Full Course Commission (INR)", ...list.map((c) => c.fullCommission.toFixed(2))],
      ];
      csv = [headerRow, ...bodyRows].map((r) => r.map(esc).join(",")).join("\n");
    }

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = courseLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.download = `commission-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!hydrated || !activeCourse) {
    return (
      <div className="p-8 text-center text-sm text-slate-400 animate-pulse">
        Loading Commission Calculator...
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Percent className="h-5 w-5 text-[#8B1E1E]" />
            <span>Commission Calculator</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Universities are shared across all courses — deducts exam/alumni fees &amp; subvention % before calculating commission.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowAddCourse((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Add Course</span>
          </button>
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
            onClick={() => setShowBulkAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[#8B1E1E] text-xs font-semibold cursor-pointer"
          >
            <ListPlus className="h-3.5 w-3.5" />
            <span>Bulk Add</span>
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
            onClick={handleResetCourseEntries}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
            title="Clear fee/commission values for this course"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Add Course Drawer */}
      {showAddCourse && (
        <form
          onSubmit={handleAddCourse}
          className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
        >
          <div className="flex-1">
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              New Course Name (reuses all {universities.length} universities automatically)
            </label>
            <input
              type="text"
              required
              value={newCourseName}
              onChange={(e) => setNewCourseName(e.target.value)}
              placeholder="e.g. Online MCA, Online BBA, Online BCA"
              className="w-full h-9 px-3 rounded-xl bg-white text-slate-900 text-xs font-semibold focus:outline-none"
            />
          </div>
          <div className="w-full sm:w-36">
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Duration (Years)
            </label>
            <input
              type="number"
              min="0.5"
              max="10"
              step="0.5"
              value={newCourseDuration}
              onChange={(e) => setNewCourseDuration(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-white text-slate-900 text-xs font-semibold focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="h-9 px-4 rounded-xl bg-[#8B1E1E] hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              Create Course
            </button>
            <button
              type="button"
              onClick={() => setShowAddCourse(false)}
              className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Bulk Add Universities Drawer */}
      {showBulkAdd && (
        <div className="bg-rose-50/50 border border-rose-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Bulk Add Universities</h3>
              <p className="text-[11px] text-slate-600">
                Paste university names separated by new lines or commas — added across all {courses.length} course{courses.length === 1 ? "" : "s"}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkAdd(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            rows={3}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"Lovely Professional University\nNMIMS University\nSymbiosis SCDL\nChandigarh University"}
            className="w-full p-3 rounded-xl border border-rose-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBulkAdd(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleBulkAdd}
              className="px-3.5 py-1.5 rounded-lg bg-[#8B1E1E] hover:bg-[#6d1414] text-white text-xs font-bold cursor-pointer"
            >
              Add Universities
            </button>
          </div>
        </div>
      )}

      {/* Course Selector + Setup + KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
          <div className="sm:col-span-5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-[#8B1E1E]" />
              <span>Select Course ({courses.length})</span>
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={activeCourse.id}
                onChange={(e) => setActiveCourseId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.durationYears} Yr)
                  </option>
                ))}
              </select>
              {courses.length > 1 && (
                <button
                  type="button"
                  onClick={handleDeleteCourse}
                  className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                  title="Delete selected course"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Course Name
            </label>
            <input
              type="text"
              value={activeCourse.name}
              onChange={(e) => updateActiveCourse({ name: e.target.value })}
              placeholder="e.g. Online MBA"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Duration (Years)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0.5"
                max="10"
                step="0.5"
                value={activeCourse.durationYears}
                onChange={(e) => updateActiveCourse({ durationYears: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
              <span className="shrink-0 px-2 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-600 whitespace-nowrap">
                {totalSemesters} Sem
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 grid grid-cols-3 gap-2.5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3">
            <p className="text-[10px] font-bold uppercase text-slate-400">Universities</p>
            <p className="text-lg font-extrabold text-slate-900 mt-1">{universities.length}</p>
            <p className="text-[10px] text-slate-500 truncate">Avg {stats.avgPct.toFixed(1)}%</p>
          </div>
          <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 shadow-2xs p-3">
            <p className="text-[10px] font-bold uppercase text-emerald-700">Highest Comm</p>
            <p className="text-xs sm:text-sm font-extrabold text-emerald-800 mt-1 truncate">
              {formatINR(stats.maxFullComm)}
            </p>
            <p className="text-[10px] text-emerald-700/80 truncate">{stats.bestUni?.name || "—"}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3">
            <p className="text-[10px] font-bold uppercase text-slate-400">Lowest Fee</p>
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 mt-1 truncate">
              {stats.minFees > 0 ? formatINR(stats.minFees) : "—"}
            </p>
            <p className="text-[10px] text-slate-500">Full course</p>
          </div>
        </div>
      </div>

      {/* Formula Note */}
      <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold text-slate-800">Formula:</span>
        <span>Eligible Base = (Full Fees − Additional Fees) × (1 − Subvention %)</span>
        <span>•</span>
        <span>Full Comm = Eligible Base × Comm %</span>
        <span>•</span>
        <span>Annual = Full ÷ {years} Yr</span>
        <span>•</span>
        <span>Sem = Full ÷ {totalSemesters} Sem</span>
        <span className="ml-auto text-emerald-700 font-semibold">Auto-saved</span>
      </div>

      {/* Search, Sort & View Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${universities.length} universities...`}
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div className="relative shrink-0">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-9 pl-7 pr-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            >
              <option value="default">Sort: Added Order</option>
              <option value="comm_desc">Highest Commission</option>
              <option value="pct_desc">Highest %</option>
              <option value="fees_asc">Lowest Fees</option>
              <option value="fees_desc">Highest Fees</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("rows")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === "rows"
                ? "bg-[#8B1E1E] text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" />
            <span>Rows</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("columns")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === "columns"
                ? "bg-[#8B1E1E] text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>Columns</span>
          </button>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {computedList.length === 0 ? (
          <p className="text-xs text-slate-400 py-10 text-center">
            No universities match &ldquo;{searchQuery}&rdquo;.
          </p>
        ) : viewMode === "rows" ? (
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-xs border-collapse min-w-[1280px]">
              <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
                <tr className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                  <th className="sticky left-0 z-30 bg-slate-50 text-left px-3 py-3 min-w-[210px] border-r border-slate-200">
                    University
                  </th>
                  <th className="text-left px-2.5 py-3 min-w-[115px]">Full Fees (₹)</th>
                  <th className="text-right px-2.5 py-3 min-w-[95px]">Annual Fees</th>
                  <th className="text-right px-2.5 py-3 min-w-[95px]">Sem Fees</th>
                  <th className="text-left px-2.5 py-3 min-w-[110px]" title="Exam, Alumni, or non-commissionable fees">
                    Addl. Fees (₹)
                  </th>
                  <th className="text-left px-2.5 py-3 min-w-[90px]">Subvention %</th>
                  <th className="text-right px-2.5 py-3 min-w-[110px]">Eligible Base</th>
                  <th className="text-left px-2.5 py-3 min-w-[90px] text-[#8B1E1E]">Comm (%)</th>
                  <th className="text-right px-2.5 py-3 min-w-[105px]">Sem Comm</th>
                  <th className="text-right px-2.5 py-3 min-w-[105px]">Annual Comm</th>
                  <th className="text-right px-2.5 py-3 min-w-[120px] text-emerald-800 bg-emerald-50/70">
                    Full Comm
                  </th>
                  <th className="px-2 py-3 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computedList.map((uni) => {
                  const isBest =
                    stats.maxFullComm > 0 && uni.fullCommission === stats.maxFullComm;
                  return (
                    <tr
                      key={uni.id}
                      className={`hover:bg-slate-50/70 ${isBest ? "bg-emerald-50/25" : ""}`}
                    >
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={uni.name}
                            onChange={(e) => handleRenameUniversity(uni.id, e.target.value)}
                            placeholder="University name"
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                          />
                          {isBest && (
                            <Award
                              className="h-4 w-4 text-emerald-600 shrink-0"
                              title="Highest Commission"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={uni.entry.fullFees}
                          onChange={(e) =>
                            handleUpdateEntry(uni.id, "fullFees", e.target.value)
                          }
                          placeholder="0"
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                        />
                      </td>
                      <td className="px-2.5 py-2 text-right font-medium text-slate-700 whitespace-nowrap">
                        {formatINR(uni.annualFees)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-medium text-slate-700 whitespace-nowrap">
                        {formatINR(uni.semFees)}
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={uni.entry.additionalFees}
                          onChange={(e) =>
                            handleUpdateEntry(uni.id, "additionalFees", e.target.value)
                          }
                          placeholder="Exam/Alumni"
                          className="w-full h-8 px-2 rounded-lg border border-amber-200 bg-amber-50/40 text-xs font-semibold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-500"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={uni.entry.subventionPct}
                            onChange={(e) =>
                              handleUpdateEntry(uni.id, "subventionPct", e.target.value)
                            }
                            placeholder="0"
                            className="w-full h-8 pl-2 pr-5 rounded-lg border border-amber-200 bg-amber-50/40 text-xs font-semibold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-500"
                          />
                          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700">
                            %
                          </span>
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-semibold text-slate-800 whitespace-nowrap">
                        {formatINR(uni.eligibleBase)}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={uni.entry.commissionPct}
                            onChange={(e) =>
                              handleUpdateEntry(uni.id, "commissionPct", e.target.value)
                            }
                            placeholder="0"
                            className="w-full h-8 pl-2 pr-5 rounded-lg border border-rose-200 bg-rose-50/30 text-xs font-bold text-[#8B1E1E] focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                          />
                          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#8B1E1E]/70">
                            %
                          </span>
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(uni.semCommission)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(uni.annualCommission)}
                      </td>
                      <td
                        className={`px-2.5 py-2 text-right font-extrabold whitespace-nowrap ${
                          isBest
                            ? "text-emerald-700 bg-emerald-100/60"
                            : "text-slate-900 bg-emerald-50/30"
                        }`}
                      >
                        {formatINR(uni.fullCommission)}
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        {universities.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveUniversity(uni.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Remove university from all courses"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* COLUMN MATRIX VIEW */
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="sticky left-0 z-10 bg-slate-50 text-left px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 w-[235px] min-w-[215px] border-r border-slate-200">
                    {activeCourse.name} ({years} Yr / {totalSemesters} Sem)
                  </th>
                  {computedList.map((uni) => {
                    const isBest =
                      stats.maxFullComm > 0 && uni.fullCommission === stats.maxFullComm;
                    return (
                      <th
                        key={uni.id}
                        className={`px-3 py-3 text-left min-w-[215px] align-top border-r border-slate-100 last:border-r-0 ${
                          isBest ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={uni.name}
                            onChange={(e) => handleRenameUniversity(uni.id, e.target.value)}
                            placeholder="University name"
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                          />
                          {universities.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveUniversity(uni.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                              title="Remove university from all courses"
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
                <tr className="bg-slate-50/60">
                  <td
                    colSpan={computedList.length + 1}
                    className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                  >
                    Fee Structure
                  </td>
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Full Course Fees (₹)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2 border-r border-slate-100 last:border-r-0">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={uni.entry.fullFees}
                        onChange={(e) => handleUpdateEntry(uni.id, "fullFees", e.target.value)}
                        placeholder="e.g. 175000"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                      />
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 border-r border-slate-200">
                    Annual Fees <span className="text-[10px] text-slate-400">(auto)</span>
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-semibold text-slate-800 border-r border-slate-100 last:border-r-0">
                      {formatINR(uni.annualFees)}
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 border-r border-slate-200">
                    Semester Fees <span className="text-[10px] text-slate-400">(auto)</span>
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-semibold text-slate-800 border-r border-slate-100 last:border-r-0">
                      {formatINR(uni.semFees)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-amber-50/60">
                  <td
                    colSpan={computedList.length + 1}
                    className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-800"
                  >
                    Deductions (Not Part of Commission)
                  </td>
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Additional Fees — Exam/Alumni (₹)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2 border-r border-slate-100 last:border-r-0">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={uni.entry.additionalFees}
                        onChange={(e) =>
                          handleUpdateEntry(uni.id, "additionalFees", e.target.value)
                        }
                        placeholder="e.g. 5000"
                        className="w-full h-9 px-3 rounded-lg border border-amber-200 bg-amber-50/40 text-xs font-semibold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-500"
                      />
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Subvention Deductible (%)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2 border-r border-slate-100 last:border-r-0">
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={uni.entry.subventionPct}
                          onChange={(e) =>
                            handleUpdateEntry(uni.id, "subventionPct", e.target.value)
                          }
                          placeholder="0"
                          className="w-full h-9 pl-3 pr-7 rounded-lg border border-amber-200 bg-amber-50/40 text-xs font-semibold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-400/30 focus:border-amber-500"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-700">
                          %
                        </span>
                      </div>
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 border-r border-slate-200">
                    Subvention Amount <span className="text-[10px] text-slate-400">(auto)</span>
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-semibold text-amber-800 border-r border-slate-100 last:border-r-0">
                      − {formatINR(uni.subventionAmount)}
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Eligible Commissionable Base
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-bold text-slate-900 border-r border-slate-100 last:border-r-0">
                      {formatINR(uni.eligibleBase)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-rose-50/50">
                  <td
                    colSpan={computedList.length + 1}
                    className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8B1E1E]"
                  >
                    Commission Breakdown
                  </td>
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border-r border-slate-200">
                    Full Course Commission (%)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2 border-r border-slate-100 last:border-r-0">
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={uni.entry.commissionPct}
                          onChange={(e) =>
                            handleUpdateEntry(uni.id, "commissionPct", e.target.value)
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
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Semester Commission (₹)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-bold text-slate-900 border-r border-slate-100 last:border-r-0">
                      {formatINR(uni.semCommission)}
                    </td>
                  ))}
                </tr>

                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Annual Commission (₹)
                  </td>
                  {computedList.map((uni) => (
                    <td key={uni.id} className="px-3 py-2.5 text-xs font-bold text-slate-900 border-r border-slate-100 last:border-r-0">
                      {formatINR(uni.annualCommission)}
                    </td>
                  ))}
                </tr>

                <tr className="bg-emerald-50/50">
                  <td className="sticky left-0 z-10 bg-emerald-50 px-4 py-3.5 text-xs font-extrabold text-emerald-900 border-r border-emerald-100">
                    Full Course Commission (₹)
                  </td>
                  {computedList.map((uni) => {
                    const isBest =
                      stats.maxFullComm > 0 && uni.fullCommission === stats.maxFullComm;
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
        )}
      </div>
    </div>
  );
}
