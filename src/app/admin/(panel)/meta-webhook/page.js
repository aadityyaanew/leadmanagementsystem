"use client";

import { useEffect, useState } from "react";
import {
  Webhook,
  Copy,
  Check,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function MetaWebhookSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [form, setForm] = useState({
    enabled: true,
    verifyToken: "",
    appSecret: "",
    pageAccessToken: "",
    pageId: "",
    sourceName: "meta ads",
  });
  const [statusMeta, setStatusMeta] = useState({
    hasAppSecret: false,
    maskedAppSecret: "",
    hasPageAccessToken: false,
    maskedPageAccessToken: "",
  });

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/meta`
      : "https://cms.comparedegree.com/api/webhooks/meta";

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/meta-settings", { cache: "no-store" });
        const data = await res.json();
        if (mounted && data.success && data.settings) {
          setForm((prev) => ({
            ...prev,
            enabled: Boolean(data.settings.enabled),
            verifyToken: data.settings.verifyToken || "",
            pageId: data.settings.pageId || "",
            sourceName: data.settings.sourceName || "meta ads",
            appSecret: "",
            pageAccessToken: "",
          }));
          setStatusMeta({
            hasAppSecret: Boolean(data.settings.hasAppSecret),
            maskedAppSecret: data.settings.maskedAppSecret || "",
            hasPageAccessToken: Boolean(data.settings.hasPageAccessToken),
            maskedPageAccessToken: data.settings.maskedPageAccessToken || "",
          });
        }
      } catch {
        if (mounted) {
          setFeedback({ type: "error", text: "Failed to load Meta webhook settings." });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleCopy = (val, key) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1500);
  };

  const generateVerifyToken = () => {
    const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8);
    setForm((prev) => ({ ...prev, verifyToken: `cd_meta_${rand}` }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/meta-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: "error", text: data.error || "Could not save settings." });
        return;
      }
      setStatusMeta({
        hasAppSecret: Boolean(data.settings.hasAppSecret),
        maskedAppSecret: data.settings.maskedAppSecret || "",
        hasPageAccessToken: Boolean(data.settings.hasPageAccessToken),
        maskedPageAccessToken: data.settings.maskedPageAccessToken || "",
      });
      setForm((prev) => ({ ...prev, appSecret: "", pageAccessToken: "" }));
      setFeedback({ type: "success", text: "Meta webhook settings saved successfully." });
    } catch {
      setFeedback({ type: "error", text: "Network error while saving settings." });
    } finally {
      setSaving(false);
    }
  };

  const handleSubscribePage = async () => {
    setSubscribing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/meta-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribePage",
          pageId: form.pageId,
          pageAccessToken: form.pageAccessToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: "error", text: data.error || "Failed to subscribe Page." });
        return;
      }
      setFeedback({ type: "success", text: data.message });
    } catch {
      setFeedback({ type: "error", text: "Network error while subscribing Page." });
    } finally {
      setSubscribing(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-400 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Meta Webhook settings...
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#FDF2F2] border border-rose-200 flex items-center justify-center text-[#8B1E1E]">
              <Webhook className="h-5 w-5" />
            </span>
            Meta Lead Ads Webhook
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure direct real-time lead ingestion from Meta (Facebook & Instagram) Lead Ads.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
          />
          Webhook Enabled
        </label>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Callback URL & Verify Token Box */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">
          1. Meta App Webhook Endpoint
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Callback URL (paste in Meta Developers)
            </label>
            <div className="flex gap-2">
              <Input readOnly value={callbackUrl} className="h-9 text-xs font-mono bg-slate-50" />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCopy(callbackUrl, "url")}
                className="h-9 px-3 shrink-0"
              >
                {copiedKey === "url" ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Verify Token
            </label>
            <div className="flex gap-2">
              <Input
                value={form.verifyToken}
                onChange={(e) => setForm({ ...form, verifyToken: e.target.value })}
                className="h-9 text-xs font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={generateVerifyToken}
                className="h-9 px-2.5 shrink-0"
                title="Generate new verify token"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCopy(form.verifyToken, "token")}
                className="h-9 px-3 shrink-0"
              >
                {copiedKey === "token" ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Credentials Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs"
      >
        <h2 className="text-sm font-bold text-slate-900">
          2. Meta Credentials & Lead Routing
        </h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-600">
                Meta App Secret
              </label>
              {statusMeta.hasAppSecret && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Saved ({statusMeta.maskedAppSecret})
                </span>
              )}
            </div>
            <Input
              type="password"
              placeholder={statusMeta.hasAppSecret ? "Leave blank to keep existing" : "Enter Meta App Secret"}
              value={form.appSecret}
              onChange={(e) => setForm({ ...form, appSecret: e.target.value })}
              className="h-9 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              CRM Source Label
            </label>
            <Input
              value={form.sourceName}
              onChange={(e) => setForm({ ...form, sourceName: e.target.value })}
              placeholder="meta ads"
              className="h-9 text-xs"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-600">
              Page Access Token
            </label>
            {statusMeta.hasPageAccessToken && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Saved ({statusMeta.maskedPageAccessToken})
              </span>
            )}
          </div>
          <Input
            type="password"
            placeholder={
              statusMeta.hasPageAccessToken
                ? "Leave blank to keep existing token"
                : "Paste permanent Page Access Token"
            }
            value={form.pageAccessToken}
            onChange={(e) => setForm({ ...form, pageAccessToken: e.target.value })}
            className="h-9 text-xs font-mono"
          />
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1 max-w-sm">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Facebook Page ID (for 1-click leadgen subscription)
            </label>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. 1045928374612"
                value={form.pageId}
                onChange={(e) => setForm({ ...form, pageId: e.target.value })}
                className="h-9 text-xs font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={subscribing}
                onClick={handleSubscribePage}
                className="h-9 text-xs gap-1.5 shrink-0"
              >
                {subscribing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                Subscribe Page
              </Button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="h-9 px-5 text-xs font-semibold gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414]"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
