"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AlertTriangle,
  User,
  Phone,
  Mail,
  MapPin,
  Lock,
  Building2,
  UserCheck,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { useAuth } from "@/hooks/useAuth";
import {
  COLLEGES,
  COURSES,
  CENTERS,
  COUNSELLORS,
  LEAD_STATUSES,
} from "@/lib/constants";
import { formatDate } from "@/lib/utils";

export function AddEditLeadDialog({
  open,
  onOpenChange,
  editingLead = null,
  onSave,
  checkDuplicate,
  currentRoleKey = "ADMIN",
}) {
  const { session, userRoleKey: authRoleKey } = useAuth();
  const effectiveRole = currentRoleKey || authRoleKey || (session?.role === "Admin" ? "ADMIN" : session?.role === "UnitHead" ? "UNIT_HEAD" : "COUNSELLOR");

  const isCounsellor = effectiveRole === "COUNSELLOR" || session?.role === "Counsellor";
  const isUnitHead = effectiveRole === "UNIT_HEAD" || session?.role === "UnitHead";
  const isAdmin = effectiveRole === "ADMIN" || session?.role === "Admin";

  const [options, setOptions] = useState({
    colleges: [],
    courses: [],
    rawCourses: [],
    rawColleges: [],
    units: [],
    rawUnits: [],
    counsellors: [],
    rawCounsellors: [],
    sources: [],
  });

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    email: "",
    college: "",
    course: "",
    center: "",
    counsellor: "",
    status: "New Lead",
    source: "Lead CMS",
    city: "New Delhi",
  });

  const [errors, setErrors] = useState({});
  const [duplicateMatch, setDuplicateMatch] = useState(null);

  // Fetch dynamic options from DB on mount and when modal opens
  useEffect(() => {
    if (!open) return;
    let isMounted = true;
    fetch("/api/crm/options")
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success) {
          setOptions({
            colleges: data.colleges || [],
            courses: data.courses || [],
            rawCourses: data.rawCourses || [],
            rawColleges: data.rawColleges || [],
            units: data.units || [],
            rawUnits: data.rawUnits || [],
            counsellors: data.counsellors || [],
            rawCounsellors: data.rawCounsellors || [],
            sources: Array.isArray(data.sources) ? data.sources : [],
          });
        }
      })
      .catch((err) => console.error("Error fetching form options:", err));
    return () => {
      isMounted = false;
    };
  }, [open]);

  // Available courses filtered by selected college if college is selected
  const availableCourses = useMemo(() => {
    if (!formData.college) return options.courses;
    const selectedCol = options.rawColleges.find((c) => c.name === formData.college);
    if (!selectedCol) return options.courses;
    const matched = options.rawCourses.filter(
      (c) => c.college_id === selectedCol.id || !c.college_id
    );
    return matched.length > 0 ? matched.map((c) => c.name) : options.courses;
  }, [formData.college, options]);

  // Admin:
  //   - Without a unit selected: only Admins (incl. themselves) can be assigned.
  //   - With a unit selected: Admins + Unit Heads & Counsellors from that unit.
  // Unit Head: themselves and counsellors in their own unit.
  const availableCounsellors = useMemo(() => {
    const raw = options.rawCounsellors || [];
    if (isUnitHead) {
      const ownUnitId = Number(session?.unit_id || 0);
      const ownId = Number(session?.id || 0);
      const filtered = raw.filter(
        (c) =>
          (ownId && Number(c.id) === ownId) ||
          (session?.name && c.name === session.name) ||
          (ownUnitId &&
            Number(c.unit_id) === ownUnitId &&
            (!c.role || c.role === "Counsellor"))
      );
      if (
        session?.name &&
        !filtered.some((c) => c.name === session.name)
      ) {
        filtered.unshift({
          id: ownId || "self",
          name: session.name,
          role: "UnitHead",
          unit_id: ownUnitId || null,
        });
      }
      return filtered;
    }

    const baseList =
      raw.length > 0
        ? [...raw]
        : options.counsellors.map((name) => ({ name, role: "Counsellor" }));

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

    if (isAdmin) {
      if (!formData.center) {
        return baseList.filter((c) => c.role === "Admin");
      }
      const selectedUnitObj = (options.rawUnits || []).find(
        (u) => u.name === formData.center
      );
      const selectedUnitId = Number(selectedUnitObj?.id || 0);
      return baseList.filter(
        (c) =>
          c.role === "Admin" ||
          (selectedUnitId && Number(c.unit_id) === selectedUnitId)
      );
    }

    return baseList;
  }, [isAdmin, isUnitHead, session, options, formData.center]);

  // Unit options: Unit Head can only punch lead in their own unit only
  const availableUnits = useMemo(() => {
    if (isUnitHead && session?.unit_name) {
      return [session.unit_name];
    }
    return options.units;
  }, [isUnitHead, session, options]);

  // Initialize form when editing or opening
  useEffect(() => {
    const defaultSource = "Lead CMS";

    if (editingLead) {
      setFormData({
        name: editingLead.name || "",
        mobile: editingLead.mobile || "",
        email: editingLead.email || "",
        college: editingLead.college || "",
        course: editingLead.course || "",
        center: editingLead.center || (isUnitHead ? session?.unit_name : isCounsellor ? session?.unit_name : "") || "",
        counsellor: editingLead.counsellor || (isCounsellor ? session?.name : "") || "",
        status: editingLead.status || "New Lead",
        source: editingLead.source || defaultSource,
        city: editingLead.city || "New Delhi",
      });
      setDuplicateMatch(null);
    } else {
      setFormData({
        name: "",
        mobile: "+91 ",
        email: "",
        college: "",
        course: "",
        center: (isUnitHead ? session?.unit_name : isCounsellor ? session?.unit_name : "") || "",
        counsellor: isCounsellor ? (session?.name || "") : "",
        status: "New Lead",
        source: defaultSource,
        city: "New Delhi",
      });
      setDuplicateMatch(null);
    }
    setErrors({});
  }, [editingLead, open, isCounsellor, isUnitHead, session]);

  // Real-time duplicate check when mobile or email changes
  useEffect(() => {
    if (!open || editingLead) return;

    if (formData.mobile.length >= 10 || (formData.email && formData.email.includes("@"))) {
      const result = checkDuplicate(formData.mobile, formData.email, editingLead?.id);
      if (result.isDuplicate) {
        setDuplicateMatch(result);
      } else {
        setDuplicateMatch(null);
      }
    } else {
      setDuplicateMatch(null);
    }
  }, [formData.mobile, formData.email, checkDuplicate, open, editingLead]);

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const validate = () => {
    const errs = {};
    if (!formData.name.trim()) errs.name = "Student name is required";
    if (!formData.mobile.trim() || formData.mobile.replace(/[^0-9]/g, "").length < 10) {
      errs.mobile = "Valid 10-digit mobile number is required";
    }
    if (!formData.email.trim() || !formData.email.includes("@")) {
      errs.email = "Valid email address is required";
    }
    if (isAdmin && formData.counsellor && !formData.center) {
      const selectedAssignee = (options.rawCounsellors || []).find(
        (c) => c.name === formData.counsellor
      );
      const isAssigneeAdmin =
        selectedAssignee?.role === "Admin" ||
        (session?.name && formData.counsellor === session.name);
      if (!isAssigneeAdmin) {
        errs.center =
          "Please select a unit before assigning a Unit Head or Counsellor.";
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    
    if (duplicateMatch && duplicateMatch.isDuplicate && !isEditing) {
      return;
    }

    // Role-enforced fields: Counselor punches for themselves; Unit Head punches in their unit
    let enforcedCounsellor = formData.counsellor;
    let enforcedCenter = formData.center;

    if (isCounsellor) {
      enforcedCounsellor = session?.name || formData.counsellor;
      enforcedCenter = session?.unit_name || formData.center;
    } else if (isUnitHead) {
      enforcedCenter = session?.unit_name || formData.center;
    }

    const payload = {
      ...formData,
      ...(!isEditing ? { source: "Lead CMS" } : {}),
      ...(isEditing && isCounsellor
        ? {
            mobile: editingLead.mobile,
            email: editingLead.email,
            source: editingLead.source,
          }
        : {}),
      counsellor: enforcedCounsellor,
      center: enforcedCenter,
    };

    onSave(payload);
    onOpenChange(false);
  };

  const isEditing = Boolean(editingLead);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" onClose={() => onOpenChange(false)}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>
              {isEditing ? `Edit Lead: ${editingLead.name}` : "Punch New Student Lead"}
            </DialogTitle>
            {!isEditing && (
              <Badge variant="brand" className="text-[10px]">
                Compare Degree Duplicate Check Active
              </Badge>
            )}
          </div>
          <DialogDescription>
            {isEditing
              ? "Update candidate information, assigned counsellor, center, and admission status."
              : isCounsellor
              ? `Punch lead directly for yourself (${session?.name || "Counsellor"}). Record will be linked to your portfolio.`
              : isUnitHead
              ? `Punch lead for your unit (${session?.unit_name || "Unit"}).`
              : "Register an authentic student inquiry. System will automatically check for matching records."}
          </DialogDescription>
        </DialogHeader>

        {/* Realtime Duplicate Alert Banner */}
        {duplicateMatch && duplicateMatch.isDuplicate && !isEditing && (
          <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50/90 p-3.5 text-rose-900 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-start gap-3">
              <div className="p-1 rounded-md bg-rose-200 text-rose-900 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="text-xs">
                <div className="font-semibold text-sm flex items-center gap-1.5">
                  <span>Duplicate Lead Detected ({duplicateMatch.matchType.toUpperCase()} MATCH)</span>
                  <Badge variant="error" className="text-[10px] py-0 font-semibold bg-rose-200 text-rose-800">
                    Not Allowed
                  </Badge>
                </div>
                <p className="mt-1 leading-relaxed text-rose-900">
                  Matches existing candidate{" "}
                  <strong>{duplicateMatch.matchedLead.name}</strong> (
                  <span className="font-mono">{duplicateMatch.matchedLead.id}</span>), punched on{" "}
                  <strong>{formatDate(duplicateMatch.matchedLead.punchDate)}</strong>.
                </p>
                <p className="text-[11px] text-rose-800 mt-1">
                  You cannot add a duplicate lead to the system.
                </p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Counsellor Scoped Info Card */}
          {isCounsellor && (
            <div className="p-3.5 bg-blue-50/80 rounded-xl border border-blue-200/80 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-bold text-blue-950 flex items-center gap-1.5">
                    <span>Assigned to You: {session?.name || "Counsellor"}</span>
                    <Badge variant="secondary" className="text-[10px] bg-blue-100 text-blue-800 border-blue-200">
                      Locked to You
                    </Badge>
                  </div>
                  <p className="text-[11px] text-blue-800">
                    {session?.unit_name ? `Unit: ${session.unit_name} · ` : ""}This lead will be directly punched into your counsellor portfolio.
                  </p>
                </div>
              </div>
              <Lock className="h-4 w-4 text-blue-400 flex-shrink-0" />
            </div>
          )}

          {/* Unit Head Scoped Info Card */}
          {isUnitHead && (
            <div className="p-3.5 bg-purple-50/80 rounded-xl border border-purple-200/80 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-bold text-purple-950 flex items-center gap-1.5">
                    <span>Unit Restricted: {session?.unit_name || "Your Unit"}</span>
                    <Badge variant="secondary" className="text-[10px] bg-purple-100 text-purple-800 border-purple-200">
                      Own Unit Only
                    </Badge>
                  </div>
                  <p className="text-[11px] text-purple-800">
                    You can only punch leads into your unit. Only counsellors within your unit are available to assign.
                  </p>
                </div>
              </div>
              <Lock className="h-4 w-4 text-purple-400 flex-shrink-0" />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Student Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Student Full Name <span className="text-rose-600">*</span>
              </label>
              <Input
                placeholder="e.g. Aarav Sharma"
                value={formData.name}
                onChange={(e) => handleChange("name", e.target.value)}
                error={errors.name}
                startIcon={User}
              />
              {errors.name && (
                <p className="text-rose-600 text-xs mt-1">{errors.name}</p>
              )}
            </div>

            {/* City */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Student City / Location
              </label>
              <Input
                placeholder="e.g. New Delhi, Bengaluru, Mumbai"
                value={formData.city}
                onChange={(e) => handleChange("city", e.target.value)}
                startIcon={MapPin}
              />
            </div>

            {/* Mobile Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mobile Number <span className="text-rose-600">*</span>{" "}
                {isEditing && isCounsellor && (
                  <span className="text-[11px] font-normal text-slate-400">(Locked)</span>
                )}
              </label>
              <Input
                placeholder="+91 98765 43210"
                value={formData.mobile}
                onChange={(e) => handleChange("mobile", e.target.value)}
                error={errors.mobile}
                startIcon={Phone}
                disabled={isEditing && isCounsellor}
              />
              {errors.mobile && (
                <p className="text-rose-600 text-xs mt-1">{errors.mobile}</p>
              )}
            </div>

            {/* Email ID */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address <span className="text-rose-600">*</span>{" "}
                {isEditing && isCounsellor && (
                  <span className="text-[11px] font-normal text-slate-400">(Locked)</span>
                )}
              </label>
              <Input
                type="email"
                placeholder="student@example.com"
                value={formData.email}
                onChange={(e) => handleChange("email", e.target.value)}
                error={errors.email}
                startIcon={Mail}
                disabled={isEditing && isCounsellor}
              />
              {errors.email && (
                <p className="text-rose-600 text-xs mt-1">{errors.email}</p>
              )}
            </div>

            {/* College */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Preferred College / University
              </label>
              <Select
                value={formData.college}
                onChange={(e) => {
                  handleChange("college", e.target.value);
                  handleChange("course", "");
                }}
              >
                <option value="">-- Select College --</option>
                {options.colleges.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {options.colleges.length === 0 && (
                  <option value="" disabled>No colleges in database</option>
                )}
              </Select>
            </div>

            {/* Course */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Academic Course
              </label>
              <Select
                value={formData.course}
                onChange={(e) => handleChange("course", e.target.value)}
              >
                <option value="">-- Select Course --</option>
                {availableCourses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {availableCourses.length === 0 && (
                  <option value="" disabled>No courses available</option>
                )}
              </Select>
            </div>

            {/* Center / Unit */}
            {!isCounsellor && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Unit Name {isUnitHead && <span className="text-purple-600 font-normal">(Locked to your unit)</span>}
                </label>
                {isUnitHead ? (
                  <div className="relative">
                    <Select
                      value={formData.center || session?.unit_name || ""}
                      onChange={(e) => handleChange("center", e.target.value)}
                      disabled={true}
                    >
                      <option value={session?.unit_name || formData.center}>
                        {session?.unit_name || formData.center || "Your Unit"}
                      </option>
                    </Select>
                    <div className="absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none">
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>
                ) : (
                  <Select
                    value={formData.center}
                    onChange={(e) => {
                      const nextCenter = e.target.value;
                      handleChange("center", nextCenter);
                      if (isAdmin && formData.counsellor) {
                        const selectedAssignee = (options.rawCounsellors || []).find(
                          (c) => c.name === formData.counsellor
                        );
                        const isAssigneeAdmin =
                          selectedAssignee?.role === "Admin" ||
                          (session?.name && formData.counsellor === session.name);
                        if (!isAssigneeAdmin) {
                          const nextUnitObj = (options.rawUnits || []).find(
                            (u) => u.name === nextCenter
                          );
                          const nextUnitId = Number(nextUnitObj?.id || 0);
                          if (
                            !nextCenter ||
                            !nextUnitId ||
                            Number(selectedAssignee?.unit_id) !== nextUnitId
                          ) {
                            handleChange("counsellor", "");
                          }
                        }
                      }
                    }}
                  >
                    <option value="">-- Select Unit --</option>
                    {availableUnits.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    {availableUnits.length === 0 && (
                      <option value="" disabled>No units in database</option>
                    )}
                  </Select>
                )}
                {errors.center && (
                  <p className="text-rose-600 text-xs mt-1">{errors.center}</p>
                )}
              </div>
            )}

            {/* Counsellor */}
            {!isCounsellor && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assigned Counsellor {isUnitHead && <span className="text-purple-600 font-normal">(Within your unit only)</span>}
                </label>
                <Select
                  value={formData.counsellor}
                  onChange={(e) => handleChange("counsellor", e.target.value)}
                >
                  <option value="">-- Select Counsellor --</option>
                  {availableCounsellors.map((c) => {
                    const name = typeof c === "string" ? c : c.name;
                    const role = typeof c === "string" ? "" : c.role;
                    const isSelf = Boolean(session?.name && name === session.name);
                    const suffix = isSelf
                      ? role === "Admin"
                        ? " (Admin · You)"
                        : role === "UnitHead"
                        ? " (Unit Head · You)"
                        : " (You)"
                      : role === "Admin"
                      ? " (Admin)"
                      : role === "UnitHead"
                      ? " (Unit Head)"
                      : "";
                    return (
                      <option key={`${role}-${name}`} value={name}>
                        {name}
                        {suffix}
                      </option>
                    );
                  })}
                  {availableCounsellors.length === 0 && (
                    <option value="" disabled>No counsellors available</option>
                  )}
                </Select>
                {isAdmin && !formData.center && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Select a unit to assign a Unit Head or Counsellor. Without a unit, only Admins can own the lead.
                  </p>
                )}
              </div>
            )}

            {/* Lead Status */}
            {!isCounsellor && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lead Status
                </label>
                <Select
                  value={formData.status}
                  onChange={(e) => handleChange("status", e.target.value)}
                >
                  {Object.values(LEAD_STATUSES).filter(s => !s.adminOnly).map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {/* Lead Source (Default Lead CMS & locked during punch) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lead Acquisition Source{" "}
                {(!isEditing || isCounsellor) && (
                  <span className="text-[11px] font-normal text-slate-400">(Locked)</span>
                )}
              </label>
              <Select
                value={!isEditing ? "Lead CMS" : formData.source}
                onChange={(e) => handleChange("source", e.target.value)}
                disabled={!isEditing || isCounsellor}
              >
                {formData.source && !options.sources.includes(formData.source) && (
                  <option value={formData.source}>{formData.source}</option>
                )}
                {options.sources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="default"
              className="gap-1.5 font-semibold bg-[#8B1E1E] hover:bg-[#6d1414] text-white"
              disabled={duplicateMatch && duplicateMatch.isDuplicate && !isEditing}
            >
              {isEditing ? "Save Changes" : "Punch Primary Lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
