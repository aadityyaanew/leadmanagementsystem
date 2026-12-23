"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Tag, Layers, X, MessageSquareText, ArrowRight, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function UpdateLeadStageModal({
  open,
  onClose,
  lead,
  bulkCount = 0,
  statusOptions = [],
  currentRoleKey = "COUNSELLOR",
  onConfirm,
}) {
  const isBulk = bulkCount > 0;
  const [selectedStage, setSelectedStage] = useState("");
  const [selectedSubStage, setSelectedSubStage] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const noteRef = useRef(null);

  const leadId = lead?.id || null;
  const initialLeadStatus = lead?.status || "New Lead";
  const initialLeadSubStage = lead?.sub_stage || "";

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setSelectedStage(isBulk ? "" : initialLeadStatus);
      setSelectedSubStage(isBulk ? "" : initialLeadSubStage);
      setNote("");
      setError("");
    }, 0);
    return () => clearTimeout(t);
    // Only reset when modal opens or switches to a different lead — never on background polling
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isBulk, leadId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !saving) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving, onClose]);

  const availableStages = useMemo(() => {
    return statusOptions.filter(
      (s) => !(s.adminOnly && currentRoleKey !== "ADMIN" && lead?.status !== s.id)
    );
  }, [statusOptions, currentRoleKey, lead?.status]);

  const activeStageObj = useMemo(
    () =>
      availableStages.find(
        (s) => String(s.id).toLowerCase() === String(selectedStage).toLowerCase()
      ) || null,
    [availableStages, selectedStage]
  );

  const subStageOptions = useMemo(
    () => (Array.isArray(activeStageObj?.subStages) ? activeStageObj.subStages : []),
    [activeStageObj]
  );

  const handleStageChange = (nextStage) => {
    if (nextStage === selectedStage) return;
    setSelectedStage(nextStage);
    setSelectedSubStage("");
    setError("");
  };

  const handleSubStageSelect = (subName) => {
    setSelectedSubStage(subName);
    setError("");
    // Move focus smoothly to remark box after picking a sub-stage
    setTimeout(() => noteRef.current?.focus(), 40);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStage) {
      setError("Please select a Lead Stage.");
      return;
    }
    if (subStageOptions.length > 0 && !selectedSubStage) {
      setError("Sub-Stage is mandatory to update Lead Stage.");
      return;
    }
    if (currentRoleKey === "COUNSELLOR" && !note.trim()) {
      setError("Disposition remark is mandatory for Counsellors.");
      noteRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      if (isBulk) {
        await onConfirm?.(selectedStage, note.trim(), selectedSubStage);
      } else {
        await onConfirm?.(lead.id, selectedStage, note.trim(), selectedSubStage);
      }
      onClose?.();
    } catch (err) {
      setError(err?.message || "Failed to update lead stage.");
    } finally {
      setSaving(false);
    }
  };

  if (!open || (!isBulk && !lead) || typeof document === "undefined") return null;

  const isNoteRequired = currentRoleKey === "COUNSELLOR";

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={() => !saving && onClose?.()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-rose-50/40 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm shrink-0">
              <Tag className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                {isBulk ? `Update Lead Stage (${bulkCount} Leads)` : "Update Lead Stage"}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isBulk
                  ? `Apply stage & sub-stage to ${bulkCount} selected leads`
                  : `${lead.name} · ${lead.id}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Live Stage Change Preview */}
          {!isBulk && lead && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-medium">Current:</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-700">
                  {lead.status || "New Lead"}
                </span>
                {lead.sub_stage && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 font-medium text-slate-600 text-[11px]">
                    {lead.sub_stage}
                  </span>
                )}
              </div>
              {selectedStage &&
                (selectedStage !== (lead.status || "New Lead") ||
                  selectedSubStage !== (lead.sub_stage || "")) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <ArrowRight className="h-3.5 w-3.5 text-[#8B1E1E]" />
                    <span className="px-2 py-0.5 rounded-full bg-[#8B1E1E] text-white font-semibold">
                      {selectedStage}
                    </span>
                    {selectedSubStage && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 font-semibold text-[#8B1E1E] text-[11px]">
                        {selectedSubStage}
                      </span>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* Lead Stage — One-click pills */}
          <div>
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-2">
              <Tag className="h-3.5 w-3.5 text-[#8B1E1E]" />
              1. Select Lead Stage <span className="text-red-500">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {availableStages.map((s) => {
                const isActive =
                  String(selectedStage).toLowerCase() === String(s.id).toLowerCase();
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleStageChange(s.id)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#8B1E1E] text-white border-[#8B1E1E] shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:border-rose-300 hover:bg-rose-50/60"
                    }`}
                  >
                    {isActive && <Check className="h-3 w-3" />}
                    <span>{s.label}</span>
                    {s.adminOnly && (
                      <span className={`text-[10px] ${isActive ? "text-rose-100" : "text-slate-400"}`}>
                        (Admin)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sub-Stage — One-click pills */}
          <div>
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-2">
              <Layers className="h-3.5 w-3.5 text-[#8B1E1E]" />
              2. Select Sub-Stage{" "}
              {subStageOptions.length > 0 ? (
                <span className="text-red-500">* (Required)</span>
              ) : (
                <span className="text-slate-400 font-normal">(None configured)</span>
              )}
            </label>
            {subStageOptions.length === 0 ? (
              <p className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                {selectedStage
                  ? "No sub-stages configured for this stage."
                  : "Select a Lead Stage above to see sub-stages."}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {subStageOptions.map((sub) => {
                  const isActive = selectedSubStage === sub.name;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSubStageSelect(sub.name)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? "bg-rose-50 text-[#8B1E1E] border-[#8B1E1E] ring-1 ring-[#8B1E1E]/20"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-rose-300"
                      }`}
                    >
                      {isActive && <Check className="h-3 w-3 text-[#8B1E1E]" />}
                      <span>{sub.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remark */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-slate-400" />
                3. Disposition Remark{" "}
                {isNoteRequired ? (
                  <span className="text-red-500">* (Required)</span>
                ) : (
                  <span className="text-slate-400 font-normal">(Optional)</span>
                )}
              </label>
              <span className="text-[10px] text-slate-400">Ctrl+Enter to save</span>
            </div>
            <textarea
              ref={noteRef}
              rows={2}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (error) setError("");
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !saving) {
                  handleSubmit(e);
                }
              }}
              placeholder={`Add remark for "${selectedStage || "selected stage"}"...`}
              className="w-full p-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onClose}
              className="h-9 px-4 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || !selectedStage || (subStageOptions.length > 0 && !selectedSubStage)}
              className="h-9 px-4 text-xs bg-[#8B1E1E] hover:bg-[#6d1414] text-white inline-flex items-center gap-1.5"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save Stage</span>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
