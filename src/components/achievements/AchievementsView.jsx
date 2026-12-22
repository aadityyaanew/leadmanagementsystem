"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Trophy,
  IndianRupee,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  TrendingUp,
  RefreshCw,
  Building2,
  Users,
  Award,
  Target,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLeads } from "@/hooks/useLeads";
import { useToast } from "@/components/ui/Toast";

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDate(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const VIEW_TABS = [
  { id: "target", label: "Target vs Ach" },
  { id: "monthly", label: "Month on Month" },
  { id: "weekly", label: "Week on Week" },
  { id: "quarterly", label: "Quarterly" },
  { id: "intake", label: "Batch Intake" },
  { id: "annual", label: "Annual" },
  { id: "leaderboard", label: "Unit & Counsellor" },
  { id: "pending", label: "Pending Approvals" },
];

function BreakdownTable({ rows, emptyText }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-400">
        {emptyText || "No approved achievements for this period yet."}
      </div>
    );
  }
  const maxRev = Math.max(...rows.map((r) => Number(r.revenue) || 0), 1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 uppercase tracking-wide text-[11px]">
            <th className="py-2.5 px-4 font-semibold">Period / Group</th>
            <th className="py-2.5 px-4 font-semibold text-right">Admissions</th>
            <th className="py-2.5 px-4 font-semibold text-right">Approved Revenue</th>
            <th className="py-2.5 px-4 font-semibold w-48 hidden sm:table-cell">Share</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const pct = Math.max(4, Math.round(((Number(row.revenue) || 0) / maxRev) * 100));
            return (
              <tr key={row.key} className="hover:bg-slate-50/70">
                <td className="py-3 px-4 font-semibold text-slate-900">{row.label}</td>
                <td className="py-3 px-4 text-right font-medium text-slate-700">{row.count}</td>
                <td className="py-3 px-4 text-right font-bold text-[#8B1E1E]">
                  {formatINR(row.revenue)}
                </td>
                <td className="py-3 px-4 hidden sm:table-cell">
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#8B1E1E] to-rose-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AchievementsView() {
  const { session, userRoleKey } = useAuth();
  const { currentRoleKey } = useLeads();
  const { addToast } = useToast();

  const isAdmin =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin";

  const nowDefault = new Date();
  const defaultMonthStr = `${nowDefault.getFullYear()}-${String(nowDefault.getMonth() + 1).padStart(2, "0")}`;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("target");
  const [intakeFilter, setIntakeFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [unitFilter, setUnitFilter] = useState("ALL");
  const [targetMonth, setTargetMonth] = useState(defaultMonthStr);
  const [counsellorsList, setCounsellorsList] = useState([]);
  const [targetForm, setTargetForm] = useState({
    counsellor_ids: [],
    target_revenue: "",
    target_admissions: "",
  });
  const [savingTarget, setSavingTarget] = useState(false);
  const [actingId, setActingId] = useState(null);
  const [confirmApproveId, setConfirmApproveId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");

  useEffect(() => {
    fetch("/api/crm/options")
      .then((r) => r.json())
      .then((json) => {
        if (json.success && Array.isArray(json.rawCounsellors)) {
          setCounsellorsList(
            json.rawCounsellors.filter((c) => Number(c.unit_allow_lead_revenue) === 1)
          );
        }
      })
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        intake: intakeFilter,
        year: yearFilter,
        unitId: unitFilter,
        month: targetMonth,
      });
      const res = await fetch(`/api/crm/achievements?${qs.toString()}`);
      const json = await res.json();
      if (json.success) {
        setData(json);
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, [intakeFilter, yearFilter, unitFilter, targetMonth]);

  const handleSaveTarget = async (e) => {
    e.preventDefault();
    if (!Array.isArray(targetForm.counsellor_ids) || targetForm.counsellor_ids.length === 0) {
      addToast({ title: "Required", description: "Please select at least one permitted counsellor.", type: "error" });
      return;
    }
    setSavingTarget(true);
    try {
      const res = await fetch("/api/crm/achievements/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          counsellor_ids: targetForm.counsellor_ids.map((id) => Number(id)),
          period_month: targetMonth,
          target_revenue: Number(targetForm.target_revenue) || 0,
          target_admissions: Number(targetForm.target_admissions) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save target");
      }
      const savedCount = json.count || targetForm.counsellor_ids.length;
      setTargetForm({ counsellor_ids: [], target_revenue: "", target_admissions: "" });
      await loadData();
      addToast({
        title: "Target Saved",
        description: `Monthly target assigned to ${savedCount} counsellor${savedCount > 1 ? "s" : ""} for ${targetMonth}.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSavingTarget(false);
    }
  };

  const handleDeleteTarget = async (targetId) => {
    try {
      const res = await fetch(`/api/crm/achievements/targets?id=${encodeURIComponent(targetId)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete target");
      await loadData();
      addToast({ title: "Target Removed", description: "Counsellor target deleted.", type: "info" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      loadData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  const handleDecision = async (id, action) => {
    setActingId(id);
    try {
      const res = await fetch("/api/crm/lead-revenue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          action,
          admission_approved: action === "approve" ? 1 : 0,
          rejection_reason:
            action === "reject" || action === "cancel" ? rejectionReason.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Action failed");
      }
      setConfirmApproveId(null);
      setCancellingId(null);
      setRejectingId(null);
      setRejectionReason("");
      await loadData();
      addToast({
        title:
          action === "approve"
            ? "Approved & Counted"
            : action === "cancel"
            ? "Cancelled / Refunded"
            : "Rejected",
        description:
          action === "approve"
            ? "Admission & revenue approved — counted in Achievements."
            : action === "cancel"
            ? "Revenue cancelled and removed from Achievements."
            : "Revenue submission rejected.",
        type: action === "approve" ? "success" : "info",
      });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteRevenue = async (id) => {
    setActingId(id);
    try {
      const res = await fetch(`/api/crm/lead-revenue?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete revenue entry");
      }
      await loadData();
      addToast({ title: "Deleted", description: "Revenue record permanently deleted.", type: "info" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setActingId(null);
    }
  };

  const summary = data?.summary || {
    totalRevenue: 0,
    totalAdmissions: 0,
    avgDealSize: 0,
    pendingCount: 0,
    janRevenue: 0,
    janCount: 0,
    julyRevenue: 0,
    julyCount: 0,
  };
  const breakdowns = data?.breakdowns || {};
  const pending = data?.pending || [];
  const records = data?.records || [];
  const years = data?.filters?.years || [];
  const units = data?.filters?.units || [];

  const now = new Date();
  const currentMonthLabel = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const thisMonthRecords = records.filter((r) => {
    const dt = new Date(r.approved_at || r.created_at);
    return (
      !Number.isNaN(dt.getTime()) &&
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth()
    );
  });
  const thisMonthRevenue = thisMonthRecords.reduce(
    (sum, r) => sum + (Number(r.amount_inr) || 0),
    0
  );
  const thisMonthCount = thisMonthRecords.length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#8B1E1E] to-[#5c1111] text-white flex items-center justify-center shadow-sm shrink-0">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Achievements</h1>
            <p className="text-xs text-slate-500">
              Super Admin-approved admission &amp; revenue tracking across periods and intakes
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs">
        <select
          value={intakeFilter}
          onChange={(e) => setIntakeFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
        >
          <option value="ALL">All Intakes</option>
          <option value="Jan Intake">Jan Intake</option>
          <option value="July Intake">July Intake</option>
        </select>

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
        >
          <option value="ALL">All Years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {isAdmin && units.length > 0 && (
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Units</option>
            {units.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#8B1E1E] to-[#651111] text-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-rose-100 text-[11px] font-semibold uppercase tracking-wide">
            <span>Total Revenue Achieved This Month</span>
            <IndianRupee className="h-4 w-4" />
          </div>
          <div className="text-3xl font-extrabold mt-2 tracking-tight">
            {formatINR(thisMonthRevenue)}
          </div>
          <div className="text-[11px] text-rose-100/85 mt-1">
            {currentMonthLabel}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-semibold uppercase tracking-wide">
            <span>Total Admissions Approved This Month</span>
            <Award className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {thisMonthCount}
          </div>
          <div className="text-[11px] text-emerald-700 font-medium mt-1">
            {currentMonthLabel} · Verified by Super Admin
          </div>
        </div>
      </div>

      {/* Pending Alert Strip */}
      {summary.pendingCount > 0 && (
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100/70 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-600" />
            {summary.pendingCount} revenue submission{summary.pendingCount === 1 ? "" : "s"} waiting for Super Admin approval
          </span>
          <span className="underline">Review queue →</span>
        </button>
      )}

      {/* Breakdown Tabs Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-2 bg-slate-50/50">
          {VIEW_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? "border-[#8B1E1E] text-[#8B1E1E] bg-white rounded-t-lg"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>{t.label}</span>
                {t.id === "pending" && summary.pendingCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    {summary.pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading achievements…</div>
          ) : activeTab === "target" ? (
            <div className="p-4 space-y-4">
              {/* Month Picker + Admin Target Form */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-[#8B1E1E]" />
                  <span className="text-xs font-bold text-slate-800">
                    Target vs Achievement ({targetMonth})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={targetMonth.split("-")[1] || "01"}
                    onChange={(e) => {
                      const yr = targetMonth.split("-")[0] || String(new Date().getFullYear());
                      setTargetMonth(`${yr}-${e.target.value}`);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                    aria-label="Select month"
                  >
                    {[
                      { v: "01", l: "January" },
                      { v: "02", l: "February" },
                      { v: "03", l: "March" },
                      { v: "04", l: "April" },
                      { v: "05", l: "May" },
                      { v: "06", l: "June" },
                      { v: "07", l: "July" },
                      { v: "08", l: "August" },
                      { v: "09", l: "September" },
                      { v: "10", l: "October" },
                      { v: "11", l: "November" },
                      { v: "12", l: "December" },
                    ].map((m) => (
                      <option key={m.v} value={m.v}>
                        {m.l}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetMonth.split("-")[0] || String(new Date().getFullYear())}
                    onChange={(e) => {
                      const mo = targetMonth.split("-")[1] || "01";
                      setTargetMonth(`${e.target.value}-${mo}`);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                    aria-label="Select year"
                  >
                    {Array.from(
                      new Set([
                        ...years.map(String),
                        ...Array.from({ length: 7 }, (_, i) =>
                          String(new Date().getFullYear() - 2 + i)
                        ),
                      ])
                    )
                      .sort((a, b) => a.localeCompare(b))
                      .map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {isAdmin && (
                <form
                  onSubmit={handleSaveTarget}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-[10px] font-semibold text-slate-600">
                        Permitted Counsellors <span className="text-red-500">*</span>
                        {targetForm.counsellor_ids.length > 0 && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-rose-100 text-[#8B1E1E] font-bold">
                            {targetForm.counsellor_ids.length} selected
                          </span>
                        )}
                      </label>
                      {counsellorsList.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTargetForm((p) => ({
                              ...p,
                              counsellor_ids:
                                p.counsellor_ids.length === counsellorsList.length
                                  ? []
                                  : counsellorsList.map((c) => String(c.id)),
                            }))
                          }
                          className="text-[10px] font-semibold text-[#8B1E1E] hover:underline cursor-pointer"
                        >
                          {targetForm.counsellor_ids.length === counsellorsList.length
                            ? "Clear all"
                            : `Select all (${counsellorsList.length})`}
                        </button>
                      )}
                    </div>
                    {counsellorsList.length === 0 ? (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-400">
                        No permitted unit counsellors found. Enable &quot;Allow Lead Revenue&quot; on a unit first.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                        {counsellorsList.map((c) => {
                          const cid = String(c.id);
                          const checked = targetForm.counsellor_ids.includes(cid);
                          return (
                            <label
                              key={c.id}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                                checked
                                  ? "bg-[#FDF2F2] border-[#8B1E1E] text-[#8B1E1E] font-semibold"
                                  : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setTargetForm((p) => ({
                                    ...p,
                                    counsellor_ids: p.counsellor_ids.includes(cid)
                                      ? p.counsellor_ids.filter((x) => x !== cid)
                                      : [...p.counsellor_ids, cid],
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                              />
                              {c.name} <span className="text-[10px] opacity-70">({c.unit_name || "No Unit"})</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Target Revenue (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={targetForm.target_revenue}
                      onChange={(e) => setTargetForm((p) => ({ ...p, target_revenue: e.target.value }))}
                      placeholder="e.g. 500000"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Target Admissions
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={targetForm.target_admissions}
                      onChange={(e) => setTargetForm((p) => ({ ...p, target_admissions: e.target.value }))}
                      placeholder="e.g. 10"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingTarget}
                    className="h-9 px-4 rounded-lg bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingTarget
                      ? "Saving..."
                      : targetForm.counsellor_ids.length > 1
                        ? `Set Target (${targetForm.counsellor_ids.length})`
                        : "Set / Update Target"}
                  </button>
                  </div>
                </form>
              )}

              {/* Target vs Achievement Table */}
              {(data?.targetVsAch || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No targets or approved achievements for {targetMonth} yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 uppercase tracking-wide text-[11px]">
                        <th className="py-2.5 px-4 font-semibold">Counsellor / Unit</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Rev TGT</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Rev ACH</th>
                        <th className="py-2.5 px-3 font-semibold w-36">Rev %</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Adm TGT</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Adm ACH</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Adm %</th>
                        {isAdmin && <th className="py-2.5 px-2 w-10"></th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data?.targetVsAch || []).map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{row.counsellor_name}</div>
                            <div className="text-[11px] text-slate-500">{row.unit_name}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-700">
                            {formatINR(row.target_revenue)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-[#8B1E1E]">
                            {formatINR(row.achieved_revenue)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.revenue_pct >= 100
                                      ? "bg-emerald-500"
                                      : "bg-gradient-to-r from-[#8B1E1E] to-rose-500"
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, row.revenue_pct))}%` }}
                                />
                              </div>
                              <span
                                className={`text-[11px] font-bold w-10 text-right ${
                                  row.revenue_pct >= 100 ? "text-emerald-700" : "text-slate-700"
                                }`}
                              >
                                {row.revenue_pct}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-700">
                            {row.target_admissions}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-emerald-700">
                            {row.achieved_admissions}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-slate-700">
                            {row.admissions_pct}%
                          </td>
                          {isAdmin && (
                            <td className="py-3 px-2 text-right">
                              {row.target_id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTarget(row.target_id)}
                                  className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Delete target"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      {(() => {
                        const tt = data?.targetTotals || {
                          targetRevenue: 0,
                          achievedRevenue: 0,
                          targetAdmissions: 0,
                          achievedAdmissions: 0,
                        };
                        const revPct =
                          tt.targetRevenue > 0
                            ? Math.round((tt.achievedRevenue / tt.targetRevenue) * 100)
                            : 0;
                        const admPct =
                          tt.targetAdmissions > 0
                            ? Math.round((tt.achievedAdmissions / tt.targetAdmissions) * 100)
                            : 0;
                        return (
                          <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                            <td className="py-2.5 px-4">Total</td>
                            <td className="py-2.5 px-3 text-right">{formatINR(tt.targetRevenue)}</td>
                            <td className="py-2.5 px-3 text-right text-[#8B1E1E]">
                              {formatINR(tt.achievedRevenue)}
                            </td>
                            <td className="py-2.5 px-3 text-right">{revPct}%</td>
                            <td className="py-2.5 px-3 text-right">{tt.targetAdmissions}</td>
                            <td className="py-2.5 px-3 text-right text-emerald-700">
                              {tt.achievedAdmissions}
                            </td>
                            <td className="py-2.5 px-3 text-right">{admPct}%</td>
                            {isAdmin && <td />}
                          </tr>
                        );
                      })()}
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          ) : activeTab === "monthly" ? (
            <BreakdownTable rows={breakdowns.monthly} emptyText="No monthly achievements yet." />
          ) : activeTab === "weekly" ? (
            <BreakdownTable rows={breakdowns.weekly} emptyText="No weekly achievements yet." />
          ) : activeTab === "quarterly" ? (
            <BreakdownTable rows={breakdowns.quarterly} emptyText="No quarterly achievements yet." />
          ) : activeTab === "intake" ? (
            <BreakdownTable rows={breakdowns.intake} emptyText="No intake achievements yet." />
          ) : activeTab === "annual" ? (
            <BreakdownTable rows={breakdowns.annual} emptyText="No annual achievements yet." />
          ) : activeTab === "leaderboard" ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div>
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Building2 className="h-3.5 w-3.5 text-[#8B1E1E]" />
                  Unit-wise Achievements
                </div>
                <BreakdownTable rows={breakdowns.byUnit} emptyText="No unit achievements yet." />
              </div>
              <div>
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Users className="h-3.5 w-3.5 text-[#8B1E1E]" />
                  Counsellor-wise Achievements
                </div>
                <BreakdownTable rows={breakdowns.byCounsellor} emptyText="No counsellor achievements yet." />
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {pending.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No pending approvals right now.
                </div>
              ) : (
                pending.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-amber-200/80 bg-amber-50/25 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-amber-200/60">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-extrabold text-slate-900">
                          {formatINR(r.amount_inr)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          Pending Approval
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200">
                          {r.intake} {r.intake_year}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        {r.lead_id}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      {[
                        { label: "Lead Name", value: r.lead_name || r.lead_id },
                        { label: "Mobile Number", value: r.lead_mobile || "—" },
                        { label: "Email ID", value: r.lead_email || "—" },
                        { label: "Current Status", value: r.lead_status || "—" },
                        { label: "College", value: r.college || "—" },
                        { label: "Course", value: r.course || "—" },
                        { label: "Fees Type", value: r.fees_type || "—" },
                        { label: "Payment Mode", value: r.payment_mode || "—" },
                        { label: "Amount (INR)", value: formatINR(r.amount_inr) },
                        { label: "Intake Batch", value: `${r.intake || "—"} ${r.intake_year || ""}`.trim() },
                        { label: "Lead Owner (Counsellor)", value: r.counsellor_name || "Unassigned" },
                        { label: "Unit Name", value: r.unit_name || "—" },
                        {
                          label: "Submitted By",
                          value: `${r.submitted_by_name || "—"}${r.submitted_by_role ? ` (${r.submitted_by_role})` : ""}`,
                        },
                        { label: "Submitted On", value: formatDate(r.created_at) },
                        { label: "Lead Source", value: r.lead_source || "—" },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-lg bg-white border border-slate-200/80 px-3 py-2"
                        >
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            {item.label}
                          </div>
                          <div className="font-semibold text-slate-800 mt-0.5 break-words">
                            {item.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    {r.notes && (
                      <div className="rounded-lg bg-white border border-amber-200/70 px-3 py-2 text-xs">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                          Remarks / Transaction Notes
                        </div>
                        <div className="text-slate-700 mt-0.5">{r.notes}</div>
                      </div>
                    )}

                    {isAdmin && (
                      <div className="pt-2 border-t border-amber-200/60">
                        {rejectingId === r.id ? (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Reason for rejection (optional)"
                              className="flex-1 h-8 px-2.5 rounded-lg border border-red-200 bg-white text-xs"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDecision(r.id, "reject")}
                                disabled={actingId === r.id}
                                className="px-3 h-8 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                              >
                                Confirm Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectionReason("");
                                }}
                                className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : confirmApproveId === r.id ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                            <span>
                              Confirm approval of <strong>{formatINR(r.amount_inr)}</strong> for{" "}
                              <strong>{r.lead_name || r.lead_id}</strong> ({r.intake} {r.intake_year})? Status will be set to{" "}
                              <strong>Admission Approved</strong> and counted in Achievements.
                            </span>
                            <div className="flex gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDecision(r.id, "approve")}
                                disabled={actingId === r.id}
                                className="inline-flex items-center gap-1 px-3 h-8 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Confirm Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmApproveId(null)}
                                className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(null);
                                setConfirmApproveId(r.id);
                              }}
                              disabled={actingId === r.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve Admission &amp; Revenue
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmApproveId(null);
                                setRejectingId(r.id);
                              }}
                              disabled={actingId === r.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 bg-red-50 text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Approved Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Approved Achievement Records ({records.length})
          </h2>
        </div>
        {records.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No approved admission &amp; revenue records match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 uppercase tracking-wide text-[11px]">
                  <th className="py-2.5 px-4 font-semibold">Lead</th>
                  <th className="py-2.5 px-4 font-semibold">College / Course</th>
                  <th className="py-2.5 px-4 font-semibold">Fees / Mode</th>
                  <th className="py-2.5 px-4 font-semibold">Intake</th>
                  <th className="py-2.5 px-4 font-semibold">Counsellor / Unit</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold">Approved On</th>
                  {isAdmin && <th className="py-2.5 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      <div>{r.lead_name || r.lead_id}</div>
                      <div className="text-[10px] font-mono text-slate-400">{r.lead_id}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{r.college}</div>
                      <div className="text-[11px] text-slate-500">{r.course}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <div>{r.fees_type}</div>
                      <div className="text-[11px] text-slate-500">{r.payment_mode}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200">
                        {r.intake} {r.intake_year}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{r.counsellor_name || "—"}</div>
                      <div className="text-[11px] text-slate-500">{r.unit_name || "—"}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-700">
                      {formatINR(r.amount_inr)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{formatDate(r.approved_at)}</td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right">
                        {cancellingId === r.id ? (
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <input
                              type="text"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Refund reason"
                              className="w-32 h-7 px-2 rounded border border-amber-300 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleDecision(r.id, "cancel")}
                              disabled={actingId === r.id}
                              className="px-2 h-7 rounded bg-amber-600 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingId(null);
                                setRejectionReason("");
                              }}
                              className="px-1.5 h-7 rounded border border-slate-200 text-[10px] text-slate-600 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectionReason("");
                                setCancellingId(r.id);
                              }}
                              disabled={actingId === r.id}
                              className="px-2 py-1 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-semibold hover:bg-amber-100 cursor-pointer"
                            >
                              Cancel / Refund
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRevenue(r.id)}
                              disabled={actingId === r.id}
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Delete revenue record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
