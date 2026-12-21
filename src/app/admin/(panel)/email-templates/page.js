"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Mail,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Power,
  Loader2,
  AlertTriangle,
} from "lucide-react";

const PLACEHOLDERS = [
  "{{name}}",
  "{{course}}",
  "{{college}}",
  "{{counsellor}}",
  "{{email}}",
  "{{mobile}}",
];

const EMPTY_FORM = {
  id: null,
  name: "",
  subject: "",
  body: "",
  is_active: true,
};

export default function AdminEmailTemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadTemplates = useCallback(async () => {
    setError("");
    try {
      const res = await fetch("/api/admin/email-templates?all=1", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to load email templates.");
        return;
      }
      setTemplates(Array.isArray(data.templates) ? data.templates : []);
    } catch {
      setError("Network error while loading templates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/email-templates?all=1", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.success) {
          setError(data.error || "Failed to load email templates.");
          return;
        }
        setTemplates(Array.isArray(data.templates) ? data.templates : []);
      })
      .catch(() => {
        if (active) setError("Network error while loading templates.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenCreate = () => {
    setForm(EMPTY_FORM);
    setFormOpen(true);
    setError("");
  };

  const handleOpenEdit = (tpl) => {
    setForm({
      id: tpl.id,
      name: tpl.name || "",
      subject: tpl.subject || "",
      body: tpl.body || "",
      is_active: Boolean(tpl.is_active),
    });
    setFormOpen(true);
    setError("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.name.trim() || !form.subject.trim() || !form.body.trim()) {
      setError("Template name, subject, and body are required.");
      return;
    }

    setSaving(true);
    try {
      const method = form.id ? "PUT" : "POST";
      const res = await fetch("/api/admin/email-templates", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to save template.");
        return;
      }
      setFormOpen(false);
      setForm(EMPTY_FORM);
      await loadTemplates();
    } catch {
      setError("Network error while saving template.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (tpl) => {
    try {
      await fetch("/api/admin/email-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: tpl.id, is_active: !tpl.is_active }),
      });
      await loadTemplates();
    } catch {}
  };

  const handleDelete = async (tpl) => {
    if (!confirm(`Delete template "${tpl.name}"?`)) return;
    try {
      await fetch(`/api/admin/email-templates?id=${tpl.id}`, {
        method: "DELETE",
      });
      await loadTemplates();
    } catch {}
  };

  const insertPlaceholder = (token) => {
    setForm((prev) => ({
      ...prev,
      body: `${prev.body}${prev.body && !prev.body.endsWith(" ") ? " " : ""}${token}`,
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Mail className="h-5 w-5 text-[#8B1E1E]" />
            <span>Email Templates</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create and control the approved email templates counsellors use when emailing leads from the CRM.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6D1414] transition-colors cursor-pointer shadow-xs self-start"
        >
          <Plus className="h-4 w-4" />
          New Template
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {form.id ? "Edit Email Template" : "Create Email Template"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Template Name <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Course Details"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#8B1E1E]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Subject <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="text"
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="e.g. Details for {{course}} — Compare Degree"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#8B1E1E]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Email Body <span className="text-rose-600">*</span>
              </label>
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[10px] text-slate-400 mr-1">Insert:</span>
                {PLACEHOLDERS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => insertPlaceholder(tok)}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-rose-50 text-[10px] font-mono text-slate-700 hover:text-[#8B1E1E] border border-slate-200 cursor-pointer"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              required
              rows={7}
              value={form.body}
              onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
              placeholder="Write your template email message..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs leading-relaxed outline-none focus:border-[#8B1E1E] resize-y"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) =>
                  setForm((p) => ({ ...p, is_active: e.target.checked }))
                }
                className="rounded border-slate-300 text-[#8B1E1E]"
              />
              <span>Active (visible to counsellors)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6D1414] disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {form.id ? "Update Template" : "Save Template"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Templates Grid */}
      {loading ? (
        <div className="py-14 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#8B1E1E]" />
          <span>Loading email templates...</span>
        </div>
      ) : templates.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-12 text-center text-xs text-slate-500">
          No email templates yet. Click <strong>New Template</strong> to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {tpl.name}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      tpl.is_active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {tpl.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-[#8B1E1E]">
                  Subject: {tpl.subject}
                </p>
                <p className="text-xs text-slate-600 whitespace-pre-wrap line-clamp-5 leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-100">
                  {tpl.body}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(tpl)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(tpl)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50/50 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  {tpl.is_active ? "Disable" : "Enable"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tpl)}
                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                  title="Delete template"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
