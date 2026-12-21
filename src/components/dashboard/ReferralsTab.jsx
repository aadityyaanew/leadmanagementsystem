"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  UserPlus,
  Users,
  Phone,
  Mail,
  GraduationCap,
  Landmark,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useAuth } from "@/hooks/useAuth";
import { formatDate } from "@/lib/utils";

export function ReferralsTab({
  lead,
  collegeOptions = [],
  courseOptions = [],
  onViewRelatedLead,
  onReferralAdded,
}) {
  const { session, userRoleKey } = useAuth();
  const isAdmin = userRoleKey === "ADMIN" || session?.role === "Admin";

  const [form, setForm] = useState({
    name: "",
    mobile: "+91 ",
    email: "",
    college: "",
    course: "",
    center: "",
    counsellor: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [referrals, setReferrals] = useState([]);
  const [loadingList, setLoadingList] = useState(true);

  const [fetchedColleges, setFetchedColleges] = useState([]);
  const [fetchedCourses, setFetchedCourses] = useState([]);
  const [rawUnits, setRawUnits] = useState([]);
  const [rawCounsellors, setRawCounsellors] = useState([]);

  const colleges = collegeOptions.length > 0 ? collegeOptions : fetchedColleges;
  const courses = courseOptions.length > 0 ? courseOptions : fetchedCourses;

  // Load options from /api/crm/options (always load units/counsellors for Admin)
  useEffect(() => {
    if (!isAdmin && collegeOptions.length > 0 && courseOptions.length > 0) return;
    let active = true;
    fetch("/api/crm/options")
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.success) {
          setFetchedColleges(data.colleges || []);
          setFetchedCourses(data.courses || []);
          setRawUnits(data.rawUnits || []);
          setRawCounsellors(data.rawCounsellors || []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, collegeOptions.length, courseOptions.length]);

  const availableAssignees = useMemo(() => {
    const baseList = [...rawCounsellors];
    if (
      isAdmin &&
      session?.name &&
      !baseList.some((c) => c.name === session.name)
    ) {
      baseList.unshift({
        id: session.id || "self",
        name: session.name,
        role: "Admin",
        unit_id: null,
      });
    }
    if (!isAdmin) return baseList;
    if (!form.center) {
      return baseList.filter((c) => c.role === "Admin");
    }
    const selectedUnit = rawUnits.find((u) => u.name === form.center);
    const selectedUnitId = Number(selectedUnit?.id || 0);
    return baseList.filter(
      (c) =>
        c.role === "Admin" ||
        (selectedUnitId && Number(c.unit_id) === selectedUnitId)
    );
  }, [isAdmin, session, rawCounsellors, rawUnits, form.center]);

  const leadId = lead?.id || "";

  const fetchReferrals = useCallback(async () => {
    if (!leadId) return;
    try {
      const res = await fetch(
        `/api/crm/referrals?leadId=${encodeURIComponent(leadId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (data?.success) {
        setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
      }
    } catch (err) {
      console.error("Failed to fetch referrals:", err);
    } finally {
      setLoadingList(false);
    }
  }, [leadId]);

  useEffect(() => {
    if (!leadId) return;
    let active = true;
    fetch(`/api/crm/referrals?leadId=${encodeURIComponent(leadId)}`, {
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.success) {
          setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
        }
      })
      .catch((err) => console.error("Failed to fetch referrals:", err))
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [leadId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();
    const digits = form.mobile.replace(/\D/g, "");

    if (!trimmedName) {
      setError("Referee name is required.");
      return;
    }
    if (digits.length < 10) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    const selectedCenter = isAdmin ? form.center : (session?.unit_name || lead.center || "");
    const selectedOwner = isAdmin
      ? form.counsellor || session?.name || ""
      : session?.name || lead.counsellor || "";

    if (isAdmin && selectedOwner && !selectedCenter) {
      const assigneeObj = rawCounsellors.find((c) => c.name === selectedOwner);
      const isAssigneeAdmin =
        assigneeObj?.role === "Admin" ||
        (session?.name && selectedOwner === session.name);
      if (!isAssigneeAdmin) {
        setError("Please select a unit before assigning a Unit Head or Counsellor.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead: {
            name: trimmedName,
            mobile: form.mobile.trim(),
            email: trimmedEmail,
            college: form.college || "",
            course: form.course || "",
            source: "Referral",
            isReferral: true,
            referred_by_lead_id: lead.id,
            referred_by_name: lead.name,
            counsellor: selectedOwner,
            center: selectedCenter,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to add referral lead.");
        return;
      }

      if (data.isDuplicate) {
        setError(
          `A lead with this phone or email already exists (${data.primaryLeadId || "existing record"}).`
        );
      } else {
        setSuccessMsg(
          `Referral "${trimmedName}" added successfully with source: Referral, assigned to ${
            data.lead?.counsellor || selectedOwner || "you"
          }${selectedCenter ? ` (${selectedCenter})` : ""}.`
        );
        setForm({
          name: "",
          mobile: "+91 ",
          email: "",
          college: "",
          course: "",
          center: "",
          counsellor: "",
        });
      }

      await fetchReferrals();
      if (typeof onReferralAdded === "function" && data.lead && !data.isDuplicate) {
        onReferralAdded(data.lead);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const ownerDisplay = session?.name || lead?.counsellor || "Current User";

  return (
    <div className="max-w-3xl space-y-5">
      {/* Summary Strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex items-center gap-3">
        <div className="h-9 w-9 rounded-lg bg-[#8B1E1E]/10 text-[#8B1E1E] flex items-center justify-center shrink-0">
          <Users className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-slate-500">
            Referees by {lead?.name || "this lead"}
          </p>
          <p className="text-lg font-extrabold text-slate-900 leading-tight">
            {referrals.length}
          </p>
        </div>
      </div>

      {/* Add Referral Lead Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="h-4 w-4 text-[#8B1E1E]" />
              <span>Add Referral Lead</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAdmin ? (
                <>
                  Source is automatically set to{" "}
                  <span className="font-semibold text-[#8B1E1E]">Referral</span>.
                  Choose a unit and assignee below, or leave Unit blank to own it
                  yourself.
                </>
              ) : (
                <>
                  Source is automatically set to{" "}
                  <span className="font-semibold text-[#8B1E1E]">Referral</span>{" "}
                  and assigned to{" "}
                  <span className="font-semibold text-slate-800">
                    {ownerDisplay}
                  </span>
                  .
                </>
              )}
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Full Name <span className="text-rose-600">*</span>
            </label>
            <Input
              required
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Referee full name"
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Phone Number <span className="text-rose-600">*</span>
            </label>
            <Input
              required
              type="tel"
              value={form.mobile}
              onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
              placeholder="+91 9876543210"
              className="h-9 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Email Address <span className="text-rose-600">*</span>
            </label>
            <Input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="referee@example.com"
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Preferred College
            </label>
            <Select
              value={form.college}
              onChange={(e) => setForm((p) => ({ ...p, college: e.target.value }))}
              className="h-9 text-xs"
            >
              <option value="">-- Select College --</option>
              {colleges.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Target Course
            </label>
            <Select
              value={form.course}
              onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))}
              className="h-9 text-xs"
            >
              <option value="">-- Select Course --</option>
              {courses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          {isAdmin && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Assign Unit
                </label>
                <Select
                  value={form.center}
                  onChange={(e) => {
                    const nextCenter = e.target.value;
                    setForm((prev) => {
                      let nextCounsellor = prev.counsellor;
                      if (nextCounsellor) {
                        const assigneeObj = rawCounsellors.find(
                          (c) => c.name === nextCounsellor
                        );
                        const isAssigneeAdmin =
                          assigneeObj?.role === "Admin" ||
                          (session?.name && nextCounsellor === session.name);
                        if (!isAssigneeAdmin) {
                          const nextUnitObj = rawUnits.find(
                            (u) => u.name === nextCenter
                          );
                          const nextUnitId = Number(nextUnitObj?.id || 0);
                          if (
                            !nextCenter ||
                            !nextUnitId ||
                            Number(assigneeObj?.unit_id) !== nextUnitId
                          ) {
                            nextCounsellor = "";
                          }
                        }
                      }
                      return {
                        ...prev,
                        center: nextCenter,
                        counsellor: nextCounsellor,
                      };
                    });
                  }}
                  className="h-9 text-xs"
                >
                  <option value="">-- No Unit (Admin Own Lead) --</option>
                  {rawUnits.map((u) => (
                    <option key={u.id || u.name} value={u.name}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Assign To (Admin / Unit Head / Counsellor)
                </label>
                <Select
                  value={form.counsellor || session?.name || ""}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, counsellor: e.target.value }))
                  }
                  className="h-9 text-xs"
                >
                  {availableAssignees.map((c) => {
                    const isSelf = Boolean(
                      session?.name && c.name === session.name
                    );
                    const suffix = isSelf
                      ? " (Admin · You)"
                      : c.role === "Admin"
                      ? " (Admin)"
                      : c.role === "UnitHead"
                      ? " (Unit Head)"
                      : "";
                    return (
                      <option key={`${c.role}-${c.name}`} value={c.name}>
                        {c.name}
                        {suffix}
                      </option>
                    );
                  })}
                </Select>
                {!form.center && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    Select a unit to push this referral to a Unit Head or Counsellor.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <Button
          type="submit"
          disabled={submitting}
          size="sm"
          className="h-9 px-4 text-xs gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414] cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Adding Referral...
            </>
          ) : (
            <>
              <UserPlus className="h-3.5 w-3.5" />
              Add Referral Lead
            </>
          )}
        </Button>
      </form>

      {/* Referees List */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
          Referrals List ({referrals.length})
        </h4>

        {loadingList ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
            Loading referrals...
          </div>
        ) : referrals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 py-8 px-4 text-center text-xs text-slate-500">
            No referral leads added under {lead?.name || "this lead"} yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {referrals.map((ref) => (
              <div
                key={ref.id}
                onClick={() => onViewRelatedLead?.(ref)}
                className={`rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 transition-colors ${
                  onViewRelatedLead
                    ? "hover:border-[#8B1E1E]/40 hover:bg-rose-50/20 cursor-pointer"
                    : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">
                        {ref.name}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-[#8B1E1E] border border-rose-200">
                        Referral
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        {ref.status || "New Lead"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {ref.id}
                      {ref.counsellor ? ` · Owner: ${ref.counsellor}` : ""}
                      {ref.punchDate ? ` · ${formatDate(ref.punchDate)}` : ""}
                    </p>
                  </div>
                  {onViewRelatedLead && (
                    <ArrowUpRight className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                  {ref.mobile && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-400" />
                      {ref.mobile}
                    </span>
                  )}
                  {ref.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-slate-400" />
                      {ref.email}
                    </span>
                  )}
                  {ref.college && (
                    <span className="inline-flex items-center gap-1">
                      <Landmark className="h-3 w-3 text-slate-400" />
                      {ref.college}
                    </span>
                  )}
                  {ref.course && (
                    <span className="inline-flex items-center gap-1">
                      <GraduationCap className="h-3 w-3 text-slate-400" />
                      {ref.course}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
