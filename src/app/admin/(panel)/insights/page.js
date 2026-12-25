"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  Users,
  Eye,
  Activity,
  Globe,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Smartphone,
  Monitor,
  Tablet,
  ExternalLink,
  Megaphone,
  Compass,
  Link2,
} from "lucide-react";
import { formatDate } from "@/lib/utils";
import UtmGeneratorCard from "@/components/admin/UtmGeneratorCard";

const RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
  { key: "all", label: "All Time" },
];

const CHANNEL_COLORS = {
  "Organic Search": "bg-emerald-500",
  "Paid Search": "bg-blue-600",
  Social: "bg-pink-500",
  "Paid Social": "bg-purple-600",
  Referral: "bg-amber-500",
  Direct: "bg-slate-600",
  Email: "bg-cyan-500",
  Campaign: "bg-[#8B1E1E]",
};

function getChannelBadge(channel = "") {
  const map = {
    "Organic Search": "bg-emerald-50 text-emerald-700 border-emerald-200",
    "Paid Search": "bg-blue-50 text-blue-700 border-blue-200",
    Social: "bg-pink-50 text-pink-700 border-pink-200",
    "Paid Social": "bg-purple-50 text-purple-700 border-purple-200",
    Referral: "bg-amber-50 text-amber-700 border-amber-200",
    Direct: "bg-slate-100 text-slate-700 border-slate-200",
    Email: "bg-cyan-50 text-cyan-700 border-cyan-200",
    Campaign: "bg-rose-50 text-[#8B1E1E] border-rose-200",
  };
  return map[channel] || "bg-slate-100 text-slate-700 border-slate-200";
}

function DeviceIcon({ name = "" }) {
  const lower = name.toLowerCase();
  if (lower.includes("mobile")) return <Smartphone className="h-3.5 w-3.5 text-slate-500" />;
  if (lower.includes("tablet")) return <Tablet className="h-3.5 w-3.5 text-slate-500" />;
  return <Monitor className="h-3.5 w-3.5 text-slate-500" />;
}

export default function AdminInsightsPage() {
  const [activeTab, setActiveTab] = useState("analytics");
  const [range, setRange] = useState("30d");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadInsights = useCallback(async (selectedRange) => {
    setError("");
    try {
      const res = await fetch(
        `/api/admin/insights?range=${encodeURIComponent(selectedRange)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to load insights.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error while loading website insights.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/insights?range=${encodeURIComponent(range)}`, {
      cache: "no-store",
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.success) {
          setError(json.error || "Failed to load insights.");
          return;
        }
        setData(json);
      })
      .catch(() => {
        if (active) setError("Network error while loading website insights.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range]);

  const kpis = data?.kpis || {
    totalPageviews: 0,
    uniqueVisitors: 0,
    totalSessions: 0,
    topChannel: "—",
    topChannelShare: 0,
    topSource: "—",
  };
  const channels = data?.channels || [];
  const trend = data?.trend || [];
  const sources = data?.sources || [];
  const campaigns = data?.campaigns || [];
  const landingPages = data?.landingPages || [];
  const referrers = data?.referrers || [];
  const devices = data?.devices || [];
  const browsers = data?.browsers || [];
  const osList = data?.osList || [];
  const recentSessions = data?.recentSessions || [];

  const maxTrendSessions = Math.max(
    1,
    ...trend.map((t) => Number(t.sessions || 0))
  );
  const totalDeviceSessions = Math.max(
    1,
    devices.reduce((acc, d) => acc + Number(d.sessions || 0), 0)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#8B1E1E]" />
            <span>Website Insights</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track how users discover and visit <strong>comparedegree.com</strong> — channels, sources, UTM campaigns, referrers, landing pages, and devices.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === "analytics"
                  ? "bg-[#8B1E1E] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <TrendingUp className="h-3 w-3" />
              <span>Analytics</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("utm")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === "utm"
                  ? "bg-[#8B1E1E] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Link2 className="h-3 w-3" />
              <span>UTM Generator</span>
            </button>
          </div>

          {activeTab === "analytics" && (
            <>
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      setRange(r.key);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      range === r.key
                        ? "bg-[#8B1E1E] text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  loadInsights(range);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </>
          )}
        </div>
      </div>

      {activeTab === "utm" ? (
        <UtmGeneratorCard />
      ) : (
        <>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-rose-50 text-[#8B1E1E] flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Unique Visitors
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {kpis.uniqueVisitors.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Total Sessions
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {kpis.totalSessions.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Eye className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Pageviews
            </p>
            <p className="text-xl font-extrabold text-slate-900">
              {kpis.totalPageviews.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-2xs">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Top Channel
            </p>
            <p className="text-base font-extrabold text-slate-900 truncate">
              {kpis.topChannel}
            </p>
            {kpis.topChannelShare > 0 && (
              <p className="text-[10px] font-semibold text-amber-700">
                {kpis.topChannelShare}% of sessions
              </p>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#8B1E1E]" />
          <span>Loading comparedegree.com insights...</span>
        </div>
      ) : (
        <>
          {/* Channels + Daily Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Acquisition Channels */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#8B1E1E]" />
                  Acquisition Channels
                </h2>
                <span className="text-[11px] text-slate-400">
                  {data?.rangeLabel}
                </span>
              </div>

              {channels.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No visitor data yet. Visits from comparedegree.com will appear here automatically.
                </p>
              ) : (
                <div className="space-y-3">
                  {channels.map((ch) => (
                    <div key={ch.channel} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">
                          {ch.channel}
                        </span>
                        <span className="text-slate-500">
                          <strong className="text-slate-900">{ch.sessions}</strong> sessions · {ch.share}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            CHANNEL_COLORS[ch.channel] || "bg-[#8B1E1E]"
                          }`}
                          style={{ width: `${Math.max(4, ch.share)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Trend */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#8B1E1E]" />
                  Daily Sessions Trend
                </h2>
                <span className="text-[11px] text-slate-400">
                  {trend.length} day{trend.length === 1 ? "" : "s"}
                </span>
              </div>

              {trend.length === 0 ? (
                <p className="text-xs text-slate-400 py-10 text-center">
                  No daily trend data in this period yet.
                </p>
              ) : (
                <div className="flex items-end gap-1.5 h-44 pt-4 overflow-x-auto pb-1">
                  {trend.map((t) => {
                    const heightPct = Math.max(
                      8,
                      Math.round((t.sessions / maxTrendSessions) * 100)
                    );
                    return (
                      <div
                        key={t.day}
                        className="flex-1 min-w-[18px] flex flex-col items-center gap-1 group"
                        title={`${t.day}: ${t.sessions} sessions, ${t.pageviews} pageviews, ${t.visitors} visitors`}
                      >
                        <span className="text-[9px] font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                          {t.sessions}
                        </span>
                        <div className="w-full flex items-end justify-center h-32">
                          <div
                            className="w-full max-w-[26px] rounded-t-md bg-[#8B1E1E]/85 group-hover:bg-[#8B1E1E] transition-colors"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[9px] text-slate-400 whitespace-nowrap">
                          {t.day.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sources & Landing Pages */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Top Sources */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Top Traffic Sources
                </h2>
                <span className="text-[11px] text-slate-400">
                  Source / Medium
                </span>
              </div>
              {sources.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No source data yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                        <th className="py-2.5 px-4">Source / Medium</th>
                        <th className="py-2.5 px-4">Channel</th>
                        <th className="py-2.5 px-4 text-right">Sessions</th>
                        <th className="py-2.5 px-4 text-right">Visitors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sources.map((s, idx) => (
                        <tr key={`${s.source}-${s.medium}-${idx}`}>
                          <td className="py-2.5 px-4 font-semibold text-slate-800">
                            {s.source}{" "}
                            <span className="text-slate-400 font-normal">
                              / {s.medium}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getChannelBadge(
                                s.channel
                              )}`}
                            >
                              {s.channel}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                            {s.sessions}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600">
                            {s.visitors}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Top Landing Pages */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Top Landing Pages
                </h2>
                <span className="text-[11px] text-slate-400">
                  comparedegree.com
                </span>
              </div>
              {landingPages.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No landing page data yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                        <th className="py-2.5 px-4">Page Path</th>
                        <th className="py-2.5 px-4 text-right">Sessions</th>
                        <th className="py-2.5 px-4 text-right">Views</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {landingPages.map((p) => (
                        <tr key={p.page}>
                          <td className="py-2.5 px-4 font-medium text-slate-800 truncate max-w-[260px]">
                            {p.page}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                            {p.sessions}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600">
                            {p.pageviews}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Campaigns & Referrers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* UTM Campaigns */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-[#8B1E1E]" />
                  UTM Campaigns
                </h2>
              </div>
              {campaigns.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No UTM campaign visits yet. Use{" "}
                  <code className="bg-slate-100 px-1 rounded text-[10px]">
                    ?utm_source=...&amp;utm_campaign=...
                  </code>{" "}
                  on ad links.
                </p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <th className="py-2.5 px-4">Campaign</th>
                      <th className="py-2.5 px-4">Source</th>
                      <th className="py-2.5 px-4 text-right">Sessions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {campaigns.map((c, idx) => (
                      <tr key={`${c.campaign}-${idx}`}>
                        <td className="py-2.5 px-4 font-semibold text-slate-800">
                          {c.campaign}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {c.source} / {c.medium}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                          {c.sessions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* External Referrers */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#8B1E1E]" />
                  Top Referring Websites
                </h2>
              </div>
              {referrers.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No external referrer domains yet.
                </p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <th className="py-2.5 px-4">Domain</th>
                      <th className="py-2.5 px-4 text-right">Sessions</th>
                      <th className="py-2.5 px-4 text-right">Visitors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {referrers.map((ref) => (
                      <tr key={ref.domain}>
                        <td className="py-2.5 px-4 font-semibold text-slate-800 flex items-center gap-1.5">
                          <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{ref.domain}</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                          {ref.sessions}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-600">
                          {ref.visitors}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Devices / Browsers / OS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Devices
              </h3>
              {devices.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">No data</p>
              ) : (
                devices.map((d) => {
                  const pct = Math.round((d.sessions / totalDeviceSessions) * 100);
                  return (
                    <div key={d.name} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <DeviceIcon name={d.name} />
                        {d.name}
                      </span>
                      <span className="font-bold text-slate-900">
                        {d.sessions}{" "}
                        <span className="text-slate-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Browsers
              </h3>
              {browsers.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">No data</p>
              ) : (
                browsers.map((b) => (
                  <div key={b.name} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{b.name}</span>
                    <span className="font-bold text-slate-900">{b.sessions}</span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Operating Systems
              </h3>
              {osList.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">No data</p>
              ) : (
                osList.map((o) => (
                  <div key={o.name} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{o.name}</span>
                    <span className="font-bold text-slate-900">{o.sessions}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent Visitor Sessions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Recent Visitor Sessions
              </h2>
              <span className="text-[11px] text-slate-400">
                Latest {recentSessions.length} visits
              </span>
            </div>
            {recentSessions.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">
                Waiting for visitor sessions from comparedegree.com...
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[780px]">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <th className="py-2.5 px-4">Time</th>
                      <th className="py-2.5 px-4">Channel</th>
                      <th className="py-2.5 px-4">Source / Medium</th>
                      <th className="py-2.5 px-4">Campaign / Referrer</th>
                      <th className="py-2.5 px-4">Landing Page</th>
                      <th className="py-2.5 px-4">Device / Browser</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentSessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                          {s.created_at ? formatDate(s.created_at) : "—"}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getChannelBadge(
                              s.channel
                            )}`}
                          >
                            {s.channel}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-800">
                          {s.source} / {s.medium || "none"}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 truncate max-w-[200px]">
                          {s.campaign || s.referrer_domain || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 truncate max-w-[200px]">
                          {s.landing_page || s.page_path}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {s.device_type} · {s.browser} · {s.os}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
        </>
      )}
    </div>
  );
}
