"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { Wallet, X, Copy, Check, RotateCcw } from "lucide-react";

const QUICK_TDS = [0, 2, 5, 10];

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

export function PayoutCalculatorModal({ open, onClose }) {
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState("inputs"); // "inputs" | "summary" (mobile)

  const [courseFees, setCourseFees] = useState("100000");
  const [discountPct, setDiscountPct] = useState("0");
  const [commissionPct, setCommissionPct] = useState("15");

  const [subventionType, setSubventionType] = useState("percent"); // "flat" | "percent"
  const [subventionValue, setSubventionValue] = useState("0");

  const [gstMode, setGstMode] = useState("none"); // "none" | "exclusive" | "inclusive"
  const [gstRate, setGstRate] = useState("18");

  const [tdsRate, setTdsRate] = useState("5");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveTab("inputs");
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const result = useMemo(() => {
    const fees = Math.max(0, Number(courseFees) || 0);
    const discPct = Math.min(100, Math.max(0, Number(discountPct) || 0));
    const commPct = Math.max(0, Number(commissionPct) || 0);
    const subVal = Math.max(0, Number(subventionValue) || 0);
    const gRate = gstMode === "none" ? 0 : Math.max(0, Number(gstRate) || 0);
    const tRate = Math.max(0, Number(tdsRate) || 0);

    const discountAmount = fees * (discPct / 100);
    const afterDiscount = Math.max(0, fees - discountAmount);
    const subventionCost =
      subventionType === "percent" ? afterDiscount * (subVal / 100) : subVal;
    const eligibleAmount = Math.max(0, afterDiscount - subventionCost);
    const grossCommission = eligibleAmount * (commPct / 100);

    let taxableBase = grossCommission;
    let gstAmount = 0;
    let invoiceTotal = grossCommission;

    if (gstMode === "exclusive" && gRate > 0) {
      taxableBase = grossCommission;
      gstAmount = taxableBase * (gRate / 100);
      invoiceTotal = taxableBase + gstAmount;
    } else if (gstMode === "inclusive" && gRate > 0) {
      invoiceTotal = grossCommission;
      taxableBase = invoiceTotal / (1 + gRate / 100);
      gstAmount = invoiceTotal - taxableBase;
    }

    // TDS is deducted on the taxable base commission (ex-GST)
    const tdsAmount = taxableBase * (tRate / 100);
    const netPayout = Math.max(0, invoiceTotal - tdsAmount);

    return {
      fees,
      discPct,
      discountAmount,
      afterDiscount,
      commPct,
      subventionCost,
      eligibleAmount,
      grossCommission,
      gRate,
      taxableBase,
      gstAmount,
      invoiceTotal,
      tRate,
      tdsAmount,
      netPayout,
    };
  }, [courseFees, discountPct, commissionPct, subventionType, subventionValue, gstMode, gstRate, tdsRate]);

  const handleReset = () => {
    setCourseFees("100000");
    setDiscountPct("0");
    setCommissionPct("15");
    setSubventionType("percent");
    setSubventionValue("0");
    setGstMode("none");
    setGstRate("18");
    setTdsRate("5");
  };

  const handleCopy = async () => {
    const gstLabel =
      gstMode === "none"
        ? "No GST (0%)"
        : `${gstMode === "inclusive" ? "Inclusive" : "Exclusive"} ${result.gRate}%`;
    const lines = [
      `Admin Payout Summary (CompareDegree)`,
      `Course Fees: ${formatINR(result.fees)}`,
    ];
    if (result.discountAmount > 0) {
      lines.push(`Discount (${result.discPct}%): -${formatINR(result.discountAmount)}`);
      if (result.subventionCost > 0) {
        lines.push(`After Discount: ${formatINR(result.afterDiscount)}`);
      }
    }
    if (result.subventionCost > 0) {
      const subMeta = subventionType === "percent" ? `${subventionValue}%` : "Flat";
      lines.push(`Subvention Deduction (${subMeta}): -${formatINR(result.subventionCost)}`);
    }
    if (result.discountAmount > 0 || result.subventionCost > 0) {
      lines.push(`Eligible Amount: ${formatINR(result.eligibleAmount)}`);
    }
    lines.push(`Commission (${result.commPct}%): ${formatINR(result.grossCommission)}`);
    lines.push(`Taxable Base (ex-GST): ${formatINR(result.taxableBase)}`);
    lines.push(`GST (${gstLabel}): ${formatINR(result.gstAmount)}`);
    lines.push(`Invoice Total: ${formatINR(result.invoiceTotal)}`);
    if (result.tdsAmount > 0) {
      lines.push(`TDS Deduction (${result.tRate}% on taxable): -${formatINR(result.tdsAmount)}`);
    }
    lines.push(`Net Payout: ${formatINR(result.netPayout)}`);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Payout Calculator"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden max-h-[92dvh] sm:max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-[#8B1E1E] to-[#651111] text-white shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                  Payout Calculator
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-white/20 text-rose-50 text-[9px] font-bold uppercase tracking-wider shrink-0">
                  Authorized
                </span>
              </div>
              <p className="text-[11px] text-rose-100 truncate">
                Commission, subvention, GST (inclusive/exclusive) & TDS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-rose-100 hover:text-white hover:bg-white/15 transition-colors shrink-0"
            aria-label="Close Payout Calculator"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mobile Live Payout Strip + Tabs */}
        <div className="md:hidden px-4 pt-3 pb-2 bg-slate-50 border-b border-slate-200 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8B1E1E] block">
                Net Payout
              </span>
              <span className="text-[10px] text-rose-700/80">
                Invoice: {formatINR(result.invoiceTotal)}
              </span>
            </div>
            <span className="text-lg font-extrabold text-[#8B1E1E] tracking-tight">
              {formatINR(result.netPayout)}
            </span>
          </div>

          <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab("inputs")}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === "inputs"
                  ? "bg-white text-[#8B1E1E] shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Calculate
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("summary")}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === "summary"
                  ? "bg-white text-[#8B1E1E] shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Breakdown
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 md:p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
          {/* Left: Inputs */}
          <div className={`${activeTab === "inputs" ? "block" : "hidden"} md:block space-y-3.5`}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Course Fees (₹)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="100"
                  value={courseFees}
                  onChange={(e) => setCourseFees(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Discount (%)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.5"
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Commission (%)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.1"
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                />
              </div>
            </div>

            {/* Subvention Cost Deduction */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Subvention Cost
                </label>
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setSubventionType("flat")}
                    className={`px-2 py-0.5 ${
                      subventionType === "flat"
                        ? "bg-[#8B1E1E] text-white"
                        : "bg-slate-50 text-slate-600"
                    }`}
                  >
                    ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubventionType("percent")}
                    className={`px-2 py-0.5 ${
                      subventionType === "percent"
                        ? "bg-[#8B1E1E] text-white"
                        : "bg-slate-50 text-slate-600"
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>

              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={subventionValue}
                onChange={(e) => setSubventionValue(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
            </div>

            {/* GST Mode & Rate (Optional) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  GST (Optional)
                </label>
                <span className="text-[10px] text-slate-400">
                  {gstMode === "none" ? "Excluded from payout" : `${gstRate || 0}% ${gstMode}`}
                </span>
              </div>
              <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
                {[
                  { id: "none", label: "No GST" },
                  { id: "exclusive", label: "Exclusive (%)" },
                  { id: "inclusive", label: "Inclusive (%)" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGstMode(opt.id)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                      gstMode === opt.id
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {gstMode !== "none" && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="50"
                      step="0.5"
                      value={gstRate}
                      onChange={(e) => setGstRate(e.target.value)}
                      placeholder="18"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                    />
                    <span className="text-xs font-semibold text-slate-500 shrink-0">%</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[5, 12, 18, 28].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGstRate(String(g))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          Number(gstRate) === g
                            ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {g}%
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* TDS Deduction */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  TDS Deduction (% on Taxable)
                </label>
                <span className="text-[10px] text-slate-400">0 = No TDS</span>
              </div>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="50"
                step="0.5"
                value={tdsRate}
                onChange={(e) => setTdsRate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_TDS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTdsRate(String(t))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      Number(tdsRate) === t
                        ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {t}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Summary */}
          <div className={`${activeTab === "summary" ? "flex" : "hidden"} md:flex flex-col justify-between gap-4`}>
            <div className="space-y-3">
              {/* Desktop Hero Payout Card */}
              <div className="hidden md:block rounded-2xl bg-rose-50/80 border border-rose-200 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B1E1E]">
                  Net Payout Receivable
                </p>
                <p className="text-3xl font-extrabold text-[#8B1E1E] mt-1 tracking-tight">
                  {formatINR(result.netPayout)}
                </p>
                <p className="text-[11px] text-rose-700/80 mt-0.5">
                  Invoice Total: {formatINR(result.invoiceTotal)}
                  {result.tdsAmount > 0 ? ` · After ${result.tRate}% TDS` : ""}
                </p>
              </div>

              {/* Detailed Breakdown */}
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs overflow-hidden">
                {(result.discountAmount > 0 || result.subventionCost > 0) && (
                  <>
                    <div className="flex items-center justify-between px-4 py-2 bg-white">
                      <span className="text-slate-500 font-medium">Course Fees</span>
                      <span className="font-semibold text-slate-900">{formatINR(result.fees)}</span>
                    </div>
                    {result.discountAmount > 0 && (
                      <div className="flex items-center justify-between px-4 py-2 bg-emerald-50/50">
                        <span className="text-emerald-700 font-medium">
                          Discount ({result.discPct}%)
                        </span>
                        <span className="font-semibold text-emerald-700">−{formatINR(result.discountAmount)}</span>
                      </div>
                    )}
                    {result.discountAmount > 0 && result.subventionCost > 0 && (
                      <div className="flex items-center justify-between px-4 py-2 bg-white">
                        <span className="text-slate-500 font-medium">After Discount</span>
                        <span className="font-semibold text-slate-900">{formatINR(result.afterDiscount)}</span>
                      </div>
                    )}
                    {result.subventionCost > 0 && (
                      <div className="flex items-center justify-between px-4 py-2 bg-rose-50/40">
                        <span className="text-rose-700 font-medium">
                          Subvention{subventionType === "percent" ? ` (${subventionValue}%)` : " (Flat)"}
                        </span>
                        <span className="font-semibold text-rose-700">−{formatINR(result.subventionCost)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between px-4 py-2 bg-white">
                      <span className="text-slate-500 font-medium">Eligible Amount</span>
                      <span className="font-semibold text-slate-900">{formatINR(result.eligibleAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between px-4 py-2 bg-white">
                  <span className="text-slate-500 font-medium">Commission ({result.commPct}%)</span>
                  <span className="font-semibold text-slate-900">{formatINR(result.grossCommission)}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2 bg-white">
                  <span className="text-slate-500 font-medium">Taxable Base (ex-GST)</span>
                  <span className="font-semibold text-slate-900">{formatINR(result.taxableBase)}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2 bg-white">
                  <span className="text-slate-500 font-medium">
                    GST ({gstMode === "none" ? "0%" : `${gstMode === "inclusive" ? "Incl." : "+"} ${result.gRate}%`})
                  </span>
                  <span className="font-semibold text-slate-900">{formatINR(result.gstAmount)}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2 bg-slate-50/70">
                  <span className="text-slate-700 font-semibold">Invoice Total</span>
                  <span className="font-bold text-slate-900">{formatINR(result.invoiceTotal)}</span>
                </div>
                {result.tdsAmount > 0 && (
                  <div className="flex items-center justify-between px-4 py-2 bg-amber-50/50">
                    <span className="text-amber-800 font-medium">TDS Deduction ({result.tRate}%)</span>
                    <span className="font-semibold text-amber-900">−{formatINR(result.tdsAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between px-4 py-2.5 bg-rose-50/60">
                  <span className="text-[#8B1E1E] font-bold">Net Payout</span>
                  <span className="text-sm font-extrabold text-[#8B1E1E]">{formatINR(result.netPayout)}</span>
                </div>
              </div>
            </div>

            {/* Desktop Footer actions */}
            <div className="hidden md:flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] transition-colors shadow-sm"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied Summary!" : "Copy Payout Summary"}
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Mobile Footer Actions */}
        <div className="md:hidden px-4 py-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold shadow-sm"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied Summary!" : "Copy Payout Summary"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
