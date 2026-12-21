"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { ArrowRightLeft, Building2, UserCheck, X, Shield } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function TransferLeadModal({
  open,
  onClose,
  lead,
  bulkCount = 0,
  unitOptions = [],
  rawCounsellors = [],
  onConfirmTransfer,
}) {
  const isBulk = bulkCount > 0;
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [selectedCounsellorId, setSelectedCounsellorId] = useState("");
  const [counsellorSearch, setCounsellorSearch] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isBulk) {
      const timer = setTimeout(() => {
        setSelectedUnitId("");
        setSelectedCounsellorId("");
        setCounsellorSearch("");
      }, 0);
      return () => clearTimeout(timer);
    }
    if (!lead) return;
    const initialUnit =
      unitOptions.find((u) => Number(u.id) === Number(lead.unit_id)) ||
      unitOptions.find(
        (u) =>
          lead.center &&
          String(u.name || "").trim().toLowerCase() ===
            String(lead.center).trim().toLowerCase()
      ) ||
      null;
    const initUnitId = initialUnit ? String(initialUnit.id) : "";
    const initCounsellor = rawCounsellors.find(
      (c) =>
        (lead.counsellor_id && Number(c.id) === Number(lead.counsellor_id)) ||
        (lead.counsellor &&
          String(c.name || "").trim().toLowerCase() ===
            String(lead.counsellor).trim().toLowerCase() &&
          (!initUnitId || Number(c.unit_id) === Number(initUnitId)))
    );

    const timer = setTimeout(() => {
      setSelectedUnitId(initUnitId);
      setSelectedCounsellorId(initCounsellor ? String(initCounsellor.id) : "");
      setCounsellorSearch("");
    }, 0);
    return () => clearTimeout(timer);
  }, [open, isBulk, lead, unitOptions, rawCounsellors]);

  const selectedUnit = useMemo(
    () => unitOptions.find((u) => String(u.id) === String(selectedUnitId)) || null,
    [unitOptions, selectedUnitId]
  );

  const counsellorsInUnit = useMemo(() => {
    if (!selectedUnitId) return [];
    const uid = Number(selectedUnitId);
    const headId = selectedUnit?.head_user_id ? Number(selectedUnit.head_user_id) : null;
    return rawCounsellors.filter(
      (c) => Number(c.unit_id) === uid || (headId && Number(c.id) === headId)
    );
  }, [rawCounsellors, selectedUnitId, selectedUnit]);

  const filteredCounsellorsInUnit = useMemo(() => {
    const q = counsellorSearch.trim().toLowerCase();
    if (!q) return counsellorsInUnit;
    return counsellorsInUnit.filter((c) => {
      const hay = `${c.name || ""} ${c.email || ""} ${c.unit_name || ""} ${c.role || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [counsellorsInUnit, counsellorSearch]);

  const handleUnitChange = (nextUnitId) => {
    setSelectedUnitId(nextUnitId);
    setSelectedCounsellorId("");
    setCounsellorSearch("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!lead && !isBulk) || !selectedUnitId) return;
    setSaving(true);
    try {
      const counsellorObj =
        counsellorsInUnit.find((c) => String(c.id) === String(selectedCounsellorId)) || null;
      await onConfirmTransfer?.(lead?.id || null, {
        unit: selectedUnit,
        counsellor: counsellorObj,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  if (!open || (!lead && !isBulk) || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Transfer Lead"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#8B1E1E] to-[#651111] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ArrowRightLeft className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight truncate">
                {isBulk ? `Transfer ${bulkCount} Leads` : "Transfer Lead"}
              </h2>
              <p className="text-[11px] text-rose-100 truncate">
                {isBulk ? "Select target unit and counsellor" : `${lead.name} (${lead.id})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-rose-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            aria-label="Close Transfer Lead"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Current Owner Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {isBulk ? "Selected Leads" : "Currently Assigned To"}
            </div>
            <div className="font-semibold text-slate-800 mt-0.5">
              {isBulk
                ? `${bulkCount} lead${bulkCount === 1 ? "" : "s"} will be transferred`
                : `${lead.counsellor || "Unassigned"} · ${lead.center || "No Unit"}`}
            </div>
          </div>

          {/* Step 1: Unit */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Building2 className="h-3.5 w-3.5 text-[#8B1E1E]" />
              1. Select Unit <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedUnitId}
              onChange={(e) => handleUnitChange(e.target.value)}
              required
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            >
              <option value="">-- Choose Unit --</option>
              {unitOptions.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name}
                </option>
              ))}
            </select>
            {selectedUnit?.head_name && (
              <p className="text-[11px] text-purple-700 font-medium flex items-center gap-1 pt-0.5">
                <Shield className="h-3 w-3" />
                Unit Head: {selectedUnit.head_name}
              </p>
            )}
          </div>

          {/* Step 2: Counsellor */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <UserCheck className="h-3.5 w-3.5 text-[#8B1E1E]" />
              2. Select Counsellor in Unit
            </label>
            {selectedUnitId && counsellorsInUnit.length > 0 && (
              <input
                type="text"
                value={counsellorSearch}
                onChange={(e) => setCounsellorSearch(e.target.value)}
                placeholder="Search counsellor by name, email, or role..."
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
            )}
            <select
              value={selectedCounsellorId}
              onChange={(e) => setSelectedCounsellorId(e.target.value)}
              disabled={!selectedUnitId}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E] disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">
                {selectedUnitId ? "Unassigned (keep in unit)" : "Select a unit first"}
              </option>
              {filteredCounsellorsInUnit.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} — {c.unit_name || selectedUnit?.name || "No Unit"} ({c.role === "UnitHead" ? "Unit Head" : c.role})
                </option>
              ))}
            </select>
            {selectedUnitId && counsellorsInUnit.length === 0 && (
              <p className="text-[11px] text-amber-700">
                No active counsellors mapped to this unit yet.
              </p>
            )}
            {selectedUnitId && counsellorsInUnit.length > 0 && filteredCounsellorsInUnit.length === 0 && (
              <p className="text-[11px] text-slate-500">
                No counsellor matches &quot;{counsellorSearch}&quot;.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!selectedUnitId || saving}
            className="text-xs font-semibold gap-1.5"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            {saving ? "Transferring..." : "Transfer Lead"}
          </Button>
        </div>
      </form>
    </div>,
    document.body
  );
}
