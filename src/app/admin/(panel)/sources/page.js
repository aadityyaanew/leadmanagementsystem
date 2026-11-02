"use client";

import { useState } from "react";
import { Share2, Globe, Tag } from "lucide-react";
import { useCrud } from "@/features/admin/hooks/useCrud";
import {
  SectionShell, EmptyState,
  AdminModal, ModalActions, FormField, AdminInput,
  ConfirmDeleteModal, StatusBadge,
} from "@/features/admin/components/ui";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const EMPTY_FORM = { name: "" };

export default function AdminSourcesPage() {
  const { addToast } = useToast();
  const [search, setSearch] = useState("");

  const {
    items: sources, loading, modalOpen, setModalOpen, editItem,
    deleteTarget, setDeleteTarget, saving,
    form, setForm, openAdd, openEdit, save, remove, refresh, toggleActive,
  } = useCrud({ endpoint: "/api/admin/sources", emptyForm: EMPTY_FORM, itemKey: "sources" });

  const handleSave = async () => {
    const result = await save((f) => {
      if (!f.name || !f.name.trim()) return "Source name is required";
    });
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else if (result?.success) {
      addToast({
        title: "Success",
        description: editItem ? "Source updated successfully" : "Source added successfully",
        type: "success",
      });
    }
  };

  const handleDelete = async () => {
    const result = await remove();
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({ title: "Deleted", description: "Source removed", type: "success" });
    }
  };

  const handleToggle = async (s) => {
    const result = await toggleActive(s);
    if (result?.error) {
      addToast({ title: "Error", description: result.error, type: "error" });
    } else {
      addToast({
        title: "Updated",
        description: `Source ${s.is_active ? "deactivated" : "activated"}`,
        type: "success",
      });
    }
  };

  const filtered = sources.filter((s) => {
    const q = search.toLowerCase();
    return s.name.toLowerCase().includes(q);
  });

  return (
    <SectionShell
      title="Lead Sources"
      description="Decide, configure and edit lead acquisition channels"
      search={search}
      onSearch={setSearch}
      onRefresh={refresh}
      onAdd={openAdd}
      addLabel="Add Source"
      loading={loading}
    >
      {filtered.length === 0 ? (
        <EmptyState
          icon={Share2}
          message="No lead sources found"
          hint="Add your first lead acquisition source using the button above"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <div
              key={s.id}
              className={cn(
                "rounded-2xl border p-5 transition-all hover:shadow-md",
                s.is_active ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50 opacity-70"
              )}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center flex-shrink-0">
                    <Tag className="h-5 w-5 text-[#8B1E1E]" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm leading-tight">{s.name}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Channel ID: #{s.id}
                    </p>
                  </div>
                </div>
                <StatusBadge active={s.is_active} />
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => handleToggle(s)}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  {s.is_active ? "Deactivate" : "Activate"}
                </button>
                <button
                  onClick={() => openEdit(s)}
                  title="Edit Source Name"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button
                  onClick={() => setDeleteTarget(s)}
                  title="Delete Source"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editItem ? "Edit Lead Source" : "Add Lead Source"}
        size="sm"
      >
        <div className="space-y-4">
          <FormField label="Source Channel Name" required>
            <AdminInput
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Google Search Ad, Walk-in, Facebook Campaign"
            />
          </FormField>
          <ModalActions
            onCancel={() => setModalOpen(false)}
            onSave={handleSave}
            saving={saving}
            saveLabel={editItem ? "Update" : "Add Source"}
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

