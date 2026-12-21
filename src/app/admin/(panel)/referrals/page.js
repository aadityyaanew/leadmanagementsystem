"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  UserPlus,
  Users,
  Building2,
  UserCheck,
  Search,
  RefreshCw,
  Download,
  Phone,
  Mail,
  GraduationCap,
  Landmark,
  Share2,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { formatDate } from "@/lib/utils";

function getRoleBadgeStyle(role = "") {
  if (role === "Admin") {
    return "bg-rose-50 text-[#8B1E1E] border-rose-200";
  }
  if (role === "UnitHead") {
    return "bg-purple-50 text-purple-700 border-purple-200";
  }
  if (role === "Counsellor") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function getRoleLabel(role = "") {
  if (role === "UnitHead") return "Unit Head";
  return role || "Owner";
}

function getStatusBadgeStyle(status = "") {
  const s = status.toLowerCase();
  if (s.includes("enroll") || s.includes("admit") || s.includes("convert")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (s.includes("lost") || s.includes("reject") || s.includes("invalid") || s.includes("not")) {
    return "bg-red-50 text-red-700 border-red-200";
  }
  if (s.includes("follow") || s.includes("call") || s.includes("contact")) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-blue-50 text-blue-700 border-blue-200";
}

export default function AdminReferralsPage() {
  const [referrals, setReferrals] = useState([]);
  const [stats, setStats] = useState({
    totalReferrals: 0,
    totalReferrers: 0,
    totalUnits: 0,
    totalOwners: 0,
    statusCounts: {},
  });
  const [filterOptions, setFilterOptions] = useState({
    units: [],
    owners: [],
    statuses: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const res = await fetch("/api/crm/referrals?all=1", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to load referral data.");
        return;
      }
      setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
      if (data.stats) setStats(data.stats);
      if (data.filters) setFilterOptions(data.filters);
    } catch {
      setError("Network error while loading referrals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/crm/referrals?all=1", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.success) {
          setError(data.error || "Failed to load referral data.");
          return;
        }
        setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
        if (data.stats) setStats(data.stats);
        if (data.filters) setFilterOptions(data.filters);
      })
      .catch(() => {
        if (active) setError("Network error while loading referrals.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredReferrals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return referrals.filter((r) => {
      if (unitFilter && r.unitName !== unitFilter) return false;
      if (ownerFilter && r.ownerName !== ownerFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.mobile.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.referredByName.toLowerCase().includes(q) ||
        r.referredByLeadId.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.unitName.toLowerCase().includes(q) ||
        r.course.toLowerCase().includes(q) ||
        r.college.toLowerCase().includes(q)
      );
    });
  }, [referrals, search, unitFilter, ownerFilter, statusFilter]);

  const handleExportCsv = () => {
    const headers = [
      "Referee Lead ID",
      "Referee Name",
      "Referee Phone",
      "Referee Email",
      "Referred By (Referrer)",
      "Referrer Lead ID",
      "College",
      "Course",
      "Unit",
      "Lead Owner",
      "Owner Role",
      "Lead Status",
      "Source",
      "Added Date",
    ];
    const escapeCsv = (val = "") =>
      `"${String(val).replace(/"/g, '""')}"`;

    const rows = filteredReferrals.map((r) => [
      r.id,
      r.name,
      r.mobile,
      r.email,
      r.referredByName || "Direct Referral",
      r.referredByLeadId,
      r.college,
      r.course,
      r.unitName,
      r.ownerName,
      getRoleLabel(r.ownerRole),
      r.status,
      r.source,
      r.punchDate ? formatDate(r.punchDate) : "",
    ]);

    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows.map((row) => row.map(escapeCsv).join(",")),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `referrals-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Share2 className="h-5 w-5 text-[#8B1E1E]" />
            <span>Referral Tracking</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track every referral lead, its referrer, assigned unit, owner (Admin / Unit Head / Counsellor), and lead status.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredReferrals.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6D1414] disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-rose-50 text-[#8B1E1E] flex items-center justify-center shrink-0">
            <UserPlus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Total Referral Leads
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {stats.totalReferrals}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Unique Referrers
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {stats.totalReferrers}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Units with Referrals
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {stats.totalUnits}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <UserCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Active Lead Owners
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {stats.totalOwners}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search referee, referrer, owner, phone..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#8B1E1E] focus:ring-2 focus:ring-[#8B1E1E]/15"
          />
        </div>

        <select
          value={unitFilter}
          onChange={(e) => setUnitFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-[#8B1E1E]"
        >
          <option value="">All Units</option>
          {filterOptions.units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>

        <select
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-[#8B1E1E]"
        >
          <option value="">All Owners (Counsellor / Unit Head / Admin)</option>
          {filterOptions.owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-[#8B1E1E]"
        >
          <option value="">All Lead Statuses</option>
          {filterOptions.statuses.map((s) => (
            <option key={s} value={s}>
              {s} ({stats.statusCounts?.[s] || 0})
            </option>
          ))}
        </select>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-900">{filteredReferrals.length}</strong> of{" "}
            <strong className="text-slate-900">{referrals.length}</strong> referral leads
          </span>
        </div>

        {loading ? (
          <div className="py-14 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#8B1E1E]" />
            <span>Loading referral tracking data...</span>
          </div>
        ) : filteredReferrals.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            No referral leads match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[880px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Referee (Referral Lead)</th>
                  <th className="py-3 px-4">Referrer</th>
                  <th className="py-3 px-4">College &amp; Course</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4">Lead Owner</th>
                  <th className="py-3 px-4">Lead Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredReferrals.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 align-top">
                      <p className="font-bold text-slate-900">{r.name}</p>
                      <p className="text-[10px] text-slate-400">{r.id}</p>
                      <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                        {r.mobile && (
                          <div className="flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{r.mobile}</span>
                          </div>
                        )}
                        {r.email && (
                          <div className="flex items-center gap-1 truncate max-w-[200px]">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{r.email}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 align-top">
                      {r.referredByName || r.referredByLeadId ? (
                        <div>
                          <p className="font-semibold text-slate-800">
                            {r.referredByName || "Unknown Referrer"}
                          </p>
                          {r.referredByLeadId && (
                            <p className="text-[10px] text-slate-400">
                              {r.referredByLeadId}
                            </p>
                          )}
                          {r.referredByMobile && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {r.referredByMobile}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">
                          Direct Referral
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="space-y-1 text-[11px] text-slate-700">
                        {r.college ? (
                          <div className="flex items-center gap-1">
                            <Landmark className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{r.college}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                        {r.course && (
                          <div className="flex items-center gap-1">
                            <GraduationCap className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{r.course}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700">
                        <Building2 className="h-3 w-3 text-slate-400" />
                        {r.unitName}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <p className="font-semibold text-slate-800">
                        {r.ownerName}
                      </p>
                      {r.ownerRole && (
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getRoleBadgeStyle(
                            r.ownerRole
                          )}`}
                        >
                          {getRoleLabel(r.ownerRole)}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${getStatusBadgeStyle(
                          r.status
                        )}`}
                      >
                        {r.status}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top text-[11px] text-slate-500 whitespace-nowrap">
                      {r.punchDate ? formatDate(r.punchDate) : "—"}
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
