"use client";

import { useState } from "react";
import { Tag, Plus, X } from "lucide-react";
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
  const [subInputs, setSubInputs] = useState({});
  const [subBusyId, setSubBusyId] = useState(null);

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
      if (!f.name || !f.name.trim()) return "Lead stage name is required";
    });
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else if (result?.success) {
      addToast({
        title: "Success",
        description: editItem
          ? "Lead stage updated successfully"
          : "Lead stage added successfully",
        type: "success",
      });
    }
  };

  const handleDelete = async () => {
    const result = await remove();
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({ title: "Deleted", description: "Lead stage removed", type: "success" });
    }
  };

  const handleToggle = async (st) => {
    const result = await toggleActive(st);
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({
        title: "Updated",
        description: `Lead stage ${st.is_active ? "deactivated" : "activated"}`,
        type: "success",
      });
    }
  };

  const handleAddSubStage = async (stageId) => {
    const name = String(subInputs[stageId] || "").trim();
    if (!name) return;
    setSubBusyId(`add-${stageId}`);
    try {
      const res = await fetch("/api/admin/statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addSubStage", stage_id: stageId, name }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to add sub-stage");
      setSubInputs((p) => ({ ...p, [stageId]: "" }));
      await refresh();
      addToast({ title: "Sub-Stage Added", description: `Added "${name}".`, type: "success" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSubBusyId(null);
    }
  };

  const handleDeleteSubStage = async (subId, subName) => {
    setSubBusyId(`del-${subId}`);
    try {
      const res = await fetch("/api/admin/statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteSubStage", id: subId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete sub-stage");
      await refresh();
      addToast({ title: "Removed", description: `Deleted sub-stage "${subName}".`, type: "success" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSubBusyId(null);
    }
  };

  const filtered = statuses.filter((st) => {
    const q = search.toLowerCase();
    const subMatch = Array.isArray(st.sub_stages)
      ? st.sub_stages.some((sub) => (sub.name || "").toLowerCase().includes(q))
      : false;
    return (
      (st.name || "").toLowerCase().includes(q) ||
      (st.description || "").toLowerCase().includes(q) ||
      subMatch
    );
  });

  return (
    <SectionShell
      title="Lead Stages & Sub-Stages"
      description="Admin-only configuration for Lead Stages and mandatory Sub-Stages used during lead disposition"
      search={search}
      onSearch={setSearch}
      onRefresh={refresh}
      onAdd={openAdd}
      addLabel="Add Lead Stage"
      loading={loading}
    >
      {filtered.length === 0 ? (
        <EmptyState
          icon={Tag}
          message="No lead stages found"
          hint="Add your first lead stage using the button above"
        />
      ) : (
        <AdminTable headers={["Stage", "Sub-Stages (Mandatory on Disposition)", "Access", "Order", "Status", "Actions"]}>
          {filtered.map((st) => {
            const preset = STATUS_COLOR_PRESETS[st.color_key] || STATUS_COLOR_PRESETS.blue;
            const subs = Array.isArray(st.sub_stages) ? st.sub_stages : [];
            return (
              <tr key={st.id} className="hover:bg-slate-50/70 transition-colors align-top">
                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={cn(
                      "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border",
                      preset.badgeClass
                    )}
                  >
                    {st.name}
                  </span>
                  {st.description && (
                    <div className="text-[11px] text-slate-400 mt-1 max-w-[180px] truncate">
                      {st.description}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 min-w-[260px]">
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {subs.length === 0 ? (
                      <span className="text-[11px] text-slate-400 italic">No sub-stages yet</span>
                    ) : (
                      subs.map((sub) => (
                        <span
                          key={sub.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
                        >
                          {sub.name}
                          <button
                            type="button"
                            disabled={subBusyId === `del-${sub.id}`}
                            onClick={() => handleDeleteSubStage(sub.id, sub.name)}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Delete sub-stage"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={subInputs[st.id] || ""}
                      onChange={(e) => setSubInputs((p) => ({ ...p, [st.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSubStage(st.id);
                        }
                      }}
                      placeholder="Add sub-stage..."
                      className="h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11px] w-40"
                    />
                    <button
                      type="button"
                      disabled={subBusyId === `add-${st.id}` || !(subInputs[st.id] || "").trim()}
                      onClick={() => handleAddSubStage(st.id)}
                      className="inline-flex items-center gap-0.5 h-7 px-2 rounded-lg bg-[#8B1E1E] text-white text-[11px] font-semibold hover:bg-[#6d1414] disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {Number(st.admin_only) === 1 ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#FDF2F2] text-[#8B1E1E] border border-rose-200">
                      Admin Only
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600">
                      All Roles
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600 font-mono text-xs">{st.sort_order ?? 0}</td>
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

      {/* Add / Edit Stage Modal */}
      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editItem ? "Edit Lead Stage" : "Add Lead Stage"}
        size="md"
      >
        <div className="space-y-4">
          <FormField label="Lead Stage Name" required>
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
                Only Superadmin can assign this lead stage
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
            saveLabel={editItem ? "Update Lead Stage" : "Add Lead Stage"}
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
