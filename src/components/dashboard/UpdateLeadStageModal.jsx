"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Tag, Layers, X, MessageSquareText } from "lucide-react";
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
    setSelectedStage(nextStage);
    setSelectedSubStage("");
    setError("");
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
      setError("Note / Remark is mandatory for Counsellors.");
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

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-rose-50/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isBulk ? `Update Lead Stage (${bulkCount} Leads)` : "Update Lead Stage"}
              </h2>
              <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                {isBulk
                  ? `Apply stage & mandatory sub-stage to ${bulkCount} selected leads`
                  : `${lead.name} · ${lead.id}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Current Stage Summary (single lead only) */}
          {!isBulk && lead && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">Current:</span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-800">
                  {lead.status || "New Lead"}
                </span>
                {lead.sub_stage && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 font-semibold text-[#8B1E1E] text-[11px]">
                    {lead.sub_stage}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Lead Stage */}
          <div>
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <Tag className="h-3.5 w-3.5 text-[#8B1E1E]" />
              Lead Stage <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedStage}
              onChange={(e) => handleStageChange(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            >
              {isBulk && <option value="">-- Select Lead Stage --</option>}
              {availableStages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}{s.adminOnly ? " (Admin)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Mandatory Sub-Stage */}
          <div>
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <Layers className="h-3.5 w-3.5 text-[#8B1E1E]" />
              Sub-Stage{" "}
              {subStageOptions.length > 0 ? (
                <span className="text-red-500">* (Required)</span>
              ) : (
                <span className="text-slate-400 font-normal">(No sub-stages configured)</span>
              )}
            </label>
            <select
              value={selectedSubStage}
              disabled={subStageOptions.length === 0}
              onChange={(e) => {
                setSelectedSubStage(e.target.value);
                if (error) setError("");
              }}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            >
              <option value="">
                {subStageOptions.length > 0 ? "-- Select Sub-Stage --" : "No sub-stages for this stage"}
              </option>
              {subStageOptions.map((sub) => (
                <option key={sub.id} value={sub.name}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          {/* Remark */}
          <div>
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <MessageSquareText className="h-3.5 w-3.5 text-slate-400" />
              Disposition Remark{" "}
              {currentRoleKey === "COUNSELLOR" ? (
                <span className="text-red-500">* (Required)</span>
              ) : (
                <span className="text-slate-400 font-normal">(Optional)</span>
              )}
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (error) setError("");
              }}
              placeholder={`Add remark for stage "${selectedStage}"...`}
              className="w-full p-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-9 px-4 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="h-9 px-4 text-xs bg-[#8B1E1E] hover:bg-[#6d1414] text-white"
            >
              {saving ? "Saving..." : "Save Stage"}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
