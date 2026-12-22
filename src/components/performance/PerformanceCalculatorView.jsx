"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Gauge,
  AlertTriangle,
  Award,
  CheckCircle2,
  ShieldAlert,
  TrendingUp,
  User,
  Building2,
  BadgeIndianRupee,
  GraduationCap,
  Calendar,
  History,
  Lock,
  Sparkles,
} from "lucide-react";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatINR(val) {
  const n = Number(val || 0);
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function getStatusStyles(pct, config) {
  const pip = Number(config?.pip_threshold ?? 50);
  const good = Number(config?.good_threshold ?? 70);
  const exc = Number(config?.excellent_threshold ?? 90);
  if (pct >= exc) {
    return {
      card: "border-emerald-300 bg-gradient-to-br from-emerald-50 via-amber-50/40 to-white",
      badge: "bg-amber-100 text-amber-800 border-amber-300",
      bar: "bg-gradient-to-r from-emerald-500 to-amber-500",
      text: "text-emerald-700",
      icon: Sparkles,
    };
  }
  if (pct >= good) {
    return {
      card: "border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white",
      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
      bar: "bg-emerald-500",
      text: "text-emerald-700",
      icon: Award,
    };
  }
  if (pct >= pip) {
    return {
      card: "border-sky-200 bg-gradient-to-br from-sky-50/60 to-white",
      badge: "bg-sky-100 text-sky-800 border-sky-200",
      bar: "bg-sky-500",
      text: "text-sky-700",
      icon: CheckCircle2,
    };
  }
  return {
    card: "border-red-200 bg-gradient-to-br from-red-50/70 to-white",
    badge: "bg-red-100 text-red-800 border-red-200",
    bar: "bg-red-500",
    text: "text-red-700",
    icon: AlertTriangle,
  };
}

export function PerformanceCalculatorView() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/performance?month=${month}&year=${year}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Unable to load performance data.");
        setData(null);
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading performance calculator.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    const t = setTimeout(loadData, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const years = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 3; y--) {
    years.push(y);
  }

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 text-center text-sm text-slate-400 animate-pulse">
        Loading Performance Calculator…
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <div className="h-12 w-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="h-6 w-6 text-red-500" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Access Restricted</h2>
          <p className="text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  const current = data?.current;
  const profile = data?.profile;
  const config = data?.config || {};
  const history = Array.isArray(data?.history) ? data.history : [];
  const overallPct = Number(current?.overall_performance_pct ?? 0);
  const revPct = Number(current?.rev_achievement_pct ?? 0);
  const admPct = Number(current?.admission_achievement_pct ?? 0);
  const styles = getStatusStyles(overallPct, config);
  const StatusIcon = styles.icon;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header & Period Picker */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Performance Calculator
            </h1>
            <p className="text-xs text-slate-500">
              Weighted average: Revenue TGT ({config.revenue_weight ?? 50}%) + Admission TGT ({config.admission_weight ?? 50}%)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-slate-400" />
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Counselor Profile Info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
            <User className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 font-medium">Counselor Name</p>
            <p className="text-sm font-bold text-slate-900 truncate">{profile?.name}</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 font-medium">Employee ID</p>
            <p className="text-sm font-bold text-slate-900 truncate">{profile?.employee_id || "—"}</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 font-medium">Unit Name</p>
            <p className="text-sm font-bold text-slate-900 truncate">{profile?.unit_name || "Unassigned"}</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
            <Award className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 font-medium">Reporting Manager / Unit Head</p>
            <p className="text-sm font-bold text-slate-900 truncate">{profile?.unit_head_name || "Not Assigned"}</p>
          </div>
        </div>
      </div>

      {/* PIP Warning Banner */}
      {current?.pip_applicable && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-red-800">
              PIP Applicable — Below {config.pip_threshold ?? 50}% Threshold
            </p>
            <p className="text-xs text-red-700 mt-0.5">
              Your overall performance for {MONTH_NAMES[month - 1]} {year} is {overallPct.toFixed(2)}%. This is a performance flag for management review.
            </p>
          </div>
        </div>
      )}

      {/* Overall Score Hero Card */}
      <div className={`rounded-3xl border p-6 shadow-xs ${styles.card}`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${styles.badge}`}>
                <StatusIcon className="h-3.5 w-3.5" />
                {current?.performance_category}
              </span>
              {current?.is_finalized && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-900 text-white">
                  <Lock className="h-3 w-3" /> Finalized
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-500">
              Overall Performance Score ({MONTH_NAMES[month - 1]} {year})
            </p>
            <p className={`text-5xl font-black tracking-tight ${styles.text}`}>
              {overallPct.toFixed(2)}%
            </p>
            <p className="text-xs text-slate-600">
              Formula: ({revPct.toFixed(2)}% × {config.revenue_weight ?? 50}% + {admPct.toFixed(2)}% × {config.admission_weight ?? 50}%)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:w-[440px]">
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-4">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">PIP Status</p>
              <p className={`text-sm font-bold mt-1 ${current?.pip_applicable ? "text-red-700" : "text-emerald-700"}`}>
                {current?.pip_status}
              </p>
            </div>
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-4">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">Incentive Eligibility</p>
              <p className={`text-sm font-bold mt-1 ${current?.incentive_eligible ? "text-emerald-700" : "text-slate-700"}`}>
                {current?.incentive_status}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 h-3 w-full rounded-full bg-slate-200/80 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${styles.bar}`}
            style={{ width: `${Math.min(100, Math.max(0, overallPct))}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] font-semibold text-slate-400 mt-1.5">
          <span>0%</span>
          <span>PIP &lt; {config.pip_threshold ?? 50}%</span>
          <span>Good {config.good_threshold ?? 70}%</span>
          <span>Excellent {config.excellent_threshold ?? 90}%+</span>
          <span>100%+</span>
        </div>
      </div>

      {/* Revenue & Admission Progress Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Revenue Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                <BadgeIndianRupee className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Revenue Target</h2>
                <p className="text-[11px] text-slate-400">Weightage: {config.revenue_weight ?? 50}%</p>
              </div>
            </div>
            <span className="text-2xl font-black text-slate-900">{revPct.toFixed(2)}%</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-400 font-medium">Monthly Target</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{formatINR(current?.revenue_target)}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3">
              <p className="text-emerald-700 font-medium">Revenue Achieved</p>
              <p className="text-sm font-bold text-emerald-900 mt-0.5">{formatINR(current?.revenue_achieved)}</p>
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, revPct))}%` }}
            />
          </div>
        </div>

        {/* Admission Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600">
                <GraduationCap className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Admission Target</h2>
                <p className="text-[11px] text-slate-400">Weightage: {config.admission_weight ?? 50}%</p>
              </div>
            </div>
            <span className="text-2xl font-black text-slate-900">{admPct.toFixed(2)}%</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-400 font-medium">Monthly Target</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{current?.admission_target ?? 0}</p>
            </div>
            <div className="rounded-xl bg-sky-50/70 p-3">
              <p className="text-sky-700 font-medium">Admissions Achieved</p>
              <p className="text-sm font-bold text-sky-900 mt-0.5">{current?.admissions_achieved ?? 0}</p>
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, admPct))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Classification Reference */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Performance Classification Policy</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-3">
            <p className="font-bold text-red-800">Below {config.pip_threshold ?? 50}%</p>
            <p className="font-semibold text-red-700 mt-0.5">Underperforming</p>
            <p className="text-red-600/90 mt-1">PIP Applicable</p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3">
            <p className="font-bold text-sky-800">{config.pip_threshold ?? 50}% to &lt;{config.good_threshold ?? 70}%</p>
            <p className="font-semibold text-sky-700 mt-0.5">Minimum Performance</p>
            <p className="text-sky-600/90 mt-1">Job Survival Threshold Met</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <p className="font-bold text-emerald-800">{config.good_threshold ?? 70}% to &lt;{config.excellent_threshold ?? 90}%</p>
            <p className="font-semibold text-emerald-700 mt-0.5">Good Performance</p>
            <p className="text-emerald-600/90 mt-1">Incentive Eligible</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            <p className="font-bold text-amber-800">{config.excellent_threshold ?? 90}% and above</p>
            <p className="font-semibold text-amber-700 mt-0.5">Excellent Performance</p>
            <p className="text-amber-700/90 mt-1">Incentive Eligible + Variables</p>
          </div>
        </div>
      </div>

      {/* Historical Performance */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <History className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-bold text-slate-900">Historical Performance Snapshots</h3>
        </div>
        {history.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No saved historical monthly snapshots yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Period</th>
                  <th className="px-4 py-3 text-right">Rev Target</th>
                  <th className="px-4 py-3 text-right">Rev Achieved</th>
                  <th className="px-4 py-3 text-right">Rev %</th>
                  <th className="px-4 py-3 text-right">Adm Target</th>
                  <th className="px-4 py-3 text-right">Adm Achieved</th>
                  <th className="px-4 py-3 text-right">Adm %</th>
                  <th className="px-4 py-3 text-right">Overall %</th>
                  <th className="px-4 py-3 text-left">Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {MONTH_NAMES[(h.period_month || 1) - 1]} {h.period_year}
                      {Boolean(h.is_finalized) && (
                        <Lock className="inline h-3 w-3 ml-1.5 text-slate-400" title="Finalized" />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(h.revenue_target)}</td>
                    <td className="px-4 py-3 text-right">{formatINR(h.revenue_achieved)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{Number(h.rev_achievement_pct).toFixed(2)}%</td>
                    <td className="px-4 py-3 text-right">{h.admission_target}</td>
                    <td className="px-4 py-3 text-right">{h.admissions_achieved}</td>
                    <td className="px-4 py-3 text-right font-semibold">{Number(h.admission_achievement_pct).toFixed(2)}%</td>
                    <td className="px-4 py-3 text-right font-bold">{Number(h.overall_performance_pct).toFixed(2)}%</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-700">{h.performance_category}</span>
                    </td>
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
