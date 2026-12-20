"use client";

import { useState } from "react";
import { Tag } from "lucide-react";
import { useCrud } from "@/features/admin/hooks/useCrud";
import {
  SectionShell,
  EmptyState,
  AdminTable,
  RowActions,
  AdminModal,
  ModalActions,
  FormField,
  AdminInput,
  AdminSelect,
  ConfirmDeleteModal,
  StatusBadge,
} from "@/features/admin/components/ui";
import { useToast } from "@/components/ui/Toast";
import { STATUS_COLOR_PRESETS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const EMPTY_FORM = {
  name: "",
  description: "",
  color_key: "blue",
  admin_only: 0,
  sort_order: 0,
};

export default function AdminStatusesPage() {
  const { addToast } = useToast();
  const [search, setSearch] = useState("");

  const {
    items: statuses,
    loading,
    modalOpen,
    setModalOpen,
    editItem,
    deleteTarget,
    setDeleteTarget,
    saving,
    form,
    setForm,
    openAdd,
    openEdit,
    save,
    remove,
    refresh,
    toggleActive,
  } = useCrud({
    endpoint: "/api/admin/statuses",
    emptyForm: EMPTY_FORM,
    itemKey: "statuses",
  });

  const handleSave = async () => {
    const result = await save((f) => {
      if (!f.name || !f.name.trim()) return "Status name is required";
    });
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else if (result?.success) {
      addToast({
        title: "Success",
        description: editItem
          ? "Lead status updated successfully"
          : "Lead status added successfully",
        type: "success",
      });
    }
  };

  const handleDelete = async () => {
    const result = await remove();
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({ title: "Deleted", description: "Lead status removed", type: "success" });
    }
  };

  const handleToggle = async (st) => {
    const result = await toggleActive(st);
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({
        title: "Updated",
        description: `Status ${st.is_active ? "deactivated" : "activated"}`,
        type: "success",
      });
    }
  };

  const filtered = statuses.filter((st) => {
    const q = search.toLowerCase();
    return (
      (st.name || "").toLowerCase().includes(q) ||
      (st.description || "").toLowerCase().includes(q)
    );
  });

  return (
    <SectionShell
      title="Lead Statuses"
      description="Add, edit, reorder, or disable lead statuses shown across the CRM"
      search={search}
      onSearch={setSearch}
      onRefresh={refresh}
      onAdd={openAdd}
      addLabel="Add Status"
      loading={loading}
    >
      {filtered.length === 0 ? (
        <EmptyState
          icon={Tag}
          message="No lead statuses found"
          hint="Add your first custom status using the button above"
        />
      ) : (
        <AdminTable headers={["Preview", "Description", "Access", "Order", "State", "Actions"]}>
          {filtered.map((st) => {
            const preset = STATUS_COLOR_PRESETS[st.color_key] || STATUS_COLOR_PRESETS.blue;
            return (
              <tr key={st.id} className="hover:bg-slate-50/60 transition-colors">
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border",
                      preset.bg,
                      preset.color,
                      preset.border
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", preset.dot)} />
                    {st.name}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {st.description || <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-3 text-xs">
                  {st.admin_only ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#FDF2F2] text-[#8B1E1E] border border-rose-200">
                      Admin Only
                    </span>
                  ) : (
                    <span className="text-slate-500">All Roles</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-600">
                  {st.sort_order ?? 0}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge active={st.is_active} />
                </td>
                <td className="px-4 py-3">
                  <RowActions
                    onToggle={() => handleToggle(st)}
                    isActive={st.is_active}
                    onEdit={() => openEdit(st)}
                    onDelete={() => setDeleteTarget(st)}
                  />
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}

      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editItem ? "Edit Lead Status" : "Add Lead Status"}
        size="md"
      >
        <div className="space-y-4">
          <FormField label="Status Name" required>
            <AdminInput
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Call Back Later"
            />
          </FormField>

          <FormField label="Description">
            <AdminInput
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Short description shown to counsellors"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Badge Color">
              <AdminSelect
                value={form.color_key}
                onChange={(e) => setForm((p) => ({ ...p, color_key: e.target.value }))}
              >
                {Object.entries(STATUS_COLOR_PRESETS).map(([key, preset]) => (
                  <option key={key} value={key}>
                    {preset.label}
                  </option>
                ))}
              </AdminSelect>
            </FormField>

            <FormField label="Sort Order">
              <AdminInput
                type="number"
                value={form.sort_order ?? 0}
                onChange={(e) =>
                  setForm((p) => ({ ...p, sort_order: Number(e.target.value) || 0 }))
                }
              />
            </FormField>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-slate-800">Admin Only</div>
              <div className="text-[11px] text-slate-500">
                Only Superadmin can assign this status to a lead
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(form.admin_only)}
              onChange={(e) =>
                setForm((p) => ({ ...p, admin_only: e.target.checked ? 1 : 0 }))
              }
              className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
            />
          </label>

          <ModalActions
            onCancel={() => setModalOpen(false)}
            onSave={handleSave}
            saving={saving}
            saveLabel={editItem ? "Update Status" : "Add Status"}
          />
        </div>
      </AdminModal>

      <ConfirmDeleteModal
        open={!!deleteTarget}
        name={deleteTarget?.name}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </SectionShell>
  );
}
