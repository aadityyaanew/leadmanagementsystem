"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Megaphone,
  Mail,
  MessageCircle,
  Upload,
  Send,
  RefreshCw,
  Download,
  History,
  Image as ImageIcon,
  X,
  CheckCircle2,
  AlertTriangle,
  Filter,
  Search,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

function csvCell(v) {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export function BulkCampaignsView() {
  const { addToast } = useToast();
  const [tab, setTab] = useState("compose"); // "compose" | "history"
  const [channel, setChannel] = useState("email"); // "email" | "whatsapp"

  // Filters
  const [source, setSource] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [stage, setStage] = useState("ALL");
  const [unitId, setUnitId] = useState("");
  const [searchQ, setSearchQ] = useState("");

  // Loaded data
  const [leads, setLeads] = useState([]);
  const [sources, setSources] = useState([]);
  const [units, setUnits] = useState([]);
  const [stages, setStages] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selection
  const [selectedIds, setSelectedIds] = useState([]);

  // Composer state
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [templateKey, setTemplateKey] = useState(""); // "name::lang"
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (source && source !== "ALL") qs.set("source", source);
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);
      if (stage && stage !== "ALL") qs.set("stage", stage);
      if (unitId) qs.set("unitId", unitId);
      if (searchQ.trim()) qs.set("q", searchQ.trim());

      const res = await fetch(`/api/admin/bulk-campaigns?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast({ title: "Error", description: json.error || "Failed to load leads", type: "error" });
      } else {
        setLeads(json.leads || []);
        setSources(json.sources || []);
        setUnits(json.units || []);
        setStages(json.stages || []);
        setTemplates(json.templates || []);
        setCampaigns(json.campaigns || []);
        setSelectedIds((json.leads || []).map((l) => l.id));
      }
    } catch {
      addToast({ title: "Error", description: "Network error loading campaigns", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [source, dateFrom, dateTo, stage, unitId, searchQ, addToast]);

  useEffect(() => {
    const t = setTimeout(loadData, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const allSelected = useMemo(
    () => leads.length > 0 && selectedIds.length === leads.length,
    [leads.length, selectedIds.length]
  );

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : leads.map((l) => l.id));
  };

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/bulk-campaigns/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Upload failed");
      setImageUrl(json.url);
      addToast({ title: "Image Uploaded", description: "Ready to send with your campaign.", type: "success" });
    } catch (err) {
      addToast({ title: "Upload Error", description: err.message, type: "error" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const insertToken = (token) => {
    setMessage((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${token}`);
  };

  const handleExportSelected = () => {
    const rows = leads.filter((l) => selectedIds.includes(l.id));
    if (rows.length === 0) {
      addToast({ title: "No leads selected", description: "Select leads to export.", type: "error" });
      return;
    }
    const header = ["Lead ID", "Name", "Mobile", "Email", "Source", "Course", "College", "Stage", "Sub-Stage", "Unit", "Counsellor", "Punch Date"];
    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((l) =>
        [
          l.id,
          l.name,
          l.mobile,
          l.email,
          l.source,
          l.course,
          l.college,
          l.status,
          l.sub_stage,
          l.center,
          l.counsellor,
          l.punchDate ? new Date(l.punchDate).toLocaleDateString("en-IN") : "",
        ]
          .map(csvCell)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bulk_campaign_leads_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSendCampaign = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      addToast({ title: "Select Leads", description: "Choose at least one lead to send.", type: "error" });
      return;
    }

    const [templateName = "", templateLanguage = "en_US"] = templateKey ? templateKey.split("::") : [];

    setSending(true);
    setLastResult(null);
    try {
      const res = await fetch("/api/admin/bulk-campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          title: title.trim(),
          subject: subject.trim(),
          message: message.trim(),
          imageUrl: imageUrl.trim(),
          templateName,
          templateLanguage,
          leadIds: selectedIds,
          filters: { source, dateFrom, dateTo, stage, unitId },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Campaign failed");
      }
      setLastResult(json);
      addToast({
        title: "Campaign Complete",
        description: `Sent: ${json.sent} · Failed: ${json.failed} · Skipped: ${json.skipped}`,
        type: json.sent > 0 ? "success" : "error",
      });
      loadData();
    } catch (err) {
      addToast({ title: "Campaign Error", description: err.message, type: "error" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Bulk Email &amp; WhatsApp Campaigns
            </h1>
            <p className="text-xs text-slate-500">
              Admin-only · Filter leads by Source &amp; Date Generated, attach an image, and run bulk outreach or export.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("compose")}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold border cursor-pointer ${
              tab === "compose" ? "bg-[#8B1E1E] text-white border-[#8B1E1E]" : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            Compose Campaign
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold border cursor-pointer ${
              tab === "history" ? "bg-[#8B1E1E] text-white border-[#8B1E1E]" : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            <History className="h-3.5 w-3.5" /> History ({campaigns.length})
          </button>
        </div>
      </div>

      {tab === "history" ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Campaign</th>
                  <th className="px-4 py-3 text-left">Channel</th>
                  <th className="px-4 py-3 text-left">Filters</th>
                  <th className="px-4 py-3 text-right">Targeted</th>
                  <th className="px-4 py-3 text-right">Sent</th>
                  <th className="px-4 py-3 text-right">Failed</th>
                  <th className="px-4 py-3 text-right">Skipped</th>
                  <th className="px-4 py-3 text-left">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {campaigns.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No bulk campaigns sent yet.
                    </td>
                  </tr>
                ) : (
                  campaigns.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{c.title}</div>
                        {c.subject && <div className="text-[11px] text-slate-500 truncate max-w-[240px]">{c.subject}</div>}
                        {c.template_name && <div className="text-[11px] text-emerald-700 font-mono">Template: {c.template_name}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            c.channel === "whatsapp"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-sky-50 text-sky-700 border-sky-200"
                          }`}
                        >
                          {c.channel === "whatsapp" ? "WhatsApp" : "Email"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>Source: <strong>{c.filter_source || "ALL"}</strong></div>
                        {(c.filter_date_from || c.filter_date_to) && (
                          <div className="text-[10px] text-slate-400">
                            {c.filter_date_from || "Start"} → {c.filter_date_to || "Now"}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{c.total_targeted}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{c.sent_count}</td>
                      <td className="px-4 py-3 text-right font-bold text-red-600">{c.failed_count}</td>
                      <td className="px-4 py-3 text-right text-slate-500">{c.skipped_count}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {new Date(c.created_at).toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Filters Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-[#8B1E1E]" /> Target Audience Filters
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportSelected}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Export Selected ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={loadData}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="sm:col-span-2 lg:col-span-5">
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Search Specific Lead (Phone / Email / Name / ID)</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Type phone number, email address, lead name, or Lead ID..."
                    className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-white font-medium text-slate-800"
                  />
                  {searchQ && (
                    <button
                      type="button"
                      onClick={() => setSearchQ("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Lead Source</label>
                <select value={source} onChange={(e) => setSource(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-medium">
                  <option value="ALL">All Sources</option>
                  {sources.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Generated From Date</label>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-medium" />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Generated To Date</label>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-medium" />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Lead Stage</label>
                <select value={stage} onChange={(e) => setStage(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-medium">
                  <option value="ALL">All Stages</option>
                  {stages.map((st) => <option key={st.id} value={st.name}>{st.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-500 block mb-1">Unit</label>
                <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-medium">
                  <option value="">All Units</option>
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Composer (left 5 cols) */}
            <form
              onSubmit={handleSendCampaign}
              className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 h-fit"
            >
              {/* Channel Toggle */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70 gap-1">
                <button
                  type="button"
                  onClick={() => setChannel("email")}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    channel === "email" ? "bg-white text-[#8B1E1E] shadow-sm" : "text-slate-500"
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" /> Bulk Email
                </button>
                <button
                  type="button"
                  onClick={() => setChannel("whatsapp")}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    channel === "whatsapp" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"
                  }`}
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Bulk WhatsApp
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Campaign Name (internal)</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Meta Ads MBA Follow-up"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white"
                  />
                </div>

                {channel === "email" && (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Email Subject <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Hi {{name}}, admission update for {{course}}"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                )}

                {channel === "whatsapp" && (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Approved Meta Template (Recommended)
                    </label>
                    <select
                      value={templateKey}
                      onChange={(e) => setTemplateKey(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="">-- Free-form Image / Text (24h window only) --</option>
                      {templates.map((t) => (
                        <option key={t.id} value={`${t.name}::${t.language}`}>
                          {t.name} ({t.category} · {t.language})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      {channel === "email" ? "Email Message" : "Message / Image Caption"}
                    </label>
                    <div className="flex items-center gap-1">
                      {["{{name}}", "{{course}}", "{{college}}"].map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() => insertToken(tok)}
                          className="px-1.5 py-0.5 rounded bg-rose-50 text-[#8B1E1E] border border-rose-200 text-[10px] font-mono font-semibold cursor-pointer"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write your message here..."
                    className="w-full p-3 rounded-xl border border-slate-200 bg-white resize-none"
                  />
                </div>

                {/* Image Upload / URL */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-[#8B1E1E]" /> Campaign Image (Optional)
                    </span>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Upload className="h-3 w-3" /> {uploading ? "Uploading..." : "Upload Image"}
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} className="hidden" disabled={uploading} />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Or paste public HTTPS image URL..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                  />
                  {imageUrl && (
                    <div className="relative inline-block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl} alt="Campaign preview" className="max-h-28 rounded-lg border border-slate-200 object-contain" />
                      <button
                        type="button"
                        onClick={() => setImageUrl("")}
                        className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={sending || selectedIds.length === 0}
                className={`w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-bold text-white disabled:opacity-50 cursor-pointer ${
                  channel === "whatsapp" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-[#8B1E1E] hover:bg-[#6d1414]"
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                {sending
                  ? `Sending to ${selectedIds.length} leads...`
                  : `Send ${channel === "whatsapp" ? "WhatsApp" : "Email"} to ${selectedIds.length} Lead${selectedIds.length === 1 ? "" : "s"}`}
              </button>

              {lastResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-slate-800">
                    {lastResult.sent > 0 ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                    )}
                    Sent: {lastResult.sent} · Failed: {lastResult.failed} · Skipped: {lastResult.skipped}
                  </div>
                  {Array.isArray(lastResult.errors) && lastResult.errors.length > 0 && (
                    <ul className="text-[11px] text-red-700 list-disc pl-4 max-h-24 overflow-y-auto">
                      {lastResult.errors.map((err, i) => <li key={i}>{err}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </form>

            {/* Matching Leads Table (right 7 cols) */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E]"
                  />
                  Matching Leads ({leads.length}) · Selected: {selectedIds.length}
                </label>
                <span className="text-[11px] text-slate-400">Max 500 shown · 200 per send</span>
              </div>
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5 w-8"></th>
                      <th className="px-3 py-2.5 text-left">Lead</th>
                      <th className="px-3 py-2.5 text-left">Contact</th>
                      <th className="px-3 py-2.5 text-left">Source</th>
                      <th className="px-3 py-2.5 text-left">Stage</th>
                      <th className="px-3 py-2.5 text-left">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">Loading matching leads…</td></tr>
                    ) : leads.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-400">No leads match these filters.</td></tr>
                    ) : (
                      leads.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(l.id)}
                              onChange={() => toggleOne(l.id)}
                              className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E]"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{l.name}</div>
                            <div className="text-[10px] text-slate-400">{l.course || "—"}</div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            <div className="font-mono text-[11px]">{l.mobile || "—"}</div>
                            <div className="text-[10px] text-slate-400 truncate max-w-[160px]">{l.email || "—"}</div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{l.source || "—"}</td>
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-slate-700">{l.status || "New Lead"}</span>
                            {l.sub_stage && <div className="text-[10px] text-[#8B1E1E]">{l.sub_stage}</div>}
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                            {l.punchDate ? new Date(l.punchDate).toLocaleDateString("en-IN") : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
