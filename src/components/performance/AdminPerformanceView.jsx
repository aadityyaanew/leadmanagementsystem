"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Gauge,
  Download,
  RefreshCw,
  Settings2,
  Lock,
  Unlock,
  Edit3,
  AlertTriangle,
  Award,
  Sparkles,
  Users,
  X,
  Save,
  History,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const REPORT_TABS = [
  { id: "all", label: "Unit-Wise Performance" },
  { id: "pip", label: "PIP List (<50%)" },
  { id: "incentive", label: "Incentive Eligible (70%+)" },
  { id: "top_90", label: "90%+ Achievers" },
  { id: "revenue", label: "Revenue Report" },
  { id: "admission", label: "Admission Report" },
  { id: "config", label: "Tracking ON/OFF" },
  { id: "audit", label: "Audit Log" },
];

function formatINR(val) {
  return `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function categoryBadge(cat) {
  if (cat === "Excellent Performance") return "bg-amber-100 text-amber-800 border-amber-300";
  if (cat === "Good Performance") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (cat === "Minimum Performance") return "bg-sky-100 text-sky-800 border-sky-200";
  return "bg-red-100 text-red-800 border-red-200";
}

export function AdminPerformanceView() {
  const { addToast } = useToast();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [unitId, setUnitId] = useState("");
  const [counsellorId, setCounsellorId] = useState("");
  const [category, setCategory] = useState("ALL");
  const [activeTab, setActiveTab] = useState("all");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [targetModal, setTargetModal] = useState(null);
  const [savingTarget, setSavingTarget] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [configForm, setConfigForm] = useState({
    revenue_weight: 50,
    admission_weight: 50,
    pip_threshold: 50,
    good_threshold: 70,
    excellent_threshold: 90,
  });

  const isAdmin = data?.role === "Admin";

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
        includeAudit: "1",
      });
      if (unitId) params.set("unitId", unitId);
      if (counsellorId) params.set("counsellorId", counsellorId);
      if (category && category !== "ALL") params.set("category", category);

      const res = await fetch(`/api/performance?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast({ title: "Error", description: json.error || "Failed to load performance data", type: "error" });
        setData(null);
      } else {
        setData(json);
      }
    } catch {
      addToast({ title: "Error", description: "Network error loading performance data", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [month, year, unitId, counsellorId, category, addToast]);

  useEffect(() => {
    const t = setTimeout(loadData, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const records = useMemo(() => (Array.isArray(data?.records) ? data.records : []), [data]);
  const summary = data?.summary || {};
  const units = data?.units || [];
  const allCounsellors = useMemo(() => (Array.isArray(data?.allCounsellors) ? data.allCounsellors : []), [data]);
  const config = useMemo(() => data?.config || {}, [data]);
  const auditLogs = data?.auditLogs || [];

  const filteredTabRecords = useMemo(() => {
    if (activeTab === "pip") return records.filter((r) => r.overall_performance_pct < Number(config.pip_threshold ?? 50));
    if (activeTab === "incentive") return records.filter((r) => r.overall_performance_pct >= Number(config.good_threshold ?? 70));
    if (activeTab === "top_90") return records.filter((r) => r.overall_performance_pct >= Number(config.excellent_threshold ?? 90));
    if (activeTab === "revenue") return [...records].sort((a, b) => b.rev_achievement_pct - a.rev_achievement_pct);
    if (activeTab === "admission") return [...records].sort((a, b) => b.admission_achievement_pct - a.admission_achievement_pct);
    return records;
  }, [records, activeTab, config]);

  const filteredAllCounsellors = useMemo(() => {
    return allCounsellors.filter((c) => {
      if (unitId && String(c.unit_id) !== String(unitId)) return false;
      if (counsellorId && String(c.id) !== String(counsellorId)) return false;
      return true;
    });
  }, [allCounsellors, unitId, counsellorId]);

  const openTargetEditor = (row) => {
    setTargetModal({
      counsellor_id: row.counsellor_id,
      counsellor_name: row.counsellor_name,
      unit_name: row.unit_name,
      revenue_target: row.revenue_target ?? 0,
      revenue_achieved: row.revenue_achieved ?? 0,
      crm_revenue_achieved: row.crm_revenue_achieved ?? 0,
      admission_target: row.admission_target ?? 0,
      admissions_achieved: row.admissions_achieved ?? 0,
      crm_admissions_achieved: row.crm_admissions_achieved ?? 0,
      use_crm_data: row.use_crm_data !== false,
      is_finalized: Boolean(row.is_finalized),
    });
  };

  const handleSaveTarget = async (e) => {
    e.preventDefault();
    if (!targetModal) return;
    setSavingTarget(true);
    try {
      const res = await fetch("/api/performance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          counsellor_id: targetModal.counsellor_id,
          period_month: month,
          period_year: year,
          revenue_target: Number(targetModal.revenue_target || 0),
          revenue_achieved: Number(targetModal.revenue_achieved || 0),
          admission_target: Number(targetModal.admission_target || 0),
          admissions_achieved: Number(targetModal.admissions_achieved || 0),
          use_crm_data: Boolean(targetModal.use_crm_data),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save targets");
      addToast({
        title: "Saved",
        description: `Updated targets for ${targetModal.counsellor_name} (${json.calculated?.overall_performance_pct ?? json.calculated?.overallPct ?? 0}%).`,
        type: "success",
      });
      setTargetModal(null);
      loadData();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSavingTarget(false);
    }
  };

  const handleToggleTracking = async (c) => {
    try {
      const res = await fetch("/api/performance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_tracking",
          counsellor_id: c.id,
          enabled: !c.performance_tracking,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to update tracking");
      addToast({
        title: json.performance_tracking ? "Tracking Enabled" : "Tracking Disabled",
        description: `${c.name}: Performance Tracking is now ${json.performance_tracking ? "ON" : "OFF"}.`,
        type: "success",
      });
      loadData();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  const handleFinalizeToggle = async (row) => {
    const action = row.is_finalized ? "unfinalize" : "finalize";
    try {
      const res = await fetch("/api/performance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          counsellor_id: row.counsellor_id,
          period_month: month,
          period_year: year,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Action failed");
      addToast({
        title: action === "finalize" ? "Month Finalized" : "Unlocked",
        description: `${row.counsellor_name} (${MONTHS[month - 1]} ${year}) ${action === "finalize" ? "locked" : "unlocked"}.`,
        type: "success",
      });
      loadData();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/performance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_config", ...configForm }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to update formula");
      addToast({ title: "Policy Updated", description: "Performance formula and thresholds saved.", type: "success" });
      setConfigOpen(false);
      loadData();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  const handleExport = () => {
    const params = new URLSearchParams({
      month: String(month),
      year: String(year),
      reportType: ["pip", "incentive", "top_90"].includes(activeTab) ? activeTab : "all",
    });
    if (unitId) params.set("unitId", unitId);
    if (counsellorId) params.set("counsellorId", counsellorId);
    if (category && category !== "ALL") params.set("category", category);
    const url = `/api/performance/export?${params.toString()}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const previewRev = targetModal?.use_crm_data ? Number(targetModal?.crm_revenue_achieved || 0) : Number(targetModal?.revenue_achieved || 0);
  const previewAdm = targetModal?.use_crm_data ? Number(targetModal?.crm_admissions_achieved || 0) : Number(targetModal?.admissions_achieved || 0);
  const previewRevPct = Number(targetModal?.revenue_target) > 0 ? (previewRev / Number(targetModal.revenue_target)) * 100 : 0;
  const previewAdmPct = Number(targetModal?.admission_target) > 0 ? (previewAdm / Number(targetModal.admission_target)) * 100 : 0;
  const totalW = Number(config.revenue_weight ?? 50) + Number(config.admission_weight ?? 50);
  const previewOverall = totalW > 0
    ? (previewRevPct * Number(config.revenue_weight ?? 50) + previewAdmPct * Number(config.admission_weight ?? 50)) / totalW
    : 0;

  const years = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 3; y--) years.push(y);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Counselor Performance Management
            </h1>
            <p className="text-xs text-slate-500">
              Unit-wise target tracking · Revenue ({config.revenue_weight ?? 50}%) &amp; Admission ({config.admission_weight ?? 50}%) · Only Tracking ON counselors included
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setConfigForm({
                  revenue_weight: Number(config.revenue_weight ?? 50),
                  admission_weight: Number(config.admission_weight ?? 50),
                  pip_threshold: Number(config.pip_threshold ?? 50),
                  good_threshold: Number(config.good_threshold ?? 70),
                  excellent_threshold: Number(config.excellent_threshold ?? 90),
                });
                setConfigOpen(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" /> Formula Policy
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-semibold">
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-semibold">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-white">
          <option value="">All Units</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={counsellorId} onChange={(e) => setCounsellorId(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-white">
          <option value="">All Counselors</option>
          {allCounsellors.map((c) => (
            <option key={c.id} value={c.id}>{c.name} ({c.unit_name})</option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-white">
          <option value="ALL">All Categories</option>
          <option value="Underperforming">Underperforming (PIP)</option>
          <option value="Minimum Performance">Minimum Performance</option>
          <option value="Good Performance">Good Performance</option>
          <option value="Excellent Performance">Excellent Performance</option>
        </select>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-400 font-semibold flex items-center gap-1"><Users className="h-3.5 w-3.5" /> Eligible</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{summary.totalEligible ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] text-slate-400 font-semibold">Avg Overall %</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{Number(summary.avgOverallPct ?? 0).toFixed(2)}%</p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4">
          <p className="text-[11px] text-red-700 font-semibold flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> PIP (&lt;{config.pip_threshold ?? 50}%)</p>
          <p className="text-2xl font-black text-red-700 mt-1">{summary.pipCount ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1"><Award className="h-3.5 w-3.5" /> Incentive ({config.good_threshold ?? 70}%+)</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">{(summary.goodCount ?? 0) + (summary.excellentCount ?? 0)}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-[11px] text-amber-800 font-semibold flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> Excellent ({config.excellent_threshold ?? 90}%+)</p>
          <p className="text-2xl font-black text-amber-800 mt-1">{summary.excellentCount ?? 0}</p>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {REPORT_TABS.filter((t) => (t.id === "config" ? isAdmin : true)).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === t.id
                ? "bg-[#8B1E1E] text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      {activeTab === "config" && isAdmin ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 text-xs text-slate-500">
            Toggle <strong>Performance Tracking</strong> ON/OFF per counselor or unit head. Historical snapshots are always preserved when turned OFF.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Name / Role</th>
                  <th className="px-4 py-3 text-left">Employee ID</th>
                  <th className="px-4 py-3 text-left">Unit</th>
                  <th className="px-4 py-3 text-left">Unit Head</th>
                  <th className="px-4 py-3 text-right">Performance Tracking</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAllCounsellors.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{c.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            c.role === "UnitHead"
                              ? "bg-purple-50 text-purple-700 border-purple-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {c.role === "UnitHead" ? "Unit Head" : "Counselor"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">{c.employee_id || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{c.unit_name}</td>
                    <td className="px-4 py-3 text-slate-500">{c.unit_head_name || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleTracking(c)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                          c.performance_tracking
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        {c.performance_tracking ? (
                          <><ToggleRight className="h-4 w-4" /> ON</>
                        ) : (
                          <><ToggleLeft className="h-4 w-4" /> OFF</>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === "audit" ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2 text-xs font-bold text-slate-700">
            <History className="h-4 w-4" /> Performance Audit Log
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Time</th>
                  <th className="px-4 py-3 text-left">Action</th>
                  <th className="px-4 py-3 text-left">Counselor</th>
                  <th className="px-4 py-3 text-left">Period</th>
                  <th className="px-4 py-3 text-left">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-400">No audit entries yet.</td></tr>
                ) : (
                  auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {new Date(a.created_at).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{a.action}</td>
                      <td className="px-4 py-2.5 text-slate-700">{a.counsellor_name || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {a.period_month ? `${MONTHS[a.period_month - 1]} ${a.period_year}` : "Global"}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{a.actor_name} ({a.actor_role})</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Counselor</th>
                  <th className="px-4 py-3 text-left">Unit</th>
                  <th className="px-4 py-3 text-right">Rev Target</th>
                  <th className="px-4 py-3 text-right">Rev Achieved</th>
                  <th className="px-4 py-3 text-right">Rev %</th>
                  <th className="px-4 py-3 text-right">Adm Target</th>
                  <th className="px-4 py-3 text-right">Adm Achieved</th>
                  <th className="px-4 py-3 text-right">Adm %</th>
                  <th className="px-4 py-3 text-right">Overall %</th>
                  <th className="px-4 py-3 text-left">Status / Eligibility</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={11} className="py-10 text-center text-slate-400">Loading…</td></tr>
                ) : filteredTabRecords.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-slate-400">
                      No eligible counselors match this filter. Enable <strong>Performance Tracking</strong> for counselors first.
                    </td>
                  </tr>
                ) : (
                  filteredTabRecords.map((r) => (
                    <tr key={r.counsellor_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{r.counsellor_name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{r.employee_id || "—"}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{r.unit_name}</div>
                        <div className="text-[10px] text-slate-400">{r.unit_head_name}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">{formatINR(r.revenue_target)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">{formatINR(r.revenue_achieved)}</td>
                      <td className="px-4 py-3 text-right font-bold">{r.rev_achievement_pct.toFixed(2)}%</td>
                      <td className="px-4 py-3 text-right font-medium">{r.admission_target}</td>
                      <td className="px-4 py-3 text-right font-semibold text-sky-700">{r.admissions_achieved}</td>
                      <td className="px-4 py-3 text-right font-bold">{r.admission_achievement_pct.toFixed(2)}%</td>
                      <td className="px-4 py-3 text-right font-black text-slate-900">{r.overall_performance_pct.toFixed(2)}%</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${categoryBadge(r.performance_category)}`}>
                          {r.performance_category}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5">{r.pip_applicable ? "PIP Applicable" : r.incentive_status}</div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openTargetEditor(r)}
                            disabled={r.is_finalized || !r.performance_tracking}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                            title={r.is_finalized ? "Locked (Finalized)" : "Set Target / Achievement"}
                          >
                            <Edit3 className="h-3 w-3" /> Target
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleFinalizeToggle(r)}
                              disabled={!r.record_id}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                                r.is_finalized
                                  ? "border-slate-800 bg-slate-900 text-white"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                              title={r.is_finalized ? "Unlock / Unfinalize" : "Finalize & Lock Month"}
                            >
                              {r.is_finalized ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Set Target Modal */}
      {targetModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveTarget} className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Set Monthly Target &amp; Achievement</h2>
                <p className="text-xs text-slate-500">{targetModal.counsellor_name} · {targetModal.unit_name} · {MONTHS[month - 1]} {year}</p>
              </div>
              <button type="button" onClick={() => setTargetModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Revenue Target (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={targetModal.revenue_target}
                  onChange={(e) => setTargetModal((p) => ({ ...p, revenue_target: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Admission Target</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={targetModal.admission_target}
                  onChange={(e) => setTargetModal((p) => ({ ...p, admission_target: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 text-xs cursor-pointer">
              <div>
                <div className="font-semibold text-emerald-900">Sync Achievements from Live CRM</div>
                <div className="text-[11px] text-emerald-700">
                  Approved: {formatINR(targetModal.crm_revenue_achieved)} · {targetModal.crm_admissions_achieved} admissions
                </div>
              </div>
              <input
                type="checkbox"
                checked={targetModal.use_crm_data}
                onChange={(e) => setTargetModal((p) => ({ ...p, use_crm_data: e.target.checked }))}
                className="h-4 w-4 rounded border-emerald-300 text-emerald-600"
              />
            </label>

            {!targetModal.use_crm_data && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Revenue Achieved (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={targetModal.revenue_achieved}
                    onChange={(e) => setTargetModal((p) => ({ ...p, revenue_achieved: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Admissions Achieved</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={targetModal.admissions_achieved}
                    onChange={(e) => setTargetModal((p) => ({ ...p, admissions_achieved: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
              <span className="text-slate-600">Preview: Rev {previewRevPct.toFixed(2)}% · Adm {previewAdmPct.toFixed(2)}%</span>
              <span className="font-black text-slate-900">Overall: {previewOverall.toFixed(2)}%</span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setTargetModal(null)} className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingTarget} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] disabled:opacity-60 cursor-pointer">
                <Save className="h-3.5 w-3.5" /> {savingTarget ? "Saving..." : "Save Target"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Configurable Formula Modal (Admin only) */}
      {configOpen && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveConfig} className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Performance Formula Policy</h2>
              <button type="button" onClick={() => setConfigOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Revenue Weight (%)</label>
                <input type="number" min="0" max="100" value={configForm.revenue_weight} onChange={(e) => setConfigForm((p) => ({ ...p, revenue_weight: Number(e.target.value) }))} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Admission Weight (%)</label>
                <input type="number" min="0" max="100" value={configForm.admission_weight} onChange={(e) => setConfigForm((p) => ({ ...p, admission_weight: Number(e.target.value) }))} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-semibold text-red-700 block mb-1">PIP Threshold (&lt;%)</label>
                <input type="number" min="1" max="99" value={configForm.pip_threshold} onChange={(e) => setConfigForm((p) => ({ ...p, pip_threshold: Number(e.target.value) }))} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-semibold text-emerald-700 block mb-1">Good / Incentive (%)</label>
                <input type="number" min="1" max="99" value={configForm.good_threshold} onChange={(e) => setConfigForm((p) => ({ ...p, good_threshold: Number(e.target.value) }))} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div className="col-span-2">
                <label className="font-semibold text-amber-800 block mb-1">Excellent / Variable Incentive (%)</label>
                <input type="number" min="1" max="100" value={configForm.excellent_threshold} onChange={(e) => setConfigForm((p) => ({ ...p, excellent_threshold: Number(e.target.value) }))} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfigOpen(false)} className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="h-9 px-4 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] cursor-pointer">Save Policy</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
