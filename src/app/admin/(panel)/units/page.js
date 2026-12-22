"use client";

import { useState, useEffect } from "react";
import { Building2, MapPin, Power } from "lucide-react";
import { useCrud } from "@/features/admin/hooks/useCrud";
import {
  SectionShell, EmptyState,
  AdminModal, ModalActions, FormField, AdminInput, AdminSelect,
  ConfirmDeleteModal, StatusBadge,
} from "@/features/admin/components/ui";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const EMPTY_FORM = {
  name: "",
  location: "",
  head_user_id: "",
  round_robin_enabled: 0,
  allow_lead_email: 0,
  allow_lead_revenue: 0,
  allow_whatsapp: 0,
  allow_sales_pitch: 0,
  whatsapp_unit_head_monitoring: 0,
  allowed_sources: [],
};

export default function AdminUnitsPage() {
  const { addToast } = useToast();
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState([]);
  const [sources, setSources] = useState([]);

  const {
    items: units, loading, modalOpen, setModalOpen, editItem,
    deleteTarget, setDeleteTarget, saving,
    form, setForm, openAdd, openEdit, save, remove, refresh, toggleActive,
  } = useCrud({ endpoint: "/api/admin/units", emptyForm: EMPTY_FORM, itemKey: "units" });

  useEffect(() => {
    let isMounted = true;
    fetch("/api/admin/users").then(r => r.json()).then(d => {
      if (isMounted && d.success) setUsers(d.users);
    }).catch(() => {});
    fetch("/api/admin/sources").then(r => r.json()).then(d => {
      if (isMounted && d.success && Array.isArray(d.sources)) {
        const names = d.sources
          .filter((s) => Number(s.is_active) === 1)
          .map((s) => s.name);
        const core = ["CompareDegree Portal", "Online Manipal Website", "meta ads", "WhatsApp"];
        const merged = Array.from(new Set([...names, ...core]));
        setSources(merged);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, []);

  const toggleAllowedSource = (sourceName) => {
    setForm((prev) => {
      const current = Array.isArray(prev.allowed_sources) ? prev.allowed_sources : [];
      const exists = current.includes(sourceName);
      return {
        ...prev,
        allowed_sources: exists
          ? current.filter((s) => s !== sourceName)
          : [...current, sourceName],
      };
    });
  };

  const handleSave = async () => {
    const result = await save((f) => { if (!f.name) return "Unit name is required"; });
    if (result?.error) addToast({ title: "Error", description: result.error, type: "error" });
    else if (result?.success) addToast({ title: "Success", description: editItem ? "Unit updated" : "Unit added", type: "success" });
  };

  const handleDelete = async () => {
    const result = await remove();
    if (result?.error) addToast({ title: "Error", description: result.error, type: "error" });
    else addToast({ title: "Deleted", description: "Unit removed", type: "success" });
  };

  const handleToggleActive = async (u) => {
    const result = await toggleActive(u);
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({
        title: "Success",
        description: u.is_active
          ? `Unit "${u.name}" deactivated. Unit Head and Counsellors can no longer log in.`
          : `Unit "${u.name}" activated.`,
        type: "success",
      });
    }
  };

  const filtered = units.filter((u) => {
    const q = search.toLowerCase();
    return u.name.toLowerCase().includes(q) || (u.location || "").toLowerCase().includes(q);
  });

  return (
    <SectionShell
      title="Units"
      description="Manage sales and admission centers"
      search={search}
      onSearch={setSearch}
      onRefresh={refresh}
      onAdd={openAdd}
      addLabel="Add Unit"
      loading={loading}
    >
      {filtered.length === 0 ? (
        <EmptyState icon={Building2} message="No units found" hint="Add your first unit using the button above" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((u) => (
            <div key={u.id} className="rounded-2xl border border-slate-200 bg-white p-5 hover:shadow-md transition-all">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <Building2 className="h-5 w-5 text-purple-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">{u.name}</p>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      {u.location ? <><MapPin className="h-3 w-3" />{u.location}</> : "No location"}
                    </p>
                  </div>
                </div>
                <StatusBadge active={u.is_active} />
              </div>

              {/* Round Robin & Head info */}
              <div className="space-y-1.5 mb-4">
                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">Lead Distribution</span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                      Boolean(u.round_robin_enabled)
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {Boolean(u.round_robin_enabled) ? "Round Robin" : "Manual Assignment"}
                  </span>
                </div>

                {u.head_name && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-50/50 rounded-xl border border-purple-100">
                    <span className="text-[11px] text-purple-700 font-medium">Head: {u.head_name}</span>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">Active Counsellors</span>
                  <span className="font-semibold text-slate-800">
                    {Number(u.eligible_counsellors_count || 0)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">Lead Email Tab</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      Number(u.allow_lead_email) === 1
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {Number(u.allow_lead_email) === 1 ? "Allowed" : "Disabled"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">Revenue Tab</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      Number(u.allow_lead_revenue) === 1
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {Number(u.allow_lead_revenue) === 1 ? "Allowed" : "Disabled"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">WhatsApp Business</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      Number(u.allow_whatsapp) === 1
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {Number(u.allow_whatsapp) === 1 ? "Enabled" : "Disabled"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-500 font-medium">AI Sales Pitch Tab</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      Number(u.allow_sales_pitch) === 1
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {Number(u.allow_sales_pitch) === 1 ? "Enabled" : "Disabled"}
                  </span>
                </div>

                {Array.isArray(u.allowed_sources) && u.allowed_sources.length > 0 && (
                  <div className="px-3 py-2 bg-rose-50/40 rounded-xl border border-rose-100">
                    <div className="text-[10px] font-semibold text-[#8B1E1E] uppercase tracking-wide mb-1">
                      Permitted Lead Sources
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {u.allowed_sources.map((src) => (
                        <span
                          key={src}
                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-white text-[10px] font-medium text-slate-700 border border-rose-200/70"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => openEdit(u)}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-1.5 justify-center"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleToggleActive(u)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 justify-center ${
                    u.is_active
                      ? "border-amber-200 text-amber-700 bg-amber-50/60 hover:bg-amber-100"
                      : "border-emerald-200 text-emerald-700 bg-emerald-50/60 hover:bg-emerald-100"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {u.is_active ? "Deactivate" : "Activate"}
                </button>
                <button
                  onClick={() => setDeleteTarget(u)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                  title="Delete unit"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <AdminModal open={modalOpen} onClose={() => setModalOpen(false)} title={editItem ? "Edit Unit" : "Add Unit"} size="sm">
        <div className="space-y-4">
          <FormField label="Unit Name" required>
            <AdminInput value={form.name} onChange={(e) => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Unit Name Inside Sales" />
          </FormField>
          <FormField label="Location / City">
            <AdminInput value={form.location} onChange={(e) => setForm(p => ({ ...p, location: e.target.value }))} placeholder="e.g. Delhi, Mumbai" />
          </FormField>
          <FormField label="Unit Head">
            <AdminSelect value={form.head_user_id} onChange={(e) => setForm(p => ({ ...p, head_user_id: e.target.value }))}>
              <option value="">No head assigned</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </AdminSelect>
          </FormField>
          <FormField label="Round Robin Lead Distribution">
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="round_robin_enabled"
                  checked={form.round_robin_enabled === 1 || form.round_robin_enabled === true || form.round_robin_enabled === "1"}
                  onChange={() => setForm(p => ({ ...p, round_robin_enabled: 1 }))}
                  className="accent-[#8B1E1E]"
                />
                <span className="text-xs text-slate-800 font-medium">Enable Round Robin</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="round_robin_enabled"
                  checked={form.round_robin_enabled === 0 || form.round_robin_enabled === false || form.round_robin_enabled === "0"}
                  onChange={() => setForm(p => ({ ...p, round_robin_enabled: 0 }))}
                  className="accent-[#8B1E1E]"
                />
                <span className="text-xs text-slate-800 font-medium">Disable (Manual Assignment Only)</span>
              </label>
              <p className="text-[11px] text-slate-400 mt-1">
                When enabled, leads can be sequentially distributed among eligible active counsellors in this unit.
              </p>
            </div>
          </FormField>
          <FormField label="Lead Email Tab Access">
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allow_lead_email === 1 || form.allow_lead_email === true || form.allow_lead_email === "1"}
                onChange={(e) => setForm(p => ({ ...p, allow_lead_email: e.target.checked ? 1 : 0 }))}
                className="mt-0.5 accent-[#8B1E1E]"
              />
              <span className="text-xs text-slate-800">
                <strong className="block">Allow Email Tab for this unit</strong>
                <span className="text-[11px] text-slate-500">
                  Counsellors &amp; Unit Head in this unit can send Admin-approved email templates to leads.
                </span>
              </span>
            </label>
          </FormField>
          <FormField label="Lead Revenue Tab Access">
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allow_lead_revenue === 1 || form.allow_lead_revenue === true || form.allow_lead_revenue === "1"}
                onChange={(e) => setForm(p => ({ ...p, allow_lead_revenue: e.target.checked ? 1 : 0 }))}
                className="mt-0.5 accent-[#8B1E1E]"
              />
              <span className="text-xs text-slate-800">
                <strong className="block">Allow Revenue Tab for this unit</strong>
                <span className="text-[11px] text-slate-500">
                  Counsellors &amp; Unit Head in this unit can submit fee/revenue details for Super Admin approval &amp; Achievements tracking.
                </span>
              </span>
            </label>
          </FormField>
          <FormField label="WhatsApp Business Access">
            <div className="space-y-2">
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allow_whatsapp === 1 || form.allow_whatsapp === true || form.allow_whatsapp === "1"}
                  onChange={(e) => setForm(p => ({ ...p, allow_whatsapp: e.target.checked ? 1 : 0 }))}
                  className="mt-0.5 accent-emerald-600"
                />
                <span className="text-xs text-slate-800">
                  <strong className="block">Enable WhatsApp Access</strong>
                  <span className="text-[11px] text-slate-500">
                    Allows counsellors in this unit to use the WhatsApp Inbox and Lead Profile WhatsApp Chat tab. Disabled by default.
                  </span>
                </span>
              </label>
              {(form.allow_whatsapp === 1 || form.allow_whatsapp === true || form.allow_whatsapp === "1") && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      form.whatsapp_unit_head_monitoring === 1 ||
                      form.whatsapp_unit_head_monitoring === true ||
                      form.whatsapp_unit_head_monitoring === "1"
                    }
                    onChange={(e) =>
                      setForm(p => ({ ...p, whatsapp_unit_head_monitoring: e.target.checked ? 1 : 0 }))
                    }
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span className="text-xs text-slate-800">
                    <strong className="block">Unit Head Monitoring</strong>
                  <span className="text-[11px] text-slate-500">
                    Allows this unit&apos;s Unit Head to view, monitor, and transfer counsellor WhatsApp conversations in this unit.
                  </span>
                </span>
                </label>
              )}
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allow_sales_pitch === 1 || form.allow_sales_pitch === true || form.allow_sales_pitch === "1"}
                  onChange={(e) => setForm(p => ({ ...p, allow_sales_pitch: e.target.checked ? 1 : 0 }))}
                  className="mt-0.5 accent-[#8B1E1E]"
                />
                <span className="text-xs text-slate-800">
                  <strong className="block">Allow AI Sales Pitch Tab</strong>
                  <span className="text-[11px] text-slate-500">
                    Allows counsellors in this unit to generate personalized AI sales pitches inside Lead Details.
                  </span>
                </span>
              </label>
            </div>
          </FormField>
          <FormField label="Permitted Lead Sources (Round Robin)">
            <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-1.5">
              {sources.map((src) => {
                const checked = Array.isArray(form.allowed_sources) && form.allowed_sources.includes(src);
                return (
                  <label key={src} className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 hover:text-slate-900">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAllowedSource(src)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                    />
                    <span className="font-medium">{src}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Leads arriving from checked sources will be routed to counsellors in this unit via Round Robin.
            </p>
          </FormField>
          <ModalActions onCancel={() => setModalOpen(false)} onSave={handleSave} saving={saving} saveLabel={editItem ? "Update" : "Add Unit"} />
        </div>
      </AdminModal>

      <ConfirmDeleteModal open={!!deleteTarget} name={deleteTarget?.name} onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
    </SectionShell>
  );
}
