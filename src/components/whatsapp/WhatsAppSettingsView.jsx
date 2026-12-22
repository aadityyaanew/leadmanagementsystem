"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Settings2,
  RefreshCw,
  Copy,
  Check,
  Shield,
  FileText,
  Save,
  Plus,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export function WhatsAppSettingsView() {
  const { addToast } = useToast();
  const [account, setAccount] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [creatingTpl, setCreatingTpl] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [form, setForm] = useState({
    name: "Compare Degree Official",
    waba_id: "",
    phone_number_id: "",
    display_phone_number: "",
    access_token: "",
    verify_token: "",
    app_secret: "",
    auto_create_lead: true,
  });

  const [tplForm, setTplForm] = useState({
    name: "",
    language: "en_US",
    category: "UTILITY",
    body_text: "",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, tRes] = await Promise.all([
        fetch("/api/admin/whatsapp-settings").then((r) => r.json()),
        fetch("/api/whatsapp/templates").then((r) => r.json()),
      ]);
      if (sRes.success && sRes.account) {
        setAccount(sRes.account);
        setForm((prev) => ({
          ...prev,
          name: sRes.account.name || "Compare Degree Official",
          waba_id: sRes.account.waba_id || "",
          phone_number_id: sRes.account.phone_number_id || "",
          display_phone_number: sRes.account.display_phone_number || "",
          verify_token: sRes.account.verify_token || "",
          auto_create_lead: Boolean(sRes.account.auto_create_lead),
        }));
      }
      if (tRes.success && Array.isArray(tRes.templates)) {
        setTemplates(tRes.templates);
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(loadAll, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/whatsapp`
      : "/api/webhooks/whatsapp";

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/whatsapp-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to save settings");
      setAccount(data.account);
      setForm((p) => ({ ...p, access_token: "", app_secret: "", verify_token: data.account.verify_token || "" }));
      addToast({ title: "Saved", description: "WhatsApp Cloud API configuration updated.", type: "success" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncTemplates = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Sync failed");
      setTemplates(data.templates || []);
      addToast({ title: "Templates Synced", description: `Synced ${data.synced || 0} templates from Meta.`, type: "success" });
    } catch (err) {
      addToast({ title: "Sync Error", description: err.message, type: "error" });
    } finally {
      setSyncing(false);
    }
  };

  const handleAddTemplate = async (e) => {
    e.preventDefault();
    setCreatingTpl(true);
    try {
      const res = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tplForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to submit template to Meta");
      setTemplates(data.templates || []);
      setTplForm({ name: "", language: "en_US", category: "UTILITY", body_text: "" });
      addToast({
        title: "Submitted to Meta",
        description: `Template saved with status "${data.metaStatus || "PENDING"}". Click "Sync from Meta" once approved.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Meta Submission Error", description: err.message, type: "error" });
    } finally {
      setCreatingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id, name) => {
    try {
      const res = await fetch(`/api/whatsapp/templates?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to delete template");
      setTemplates(data.templates || []);
      addToast({ title: "Template Deleted", description: `Removed template "${name}".`, type: "success" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
          <Settings2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">WhatsApp Business API Settings</h1>
          <p className="text-xs text-slate-500">
            Official Meta WhatsApp Business Cloud API credentials (server-side only) &amp; Template Management
          </p>
        </div>
      </div>

      {/* Webhook Callback Box */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
        <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
          <Shield className="h-4 w-4" /> Meta Webhook Callback URL
        </div>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg bg-white border border-emerald-200 px-3 py-2 text-xs font-mono text-slate-800 truncate">
            {webhookUrl}
          </code>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(webhookUrl);
              setCopiedUrl(true);
              setTimeout(() => setCopiedUrl(false), 1800);
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedUrl ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="text-[11px] text-emerald-800/80">
          Subscribe to <strong>messages</strong> events in Meta Developer App → WhatsApp → Configuration.
        </p>
      </div>

      {/* WABA Config Form */}
      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900">Business Account Configuration</h2>
        {loading ? (
          <div className="py-6 text-xs text-slate-400">Loading settings…</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Display Account Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Business Phone Number</label>
              <input
                type="text"
                value={form.display_phone_number}
                onChange={(e) => setForm((p) => ({ ...p, display_phone_number: e.target.value }))}
                placeholder="+91XXXXXXXXXX"
                className="w-full h-9 px-3 rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">WABA ID</label>
              <input
                type="text"
                value={form.waba_id}
                onChange={(e) => setForm((p) => ({ ...p, waba_id: e.target.value }))}
                placeholder="WhatsApp Business Account ID"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Phone Number ID</label>
              <input
                type="text"
                value={form.phone_number_id}
                onChange={(e) => setForm((p) => ({ ...p, phone_number_id: e.target.value }))}
                placeholder="Meta Phone Number ID"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Permanent System User Access Token {account?.has_access_token && <span className="text-emerald-600">(Saved: {account.masked_access_token})</span>}
              </label>
              <input
                type="password"
                value={form.access_token}
                onChange={(e) => setForm((p) => ({ ...p, access_token: e.target.value }))}
                placeholder="Leave blank to keep existing token"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Webhook Verify Token</label>
              <input
                type="text"
                value={form.verify_token}
                onChange={(e) => setForm((p) => ({ ...p, verify_token: e.target.value }))}
                placeholder="Auto-generated if left blank"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Meta App Secret (HMAC signature verification) {account?.has_app_secret && <span className="text-emerald-600">(Saved: {account.masked_app_secret})</span>}
              </label>
              <input
                type="password"
                value={form.app_secret}
                onChange={(e) => setForm((p) => ({ ...p, app_secret: e.target.value }))}
                placeholder="Leave blank to keep existing app secret"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono"
              />
            </div>
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Configuration"}
          </button>
        </div>
      </form>

      {/* Templates Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-emerald-600" /> Approved WhatsApp Templates ({templates.length})
          </h2>
          <button
            type="button"
            onClick={handleSyncTemplates}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync from Meta"}
          </button>
        </div>

        <form onSubmit={handleAddTemplate} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
          <input
            type="text"
            value={tplForm.name}
            onChange={(e) => setTplForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="template_name (e.g. hello_world)"
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono sm:col-span-2"
            required
          />
          <select
            value={tplForm.language}
            onChange={(e) => setTplForm((p) => ({ ...p, language: e.target.value }))}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono"
            title="Template language code (must match Meta exactly)"
          >
            <option value="en_US">en_US</option>
            <option value="en">en</option>
            <option value="en_GB">en_GB</option>
            <option value="en_IN">en_IN</option>
            <option value="hi">hi</option>
          </select>
          <select
            value={tplForm.category}
            onChange={(e) => setTplForm((p) => ({ ...p, category: e.target.value }))}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
          >
            <option value="UTILITY">UTILITY</option>
            <option value="MARKETING">MARKETING</option>
            <option value="AUTHENTICATION">AUTHENTICATION</option>
          </select>
          <input
            type="text"
            value={tplForm.body_text}
            onChange={(e) => setTplForm((p) => ({ ...p, body_text: e.target.value }))}
            placeholder={
              tplForm.category === "AUTHENTICATION"
                ? "Auto-generated by Meta (OTP + Copy Code, 10m expiry)"
                : "Approved template body text"
            }
            disabled={tplForm.category === "AUTHENTICATION"}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400 sm:col-span-2"
            required={tplForm.category !== "AUTHENTICATION"}
          />
          <button
            type="submit"
            disabled={creatingTpl}
            className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-[#8B1E1E] text-white font-semibold hover:bg-[#6d1414] disabled:opacity-60 cursor-pointer sm:col-span-6"
          >
            <Plus className="h-3.5 w-3.5" /> {creatingTpl ? "Submitting to Meta..." : "Create & Submit Template to Meta"}
          </button>
        </form>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
          {templates.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No templates synced yet. Click &quot;Sync from Meta&quot; after configuring WABA ID &amp; Access Token.
            </div>
          ) : (
            templates.map((t) => (
              <div key={t.id} className="p-3.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold font-mono text-slate-900">{t.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        t.status === "APPROVED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : t.status === "PENDING"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : t.status === "REJECTED"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {t.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                      {t.category} · {t.language}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1">{t.body_text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteTemplate(t.id, t.name)}
                  className="px-2.5 py-1 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold hover:bg-red-50 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
