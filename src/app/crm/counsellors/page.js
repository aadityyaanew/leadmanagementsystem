"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  Plus,
  Pencil,
  Search,
  RefreshCw,
  CheckCircle,
  XCircle,
  TrendingUp,
  Building2,
  Phone,
  Mail,
  UserCog,
  ChevronDown,
  Eye,
  EyeOff,
  Trash2,
  Power,
  AlertTriangle,
} from "lucide-react";
import { getRoleLabel, getRoleBadgeClass } from "@/lib/auth";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function Avatar({ name = "", className = "" }) {
  const parts = name.trim().split(" ");
  const initials =
    parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : name.slice(0, 2).toUpperCase();
  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl bg-rose-50 text-[#8B1E1E] font-bold border border-rose-200/60 text-xs flex-shrink-0 ${className}`}
    >
      {initials}
    </span>
  );
}

function Badge({ children, color = "slate" }) {
  const map = {
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    purple: "bg-purple-50 text-purple-700 border-purple-200",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${map[color] || map.slate}`}>
      {children}
    </span>
  );
}

function Toast({ toasts }) {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-medium border animate-toast-in ${
            t.type === "error"
              ? "bg-red-50 text-red-700 border-red-200"
              : "bg-emerald-50 text-emerald-700 border-emerald-200"
          }`}
        >
          {t.type === "error" ? (
            <XCircle className="h-4 w-4 flex-shrink-0" />
          ) : (
            <CheckCircle className="h-4 w-4 flex-shrink-0" />
          )}
          {t.msg}
        </div>
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState([]);
  const add = useCallback((msg, type = "success") => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, type }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 3500);
  }, []);
  return { toasts, add };
}

// ─── Counsellor Stats Card ────────────────────────────────────────────────────

function CounsellorCard({ counsellor, onEdit, onToggleActive, onDelete, canEdit, canDelete, stats }) {
  const s = stats || {};
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-all">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <Avatar name={counsellor.name} className="h-11 w-11 text-sm" />
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="font-semibold text-slate-900 text-sm leading-tight">{counsellor.name}</p>
              {Boolean(counsellor.mask_contact) && (
                <Badge color="rose">Masked</Badge>
              )}
            </div>
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border mt-0.5 ${getRoleBadgeClass(counsellor.role)}`}
            >
              {getRoleLabel(counsellor.role)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {counsellor.is_active ? (
            <Badge color="emerald">
              <CheckCircle className="h-3 w-3 mr-1" />Active
            </Badge>
          ) : (
            <Badge color="slate">
              <XCircle className="h-3 w-3 mr-1" />Inactive
            </Badge>
          )}
        </div>
      </div>

      {/* Contact info */}
      <div className="space-y-1.5 mb-4">
        {counsellor.phone && (
          <div className="flex items-center gap-2 text-[12px] text-slate-600">
            <Phone className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            {counsellor.phone}
          </div>
        )}
        {counsellor.email && (
          <div className="flex items-center gap-2 text-[12px] text-slate-600">
            <Mail className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            <span className="truncate">{counsellor.email}</span>
          </div>
        )}
        {counsellor.unit_name && (
          <div className="flex items-center gap-2 text-[12px] text-slate-600">
            <Building2 className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            {counsellor.unit_name}
          </div>
        )}
        {counsellor.employee_id && (
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <UserCog className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            ID: {counsellor.employee_id}
          </div>
        )}
      </div>

      {/* Lead stats */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        <div className="bg-slate-50 rounded-xl p-2.5 text-center border border-slate-100">
          <p className="text-lg font-bold text-slate-900">{s.total ?? "—"}</p>
          <p className="text-[10px] text-slate-500 font-medium">Total</p>
        </div>
        <div className="bg-emerald-50 rounded-xl p-2.5 text-center border border-emerald-100">
          <p className="text-lg font-bold text-emerald-700">{s.admitted ?? "—"}</p>
          <p className="text-[10px] text-emerald-600 font-medium">Admitted</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-2.5 text-center border border-amber-100">
          <p className="text-lg font-bold text-amber-700">{s.hot ?? "—"}</p>
          <p className="text-[10px] text-amber-600 font-medium">Hot</p>
        </div>
      </div>

      {/* Actions */}
      {canEdit && (
        <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
          <button
            onClick={() => onEdit(counsellor)}
            className="flex-1 flex items-center gap-1.5 justify-center py-2 rounded-xl text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            onClick={() => onToggleActive(counsellor)}
            className={`flex-1 flex items-center gap-1.5 justify-center py-2 rounded-xl text-xs font-medium border transition-colors ${
              counsellor.is_active
                ? "border-amber-200 text-amber-700 bg-amber-50/60 hover:bg-amber-100"
                : "border-emerald-200 text-emerald-700 bg-emerald-50/60 hover:bg-emerald-100"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {counsellor.is_active ? "Deactivate" : "Activate"}
          </button>
          {canDelete && (
            <button
              onClick={() => onDelete(counsellor)}
              className="p-2 rounded-xl border border-red-200 text-red-600 bg-red-50/60 hover:bg-red-100 transition-colors"
              title="Delete counsellor & reassign leads"
              aria-label={`Delete ${counsellor.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

// ─── Create Counsellor Modal ──────────────────────────────────────────────────

function CreateCounsellorModal({ open, unit, units, isUnitHead, onClose, onCreate, saving }) {
  const [form, setForm] = useState({
    name: "",
    email: "",
    employee_id: "",
    password: "",
    phone: "",
    unit_id: "",
    mask_contact: 0,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({
        name: "",
        email: "",
        employee_id: "",
        password: "",
        phone: "",
        unit_id: unit?.id ? String(unit.id) : "",
        mask_contact: 0,
      });
      setError("");
      setShowPassword(false);
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open, unit]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Full name is required");
      return;
    }
    if (!form.employee_id.trim()) {
      setError("Employee ID is required");
      return;
    }
    if (!form.password.trim()) {
      setError("Password is required");
      return;
    }
    const assignedUnitId = isUnitHead ? (unit?.id || form.unit_id) : form.unit_id;
    if (!assignedUnitId) {
      setError("Unit assignment is required");
      return;
    }

    onCreate({
      name: form.name.trim(),
      email: form.email.trim() || null,
      employee_id: form.employee_id.trim(),
      password: form.password,
      phone: form.phone.trim() || null,
      unit_id: assignedUnitId,
      role: "Counsellor",
      mask_contact: form.mask_contact ? 1 : 0,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Add New Counsellor</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isUnitHead && unit ? `Assigned automatically to unit: ${unit.name}` : "Create a new counsellor under your unit"}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
            <XCircle className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Rahul Sharma"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Employee ID <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.employee_id}
                onChange={(e) => setForm((p) => ({ ...p, employee_id: e.target.value }))}
                placeholder="EMP-001"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Unit Name
              </label>
              {isUnitHead && unit ? (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-700">
                  <Building2 className="h-4 w-4 text-[#8B1E1E]" />
                  <span>{unit.name}</span>
                  <span className="ml-auto text-[10px] text-slate-400 font-normal">Same as Unit Head</span>
                </div>
              ) : (
                <select
                  value={form.unit_id}
                  onChange={(e) => setForm((p) => ({ ...p, unit_id: e.target.value }))}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all bg-white"
                >
                  <option value="">Select a unit</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Email Address</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="counsellor@domain.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Phone Number</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="••••••••"
                  required
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <div>
                  <span className="block text-xs font-semibold text-slate-800">
                    Mask Phone & Email in CRM Sheet
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Hidden in list view, visible when counsellor opens the lead
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.mask_contact)}
                  onChange={(e) => setForm((p) => ({ ...p, mask_contact: e.target.checked ? 1 : 0 }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                />
              </label>
            </div>
          </div>

          <div className="flex gap-3 pt-4 border-t border-slate-100 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#8B1E1E] text-white text-sm font-semibold hover:bg-[#6d1414] transition-colors disabled:opacity-60 shadow-sm"
            >
              <Plus className="h-4 w-4" />
              {saving ? "Creating…" : "Create Counsellor"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

function EditModal({ open, counsellor, units, onClose, onSave, saving }) {
  const [form, setForm] = useState({
    unit_id: "",
    is_active: 1,
    mask_contact: 0,
  });

  useEffect(() => {
    if (counsellor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({
        unit_id: counsellor.unit_id || "",
        is_active: counsellor.is_active ?? 1,
        mask_contact: counsellor.mask_contact ? 1 : 0,
      });
    }
  }, [counsellor]);

  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open || !counsellor) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Edit Counsellor</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
            <XCircle className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
            <Avatar name={counsellor.name} className="h-10 w-10" />
            <div>
              <p className="font-semibold text-slate-900 text-sm">{counsellor.name}</p>
              <p className="text-xs text-slate-500">{counsellor.employee_id}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Assign to Unit</label>
            <select
              value={form.unit_id}
              onChange={(e) => setForm((p) => ({ ...p, unit_id: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all bg-white"
            >
              <option value="">No unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Status</label>
            <select
              value={form.is_active}
              onChange={(e) => setForm((p) => ({ ...p, is_active: Number(e.target.value) }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all bg-white"
            >
              <option value={1}>Active</option>
              <option value={0}>Inactive</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <div>
              <span className="block text-xs font-semibold text-slate-800">
                Mask Phone & Email in CRM Sheet
              </span>
              <span className="block text-[11px] text-slate-500">
                Hidden in table list, visible when counsellor opens lead
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(form.mask_contact)}
              onChange={(e) => setForm((p) => ({ ...p, mask_contact: e.target.checked ? 1 : 0 }))}
              className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
            />
          </label>

          <div className="flex gap-3 pt-2 justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => onSave(counsellor.id, form)}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#8B1E1E] text-white text-sm font-semibold hover:bg-[#6d1414] transition-colors disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CounsellorManagementPage() {
  const [session, setSession] = useState(null);
  const [counsellors, setCounsellors] = useState([]);
  const [units, setUnits] = useState([]);
  const [counsellorStats, setCounsellorStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("ALL");
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reassignTo, setReassignTo] = useState("unit_head");
  const [deleting, setDeleting] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toasts, add: toast } = useToast();

  // Load session
  useEffect(() => {
    const loadSession = async () => {
      try {
        const res = await fetch("/api/auth/session");
        const data = await res.json();
        if (data.authenticated) {
          setSession(data.session);
        } else {
          try {
            const stored = localStorage.getItem("crm_lms_user_v1");
            if (stored) setSession(JSON.parse(stored));
          } catch {}
        }
      } catch {
        try {
          const stored = localStorage.getItem("crm_lms_user_v1");
          if (stored) setSession(JSON.parse(stored));
        } catch {}
      }
    };
    loadSession();
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, unitsRes, statsRes] = await Promise.all([
        fetch("/api/admin/users"),
        fetch("/api/admin/units"),
        fetch("/api/crm/counsellor-stats"),
      ]);
      const [usersData, unitsData, statsData] = await Promise.all([
        usersRes.json(),
        unitsRes.json(),
        statsRes.json(),
      ]);

      if (usersData.success) {
        // Filter to counsellors only
        setCounsellors(usersData.users.filter((u) => u.role === "Counsellor"));
      }
      if (unitsData.success) setUnits(unitsData.units);
      if (statsData.success) setCounsellorStats(statsData.stats);
    } catch {
      toast("Failed to load counsellors", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  const handleSave = async (id, form) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...form }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      toast("Counsellor updated");
      setEditTarget(null);
      fetchData();
    } catch (e) {
      toast(e.message || "Failed to update", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (newUserData) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUserData),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      toast("Counsellor created successfully");
      setCreateModalOpen(false);
      fetchData();
    } catch (e) {
      toast(e.message || "Failed to create counsellor", "error");
    } finally {
      setSaving(false);
    }
  };

  // Determine permission to edit, deactivate, add, or delete based on session role
  const canEdit = session?.role === "Admin" || session?.role === "UnitHead";
  const canAdd = session?.role === "Admin" || session?.role === "UnitHead";
  const canDelete = session?.role === "Admin";

  const handleToggleActive = async (c) => {
    try {
      const nextActive = c.is_active ? 0 : 1;
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, is_active: nextActive }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      toast(`${c.name} ${nextActive ? "activated" : "deactivated"}`);
      fetchData();
    } catch (e) {
      toast(e.message || "Failed to update status", "error");
    }
  };

  const openDeleteModal = (c) => {
    setDeleteTarget(c);
    setReassignTo("unit_head");
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const params = new URLSearchParams({
        id: String(deleteTarget.id),
        reassignTo,
      });
      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to delete counsellor");
      const msg =
        data.leadsCount > 0
          ? data.reassignedTo
            ? `${deleteTarget.name} deleted. ${data.leadsCount} lead(s) reassigned to ${data.reassignedTo}.`
            : `${deleteTarget.name} deleted. ${data.leadsCount} lead(s) left Unassigned.`
          : `${deleteTarget.name} deleted.`;
      toast(msg);
      setDeleteTarget(null);
      fetchData();
    } catch (e) {
      toast(e.message || "Failed to delete counsellor", "error");
    } finally {
      setDeleting(false);
    }
  };

  // Identify unit head's assigned unit object
  const unitHeadUnit = units.find((u) => String(u.id) === String(session?.unit_id)) || (session?.unit_id ? { id: session.unit_id, name: `Unit ${session.unit_id}` } : null);

  // Filter counsellors based on session role (unit head sees only their unit)
  const scopedCounsellors = (() => {
    if (!session) return counsellors;
    if (session.role === "UnitHead" && session.unit_id) {
      return counsellors.filter((c) => String(c.unit_id) === String(session.unit_id));
    }
    return counsellors;
  })();

  const filtered = scopedCounsellors.filter((c) => {
    const q = search.toLowerCase();
    const matchSearch =
      c.name.toLowerCase().includes(q) ||
      (c.email || "").toLowerCase().includes(q) ||
      (c.phone || "").includes(q) ||
      (c.employee_id || "").toLowerCase().includes(q);
    const matchUnit = unitFilter === "ALL" || String(c.unit_id) === String(unitFilter);
    return matchSearch && matchUnit;
  });

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Counsellors</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {session?.role === "UnitHead"
              ? `Counsellors under your unit${unitHeadUnit?.name ? ` (${unitHeadUnit.name})` : ""}`
              : "All counsellors in the system"}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canAdd && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#8B1E1E] text-white text-sm font-semibold hover:bg-[#6d1414] transition-colors shadow-sm whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Add Counsellor
            </button>
          )}
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors bg-white shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, ID…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all"
          />
        </div>
        {session?.role === "Admin" && (
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] bg-white"
          >
            <option value="ALL">All Units</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
            <option value="">No Unit</option>
          </select>
        )}
      </div>

      {/* Stats summary */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-5 sm:mb-6 text-xs sm:text-sm text-slate-600">
        <span className="flex items-center gap-1.5">
          <Users className="h-4 w-4 text-slate-400" />
          <strong className="text-slate-900">{filtered.length}</strong> counsellors
        </span>
        <span className="flex items-center gap-1.5">
          <CheckCircle className="h-4 w-4 text-emerald-500" />
          <strong className="text-slate-900">{filtered.filter((c) => c.is_active).length}</strong> active
        </span>
        <span className="flex items-center gap-1.5">
          <TrendingUp className="h-4 w-4 text-blue-500" />
          <strong className="text-slate-900">
            {Object.values(counsellorStats).reduce((sum, s) => sum + (s.total || 0), 0)}
          </strong> total leads
        </span>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 rounded-2xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-slate-400">
          <Users className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="font-medium text-slate-500">No counsellors found</p>
          <p className="text-sm mt-1">
            {search ? "Try adjusting your search" : "No counsellors are currently assigned"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <CounsellorCard
              key={c.id}
              counsellor={c}
              onEdit={setEditTarget}
              onToggleActive={handleToggleActive}
              onDelete={openDeleteModal}
              canEdit={canEdit}
              canDelete={canDelete}
              stats={counsellorStats[c.name] || counsellorStats[c.id]}
            />
          ))}
        </div>
      )}

      {/* Edit Modal */}
      <EditModal
        open={Boolean(editTarget)}
        counsellor={editTarget}
        units={units}
        onClose={() => setEditTarget(null)}
        onSave={handleSave}
        saving={saving}
      />

      {/* Create Modal */}
      <CreateCounsellorModal
        open={createModalOpen}
        unit={unitHeadUnit}
        units={units}
        isUnitHead={session?.role === "UnitHead"}
        onClose={() => setCreateModalOpen(false)}
        onCreate={handleCreate}
        saving={saving}
      />

      {/* Delete & Reassign Leads Modal (Super Admin Only) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Delete Counsellor & Reassign Leads</h2>
              <button
                onClick={() => !deleting && setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <XCircle className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-xs">
                <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-900">Delete &ldquo;{deleteTarget.name}&rdquo;?</p>
                  <p className="mt-0.5 leading-relaxed">
                    Choose where all leads assigned to this counsellor should be reassigned.
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${reassignTo === "round_robin" ? "border-[#8B1E1E] bg-rose-50/50" : "border-slate-200"}`}>
                  <input
                    type="radio"
                    name="crmReassignTo"
                    checked={reassignTo === "round_robin"}
                    onChange={() => setReassignTo("round_robin")}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      Distribute in Round Robin ({units.find((u) => String(u.id) === String(deleteTarget.unit_id))?.name || "Unit"})
                    </span>
                    <span className="text-slate-500">Split leads evenly among active counsellors in this unit (or Unit Owner if none are left).</span>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${reassignTo === "unit_head" ? "border-[#8B1E1E] bg-rose-50/50" : "border-slate-200"}`}>
                  <input
                    type="radio"
                    name="crmReassignTo"
                    checked={reassignTo === "unit_head"}
                    onChange={() => setReassignTo("unit_head")}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      Unit Owner ({units.find((u) => String(u.id) === String(deleteTarget.unit_id))?.head_name || "Unit Head"})
                    </span>
                    <span className="text-slate-500">Transfer all leads to this counsellor&apos;s unit owner.</span>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${reassignTo === "admin" ? "border-[#8B1E1E] bg-rose-50/50" : "border-slate-200"}`}>
                  <input
                    type="radio"
                    name="crmReassignTo"
                    checked={reassignTo === "admin"}
                    onChange={() => setReassignTo("admin")}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 block">Super Admin</span>
                    <span className="text-slate-500">Transfer all leads to the Super Admin account.</span>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${reassignTo === "unassigned" ? "border-[#8B1E1E] bg-rose-50/50" : "border-slate-200"}`}>
                  <input
                    type="radio"
                    name="crmReassignTo"
                    checked={reassignTo === "unassigned"}
                    onChange={() => setReassignTo("unassigned")}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 block">Leave Unassigned</span>
                    <span className="text-slate-500">Leave leads unassigned for later distribution.</span>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteConfirm}
                  className="px-5 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting ? "Deleting…" : "Delete Counsellor"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Toast toasts={toasts} />
    </div>
  );
}
