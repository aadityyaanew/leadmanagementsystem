"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Users, Landmark, GraduationCap, Building2, RefreshCw, Shield, PhoneCall, Share2, Trophy } from "lucide-react";

function StatsCard({ icon: Icon, label, value, color, subtitle }) {
  const colors = {
    rose:    "bg-rose-50 text-[#8B1E1E] border-rose-100",
    blue:    "bg-blue-50 text-blue-700 border-blue-100",
    purple:  "bg-purple-50 text-purple-700 border-purple-100",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-100",
    amber:   "bg-amber-50 text-amber-700 border-amber-100",
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-all">
      <div className="flex items-center gap-4">
        <div className={`h-12 w-12 rounded-xl border flex items-center justify-center flex-shrink-0 ${colors[color]}`}>
          <Icon className="h-6 w-6" />
        </div>
        <div>
          <p className="text-2xl font-bold text-slate-900">{value}</p>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          {subtitle && <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}

export default function AdminOverviewPage() {
  const [stats, setStats] = useState({
    users: 0,
    colleges: 0,
    courses: 0,
    units: 0,
    sources: 0,
    todayCalls: 0,
    achievementsRevenue: 0,
    achievementsCount: 0,
    pendingApprovals: 0,
  });
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const [u, c, co, un, so, rep, ach] = await Promise.all([
        fetch("/api/admin/users").then(r => r.json()),
        fetch("/api/admin/colleges").then(r => r.json()),
        fetch("/api/admin/courses").then(r => r.json()),
        fetch("/api/admin/units").then(r => r.json()),
        fetch("/api/admin/sources").then(r => r.json()).catch(() => ({})),
        fetch("/api/admin/reports?dateRange=today").then(r => r.json()).catch(() => ({})),
        fetch("/api/crm/achievements").then(r => r.json()).catch(() => ({})),
      ]);
      setStats({
        users:      u.success   ? u.users.length    : 0,
        colleges:   c.success   ? c.colleges.length : 0,
        courses:    co.success  ? co.courses.length : 0,
        units:      un.success  ? un.units.length   : 0,
        sources:    so.success  ? so.sources.length : 0,
        todayCalls: rep.success && rep.todaySummary ? (rep.todaySummary.total_today || 0) : 0,
        achievementsRevenue: ach.success && ach.summary ? Number(ach.summary.totalRevenue || 0) : 0,
        achievementsCount:   ach.success && ach.summary ? Number(ach.summary.totalAdmissions || 0) : 0,
        pendingApprovals:    ach.success && ach.summary ? Number(ach.summary.pendingCount || 0) : 0,
      });
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">System overview and configuration</p>
        </div>
        <button
          onClick={fetchStats}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <Link
        href="/admin/achievements"
        className="block mb-6 rounded-2xl bg-gradient-to-r from-[#8B1E1E] to-[#651111] text-white p-5 shadow-sm hover:shadow-md transition-all"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-100">
                Total Achievements (Approved Revenue)
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
                {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(stats.achievementsRevenue)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="rounded-xl bg-white/10 px-3.5 py-2 text-center">
              <div className="font-bold text-base">{stats.achievementsCount}</div>
              <div className="text-rose-100 text-[10px]">Approved Admissions</div>
            </div>
            {stats.pendingApprovals > 0 && (
              <div className="rounded-xl bg-amber-400/25 border border-amber-300/40 px-3.5 py-2 text-center">
                <div className="font-bold text-base">{stats.pendingApprovals}</div>
                <div className="text-amber-100 text-[10px]">Pending Approval</div>
              </div>
            )}
            <span className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg bg-white text-[#8B1E1E] font-bold">
              View Details →
            </span>
          </div>
        </div>
      </Link>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <StatsCard icon={Users}        label="Total Users"  value={stats.users}    color="rose"    subtitle="Unit Heads & Counsellors" />
        <StatsCard icon={Landmark}     label="Colleges"     value={stats.colleges} color="blue"    subtitle="Partner institutions" />
        <StatsCard icon={GraduationCap} label="Courses"     value={stats.courses}  color="purple"  subtitle="Available programs" />
        <StatsCard icon={Building2}    label="Units"        value={stats.units}    color="emerald" subtitle="Sales & admission centers" />
        <StatsCard icon={Share2}       label="Sources"      value={stats.sources}  color="rose"    subtitle="Lead acquisition channels" />
        <StatsCard icon={PhoneCall}    label="Today's Calls" value={stats.todayCalls} color="amber"  subtitle="Outreach logged today" />
      </div>

      <div className="bg-rose-50/50 border border-rose-100 rounded-2xl p-6">
        <div className="flex items-start gap-4">
          <div className="h-10 w-10 rounded-xl bg-[#8B1E1E]/10 border border-rose-200 flex items-center justify-center flex-shrink-0">
            <Shield className="h-5 w-5 text-[#8B1E1E]" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 mb-1">Admin Capabilities</h3>
            <ul className="text-sm text-slate-600 space-y-1 list-disc list-inside">
              <li>Add, edit and deactivate <strong>Unit Heads</strong> and <strong>Counsellors</strong></li>
              <li>Manage <strong>Colleges</strong> and <strong>Courses</strong> that appear dynamically in lead forms</li>
              <li>Create and assign <strong>Units</strong> (sales & admission centers) with unit heads</li>
              <li>Configure and manage dynamic <strong>Lead Sources</strong></li>
              <li>View <strong>Reports</strong> to monitor daily counsellor call volume and interaction history</li>
              <li>All changes reflect live in the CRM lead management workflows</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
