"use client";

import { useState, useEffect } from "react";
import { Eye, EyeOff, Users, AlertTriangle } from "lucide-react";
import { useCrud } from "@/features/admin/hooks/useCrud";
import {
  SectionShell, EmptyState,
  AdminTable, RowActions,
  AdminModal, ModalActions, FormField, AdminInput, AdminSelect,
  StatusBadge, RoleBadge, Avatar,
} from "@/features/admin/components/ui";
import { useToast } from "@/components/ui/Toast";

const EMPTY_FORM = {
  name: "", email: "", employee_id: "", password: "",
  role: "Counsellor", phone: "", unit_id: "", mask_contact: 0, can_access_payout: 0, performance_tracking: 0, round_robin_eligible: 1,
};

export default function AdminUsersPage() {
  const { addToast } = useToast();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [showPassword, setShowPassword] = useState(false);
  const [reassignTo, setReassignTo] = useState("unit_head");
  const [deleting, setDeleting] = useState(false);

  const {
    items: users, loading, modalOpen, setModalOpen, editItem,
    deleteTarget, setDeleteTarget, saving,
    form, setForm, openAdd, openEdit, save, refresh, toggleActive,
  } = useCrud({ endpoint: "/api/admin/users", emptyForm: EMPTY_FORM, itemKey: "users" });

  // Fetch units for the unit selector in the form
  const [units, setUnits] = useState([]);
  useEffect(() => {
    fetch("/api/admin/units").then(r => r.json()).then(d => {
      if (d.success) setUnits(d.units);
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    const result = await save((f, isEdit) => {
      if (!f.name || (!f.email && !f.employee_id) || (!isEdit && !f.password) || !f.role)
        return "Please fill in all required fields (including Email or Employee ID)";
      if ((f.role === "Counsellor" || f.role === "UnitHead") && !f.unit_id)
        return `Please assign a unit for ${f.role === "UnitHead" ? "Unit Head" : "Counsellor"}`;
    });
    if (result?.error) addToast({ title: "Error", description: result.error, type: "error" });
    else if (result?.success) addToast({ title: "Success", description: editItem ? "User updated" : "User added", type: "success" });
  };

  const deleteTargetUnit = deleteTarget
    ? units.find((un) => String(un.id) === String(deleteTarget.unit_id))
    : null;
  const alternateUnitHead = deleteTarget
    ? users.find(
        (usr) =>
          usr.role === "UnitHead" &&
          usr.is_active &&
          String(usr.unit_id) === String(deleteTarget?.unit_id) &&
          usr.id !== deleteTarget?.id
      ) ||
      (deleteTargetUnit?.head_user_id &&
      deleteTargetUnit.head_user_id !== deleteTarget.id &&
      deleteTargetUnit?.head_name
        ? { id: deleteTargetUnit.head_user_id, name: deleteTargetUnit.head_name }
        : null)
    : null;
  const hasUnitHeadForDelete = Boolean(alternateUnitHead);
  const deleteUnitHeadLabel = alternateUnitHead?.name || "Unit Owner";
  const unitCounsellorsCount = deleteTarget?.unit_id
    ? users.filter(
        (usr) =>
          usr.role === "Counsellor" &&
          usr.is_active &&
          String(usr.unit_id) === String(deleteTarget.unit_id) &&
          usr.id !== deleteTarget.id
      ).length
    : 0;

  const openDeleteModal = (user) => {
    setDeleteTarget(user);
    setReassignTo(user.unit_id ? "round_robin" : "admin");
  };

  const handleDelete = async () => {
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
      if (!data.success) throw new Error(data.error || "Failed to delete user");

      const leadSummary =
        data.leadsCount > 0
          ? data.reassignedTo
            ? ` ${data.leadsCount} lead(s) reassigned to ${data.reassignedTo}.`
            : ` ${data.leadsCount} lead(s) set to Unassigned.`
          : "";
      addToast({
        title: "User Deleted",
        description: `${deleteTarget.name} removed.${leadSummary}`,
        type: "success",
      });
      setDeleteTarget(null);
      refresh();
    } catch (err) {
      addToast({
        title: "Error",
        description: err.message || "Failed to delete user",
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleToggle = async (u) => {
    const result = await toggleActive(u);
    if (result?.error) addToast({ title: "Error", description: result.error, type: "error" });
    else addToast({ title: "Success", description: `User ${u.is_active ? "deactivated" : "activated"}`, type: "success" });
  };

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    const matchSearch = u.name.toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q) || (u.phone || "").includes(q);
    const matchRole = roleFilter === "ALL" || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  return (
    <SectionShell
      title="Users"
      description="Manage Unit Heads and Counsellors"
      search={search}
      onSearch={setSearch}
      onRefresh={refresh}
      onAdd={openAdd}
      addLabel="Add User"
      loading={loading}
    >
      {/* Role filter */}
      <div className="mb-4">
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] bg-white"
        >
          <option value="ALL">All Roles</option>
          <option value="UnitHead">Unit Head</option>
          <option value="Counsellor">Counsellor</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users} message="No users found" hint="Add your first user using the button above" />
      ) : (
        <AdminTable headers={["User", "Role", "Contact", "Unit", "Status", "Actions"]}>
          {filtered.map((u) => (
            <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={u.name} className="h-8 w-8 text-sm" />
                  <div>
                    <p className="font-semibold text-slate-900">{u.name}</p>
                    <p className="text-[11px] text-slate-500">{u.email}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <RoleBadge role={u.role} />
                  {u.role === "Counsellor" && Boolean(u.mask_contact) && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#FDF2F2] text-[#8B1E1E] border border-rose-200">
                      Masked
                    </span>
                  )}
                  {(u.role === "Counsellor" || u.role === "UnitHead") && Boolean(u.performance_tracking) && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Perf Tracking
                    </span>
                  )}
                  {(u.role === "Counsellor" || u.role === "UnitHead") && u.round_robin_eligible !== undefined && Number(u.round_robin_eligible) === 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      RR Off
                    </span>
                  )}
                  {u.role === "UnitHead" && Boolean(u.can_access_payout) && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#FDF2F2] text-[#8B1E1E] border border-rose-200">
                      Payout
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3 text-slate-600">{u.phone || <span className="text-slate-300">—</span>}</td>
              <td className="px-4 py-3 text-slate-600">{u.unit_name || <span className="text-slate-300">—</span>}</td>
              <td className="px-4 py-3"><StatusBadge active={u.is_active} /></td>
              <td className="px-4 py-3">
                <RowActions
                  onToggle={() => handleToggle(u)}
                  isActive={u.is_active}
                  onEdit={() => openEdit(u)}
                  onDelete={() => openDeleteModal(u)}
                />
              </td>
            </tr>
          ))}
        </AdminTable>
      )}

      {/* Add / Edit Modal */}
      <AdminModal open={modalOpen} onClose={() => setModalOpen(false)} title={editItem ? "Edit User" : "Add New User"} size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div className="sm:col-span-2">
              <FormField label="Full Name" required>
                <AdminInput value={form.name} onChange={(e) => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Rahul Sharma" />
              </FormField>
            </div>
            <FormField label="Role" required>
              <AdminSelect value={form.role} onChange={(e) => setForm(p => ({ ...p, role: e.target.value }))}>
                <option value="UnitHead">Unit Head</option>
                <option value="Counsellor">Counsellor</option>
              </AdminSelect>
            </FormField>
            <FormField label="Assign to Unit" required>
              <AdminSelect value={form.unit_id} onChange={(e) => setForm(p => ({ ...p, unit_id: e.target.value }))}>
                <option value="">Select a unit</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </AdminSelect>
            </FormField>
            <FormField label="Employee ID" required>
              <AdminInput value={form.employee_id} onChange={(e) => setForm(p => ({ ...p, employee_id: e.target.value }))} placeholder="EMP-001" />
            </FormField>
            <FormField label="Email">
              <AdminInput type="email" value={form.email} onChange={(e) => setForm(p => ({ ...p, email: e.target.value }))} placeholder="user@comparedegree.com" />
            </FormField>
            <FormField label="Phone">
              <AdminInput type="tel" value={form.phone} onChange={(e) => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="+91 98765 43210" />
            </FormField>
            <FormField label={editItem ? "New Password (leave blank to keep)" : "Password"} required={!editItem}>
              <div className="relative">
                <AdminInput
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={(e) => setForm(p => ({ ...p, password: e.target.value }))}
                  placeholder="••••••••"
                />
                <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </FormField>
            {form.role === "Counsellor" && (
              <div className="sm:col-span-2 pt-1">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Mask Phone & Email in CRM Sheet
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Hidden in table list, visible when counsellor opens the lead
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(form.mask_contact)}
                    onChange={(e) => setForm(p => ({ ...p, mask_contact: e.target.checked ? 1 : 0 }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 cursor-pointer mt-2.5">
                  <div>
                    <div className="text-xs font-semibold text-emerald-900">
                      Performance Tracking (ON/OFF)
                    </div>
                    <div className="text-[11px] text-emerald-700">
                      Enables Performance Calculator menu and includes this counsellor in unit-wise target calculations
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(form.performance_tracking)}
                    onChange={(e) => setForm(p => ({ ...p, performance_tracking: e.target.checked ? 1 : 0 }))}
                    className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-600"
                  />
                </label>
              </div>
            )}
            {form.role === "UnitHead" && (
              <div className="sm:col-span-2 pt-1">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Allow Payout Calculator Access
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Enables the commission & payout calculator inside this Unit Head&apos;s CMS panel
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(form.can_access_payout)}
                    onChange={(e) => setForm(p => ({ ...p, can_access_payout: e.target.checked ? 1 : 0 }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 cursor-pointer mt-2.5">
                  <div>
                    <div className="text-xs font-semibold text-emerald-900">
                      Performance Tracking (ON/OFF)
                    </div>
                    <div className="text-[11px] text-emerald-700">
                      Includes this Unit Head in unit-wise target &amp; performance calculations
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(form.performance_tracking)}
                    onChange={(e) => setForm(p => ({ ...p, performance_tracking: e.target.checked ? 1 : 0 }))}
                    className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-600"
                  />
                </label>
              </div>
            )}
            {(form.role === "Counsellor" || form.role === "UnitHead") && (
              <div className="sm:col-span-2 pt-1">
                <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50/50 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-amber-900">
                      Receive Round Robin Leads
                    </div>
                    <div className="text-[11px] text-amber-700">
                      When OFF, this {form.role === "UnitHead" ? "Unit Head" : "Counsellor"} is skipped during automatic Round Robin lead distribution
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.round_robin_eligible === undefined ? true : Boolean(Number(form.round_robin_eligible))}
                    onChange={(e) => setForm(p => ({ ...p, round_robin_eligible: e.target.checked ? 1 : 0 }))}
                    className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-600"
                  />
                </label>
              </div>
            )}
          </div>
          <ModalActions onCancel={() => setModalOpen(false)} onSave={handleSave} saving={saving} saveLabel={editItem ? "Update User" : "Add User"} />
        </div>
      </AdminModal>

      <AdminModal
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete User & Reassign Leads"
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-red-50 border border-red-200/80 text-red-800">
            <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-red-900">
                Delete &ldquo;{deleteTarget?.name}&rdquo; ({deleteTarget?.role === "UnitHead" ? "Unit Head" : "Counsellor"})?
              </p>
              <p className="mt-0.5">
                Choose where all existing leads assigned to this user should go before deletion.
                You can also deactivate the user instead to keep their account history intact.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Reassign leads to:</p>

            {deleteTarget?.unit_id && (
              <>
                <label
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    reassignTo === "round_robin"
                      ? "border-[#8B1E1E] bg-rose-50/50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="reassignTo"
                    value="round_robin"
                    checked={reassignTo === "round_robin"}
                    onChange={() => setReassignTo("round_robin")}
                    className="mt-0.5 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 block">
                      Distribute in Round Robin ({deleteTargetUnit?.name || "Unit"})
                    </span>
                    <span className="text-slate-500">
                      {unitCounsellorsCount > 0
                        ? `Splits leads evenly among ${unitCounsellorsCount} active counsellor${unitCounsellorsCount === 1 ? "" : "s"} in this unit.`
                        : hasUnitHeadForDelete
                        ? `No active counsellors left — assigns leads to ${deleteUnitHeadLabel}.`
                        : "No active counsellors or other Unit Head left in this unit — leads will be left Unassigned."}
                    </span>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    reassignTo === "unit_head"
                      ? "border-[#8B1E1E] bg-rose-50/50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="reassignTo"
                    value="unit_head"
                    checked={reassignTo === "unit_head"}
                    onChange={() => setReassignTo("unit_head")}
                    className="mt-0.5 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 block">
                      {deleteTarget?.role === "UnitHead" ? "Available Unit Head" : "Unit Owner"} (
                      {hasUnitHeadForDelete ? deleteUnitHeadLabel : "No other active Unit Head"})
                    </span>
                    <span className="text-slate-500">
                      {hasUnitHeadForDelete
                        ? `Transfers all leads to ${deleteUnitHeadLabel} (${deleteTargetUnit?.name || "same unit"}).`
                        : "No other active Unit Head found for this unit — leads will be left Unassigned."}
                    </span>
                  </div>
                </label>
              </>
            )}

            <label
              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                reassignTo === "admin"
                  ? "border-[#8B1E1E] bg-rose-50/50"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="reassignTo"
                value="admin"
                checked={reassignTo === "admin"}
                onChange={() => setReassignTo("admin")}
                className="mt-0.5 text-[#8B1E1E] focus:ring-[#8B1E1E]"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-900 block">Super Admin</span>
                <span className="text-slate-500">
                  Transfers all leads directly to the Super Admin account.
                </span>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                reassignTo === "unassigned"
                  ? "border-[#8B1E1E] bg-rose-50/50"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="reassignTo"
                value="unassigned"
                checked={reassignTo === "unassigned"}
                onChange={() => setReassignTo("unassigned")}
                className="mt-0.5 text-[#8B1E1E] focus:ring-[#8B1E1E]"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-900 block">Leave Unassigned</span>
                <span className="text-slate-500">
                  Removes the owner so leads can be distributed later.
                </span>
              </div>
            </label>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="px-5 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors disabled:opacity-60"
            >
              {deleting ? "Deleting & Reassigning…" : "Delete User"}
            </button>
          </div>
        </div>
      </AdminModal>
    </SectionShell>
  );
}
