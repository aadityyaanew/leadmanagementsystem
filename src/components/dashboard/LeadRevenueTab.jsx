"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  IndianRupee,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Trash2,
  Award,
  Loader2,
  Lock,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLeads } from "@/hooks/useLeads";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";

const FEES_TYPES = ["Semester", "Annual", "Total Fees"];
const PAYMENT_MODES = ["Self Payment", "Loan"];
const INTAKES = ["Jan Intake", "July Intake"];

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

function formatDateTime(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LeadRevenueTab({ lead, collegeOptions = [], courseOptions = [], onApproved }) {
  const { session, userRoleKey } = useAuth();
  const { currentRoleKey } = useLeads();
  const { addToast } = useToast();

  const isAdmin =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin";

  const [revenues, setRevenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [actingId, setActingId] = useState(null);
  const [confirmApproveId, setConfirmApproveId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const currentYear = new Date().getFullYear();
  const [form, setForm] = useState({
    college: lead?.college || "",
    course: lead?.course || "",
    fees_type: "Total Fees",
    payment_mode: "Self Payment",
    amount_inr: "",
    intake: new Date().getMonth() < 6 ? "Jan Intake" : "July Intake",
    intake_year: String(currentYear),
    notes: "",
  });

  const leadId = lead?.id;

  const loadRevenues = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/crm/lead-revenue?leadId=${encodeURIComponent(leadId)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.revenues)) {
        setRevenues(data.revenues);
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    const id = setTimeout(() => {
      loadRevenues();
    }, 0);
    return () => clearTimeout(id);
  }, [loadRevenues]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.college.trim() || !form.course.trim()) {
      addToast({ title: "Required", description: "College and Course are required.", type: "error" });
      return;
    }
    const amt = Number(form.amount_inr);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast({ title: "Invalid Amount", description: "Enter a valid amount in INR.", type: "error" });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/crm/lead-revenue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead_id: lead.id,
          college: form.college.trim(),
          course: form.course.trim(),
          fees_type: form.fees_type,
          payment_mode: form.payment_mode,
          amount_inr: amt,
          intake: form.intake,
          intake_year: Number(form.intake_year) || currentYear,
          notes: form.notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit revenue");
      }
      setForm((prev) => ({ ...prev, amount_inr: "", notes: "" }));
      await loadRevenues();
      addToast({
        title: "Sent for Approval",
        description: "Revenue details submitted for Super Admin approval.",
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (id, action) => {
    setActingId(id);
    try {
      const res = await fetch("/api/crm/lead-revenue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          action,
          admission_approved: action === "approve" ? 1 : 0,
          rejection_reason:
            action === "reject" || action === "cancel" ? rejectionReason.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update revenue status");
      }
      setConfirmApproveId(null);
      setCancellingId(null);
      setRejectingId(null);
      setRejectionReason("");
      await loadRevenues();
      if (action === "approve") {
        onApproved?.(lead?.id);
      }
      addToast({
        title:
          action === "approve"
            ? "Approved & Locked"
            : action === "cancel"
            ? "Cancelled / Refunded"
            : "Rejected",
        description:
          action === "approve"
            ? "Admission & revenue approved — lead status is now locked and counted in Achievements."
            : action === "cancel"
            ? "Approved revenue cancelled and removed from Achievements."
            : "Revenue submission marked as rejected.",
        type: action === "approve" ? "success" : "info",
      });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setActingId(null);
    }
  };

  const handleDelete = async (id) => {
    setActingId(id);
    try {
      const res = await fetch(`/api/crm/lead-revenue?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete");
      }
      await loadRevenues();
      addToast({ title: "Deleted", description: "Revenue entry removed.", type: "info" });
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setActingId(null);
    }
  };

  const statusBadge = (status) => {
    if (status === "Approved") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3 w-3" /> Approved
        </span>
      );
    }
    if (status === "Cancelled") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-300">
          <XCircle className="h-3 w-3" /> Cancelled / Refunded
        </span>
      );
    }
    if (status === "Rejected") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
          <XCircle className="h-3 w-3" /> Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="h-3 w-3" /> Pending Approval
      </span>
    );
  };

  const approvedEntries = revenues.filter(
    (r) => r.status === "Approved" && Number(r.admission_approved) === 1
  );
  const approvedTotal = approvedEntries.reduce(
    (sum, r) => sum + (Number(r.amount_inr) || 0),
    0
  );
  const isLeadApprovedLocked =
    approvedEntries.length > 0 || Number(lead?.revenue_locked) === 1;

  return (
    <div className="space-y-5 max-w-3xl">
      {/* Summary Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          isLeadApprovedLocked
            ? "border-emerald-200 bg-emerald-50/70"
            : "border-rose-200 bg-rose-50/60"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0 ${
              isLeadApprovedLocked ? "bg-emerald-600" : "bg-[#8B1E1E]"
            }`}
          >
            {isLeadApprovedLocked ? <CheckCircle2 className="h-4 w-4" /> : <Award className="h-4 w-4" />}
          </div>
          <div>
            <div
              className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${
                isLeadApprovedLocked ? "text-emerald-800" : "text-[#8B1E1E]"
              }`}
            >
              <span>Approved Revenue (This Lead)</span>
              {isLeadApprovedLocked && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <Lock className="h-2.5 w-2.5" /> Status Locked
                </span>
              )}
            </div>
            <div className="text-lg font-extrabold text-slate-900 leading-tight">
              {formatINR(approvedTotal)}
            </div>
          </div>
        </div>
        <div className="text-[11px] text-slate-600">
          {revenues.length} submission{revenues.length === 1 ? "" : "s"} for this lead
        </div>
      </div>

      {/* Locked Lead Identity Details */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Lock className="h-3 w-3 text-slate-500" />
            Lead Details (Locked)
          </span>
          <span className="text-[10px] text-slate-400">Read-only</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { label: "Lead Name", value: lead?.name || "—" },
            { label: "Mobile Number", value: lead?.mobile || "—" },
            { label: "Email ID", value: lead?.email || "—" },
            { label: "Lead Owner", value: lead?.counsellor || "Unassigned" },
          ].map((field) => (
            <div key={field.label}>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                {field.label}
              </label>
              <div className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-100/90 text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 select-none">
                <span className="truncate">{field.value}</span>
                <Lock className="h-3 w-3 text-slate-400 shrink-0" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Submit Revenue Form (Locked once approved for this lead) */}
      {isLeadApprovedLocked ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-semibold">Admission &amp; Revenue Approved</strong>
            <span className="text-[11px] text-emerald-800/90">
              This lead&apos;s revenue is approved and counted in Achievements. Lead status and new submissions are now locked.
            </span>
          </div>
        </div>
      ) : (
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <IndianRupee className="h-3.5 w-3.5 text-[#8B1E1E]" />
            Submit Revenue Details for Approval
          </h3>
          <span className="text-[10px] text-slate-500">
            Sent to Super Admin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              College <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              list="rev-college-options"
              value={form.college}
              onChange={(e) => setForm((p) => ({ ...p, college: e.target.value }))}
              placeholder="Enter or select college"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
            {collegeOptions.length > 0 && (
              <datalist id="rev-college-options">
                {collegeOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Course <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              list="rev-course-options"
              value={form.course}
              onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))}
              placeholder="Enter or select course"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
            {courseOptions.length > 0 && (
              <datalist id="rev-course-options">
                {courseOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Fees Type <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-3 p-0.5 bg-slate-200/70 rounded-lg">
              {FEES_TYPES.map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, fees_type: ft }))}
                  className={`py-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    form.fees_type === ft
                      ? "bg-white text-[#8B1E1E] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {ft === "Total Fees" ? "Total" : ft === "Semester" ? "Sem" : ft}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Payment Mode <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 p-0.5 bg-slate-200/70 rounded-lg">
              {PAYMENT_MODES.map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, payment_mode: pm }))}
                  className={`py-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    form.payment_mode === pm
                      ? "bg-white text-[#8B1E1E] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Amount (INR) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={form.amount_inr}
              onChange={(e) => setForm((p) => ({ ...p, amount_inr: e.target.value }))}
              placeholder="e.g. 50000"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Intake Batch <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <div className="grid grid-cols-2 flex-1 p-0.5 bg-slate-200/70 rounded-lg">
                {INTAKES.map((intk) => (
                  <button
                    key={intk}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, intake: intk }))}
                    className={`py-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                      form.intake === intk
                        ? "bg-white text-[#8B1E1E] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {intk === "Jan Intake" ? "Jan" : "July"}
                  </button>
                ))}
              </div>
              <select
                value={form.intake_year}
                onChange={(e) => setForm((p) => ({ ...p, intake_year: e.target.value }))}
                className="h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                {[currentYear - 1, currentYear, currentYear + 1, currentYear + 2].map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            Remarks / Transaction Notes (Optional)
          </label>
          <input
            type="text"
            value={form.notes}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            placeholder="e.g. Receipt ref, loan partner, or admission note"
            className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
          />
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={submitting} className="gap-1.5 text-xs font-semibold">
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {submitting ? "Submitting..." : "Send for Admin Approval"}
          </Button>
        </div>
      </form>
      )}

      {/* Submission History */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
          Revenue Submissions ({revenues.length})
        </h4>

        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">Loading revenue records…</div>
        ) : revenues.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
            No revenue details submitted for this lead yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {revenues.map((r) => {
              const canDelete =
                isAdmin || (Number(r.submitted_by_id) === Number(session?.id) && r.status === "Pending");
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-extrabold text-slate-900">
                          {formatINR(r.amount_inr)}
                        </span>
                        {statusBadge(r.status)}
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {r.intake} {r.intake_year}
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 font-medium mt-1">
                        {r.college} · {r.course}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {r.fees_type} · {r.payment_mode} · Submitted by {r.submitted_by_name || "—"} on{" "}
                        {formatDateTime(r.created_at)}
                      </div>
                      {r.notes && (
                        <div className="text-[11px] text-slate-600 mt-1 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                          {r.notes}
                        </div>
                      )}
                      {r.status === "Approved" && (
                        <div className="text-[11px] text-emerald-700 font-medium mt-1">
                          Approved by {r.approved_by_name || "Super Admin"} on {formatDateTime(r.approved_at)}
                          {Number(r.admission_approved) === 1 ? " · Counted in Achievements" : ""}
                        </div>
                      )}
                      {r.status === "Rejected" && r.rejection_reason && (
                        <div className="text-[11px] text-red-700 mt-1">
                          Reason: {r.rejection_reason}
                        </div>
                      )}
                      {r.status === "Cancelled" && r.rejection_reason && (
                        <div className="text-[11px] text-slate-600 mt-1">
                          Refund/Cancel note: {r.rejection_reason}
                        </div>
                      )}
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        disabled={actingId === r.id}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Delete submission"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Admin Cancel / Refund Control for Approved Revenue */}
                  {isAdmin && r.status === "Approved" && (
                    <div className="pt-2 border-t border-slate-100">
                      {cancellingId === r.id ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="Refund / cancellation reason (optional)"
                            className="flex-1 h-8 px-2.5 rounded-lg border border-amber-300 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDecision(r.id, "cancel")}
                              disabled={actingId === r.id}
                              className="px-3 h-8 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
                            >
                              Confirm Cancel / Refund
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingId(null);
                                setRejectionReason("");
                              }}
                              className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Back
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectionReason("");
                            setCancellingId(r.id);
                          }}
                          disabled={actingId === r.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel / Refund
                        </button>
                      )}
                    </div>
                  )}

                  {/* Admin Approve / Reject Controls */}
                  {isAdmin && r.status === "Pending" && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      {rejectingId === r.id ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="Reason for rejection (optional)"
                            className="flex-1 h-8 px-2.5 rounded-lg border border-red-200 text-xs focus:outline-none focus:ring-1 focus:ring-red-400"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDecision(r.id, "reject")}
                              disabled={actingId === r.id}
                              className="px-3 h-8 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                            >
                              Confirm Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(null);
                                setRejectionReason("");
                              }}
                              className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : confirmApproveId === r.id ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                          <span>
                            Confirm approval of <strong>{formatINR(r.amount_inr)}</strong> for{" "}
                            <strong>{lead?.name || r.lead_id}</strong> ({r.intake} {r.intake_year})? Status will change to{" "}
                            <strong>Admission Approved</strong> and lock for counsellors.
                          </span>
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDecision(r.id, "approve")}
                              disabled={actingId === r.id}
                              className="inline-flex items-center gap-1 px-3 h-8 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirm Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmApproveId(null)}
                              className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(null);
                              setConfirmApproveId(r.id);
                            }}
                            disabled={actingId === r.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve Admission &amp; Revenue
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmApproveId(null);
                              setRejectingId(r.id);
                            }}
                            disabled={actingId === r.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 bg-red-50 text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
