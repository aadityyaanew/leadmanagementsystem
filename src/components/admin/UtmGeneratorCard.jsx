"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Link2,
  Copy,
  Check,
  ExternalLink,
  Plus,
  Trash2,
  Download,
  RotateCcw,
  Sparkles,
  BookmarkCheck,
} from "lucide-react";

const STORAGE_KEY = "cms_utm_history_v1";

const PRESETS = [
  {
    label: "Instagram Bio",
    source: "instagram",
    medium: "social",
    campaign: "brand_bio",
    content: "",
  },
  {
    label: "Instagram Ad",
    source: "instagram",
    medium: "paid_social",
    campaign: "online_mba_leadgen",
    content: "reel_1",
  },
  {
    label: "Facebook Ad",
    source: "facebook",
    medium: "paid_social",
    campaign: "online_mba_leadgen",
    content: "carousel_1",
  },
  {
    label: "Google Search Ad",
    source: "google",
    medium: "cpc",
    campaign: "search_online_mba",
    term: "online_mba_india",
    content: "",
  },
  {
    label: "WhatsApp Broadcast",
    source: "whatsapp",
    medium: "social",
    campaign: "whatsapp_broadcast",
    content: "",
  },
  {
    label: "Email Campaign",
    source: "email",
    medium: "email",
    campaign: "admissions_mailer",
    content: "",
  },
  {
    label: "YouTube Desc",
    source: "youtube",
    medium: "social",
    campaign: "video_desc",
    content: "",
  },
  {
    label: "LinkedIn Post",
    source: "linkedin",
    medium: "social",
    campaign: "linkedin_post",
    content: "",
  },
];

const QUICK_SITES = [
  { label: "comparedegree.com", url: "https://comparedegree.com" },
  { label: "manipaladmission.com", url: "https://manipaladmission.com" },
];

const QUICK_PAGES = [
  { label: "Home", path: "/" },
  { label: "Get Started", path: "/get-started" },
  { label: "Colleges", path: "/colleges" },
  { label: "Courses", path: "/courses" },
  { label: "Compare", path: "/compare" },
  { label: "Course Finder", path: "/course-finder" },
  { label: "Scholarships", path: "/scholarships" },
  { label: "Career Studio", path: "/career-studio" },
  { label: "Blog", path: "/blog" },
];

const MEDIUM_SUGGESTIONS = [
  { value: "paid_social", label: "paid_social (Paid Social)" },
  { value: "social", label: "social (Social)" },
  { value: "cpc", label: "cpc (Paid Search)" },
  { value: "ppc", label: "ppc (Paid Search)" },
  { value: "paid_search", label: "paid_search (Paid Search)" },
  { value: "organic", label: "organic (Organic Search)" },
  { value: "email", label: "email (Email)" },
  { value: "newsletter", label: "newsletter (Email)" },
  { value: "referral", label: "referral (Referral)" },
];

const SOCIAL_KEYWORDS = [
  "instagram",
  "facebook",
  "fb",
  "linkedin",
  "youtube",
  "twitter",
  "x",
  "whatsapp",
  "telegram",
  "reddit",
  "pinterest",
  "quora",
  "threads",
  "snapchat",
];

function sanitizeUtm(value, autoFormat) {
  const trimmed = String(value || "").trim();
  if (!autoFormat) return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_\-.]/g, "");
}

function predictCmsChannel(source = "", medium = "") {
  const s = source.toLowerCase();
  const m = medium.toLowerCase();
  if (!s && !m) return "Direct";
  if (m.includes("email") || m.includes("newsletter")) return "Email";
  if (
    m.includes("cpc") ||
    m.includes("ppc") ||
    m.includes("paid_search") ||
    m.includes("sem")
  ) {
    return "Paid Search";
  }
  if (
    m.includes("paid_social") ||
    m.includes("paidsocial") ||
    (m.includes("paid") && SOCIAL_KEYWORDS.some((d) => s.includes(d)))
  ) {
    return "Paid Social";
  }
  if (
    m.includes("social") ||
    SOCIAL_KEYWORDS.some((d) => s.includes(d))
  ) {
    return "Social";
  }
  if (m.includes("organic")) return "Organic Search";
  if (m.includes("referral")) return "Referral";
  return "Campaign";
}

function getChannelBadgeClass(channel) {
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

function buildUtmUrl({ baseUrl, source, medium, campaign, term, content, autoFormat }) {
  const raw = String(baseUrl || "").trim();
  if (!raw) return { url: "", error: "Enter a website URL." };

  let normalizedUrl = raw;
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

  let parsed;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return { url: "", error: "Please enter a valid URL (e.g. https://comparedegree.com/get-started)." };
  }

  const s = sanitizeUtm(source, autoFormat);
  const m = sanitizeUtm(medium, autoFormat);
  const c = sanitizeUtm(campaign, autoFormat);
  const t = sanitizeUtm(term, autoFormat);
  const cnt = sanitizeUtm(content, autoFormat);

  if (s) parsed.searchParams.set("utm_source", s);
  else parsed.searchParams.delete("utm_source");

  if (m) parsed.searchParams.set("utm_medium", m);
  else parsed.searchParams.delete("utm_medium");

  if (c) parsed.searchParams.set("utm_campaign", c);
  else parsed.searchParams.delete("utm_campaign");

  if (t) parsed.searchParams.set("utm_term", t);
  else parsed.searchParams.delete("utm_term");

  if (cnt) parsed.searchParams.set("utm_content", cnt);
  else parsed.searchParams.delete("utm_content");

  return {
    url: parsed.toString(),
    error: "",
    channel: predictCmsChannel(s, m),
    params: { source: s, medium: m, campaign: c, term: t, content: cnt },
  };
}

export default function UtmGeneratorCard() {
  const [baseUrl, setBaseUrl] = useState("https://comparedegree.com/get-started");
  const [source, setSource] = useState("instagram");
  const [medium, setMedium] = useState("paid_social");
  const [campaign, setCampaign] = useState("online_mba_leadgen");
  const [term, setTerm] = useState("");
  const [content, setContent] = useState("");
  const [autoFormat, setAutoFormat] = useState(true);
  const [copiedKey, setCopiedKey] = useState("");
  const [history, setHistory] = useState([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setTimeout(() => setHistory(parsed), 0);
        }
      }
    } catch {}
  }, []);

  const persistHistory = (next) => {
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const result = useMemo(
    () => buildUtmUrl({ baseUrl, source, medium, campaign, term, content, autoFormat }),
    [baseUrl, source, medium, campaign, term, content, autoFormat]
  );

  const applyPreset = (preset) => {
    setSource(preset.source);
    setMedium(preset.medium);
    setCampaign(preset.campaign);
    setTerm(preset.term || "");
    setContent(preset.content || "");
  };

  const applyQuickPage = (path) => {
    try {
      const raw = /^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`;
      const origin = new URL(raw).origin;
      setBaseUrl(`${origin}${path}`);
    } catch {
      setBaseUrl(`https://comparedegree.com${path}`);
    }
  };

  const handleCopy = async (text, key = "main") => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 2000);
    } catch {}
  };

  const handleSave = () => {
    if (!result.url || !result.params?.source) return;
    const entry = {
      id: `${Date.now()}`,
      url: result.url,
      baseUrl: baseUrl.trim(),
      source: result.params.source,
      medium: result.params.medium,
      campaign: result.params.campaign,
      term: result.params.term,
      content: result.params.content,
      channel: result.channel,
      createdAt: new Date().toISOString(),
    };
    const deduped = history.filter((item) => item.url !== entry.url);
    persistHistory([entry, ...deduped].slice(0, 50));
  };

  const handleDelete = (id) => {
    persistHistory(history.filter((item) => item.id !== id));
  };

  const handleReuse = (item) => {
    setBaseUrl(item.baseUrl || item.url.split("?")[0]);
    setSource(item.source || "");
    setMedium(item.medium || "");
    setCampaign(item.campaign || "");
    setTerm(item.term || "");
    setContent(item.content || "");
  };

  const handleReset = () => {
    setBaseUrl("https://comparedegree.com/");
    setSource("");
    setMedium("");
    setCampaign("");
    setTerm("");
    setContent("");
  };

  const handleExportCsv = () => {
    if (history.length === 0) return;
    const headers = ["Channel", "Source", "Medium", "Campaign", "Term", "Content", "UTM URL", "Created At"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      headers.join(","),
      ...history.map((h) =>
        [h.channel, h.source, h.medium, h.campaign, h.term, h.content, h.url, h.createdAt]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `utm-links-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Main Builder Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#8B1E1E]" />
              <span>UTM Link Generator</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Build trackable campaign links automatically recognized by <strong>Website Insights</strong>.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoFormat}
              onChange={(e) => setAutoFormat(e.target.checked)}
              className="rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
            />
            <span>Auto lowercase &amp; underscores</span>
          </label>
        </div>

        {/* Presets */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-[#8B1E1E]" />
            <span>Quick Presets</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-[#8B1E1E] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Website URL & Quick Pages */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-xs font-bold text-slate-700">
              Website Page URL <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              {QUICK_SITES.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  onClick={() => setBaseUrl(s.url)}
                  className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://comparedegree.com/get-started"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PAGES.map((p) => (
              <button
                key={p.path}
                type="button"
                onClick={() => applyQuickPage(p.path)}
                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-600 hover:border-[#8B1E1E]/40 hover:text-[#8B1E1E] transition-colors cursor-pointer"
              >
                {p.label} <span className="text-slate-400">({p.path})</span>
              </button>
            ))}
          </div>
        </div>

        {/* UTM Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              utm_source <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. instagram, google, facebook"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              utm_medium <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              list="cms-utm-mediums"
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
              placeholder="e.g. paid_social, social, cpc"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
            <datalist id="cms-utm-mediums">
              {MEDIUM_SUGGESTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              utm_campaign <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="e.g. online_mba_jan2027"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              utm_term <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="e.g. online_mba_india"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              utm_content <span className="text-slate-400 font-normal">(optional — ad creative / reel / button)</span>
            </label>
            <input
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="e.g. reel_1, carousel_scholarship, header_cta"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>
        </div>

        {/* Live Output */}
        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8B1E1E]">
              Generated UTM URL
            </span>
            {result.channel && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>Tracked in Insights as:</span>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${getChannelBadgeClass(
                    result.channel
                  )}`}
                >
                  {result.channel}
                </span>
              </span>
            )}
          </div>

          {result.error ? (
            <p className="text-xs text-red-600 font-medium">{result.error}</p>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-800 break-all select-all">
              {result.url}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!result.url}
              onClick={() => handleCopy(result.url, "main")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#8B1E1E] hover:bg-[#6d1414] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {copiedKey === "main" ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy URL</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!result.url || !result.params?.source}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Link</span>
            </button>

            {result.url && (
              <a
                href={result.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Test Link</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white text-xs font-medium transition-colors cursor-pointer ml-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved Links History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookmarkCheck className="h-4 w-4 text-[#8B1E1E]" />
            <span>Saved UTM Links ({history.length})</span>
          </h3>
          {history.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => persistHistory([])}
                className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            </div>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            No saved links yet. Click <strong>Save Link</strong> above to keep your campaign URLs handy.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100">
                  <th className="py-2.5 px-4">Channel</th>
                  <th className="py-2.5 px-4">Campaign</th>
                  <th className="py-2.5 px-4">Source / Medium</th>
                  <th className="py-2.5 px-4">URL</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getChannelBadgeClass(
                          item.channel
                        )}`}
                      >
                        {item.channel}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      {item.campaign || "—"}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {item.source} / {item.medium || "none"}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 max-w-[300px] truncate" title={item.url}>
                      {item.url}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.url, item.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-[#8B1E1E] text-[11px] font-semibold cursor-pointer"
                        >
                          {copiedKey === item.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReuse(item)}
                          className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-600 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete saved link"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
