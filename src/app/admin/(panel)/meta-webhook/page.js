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
  Plus,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

function makeRandomToken() {
  return (
    "cd_meta_" +
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 8)
  );
}

const EMPTY_FORM = {
  id: null,
  name: "",
  enabled: true,
  verifyToken: "",
  appSecret: "",
  pageAccessToken: "",
  pageId: "",
  sourceName: "meta ads",
};

export default function MetaWebhookSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [webhooks, setWebhooks] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subscribingId, setSubscribingId] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingMeta, setEditingMeta] = useState({
    hasAppSecret: false,
    maskedAppSecret: "",
    hasPageAccessToken: false,
    maskedPageAccessToken: "",
  });

  const baseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/meta`
      : "https://cms.comparedegree.com/api/webhooks/meta";

  const reloadWebhooks = async () => {
    const res = await fetch("/api/admin/meta-settings", { cache: "no-store" });
    const data = await res.json();
    if (data.success && Array.isArray(data.webhooks)) {
      setWebhooks(data.webhooks);
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/meta-settings", { cache: "no-store" });
        const data = await res.json();
        if (mounted && data.success && Array.isArray(data.webhooks)) {
          setWebhooks(data.webhooks);
        }
      } catch {
        if (mounted) {
          setFeedback({ type: "error", text: "Failed to load Meta webhook accounts." });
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

  const openAddModal = () => {
    setForm({ ...EMPTY_FORM, verifyToken: makeRandomToken() });
    setEditingMeta({
      hasAppSecret: false,
      maskedAppSecret: "",
      hasPageAccessToken: false,
      maskedPageAccessToken: "",
    });
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (wh) => {
    setForm({
      id: wh.id,
      name: wh.name,
      enabled: Boolean(wh.enabled),
      verifyToken: wh.verifyToken,
      appSecret: "",
      pageAccessToken: "",
      pageId: wh.pageId || "",
      sourceName: wh.sourceName || "meta ads",
    });
    setEditingMeta({
      hasAppSecret: Boolean(wh.hasAppSecret),
      maskedAppSecret: wh.maskedAppSecret || "",
      hasPageAccessToken: Boolean(wh.hasPageAccessToken),
      maskedPageAccessToken: wh.maskedPageAccessToken || "",
    });
    setFeedback(null);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/admin/meta-settings", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: "error", text: data.error || "Could not save Meta account." });
        return;
      }
      await reloadWebhooks();
      setModalOpen(false);
      setFeedback({
        type: "success",
        text: isEdit ? "Meta webhook updated." : "New Meta webhook account added.",
      });
    } catch {
      setFeedback({ type: "error", text: "Network error while saving Meta account." });
    } finally {
      setSaving(false);
    }
  };

  const handleSubscribePage = async (wh) => {
    if (!wh.pageId) {
      setFeedback({ type: "error", text: `Please edit "${wh.name}" and add a Facebook Page ID first.` });
      return;
    }
    setSubscribingId(wh.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/meta-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribePage",
          id: wh.id,
          pageId: wh.pageId,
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
      setSubscribingId(null);
    }
  };

  const handleDelete = async (wh) => {
    if (!confirm(`Delete Meta webhook "${wh.name}"?`)) return;
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/meta-settings?id=${wh.id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        await reloadWebhooks();
        setFeedback({ type: "success", text: `Deleted "${wh.name}".` });
      }
    } catch {
      setFeedback({ type: "error", text: "Failed to delete webhook." });
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-400 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Meta Webhook accounts...
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#FDF2F2] border border-rose-200 flex items-center justify-center text-[#8B1E1E]">
              <Webhook className="h-5 w-5" />
            </span>
            Meta Lead Ads Webhooks
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Add and manage multiple Meta Ad Accounts / Facebook Pages for real-time lead sync.
          </p>
        </div>

        <Button
          type="button"
          onClick={openAddModal}
          className="h-9 px-4 text-xs font-semibold gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414]"
        >
          <Plus className="h-4 w-4" />
          Add Meta Ad Account
        </Button>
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

      {webhooks.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <Webhook className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No Meta Ad Accounts configured yet</p>
          <p className="text-xs text-slate-500">
            Click &ldquo;Add Meta Ad Account&rdquo; to connect your first Facebook Page &amp; Lead Form.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {webhooks.map((wh) => {
            const callbackUrl = `${baseUrl}?id=${wh.id}`;
            return (
              <div
                key={wh.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900">{wh.name}</h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        wh.enabled
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-500 border-slate-200"
                      }`}
                    >
                      {wh.enabled ? "Enabled" : "Disabled"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FDF2F2] text-[#8B1E1E] border border-rose-200">
                      Source: {wh.sourceName}
                    </span>
                    {wh.pageId && (
                      <span className="text-[11px] font-mono text-slate-500">
                        Page ID: {wh.pageId}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={subscribingId === wh.id}
                      onClick={() => handleSubscribePage(wh)}
                      className="h-8 text-xs gap-1.5"
                    >
                      {subscribingId === wh.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      Subscribe Page
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(wh)}
                      className="h-8 text-xs gap-1"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(wh)}
                      className="h-8 text-xs text-red-600 hover:bg-red-50 border-red-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Callback URL
                    </label>
                    <div className="flex gap-1.5">
                      <Input readOnly value={callbackUrl} className="h-8 text-xs font-mono bg-slate-50" />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopy(callbackUrl, `url-${wh.id}`)}
                        className="h-8 px-2.5 shrink-0"
                      >
                        {copiedKey === `url-${wh.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Verify Token
                    </label>
                    <div className="flex gap-1.5">
                      <Input readOnly value={wh.verifyToken} className="h-8 text-xs font-mono bg-slate-50" />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopy(wh.verifyToken, `tok-${wh.id}`)}
                        className="h-8 px-2.5 shrink-0"
                      >
                        {copiedKey === `tok-${wh.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {form.id ? "Edit Meta Ad Account" : "Add Meta Ad Account"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Account / Brand Name *
                  </label>
                  <Input
                    required
                    placeholder="e.g. Compare Degree Ads"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    CRM Source Label *
                  </label>
                  <Input
                    required
                    placeholder="meta ads"
                    value={form.sourceName}
                    onChange={(e) => setForm({ ...form, sourceName: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Facebook Page ID
                  </label>
                  <Input
                    placeholder="e.g. 1185183181338045"
                    value={form.pageId}
                    onChange={(e) => setForm({ ...form, pageId: e.target.value })}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Verify Token *
                  </label>
                  <div className="flex gap-1.5">
                    <Input
                      required
                      value={form.verifyToken}
                      onChange={(e) => setForm({ ...form, verifyToken: e.target.value })}
                      className="h-9 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setForm({ ...form, verifyToken: makeRandomToken() })}
                      className="h-9 px-2.5 shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-600">
                    Meta App Secret {!form.id && "*"}
                  </label>
                  {editingMeta.hasAppSecret && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Saved ({editingMeta.maskedAppSecret})
                    </span>
                  )}
                </div>
                <Input
                  type="password"
                  required={!form.id}
                  placeholder={editingMeta.hasAppSecret ? "Leave blank to keep existing" : "Enter Meta App Secret"}
                  value={form.appSecret}
                  onChange={(e) => setForm({ ...form, appSecret: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-600">
                    Page Access Token {!form.id && "*"}
                  </label>
                  {editingMeta.hasPageAccessToken && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Saved ({editingMeta.maskedPageAccessToken})
                    </span>
                  )}
                </div>
                <Input
                  type="password"
                  required={!form.id}
                  placeholder={editingMeta.hasPageAccessToken ? "Leave blank to keep existing token" : "Paste Page Access Token"}
                  value={form.pageAccessToken}
                  onChange={(e) => setForm({ ...form, pageAccessToken: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                />
                Webhook Enabled
              </label>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  size="sm"
                  className="gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414]"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {form.id ? "Update Account" : "Add Account"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
