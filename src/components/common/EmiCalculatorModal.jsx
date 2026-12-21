"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { Calculator, X, Copy, Check, RotateCcw } from "lucide-react";

const QUICK_MONTHS = [3, 6, 9, 12, 18, 24, 36];

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

export function useEmiCalculator() {
  const [fees, setFees] = useState("100000");
  const [discountPct, setDiscountPct] = useState("0");
  const [months, setMonths] = useState("12");
  const [interestRate, setInterestRate] = useState("0");
  const [interestType, setInterestType] = useState("flat"); // "flat" | "reducing"
  const [processingFeeType, setProcessingFeeType] = useState("flat"); // "flat" | "percent"
  const [processingFeeValue, setProcessingFeeValue] = useState("0");
  const [processingFeeMode, setProcessingFeeMode] = useState("upfront"); // "upfront" | "monthly"
  const [copied, setCopied] = useState(false);

  const result = useMemo(() => {
    const rawFees = Math.max(0, Number(fees) || 0);
    const discPct = Math.min(100, Math.max(0, Number(discountPct) || 0));
    const discountAmount = rawFees * (discPct / 100);
    const P = Math.max(0, rawFees - discountAmount);
    const n = Math.max(1, Math.floor(Number(months) || 1));
    const rate = Math.max(0, Number(interestRate) || 0);
    const procInput = Math.max(0, Number(processingFeeValue) || 0);

    let monthlyEmi = 0;
    let totalInterest = 0;

    if (P > 0) {
      if (rate <= 0) {
        monthlyEmi = P / n;
        totalInterest = 0;
      } else if (interestType === "reducing") {
        const r = rate / 12 / 100;
        const factor = Math.pow(1 + r, n);
        monthlyEmi = (P * r * factor) / (factor - 1);
        totalInterest = monthlyEmi * n - P;
      } else {
        totalInterest = P * (rate / 100) * (n / 12);
        monthlyEmi = (P + totalInterest) / n;
      }
    }

    const processingFee =
      P > 0
        ? processingFeeType === "percent"
          ? P * (procInput / 100)
          : procInput
        : 0;

    const processingFeePerMonth =
      processingFeeMode === "monthly" && processingFee > 0 ? processingFee / n : 0;
    const baseMonthlyEmi = monthlyEmi;
    const finalMonthlyEmi = baseMonthlyEmi + processingFeePerMonth;
    const grandTotal = P + totalInterest + processingFee;
    const firstPayment =
      processingFeeMode === "upfront" ? finalMonthlyEmi + processingFee : finalMonthlyEmi;

    return {
      originalFees: rawFees,
      discountPct: discPct,
      discountAmount,
      principal: P,
      months: n,
      rate,
      baseMonthlyEmi,
      monthlyEmi: finalMonthlyEmi,
      processingFeePerMonth,
      totalInterest,
      processingFee,
      grandTotal,
      firstPayment,
    };
  }, [fees, discountPct, months, interestRate, interestType, processingFeeType, processingFeeValue, processingFeeMode]);

  const handleReset = () => {
    setFees("100000");
    setDiscountPct("0");
    setMonths("12");
    setInterestRate("0");
    setInterestType("flat");
    setProcessingFeeType("flat");
    setProcessingFeeValue("0");
    setProcessingFeeMode("upfront");
  };

  const handleCopyQuote = async () => {
    const lines = [
      `EMI Breakdown (CompareDegree)`,
      `Course Fees: ${formatINR(result.originalFees)}`,
    ];
    if (result.discountAmount > 0) {
      lines.push(`Discount (${result.discountPct}%): -${formatINR(result.discountAmount)}`);
      lines.push(`Net Fees (After Discount): ${formatINR(result.principal)}`);
    }
    lines.push(
      `Tenure: ${result.months} months`,
      result.rate > 0
        ? `Interest (${result.rate}% p.a. ${interestType === "reducing" ? "Reducing" : "Flat"}): ${formatINR(result.totalInterest)}`
        : `Interest: No-Cost EMI (₹0)`,
      `Monthly EMI: ${formatINR(result.monthlyEmi)} / month`
    );
    if (result.processingFee > 0) {
      if (processingFeeMode === "monthly") {
        lines.push(
          `Processing Fee (included in EMI): ${formatINR(result.processingFee)} (${formatINR(result.processingFeePerMonth)}/mo)`
        );
      } else {
        lines.push(`Processing Fee (upfront one-time): ${formatINR(result.processingFee)}`);
        lines.push(`First Payment (EMI + Fee): ${formatINR(result.firstPayment)}`);
      }
    }
    lines.push(`Total Payable: ${formatINR(result.grandTotal)}`);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return {
    fees,
    setFees,
    discountPct,
    setDiscountPct,
    months,
    setMonths,
    interestRate,
    setInterestRate,
    interestType,
    setInterestType,
    processingFeeType,
    setProcessingFeeType,
    processingFeeValue,
    setProcessingFeeValue,
    processingFeeMode,
    setProcessingFeeMode,
    copied,
    result,
    handleReset,
    handleCopyQuote,
  };
}

export function EmiCalculatorPanel({ className = "" }) {
  const {
    fees,
    setFees,
    discountPct,
    setDiscountPct,
    months,
    setMonths,
    interestRate,
    setInterestRate,
    interestType,
    setInterestType,
    processingFeeType,
    setProcessingFeeType,
    processingFeeValue,
    setProcessingFeeValue,
    processingFeeMode,
    setProcessingFeeMode,
    copied,
    result,
    handleReset,
    handleCopyQuote,
  } = useEmiCalculator();

  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 gap-5 ${className}`}>
      {/* Inputs Column */}
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 block">
              Total Course Fees (₹)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="100"
              value={fees}
              onChange={(e) => setFees(e.target.value)}
              placeholder="e.g. 120000"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-700 block">
            Total EMI Months
          </label>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="120"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            placeholder="e.g. 12"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {QUICK_MONTHS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMonths(String(m))}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  Number(months) === m
                    ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Interest Rate (% p.a.)
            </label>
            <span className="text-[10px] text-slate-400 font-medium">
              0 = No-Cost EMI
            </span>
          </div>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            max="60"
            step="0.1"
            value={interestRate}
            onChange={(e) => setInterestRate(e.target.value)}
            placeholder="0"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
          {Number(interestRate) > 0 && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70 mt-1">
              <button
                type="button"
                onClick={() => setInterestType("flat")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  interestType === "flat"
                    ? "bg-white text-[#8B1E1E] shadow-xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Flat Rate
              </button>
              <button
                type="button"
                onClick={() => setInterestType("reducing")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  interestType === "reducing"
                    ? "bg-white text-[#8B1E1E] shadow-xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Reducing Balance
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Processing Fee (Optional)
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setProcessingFeeType("flat")}
                className={`px-2 py-0.5 cursor-pointer ${
                  processingFeeType === "flat"
                    ? "bg-[#8B1E1E] text-white"
                    : "bg-slate-50 text-slate-600"
                }`}
              >
                ₹
              </button>
              <button
                type="button"
                onClick={() => setProcessingFeeType("percent")}
                className={`px-2 py-0.5 cursor-pointer ${
                  processingFeeType === "percent"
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
            value={processingFeeValue}
            onChange={(e) => setProcessingFeeValue(e.target.value)}
            placeholder="0"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
          {Number(processingFeeValue) > 0 && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70 mt-1">
              <button
                type="button"
                onClick={() => setProcessingFeeMode("upfront")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  processingFeeMode === "upfront"
                    ? "bg-white text-[#8B1E1E] shadow-xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Upfront (One-time)
              </button>
              <button
                type="button"
                onClick={() => setProcessingFeeMode("monthly")}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  processingFeeMode === "monthly"
                    ? "bg-white text-[#8B1E1E] shadow-xs"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Add in Monthly EMI
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Column */}
      <div className="flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="rounded-2xl bg-rose-50/80 border border-rose-200 p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B1E1E]">
              Monthly EMI ({result.months} {result.months === 1 ? "month" : "months"})
            </p>
            <p className="text-3xl font-extrabold text-[#8B1E1E] mt-1 tracking-tight">
              {formatINR(result.monthlyEmi)}
            </p>
            <p className="text-[11px] text-rose-700/80 mt-0.5">
              {result.rate > 0
                ? `${result.rate}% p.a. (${interestType === "reducing" ? "Reducing Balance" : "Flat Rate"})`
                : "No-Cost EMI (0% Interest)"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs overflow-hidden">
            {result.discountAmount > 0 && (
              <>
                <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                  <span className="text-slate-500 font-medium">Course Fees</span>
                  <span className="font-semibold text-slate-900">{formatINR(result.originalFees)}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-50/50">
                  <span className="text-emerald-700 font-medium">Discount ({result.discountPct}%)</span>
                  <span className="font-semibold text-emerald-700">−{formatINR(result.discountAmount)}</span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between px-4 py-2.5 bg-white">
              <span className="text-slate-500 font-medium">
                {result.discountAmount > 0 ? "After Discount (Principal)" : "Course Fees (Principal)"}
              </span>
              <span className="font-semibold text-slate-900">{formatINR(result.principal)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 bg-white">
              <span className="text-slate-500 font-medium">Total Interest</span>
              <span className="font-semibold text-slate-900">{formatINR(result.totalInterest)}</span>
            </div>
            {result.processingFee > 0 && (
              <>
                <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/50">
                  <span className="text-amber-800 font-medium">
                    Processing Fee {processingFeeType === "percent" ? `(${processingFeeValue}%)` : ""} · {processingFeeMode === "monthly" ? "In EMI" : "Upfront"}
                  </span>
                  <span className="font-semibold text-amber-900">{formatINR(result.processingFee)}</span>
                </div>
                {processingFeeMode === "monthly" ? (
                  <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/30">
                    <span className="text-slate-600 font-medium">Base EMI + Fee / month</span>
                    <span className="font-bold text-slate-900">
                      {formatINR(result.baseMonthlyEmi)} + {formatINR(result.processingFeePerMonth)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/30">
                    <span className="text-slate-600 font-medium">First Payment (EMI + Fee)</span>
                    <span className="font-bold text-slate-900">{formatINR(result.firstPayment)}</span>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
              <span className="text-slate-800 font-bold">Total Payable</span>
              <span className="text-sm font-extrabold text-slate-900">{formatINR(result.grandTotal)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleCopyQuote}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] transition-colors shadow-sm cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied Quote!" : "Copy EMI Quote"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmiCalculatorModal({ open, onClose }) {
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState("inputs"); // "inputs" | "summary" (mobile only)
  const [fees, setFees] = useState("100000");
  const [discountPct, setDiscountPct] = useState("0");
  const [months, setMonths] = useState("12");
  const [interestRate, setInterestRate] = useState("0");
  const [interestType, setInterestType] = useState("flat"); // "flat" | "reducing"
  const [processingFeeType, setProcessingFeeType] = useState("flat"); // "flat" | "percent"
  const [processingFeeValue, setProcessingFeeValue] = useState("0");
  const [processingFeeMode, setProcessingFeeMode] = useState("upfront"); // "upfront" | "monthly"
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
    const rawFees = Math.max(0, Number(fees) || 0);
    const discPct = Math.min(100, Math.max(0, Number(discountPct) || 0));
    const discountAmount = rawFees * (discPct / 100);
    const P = Math.max(0, rawFees - discountAmount);
    const n = Math.max(1, Math.floor(Number(months) || 1));
    const rate = Math.max(0, Number(interestRate) || 0);
    const procInput = Math.max(0, Number(processingFeeValue) || 0);

    let monthlyEmi = 0;
    let totalInterest = 0;

    if (P > 0) {
      if (rate <= 0) {
        monthlyEmi = P / n;
        totalInterest = 0;
      } else if (interestType === "reducing") {
        const r = rate / 12 / 100;
        const factor = Math.pow(1 + r, n);
        monthlyEmi = (P * r * factor) / (factor - 1);
        totalInterest = monthlyEmi * n - P;
      } else {
        totalInterest = P * (rate / 100) * (n / 12);
        monthlyEmi = (P + totalInterest) / n;
      }
    }

    const processingFee =
      P > 0
        ? processingFeeType === "percent"
          ? P * (procInput / 100)
          : procInput
        : 0;

    const processingFeePerMonth =
      processingFeeMode === "monthly" && processingFee > 0 ? processingFee / n : 0;
    const baseMonthlyEmi = monthlyEmi;
    const finalMonthlyEmi = baseMonthlyEmi + processingFeePerMonth;
    const grandTotal = P + totalInterest + processingFee;
    const firstPayment =
      processingFeeMode === "upfront" ? finalMonthlyEmi + processingFee : finalMonthlyEmi;

    return {
      originalFees: rawFees,
      discountPct: discPct,
      discountAmount,
      principal: P,
      months: n,
      rate,
      baseMonthlyEmi,
      monthlyEmi: finalMonthlyEmi,
      processingFeePerMonth,
      totalInterest,
      processingFee,
      grandTotal,
      firstPayment,
    };
  }, [fees, discountPct, months, interestRate, interestType, processingFeeType, processingFeeValue, processingFeeMode]);

  const handleReset = () => {
    setFees("100000");
    setDiscountPct("0");
    setMonths("12");
    setInterestRate("0");
    setInterestType("flat");
    setProcessingFeeType("flat");
    setProcessingFeeValue("0");
    setProcessingFeeMode("upfront");
  };

  const handleCopyQuote = async () => {
    const lines = [
      `EMI Breakdown (CompareDegree)`,
      `Course Fees: ${formatINR(result.originalFees)}`,
    ];
    if (result.discountAmount > 0) {
      lines.push(`Discount (${result.discountPct}%): -${formatINR(result.discountAmount)}`);
      lines.push(`Net Fees (After Discount): ${formatINR(result.principal)}`);
    }
    lines.push(
      `Tenure: ${result.months} months`,
      result.rate > 0
        ? `Interest (${result.rate}% p.a. ${interestType === "reducing" ? "Reducing" : "Flat"}): ${formatINR(result.totalInterest)}`
        : `Interest: No-Cost EMI (₹0)`,
      `Monthly EMI: ${formatINR(result.monthlyEmi)} / month`
    );
    if (result.processingFee > 0) {
      if (processingFeeMode === "monthly") {
        lines.push(
          `Processing Fee (included in EMI): ${formatINR(result.processingFee)} (${formatINR(result.processingFeePerMonth)}/mo)`
        );
      } else {
        lines.push(`Processing Fee (upfront one-time): ${formatINR(result.processingFee)}`);
        lines.push(`First Payment (EMI + Fee): ${formatINR(result.firstPayment)}`);
      }
    }
    lines.push(`Total Payable: ${formatINR(result.grandTotal)}`);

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
      aria-label="EMI Calculator"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={onClose}
      />

      {/* Modal Container */}
      <div className="relative z-10 w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden max-h-[92dvh] sm:max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-[#8B1E1E] to-[#651111] text-white shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Calculator className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                EMI Calculator
              </h2>
              <p className="text-[11px] text-rose-100 truncate">
                Fees ÷ months with optional interest & processing fee
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-rose-100 hover:text-white hover:bg-white/15 transition-colors shrink-0"
            aria-label="Close EMI Calculator"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mobile Live EMI Strip + Tab Switcher */}
        <div className="md:hidden px-4 pt-3 pb-2 bg-slate-50 border-b border-slate-200 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8B1E1E] block">
                Monthly EMI ({result.months}m)
              </span>
              <span className="text-[10px] text-rose-700/80">
                Total: {formatINR(result.grandTotal)}
              </span>
            </div>
            <span className="text-lg font-extrabold text-[#8B1E1E] tracking-tight">
              {formatINR(result.monthlyEmi)}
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
          {/* Inputs Column */}
          <div className={`${activeTab === "inputs" ? "block" : "hidden"} md:block space-y-3.5`}>
            {/* Course Fees & Discount */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Total Course Fees (₹)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="100"
                  value={fees}
                  onChange={(e) => setFees(e.target.value)}
                  placeholder="e.g. 120000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
                />
              </div>
            </div>

            {/* EMI Months */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 block">
                Total EMI Months
              </label>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="120"
                value={months}
                onChange={(e) => setMonths(e.target.value)}
                placeholder="e.g. 12"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_MONTHS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonths(String(m))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      Number(months) === m
                        ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            {/* Interest Rate */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Interest Rate (% p.a.)
                </label>
                <span className="text-[10px] text-slate-400 font-medium">
                  0 = No-Cost EMI
                </span>
              </div>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="60"
                step="0.1"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
              {Number(interestRate) > 0 && (
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70 mt-1">
                  <button
                    type="button"
                    onClick={() => setInterestType("flat")}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                      interestType === "flat"
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Flat Rate
                  </button>
                  <button
                    type="button"
                    onClick={() => setInterestType("reducing")}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                      interestType === "reducing"
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Reducing Balance
                  </button>
                </div>
              )}
            </div>

            {/* Processing Fee */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Processing Fee (Optional)
                </label>
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setProcessingFeeType("flat")}
                    className={`px-2 py-0.5 ${
                      processingFeeType === "flat"
                        ? "bg-[#8B1E1E] text-white"
                        : "bg-slate-50 text-slate-600"
                    }`}
                  >
                    ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcessingFeeType("percent")}
                    className={`px-2 py-0.5 ${
                      processingFeeType === "percent"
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
                value={processingFeeValue}
                onChange={(e) => setProcessingFeeValue(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              />
              {Number(processingFeeValue) > 0 && (
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70 mt-1">
                  <button
                    type="button"
                    onClick={() => setProcessingFeeMode("upfront")}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                      processingFeeMode === "upfront"
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Upfront (One-time)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcessingFeeMode("monthly")}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                      processingFeeMode === "monthly"
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    Add in Monthly EMI
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Summary Column */}
          <div className={`${activeTab === "summary" ? "flex" : "hidden"} md:flex flex-col justify-between gap-4`}>
            <div className="space-y-3">
              {/* Desktop Monthly EMI Hero Card */}
              <div className="hidden md:block rounded-2xl bg-rose-50/80 border border-rose-200 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8B1E1E]">
                  Monthly EMI ({result.months} {result.months === 1 ? "month" : "months"})
                </p>
                <p className="text-3xl font-extrabold text-[#8B1E1E] mt-1 tracking-tight">
                  {formatINR(result.monthlyEmi)}
                </p>
                <p className="text-[11px] text-rose-700/80 mt-0.5">
                  {result.rate > 0
                    ? `${result.rate}% p.a. (${interestType === "reducing" ? "Reducing Balance" : "Flat Rate"})`
                    : "No-Cost EMI (0% Interest)"}
                </p>
              </div>

              {/* Breakdown Rows */}
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs overflow-hidden">
                {result.discountAmount > 0 && (
                  <>
                    <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                      <span className="text-slate-500 font-medium">Course Fees</span>
                      <span className="font-semibold text-slate-900">{formatINR(result.originalFees)}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-50/50">
                      <span className="text-emerald-700 font-medium">Discount ({result.discountPct}%)</span>
                      <span className="font-semibold text-emerald-700">−{formatINR(result.discountAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                  <span className="text-slate-500 font-medium">
                    {result.discountAmount > 0 ? "After Discount (Principal)" : "Course Fees (Principal)"}
                  </span>
                  <span className="font-semibold text-slate-900">{formatINR(result.principal)}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                  <span className="text-slate-500 font-medium">Total Interest</span>
                  <span className="font-semibold text-slate-900">{formatINR(result.totalInterest)}</span>
                </div>
                {result.processingFee > 0 && (
                  <>
                    <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/50">
                      <span className="text-amber-800 font-medium">
                        Processing Fee {processingFeeType === "percent" ? `(${processingFeeValue}%)` : ""} · {processingFeeMode === "monthly" ? "In EMI" : "Upfront"}
                      </span>
                      <span className="font-semibold text-amber-900">{formatINR(result.processingFee)}</span>
                    </div>
                    {processingFeeMode === "monthly" ? (
                      <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/30">
                        <span className="text-slate-600 font-medium">Base EMI + Fee / month</span>
                        <span className="font-bold text-slate-900">
                          {formatINR(result.baseMonthlyEmi)} + {formatINR(result.processingFeePerMonth)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50/30">
                        <span className="text-slate-600 font-medium">First Payment (EMI + Fee)</span>
                        <span className="font-bold text-slate-900">{formatINR(result.firstPayment)}</span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
                  <span className="text-slate-800 font-bold">Total Payable</span>
                  <span className="text-sm font-extrabold text-slate-900">{formatINR(result.grandTotal)}</span>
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
                onClick={handleCopyQuote}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold hover:bg-[#6d1414] transition-colors shadow-sm"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied Quote!" : "Copy EMI Quote"}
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
            onClick={handleCopyQuote}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8B1E1E] text-white text-xs font-semibold shadow-sm"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied Quote!" : "Copy EMI Quote"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
