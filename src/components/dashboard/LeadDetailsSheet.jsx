"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import { useLeads } from "@/hooks/useLeads";
import { useAuth } from "@/hooks/useAuth";
import {
  Phone,
  Mail,
  Calendar,
  Clock,
  Copy,
  Edit2,
  Trash2,
  Plus,
  Send,
  ExternalLink,
  AlertTriangle,
  Activity,
  GraduationCap,
  Check,
  MessageCircle,
} from "lucide-react";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetContent, SheetFooter } from "@/components/ui/Sheet";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LEAD_STATUSES, COUNSELLORS, COLLEGES, COURSES, STATUS_COLOR_PRESETS, getLeadStatus, getSourceIntegrationLabel } from "@/lib/constants";
import { formatDate, formatRelativeTime, getInitials, cn } from "@/lib/utils";
import { EmiCalculatorPanel } from "@/components/common/EmiCalculatorModal";
import { ReferralsTab } from "./ReferralsTab";
import { LeadEmailTab } from "./LeadEmailTab";
import { LeadRevenueTab } from "./LeadRevenueTab";
import { LeadWhatsAppChatTab } from "../whatsapp/LeadWhatsAppChatTab";
import { LeadSalesPitchTab } from "./LeadSalesPitchTab";
import { TransferLeadModal } from "./TransferLeadModal";
import { DesktopLeadDetailView } from "./DesktopLeadDetailView";

function subscribeMobileMedia(callback) {
  const mq = window.matchMedia("(max-width: 767px)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getIsMobileSnapshot() {
  return window.matchMedia("(max-width: 767px)").matches;
}

function getIsMobileServerSnapshot() {
  return false;
}

function getWhatsAppUrl(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

export function LeadDetailsSheet({

  lead,
  open,
  onOpenChange,
  onEditLead,
  onDeleteLead,
  onStatusChange,
  onCounsellorChange,
  onTransferLead,
  onAcademicChange,
  onUnitChange,
  onMaskChange,
  onAddFollowUp,
  onAddNote,
  onQuickContact,
  onViewRelatedLead,
  onRefresh,
  canDelete,
  canAssignCounsellor,
  allLeads = [],
}) {
  const { currentRoleKey } = useLeads();
  const { session, userRoleKey } = useAuth();
  const canUseEmailTab =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin" ||
    Boolean(session?.allow_lead_email);
  const canUseRevenueTab =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin" ||
    Boolean(session?.allow_lead_revenue);
  const canUseWhatsAppTab =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin" ||
    Boolean(session?.allow_whatsapp);
  const canUseSalesPitchTab =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin" ||
    Boolean(session?.allow_sales_pitch);
  const [lockedLeadIds, setLockedLeadIds] = useState({});
  const isRevenueLocked =
    Number(lead?.revenue_locked) === 1 || Boolean(lockedLeadIds[lead?.id]);
  const isStatusLocked = isRevenueLocked && currentRoleKey !== "ADMIN";
  const isMobile = useSyncExternalStore(
    subscribeMobileMedia,
    getIsMobileSnapshot,
    getIsMobileServerSnapshot
  );
  const [tabSelection, setTabSelection] = useState({ leadId: null, tab: null });
  const defaultTab = "overview";
  const activeTab = tabSelection.leadId === lead?.id && tabSelection.tab ? tabSelection.tab : defaultTab;
  const setActiveTab = (tab) => setTabSelection({ leadId: lead?.id || null, tab });
  const [counsellorOptions, setCounsellorOptions] = useState(COUNSELLORS);
  const [collegeOptions, setCollegeOptions] = useState(COLLEGES);
  const [courseOptions, setCourseOptions] = useState(COURSES);
  const [rawColleges, setRawColleges] = useState([]);
  const [rawCourses, setRawCourses] = useState([]);
  const [rawUnits, setRawUnits] = useState([]);
  const [rawCounsellors, setRawCounsellors] = useState([]);
  const [rawStatuses, setRawStatuses] = useState([]);

  useEffect(() => {
    fetch("/api/crm/options")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          if (Array.isArray(data.counsellors) && data.counsellors.length > 0) {
            setCounsellorOptions(data.counsellors);
          }
          if (Array.isArray(data.colleges) && data.colleges.length > 0) {
            setCollegeOptions(data.colleges);
          }
          if (Array.isArray(data.courses) && data.courses.length > 0) {
            setCourseOptions(data.courses);
          }
          if (Array.isArray(data.rawColleges)) {
            setRawColleges(data.rawColleges);
          }
          if (Array.isArray(data.rawCourses)) {
            setRawCourses(data.rawCourses);
          }
          if (Array.isArray(data.rawUnits)) {
            setRawUnits(data.rawUnits);
          }
          if (Array.isArray(data.rawCounsellors)) {
            setRawCounsellors(data.rawCounsellors);
          }
          if (Array.isArray(data.rawStatuses)) {
            setRawStatuses(data.rawStatuses);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Track which lead was opened so we log a "Lead Viewed" activity once per open
  const loggedViewRef = React.useRef("");
  useEffect(() => {
    if (!open || !lead?.id) {
      loggedViewRef.current = "";
      return;
    }
    if (loggedViewRef.current === lead.id) return;
    loggedViewRef.current = lead.id;

    fetch("/api/leads/view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: lead.id }),
    })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (data?.logged && onRefresh) {
          onRefresh();
        }
      })
      .catch(() => {});
  }, [open, lead?.id, onRefresh]);

  // New follow-up form state
  const [showAddFollowUp, setShowAddFollowUp] = useState(false);
  const [followUpMode, setFollowUpMode] = useState("Phone Call");
  const [followUpOutcome, setFollowUpOutcome] = useState("");
  const [followUpNextDate, setFollowUpNextDate] = useState("");
  const [followUpStatusUpdate, setFollowUpStatusUpdate] = useState("");

  // New note form state
  const [newNoteText, setNewNoteText] = useState("");

  // Status update note/remark flow (mandatory for Counsellor, optional for Unit Head)
  const [pendingStatus, setPendingStatus] = useState(null);
  const [pendingSubStage, setPendingSubStage] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [statusNoteError, setStatusNoteError] = useState("");

  // Quick punch call status & lead record state (in Audit Trail tab)
  const [punchCallStatus, setPunchCallStatus] = useState("Connected - Discussion Done");
  const [punchLeadStatusOverride, setPunchLeadStatusOverride] = useState({
    leadId: null,
    baseStatus: null,
    value: "",
  });
  const punchLeadStatus =
    punchLeadStatusOverride.leadId === lead?.id &&
    punchLeadStatusOverride.baseStatus === lead?.status
      ? punchLeadStatusOverride.value
      : lead?.status || "";
  const setPunchLeadStatus = (value) =>
    setPunchLeadStatusOverride({
      leadId: lead?.id || null,
      baseStatus: lead?.status || null,
      value,
    });
  const [punchNextDate, setPunchNextDate] = useState("");
  const [punchNotes, setPunchNotes] = useState("");

  // Quick Preferred College & Course state (in Audit Trail tab)
  const [punchCollegeOverride, setPunchCollegeOverride] = useState({
    leadId: null,
    baseCollege: null,
    value: "",
  });
  const punchCollege =
    punchCollegeOverride.leadId === lead?.id &&
    punchCollegeOverride.baseCollege === lead?.college
      ? punchCollegeOverride.value
      : lead?.college || "";
  const setPunchCollege = (value) =>
    setPunchCollegeOverride({
      leadId: lead?.id || null,
      baseCollege: lead?.college || null,
      value,
    });

  const [punchCourseOverride, setPunchCourseOverride] = useState({
    leadId: null,
    baseCourse: null,
    value: "",
  });
  const punchCourse =
    punchCourseOverride.leadId === lead?.id &&
    punchCourseOverride.baseCourse === lead?.course
      ? punchCourseOverride.value
      : lead?.course || "";
  const setPunchCourse = (value) =>
    setPunchCourseOverride({
      leadId: lead?.id || null,
      baseCourse: lead?.course || null,
      value,
    });

  if (!lead) return null;

  const statusMeta = getLeadStatus(lead.status);
  const isDuplicate = lead.leadType === "Duplicate";

  // Find linked primary lead if this is duplicate
  const primaryLead = isDuplicate && lead.duplicateOfId
    ? allLeads.find((l) => l.id === lead.duplicateOfId)
    : null;

  // Find duplicate leads if this is primary
  const relatedDuplicates = !isDuplicate
    ? allLeads.filter((l) => l.duplicateOfId === lead.id)
    : [];

  const handleSaveFollowUp = (e) => {
    e.preventDefault();
    if (!followUpOutcome.trim()) return;

    onAddFollowUp(lead.id, {
      counsellor: lead.counsellor,
      mode: followUpMode,
      outcome: followUpOutcome.trim(),
      scheduledNext: followUpNextDate || null,
      updateStatusTo: followUpStatusUpdate || undefined,
    });

    setFollowUpOutcome("");
    setFollowUpNextDate("");
    setFollowUpStatusUpdate("");
    setShowAddFollowUp(false);
  };

  const handleSaveNote = (e) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    onAddNote(lead.id, newNoteText.trim());
    setNewNoteText("");
  };

  const handlePunchRecord = (e) => {
    e.preventDefault();
    const isDirectRecord = punchCallStatus === "Direct Lead Record Update";
    const statusChanged = Boolean(punchLeadStatus && punchLeadStatus !== lead.status);
    const academicChanged =
      (punchCollege && punchCollege !== lead.college) ||
      (punchCourse && punchCourse !== lead.course);
    const trimmedNotes = punchNotes.trim();

    if (academicChanged && onAcademicChange) {
      onAcademicChange(lead.id, {
        college: punchCollege || lead.college,
        course: punchCourse || lead.course,
      });
    }

    if (!trimmedNotes && !statusChanged && isDirectRecord) return;

    const outcomeParts = [punchCallStatus];
    if (statusChanged) {
      outcomeParts.push(`Status -> ${punchLeadStatus}`);
    }
    if (trimmedNotes) {
      outcomeParts.push(trimmedNotes);
    }

    onAddFollowUp(lead.id, {
      counsellor: lead.counsellor,
      mode: isDirectRecord ? "Lead Record Update" : "Phone Call",
      disposition: punchCallStatus,
      notes: trimmedNotes,
      outcome: outcomeParts.join(" • "),
      scheduledNext: punchNextDate || null,
      updateStatusTo: statusChanged ? punchLeadStatus : undefined,
    });

    setPunchNotes("");
    setPunchNextDate("");
  };

  const handleSaveAcademicOnly = () => {
    if (!onAcademicChange) return;
    if (punchCollege === lead.college && punchCourse === lead.course) return;
    onAcademicChange(lead.id, {
      college: punchCollege || lead.college,
      course: punchCourse || lead.course,
    });
  };

  const selectedCollegeObj = rawColleges.find((c) => c.name === punchCollege);
  const filteredCourseNames =
    selectedCollegeObj && rawCourses.length > 0
      ? rawCourses
          .filter((c) => Number(c.college_id) === Number(selectedCollegeObj.id))
          .map((c) => c.name)
      : [];
  const availableCourses =
    filteredCourseNames.length > 0 ? filteredCourseNames : courseOptions;
  const isAcademicDirty =
    (punchCollege && punchCollege !== lead.college) ||
    (punchCourse && punchCourse !== lead.course);

  const whatsappUrl = getWhatsAppUrl(lead.mobile);

  if (!isMobile) {
    return (
      <DesktopLeadDetailView
        lead={lead}
        open={open}
        onOpenChange={onOpenChange}
        onEditLead={onEditLead}
        onDeleteLead={onDeleteLead}
        onStatusChange={onStatusChange}
        onCounsellorChange={onCounsellorChange}
        onTransferLead={onTransferLead}
        onAcademicChange={onAcademicChange}
        onUnitChange={onUnitChange}
        onMaskChange={onMaskChange}
        onAddFollowUp={onAddFollowUp}
        onAddNote={onAddNote}
        onQuickContact={onQuickContact}
        onViewRelatedLead={onViewRelatedLead}
        onRefresh={onRefresh}
        canDelete={canDelete}
        canAssignCounsellor={canAssignCounsellor}
        counsellorOptions={counsellorOptions}
        collegeOptions={collegeOptions}
        courseOptions={availableCourses}
        unitOptions={rawUnits}
        rawCounsellors={rawCounsellors}
        statusOptions={rawStatuses}
        allLeads={allLeads}
      />
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Header */}
      <SheetHeader onClose={() => onOpenChange(false)}>
        <div className="flex items-center pb-2.5 mb-2.5 border-b border-slate-100 pr-6">
          <img
            src="/logo.jpeg"
            alt="Compare Degree"
            className="h-12 w-auto object-contain mix-blend-multiply"
          />
        </div>
        <div className="flex items-start justify-between gap-3 pr-6">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 font-bold text-[#8B1E1E] border border-rose-200 text-sm sm:text-base">
              {getInitials(lead.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <SheetTitle className="truncate max-w-full">{lead.name}</SheetTitle>
                {isDuplicate ? (
                  <Badge variant="warning" className="gap-1 text-[10px] sm:text-[11px] shrink-0">
                    <Copy className="h-3 w-3" /> Duplicate
                  </Badge>
                ) : (
                  <Badge variant="brand" className="gap-1 text-[10px] sm:text-[11px] shrink-0">
                    Primary
                  </Badge>
                )}
              </div>
              <SheetDescription className="font-mono text-[11px] sm:text-xs break-all sm:break-normal mt-0.5">
                {lead.id} • <span className="text-slate-700 font-semibold">{lead.mobile}</span> • {formatRelativeTime(lead.punchDate)}
              </SheetDescription>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border", statusMeta.bg, statusMeta.color, statusMeta.border)}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                  {lead.status}
                </span>
                {lead.course && (
                  <span className="text-[11px] text-slate-500 truncate max-w-[180px] sm:max-w-[220px]">
                    {lead.course}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Quick Action Buttons Bar */}
        <div className="mt-3.5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-200/80">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onQuickContact(lead, "call")}
            className="gap-1.5 h-9 sm:h-8 text-xs text-emerald-700 hover:bg-emerald-50 justify-center"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>Call</span>
          </Button>

          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-9 sm:h-8 px-3 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
              title="Chat on WhatsApp"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </a>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => onQuickContact(lead, "email")}
            className="gap-1.5 h-9 sm:h-8 text-xs text-[#8B1E1E] hover:bg-rose-50 justify-center"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>Email</span>
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              onEditLead(lead);
              onOpenChange(false);
            }}
            className="gap-1.5 h-9 sm:h-8 text-xs sm:ml-auto font-medium justify-center"
          >
            <Edit2 className="h-3.5 w-3.5" />
            <span>Edit Lead</span>
          </Button>
        </div>
      </SheetHeader>

      {/* Tabs Bar */}
      <div className="flex border-b border-slate-200 px-4 sm:px-6 bg-slate-50/70 text-xs font-medium overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveTab("overview")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors",
            activeTab === "overview"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          Overview & Academics
        </button>

        <button
          onClick={() => setActiveTab("followups")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors flex items-center gap-1.5",
            activeTab === "followups"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          <span>Follow-ups</span>
          {lead.followUps?.length > 0 && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
              {lead.followUps.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("timeline")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors flex items-center gap-1.5",
            activeTab === "timeline"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          <span>Audit Timeline</span>
          {lead.timeline?.length > 0 && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
              {lead.timeline.length}
            </span>
          )}
        </button>

        {canUseWhatsAppTab && (
          <button
            onClick={() => setActiveTab("whatsapp")}
            className={cn(
              "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
              activeTab === "whatsapp"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            WhatsApp Chat
          </button>
        )}
        {canUseSalesPitchTab && (
          <button
            onClick={() => setActiveTab("sales_pitch")}
            className={cn(
              "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
              activeTab === "sales_pitch"
                ? "border-[#8B1E1E] text-[#8B1E1E]"
                : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            Sales Pitch
          </button>
        )}

        <button
          onClick={() => setActiveTab("notes")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors flex items-center gap-1.5",
            activeTab === "notes"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          <span>Notes</span>
          {lead.notes?.length > 0 && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
              {lead.notes.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("emi")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
            activeTab === "emi"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          EMI Calculator
        </button>

        <button
          onClick={() => setActiveTab("referrals")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
            activeTab === "referrals"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          Referrals
        </button>

        {canUseEmailTab && (
          <button
            onClick={() => setActiveTab("email")}
            className={cn(
              "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
              activeTab === "email"
                ? "border-[#8B1E1E] text-[#8B1E1E]"
                : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            Email
          </button>
        )}

        {canUseRevenueTab && (
          <button
            onClick={() => setActiveTab("revenue")}
            className={cn(
              "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
              activeTab === "revenue"
                ? "border-[#8B1E1E] text-[#8B1E1E]"
                : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            Revenue
          </button>
        )}

        <button
          onClick={() => setActiveTab("aps")}
          className={cn(
            "py-2.5 px-3 border-b-2 font-semibold transition-colors whitespace-nowrap shrink-0",
            activeTab === "aps"
              ? "border-[#8B1E1E] text-[#8B1E1E]"
              : "border-transparent text-slate-500 hover:text-slate-900"
          )}
        >
          APS Portal
        </button>
      </div>

      {/* Content Area */}
      <SheetContent>
        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            {/* Duplicate Notice Banner */}
            {isDuplicate && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-amber-900">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <div className="font-semibold text-sm">Duplicate Lead Record</div>
                    <p className="mt-1">
                      This lead was flagged as a duplicate because another student inquiry already exists with this mobile number (<strong>{lead.mobile}</strong>) or email.
                    </p>
                    {primaryLead ? (
                      <div className="mt-2.5 flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onViewRelatedLead(primaryLead)}
                          className="h-7 text-xs border-amber-300 bg-white text-amber-900 gap-1.5 font-medium"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>View Primary Lead #{primaryLead.id}</span>
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-2 font-mono text-[11px] text-amber-700">
                        Primary Lead ID: #{lead.duplicateOfId || "Original"}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* If Primary lead and has duplicates, show duplicate inquiries history */}
            {!isDuplicate && relatedDuplicates.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-[#8B1E1E]">
                <div className="flex items-start gap-2.5">
                  <Copy className="h-5 w-5 text-[#8B1E1E] shrink-0 mt-0.5" />
                  <div className="text-xs w-full">
                    <div className="font-semibold text-sm">
                      {relatedDuplicates.length} Duplicate Inquiries Captured
                    </div>
                    <p className="mt-0.5 text-slate-600">
                      The candidate submitted repeat inquiries on Compare Degree that were linked to this primary profile.
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {relatedDuplicates.map((dup) => (
                        <div
                          key={dup.id}
                          className="flex items-center justify-between rounded-lg bg-white p-2 text-xs border border-rose-100 shadow-2xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-slate-800">
                              {dup.id}
                            </span>
                            <span className="text-slate-400 mx-1.5">•</span>
                            <span className="text-slate-600">
                              via {dup.source} on {formatDate(dup.punchDate)}
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onViewRelatedLead(dup)}
                            className="h-6 text-[11px] px-2 text-[#8B1E1E] font-medium"
                          >
                            View
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Lead Status Selector Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Current Lead Status
                </label>
                {isStatusLocked && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Locked (Revenue Approved)
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <select
                  disabled={isStatusLocked}
                  value={pendingStatus ?? lead.status}
                  onChange={(e) => {
                    if (isStatusLocked) return;
                    const next = e.target.value;
                    if (next === lead.status) {
                      setPendingStatus(null);
                      setPendingSubStage("");
                      setStatusNote("");
                      setStatusNoteError("");
                      return;
                    }
                    setPendingStatus(next);
                    setPendingSubStage("");
                    setStatusNote("");
                    setStatusNoteError("");
                  }}
                  className="w-full sm:flex-1 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                >
                  {(rawStatuses.length > 0
                    ? rawStatuses.map((s) => ({
                        ...(STATUS_COLOR_PRESETS[s.color_key] || STATUS_COLOR_PRESETS.blue),
                        id: s.name,
                        label: s.name,
                        description: s.description || "",
                        adminOnly: Boolean(s.admin_only),
                      }))
                    : Object.values(LEAD_STATUSES)
                  ).filter(s => !(s.adminOnly && currentRoleKey === "COUNSELLOR")).map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.label}{status.description ? ` — ${status.description}` : ""}
                    </option>
                  ))}
                </select>
                <span className={cn("px-2.5 py-1 rounded-full text-xs font-semibold border self-start sm:self-auto", statusMeta.bg, statusMeta.color, statusMeta.border)}>
                  {lead.status}{lead.sub_stage ? ` · ${lead.sub_stage}` : ""}
                </span>
              </div>

              {pendingStatus && (() => {
                const matchStage = rawStatuses.find(
                  (s) => String(s.name).toLowerCase() === String(pendingStatus).toLowerCase()
                );
                const subOpts = Array.isArray(matchStage?.sub_stages) ? matchStage.sub_stages : [];
                return (
                <div className="mt-3 p-3 rounded-lg border border-rose-200 bg-[#FDF2F2]/80 space-y-2">
                  {subOpts.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Sub-Stage <span className="text-red-600">* (Required)</span>
                      </label>
                      <select
                        value={pendingSubStage}
                        onChange={(e) => {
                          setPendingSubStage(e.target.value);
                          if (statusNoteError) setStatusNoteError("");
                        }}
                        className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                      >
                        <option value="">-- Select Sub-Stage --</option>
                        {subOpts.map((sub) => (
                          <option key={sub.id} value={sub.name}>
                            {sub.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <label className="block text-xs font-semibold text-slate-700">
                    Note / Remark{" "}
                    {currentRoleKey === "COUNSELLOR" ? (
                      <span className="text-red-600">* (Required)</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(Optional)</span>
                    )}
                  </label>
                  <textarea
                    rows={2}
                    value={statusNote}
                    onChange={(e) => {
                      setStatusNote(e.target.value);
                      if (statusNoteError) setStatusNoteError("");
                    }}
                    placeholder={`Add remark for changing stage to "${pendingStatus}"...`}
                    className="w-full px-2.5 py-2 rounded-md border border-slate-300 bg-white text-xs outline-none focus:border-[#8B1E1E] resize-none"
                  />
                  {statusNoteError && (
                    <p className="text-[11px] font-medium text-red-600">{statusNoteError}</p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingStatus(null);
                        setPendingSubStage("");
                        setStatusNote("");
                        setStatusNoteError("");
                      }}
                      className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 bg-white border border-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (subOpts.length > 0 && !pendingSubStage) {
                          setStatusNoteError("Sub-Stage is mandatory to update Lead Stage.");
                          return;
                        }
                        if (currentRoleKey === "COUNSELLOR" && !statusNote.trim()) {
                          setStatusNoteError("Note/remark is mandatory to update Lead Stage.");
                          return;
                        }
                        onStatusChange(lead.id, pendingStatus, statusNote.trim(), pendingSubStage);
                        setPendingStatus(null);
                        setPendingSubStage("");
                        setStatusNote("");
                        setStatusNoteError("");
                      }}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-[#8B1E1E] hover:bg-[#6D1414]"
                    >
                      Save Stage
                    </button>
                  </div>
                </div>
                );
              })()}
            </div>

            {/* Core Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Contact Information */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-2xs">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Contact Information
                </h4>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <span className="text-slate-500 block">Mobile Number:</span>
                    <span className="font-mono font-medium text-slate-900 text-sm">
                      {lead.mobile}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Email Address:</span>
                    <span className="font-medium text-slate-900">
                      {lead.email}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">City / Location:</span>
                    <span className="font-medium text-slate-900">
                      {lead.city || "Not specified"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Academic Preferences */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-2xs">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Academic Preferences
                </h4>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <span className="text-slate-500 block">Preferred College:</span>
                    <span className="font-semibold text-slate-900">
                      {lead.college}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Target Course:</span>
                    <span className="font-medium text-slate-900">
                      {lead.course}
                    </span>
                  </div>
                </div>
              </div>

              {/* Assignment & Center */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-2xs">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Centre & Counsellor
                </h4>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <span className="text-slate-500 block">Unit Name:</span>
                    {currentRoleKey === "ADMIN" && onUnitChange ? (
                      <select
                        value={lead.unit_id ? String(lead.unit_id) : ""}
                        onChange={(e) => {
                          const selected = rawUnits.find(
                            (u) => String(u.id) === e.target.value
                          );
                          onUnitChange(lead.id, selected || null);
                        }}
                        className="mt-1 w-full sm:w-auto h-9 sm:h-8 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                      >
                        <option value="">Unassigned</option>
                        {rawUnits.map((u) => (
                          <option key={u.id} value={String(u.id)}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-medium text-slate-900">
                        {lead.center || "Unassigned"}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block">Assigned Counsellor:</span>
                    {canAssignCounsellor ? (
                      <select
                        value={lead.counsellor}
                        onChange={(e) => onCounsellorChange(lead.id, e.target.value)}
                        className="mt-1 w-full sm:w-auto h-9 sm:h-8 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                      >
                        {rawCounsellors.length > 0
                          ? rawCounsellors.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name} — {c.unit_name || "No Unit"}
                              </option>
                            ))
                          : counsellorOptions.map((c, idx) => (
                              <option key={`${c}-${idx}`} value={c}>
                                {c}
                              </option>
                            ))}
                      </select>
                    ) : (
                      <span className="font-medium text-slate-900">
                        {lead.counsellor}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Punching Details */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-2xs">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Punching & Source
                </h4>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <span className="text-slate-500 block">Punching Date & Time:</span>
                    <span className="font-medium text-slate-900">
                      {formatDate(lead.punchDate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Acquisition Source:</span>
                    <span className="font-medium text-slate-900">
                      {lead.source}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Assessment Score:</span>
                    <span className="font-mono font-medium text-slate-900">
                      {lead.score ? `${lead.score} / 100` : "Evaluation Pending"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* FOLLOW-UPS TAB */}
        {activeTab === "followups" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Scheduled & Past Follow-ups
                </h3>
                <p className="text-xs text-slate-500">
                  Track candidate consultations and schedule next outreach
                </p>
              </div>
              <Button
                size="sm"
                variant={showAddFollowUp ? "secondary" : "default"}
                onClick={() => setShowAddFollowUp(!showAddFollowUp)}
                className="gap-1.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAddFollowUp ? "Cancel" : "Add Follow-up"}</span>
              </Button>
            </div>

            {/* Add Follow-up Form */}
            {showAddFollowUp && (
              <form
                onSubmit={handleSaveFollowUp}
                className="rounded-xl border border-rose-200 bg-rose-50/30 p-4 space-y-3 animate-in fade-in"
              >
                <h4 className="text-xs font-semibold text-[#8B1E1E]">
                  Log New Follow-up
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Interaction Mode
                    </label>
                    <select
                      value={followUpMode}
                      onChange={(e) => setFollowUpMode(e.target.value)}
                      className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                    >
                      <option value="Phone Call">Phone Call</option>
                      <option value="In-Person Campus Visit">In-Person Campus Visit</option>
                      <option value="Video Consultation">Video Consultation</option>
                      <option value="Email Follow-up">Email Follow-up</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Next Follow-up Date (Optional)
                    </label>
                    <Input
                      type="date"
                      value={followUpNextDate}
                      onChange={(e) => setFollowUpNextDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Discussion Summary / Outcome <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Candidate discussed eligibility and fee schedule..."
                    value={followUpOutcome}
                    onChange={(e) => setFollowUpOutcome(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Update Lead Status to:
                  </label>
                  <select
                    value={followUpStatusUpdate}
                    onChange={(e) => setFollowUpStatusUpdate(e.target.value)}
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                  >
                    <option value="">Keep current status ({lead.status})</option>
                    {Object.values(LEAD_STATUSES).filter(s => !(s.adminOnly && currentRoleKey === "COUNSELLOR")).map((status) => (
                      <option key={status.id} value={status.id}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAddFollowUp(false)}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" className="h-8 text-xs">
                    Save Follow-up
                  </Button>
                </div>
              </form>
            )}

            {/* Follow-up list */}
            {lead.followUps?.length === 0 ? (
              <div className="text-center py-8 text-slate-400 text-xs">
                <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No follow-ups recorded yet for this candidate.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {lead.followUps?.map((fu) => (
                  <div
                    key={fu.id}
                    className="rounded-xl border border-slate-200 p-3.5 bg-white text-xs shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="brand" className="font-semibold text-[11px]">
                          {fu.mode}
                        </Badge>
                        <span className="font-medium text-slate-700">by {fu.counsellor}</span>
                      </div>
                      <span className="text-[11px]">{formatDate(fu.date)}</span>
                    </div>
                    <p className="text-slate-800 font-medium mt-1 leading-relaxed">
                      {fu.outcome}
                    </p>
                    {fu.scheduledNext && (
                      <div className="mt-2 flex items-center gap-1.5 text-[#8B1E1E] font-medium text-[11px]">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>Next Follow-up Scheduled: {formatDate(fu.scheduledNext)}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TIMELINE TAB */}
        {activeTab === "timeline" && (
          <div className="space-y-4">
            {/* Quick Preferred College & Course Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <GraduationCap className="h-4 w-4 text-[#8B1E1E]" />
                  <h3 className="text-xs font-semibold text-slate-900">
                    Preferred College & Course
                  </h3>
                </div>
                {isAcademicDirty && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveAcademicOnly}
                    className="h-7 px-2.5 text-[11px] font-semibold gap-1"
                  >
                    <Check className="h-3 w-3" />
                    <span>Save</span>
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Preferred College
                  </label>
                  <select
                    value={punchCollege}
                    onChange={(e) => {
                      const nextCol = e.target.value;
                      setPunchCollege(nextCol);
                      const nextColObj = rawColleges.find((c) => c.name === nextCol);
                      if (nextColObj && rawCourses.length > 0) {
                        const matching = rawCourses
                          .filter((c) => Number(c.college_id) === Number(nextColObj.id))
                          .map((c) => c.name);
                        if (matching.length > 0 && !matching.includes(punchCourse)) {
                          setPunchCourse(matching[0]);
                        }
                      }
                    }}
                    className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                  >
                    {punchCollege && !collegeOptions.includes(punchCollege) && (
                      <option value={punchCollege}>{punchCollege}</option>
                    )}
                    {collegeOptions.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Preferred Course
                  </label>
                  <select
                    value={punchCourse}
                    onChange={(e) => setPunchCourse(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                  >
                    {punchCourse && !availableCourses.includes(punchCourse) && (
                      <option value={punchCourse}>{punchCourse}</option>
                    )}
                    {availableCourses.map((crs) => (
                      <option key={crs} value={crs}>
                        {crs}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Punch Call Status & Lead Record Card */}
            <form
              onSubmit={handlePunchRecord}
              className="rounded-xl border border-rose-200 bg-rose-50/35 p-3.5 sm:p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-[#8B1E1E]">
                    Punch Call Status & Lead Record
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Log call outcome, update lead status & save activity
                  </p>
                </div>
                <a
                  href={`tel:${lead.mobile}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors shrink-0"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Dial</span>
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Call Status / Disposition
                  </label>
                  <select
                    value={punchCallStatus}
                    onChange={(e) => setPunchCallStatus(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                  >
                    <option value="Connected - Discussion Done">Connected - Discussion Done</option>
                    <option value="Connected - Asked for Callback">Connected - Asked for Callback</option>
                    <option value="Connected - Scheduled Campus Visit">Connected - Scheduled Campus Visit</option>
                    <option value="Ringing - No Answer">Ringing - No Answer</option>
                    <option value="Busy / Call Rejected">Busy / Call Rejected</option>
                    <option value="Wrong Number / Invalid">Wrong Number / Invalid</option>
                    <option value="Direct Lead Record Update">Direct Lead Record Update</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Lead Status
                  </label>
                  <select
                    value={punchLeadStatus}
                    onChange={(e) => setPunchLeadStatus(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                  >
                    {Object.values(LEAD_STATUSES)
                      .filter((s) => !(s.adminOnly && currentRoleKey === "COUNSELLOR"))
                      .map((status) => (
                        <option key={status.id} value={status.id}>
                          {status.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Next Follow-up Date (Optional)
                  </label>
                  <Input
                    type="date"
                    value={punchNextDate}
                    onChange={(e) => setPunchNextDate(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Call / Lead Record Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="Fee discussed, callback tomorrow..."
                    value={punchNotes}
                    onChange={(e) => setPunchNotes(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" size="sm" className="h-8 text-xs font-semibold gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  <span>Punch Call & Record</span>
                </Button>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Activity Audit Trail
                </h3>
                <p className="text-xs text-slate-500">
                  Complete event log from punch date to current status
                </p>
              </div>
              {lead.source && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-[11px] font-semibold text-[#8B1E1E] border border-rose-200">
                  Source: {getSourceIntegrationLabel(lead.source)}
                </span>
              )}
            </div>

            {(!lead.timeline || lead.timeline.length === 0) ? (
              <div className="text-center py-6 text-slate-400 text-xs">
                No audit trail activity recorded yet. Punch a call or record above.
              </div>
            ) : (
              <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {lead.timeline.map((item, idx) => (
                  <div key={idx} className="relative group">
                    {/* Timeline Node Dot */}
                    <div className="absolute -left-6 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-100 ring-4 ring-white text-[#8B1E1E]">
                      <Activity className="h-2.5 w-2.5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-xs font-semibold text-slate-900">
                            {item.event}
                          </h4>
                          {item.actor && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-medium text-slate-600 border border-slate-200/80">
                              {item.actor}
                            </span>
                          )}
                          {item.source && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-50 text-[10px] font-medium text-[#8B1E1E] border border-rose-200/80">
                              {item.source}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {formatDate(item.date)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {item.detail}
                      </p>
                      {item.recaptureDetails && (
                        <div className="mt-2 overflow-x-auto rounded-lg border border-orange-200 bg-orange-50/40">
                          <table className="w-full text-left text-[11px] border-collapse">
                            <thead className="bg-orange-100/70 text-orange-900">
                              <tr>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Name</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Phone</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Email</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">University</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Course</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Website URL</th>
                                <th className="px-2.5 py-1 font-semibold border-b border-orange-200 whitespace-nowrap">Source</th>
                              </tr>
                            </thead>
                            <tbody className="bg-white text-slate-700">
                              <tr>
                                <td className="px-2.5 py-1.5 whitespace-nowrap font-medium text-slate-900">{item.recaptureDetails.name || "—"}</td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap font-mono">{item.recaptureDetails.mobile || "—"}</td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap">{item.recaptureDetails.email || "—"}</td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap">{item.recaptureDetails.college || "—"}</td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap">{item.recaptureDetails.course || "—"}</td>
                                <td className="px-2.5 py-1.5 max-w-[180px] truncate">
                                  {item.recaptureDetails.websiteUrl ? (
                                    /^https?:\/\//i.test(item.recaptureDetails.websiteUrl) ? (
                                      <a
                                        href={item.recaptureDetails.websiteUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#8B1E1E] underline"
                                      >
                                        {item.recaptureDetails.websiteUrl}
                                      </a>
                                    ) : (
                                      item.recaptureDetails.websiteUrl
                                    )
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap">{item.recaptureDetails.source || item.source || "—"}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* NOTES TAB */}
        {activeTab === "notes" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Internal Counsellor Notes
              </h3>
              <p className="text-xs text-slate-500">
                Private notes visible to counsellors, unit heads, and admin
              </p>
            </div>

            {/* Note Composer */}
            <form onSubmit={handleSaveNote} className="space-y-2">
              <textarea
                rows={3}
                required
                placeholder="Write internal consultation notes or parent feedback..."
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-800 shadow-2xs placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#8B1E1E]"
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm" className="gap-1.5 h-8 text-xs font-semibold">
                  <Send className="h-3 w-3" />
                  <span>Post Note</span>
                </Button>
              </div>
            </form>

            {/* Notes list */}
            {lead.notes?.length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-xs">
                No notes logged yet. Add one above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {lead.notes?.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-slate-400 mb-1 text-[11px]">
                      <span className="font-semibold text-slate-800">
                        {n.author}
                      </span>
                      <span>{formatDate(n.date)}</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed font-normal">
                      {n.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* WHATSAPP CHAT TAB */}
        {canUseWhatsAppTab && activeTab === "whatsapp" && (
          <LeadWhatsAppChatTab key={lead.id} lead={lead} />
        )}

        {/* AI SALES PITCH TAB */}
        {canUseSalesPitchTab && activeTab === "sales_pitch" && (
          <LeadSalesPitchTab key={lead.id} lead={lead} />
        )}

        {/* EMI CALCULATOR TAB */}
        {activeTab === "emi" && <EmiCalculatorPanel />}

        {/* REFERRALS TAB */}
        {activeTab === "referrals" && (
          <ReferralsTab
            lead={lead}
            onViewRelatedLead={onViewRelatedLead}
          />
        )}

        {/* EMAIL TAB */}
        {canUseEmailTab && activeTab === "email" && (
          <LeadEmailTab key={lead.id} lead={lead} />
        )}

        {/* REVENUE TAB */}
        {canUseRevenueTab && activeTab === "revenue" && (
          <LeadRevenueTab
            key={lead.id}
            lead={lead}
            collegeOptions={collegeOptions}
            courseOptions={courseOptions}
            onApproved={(id) => {
              if (id) setLockedLeadIds((prev) => ({ ...prev, [id]: true }));
            }}
          />
        )}

        {/* APS PORTAL TAB */}
        {activeTab === "aps" && (
          <div className="relative w-full h-[70vh] min-h-[480px] rounded-xl overflow-hidden border border-slate-200 bg-[#1a0507]">
            <iframe
              src={(
                process.env.NEXT_PUBLIC_APS_URL ||
                "https://aps.comparedegree.com"
              ).replace(/\/+$/, "")}
              title="APS Portal"
              className="w-full h-full border-0 block"
              allow="clipboard-read; clipboard-write; fullscreen"
            />
          </div>
        )}
      </SheetContent>

      {/* Footer */}
      <SheetFooter>
        {canDelete && (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              onDeleteLead(lead);
              onOpenChange(false);
            }}
            className="gap-1.5 h-8 text-xs mr-auto"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Record</span>
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenChange(false)}
          className="h-8 text-xs"
        >
          Close Panel
        </Button>
      </SheetFooter>
    </Sheet>
  );
}
