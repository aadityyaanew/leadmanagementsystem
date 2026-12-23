"use client";

import React, { useState, useMemo } from "react";
import { useLeads } from "@/hooks/useLeads";
import { useAuth } from "@/hooks/useAuth";
import {
  Phone,
  Mail,
  MapPin,
  Calendar,
  Clock,
  Copy,
  Edit2,
  Trash2,
  Plus,
  Send,
  Star,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  RefreshCw,
  ArrowLeft,
  X,
  CheckSquare,
  FileText,
  Globe,
  Check,
  UserCheck,
  AlertTriangle,
  MessageCircle,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { EmiCalculatorPanel } from "@/components/common/EmiCalculatorModal";
import { ReferralsTab } from "./ReferralsTab";
import { LeadEmailTab } from "./LeadEmailTab";
import { LeadRevenueTab } from "./LeadRevenueTab";
import { LeadWhatsAppChatTab } from "../whatsapp/LeadWhatsAppChatTab";
import { LeadSalesPitchTab } from "./LeadSalesPitchTab";
import { TransferLeadModal } from "./TransferLeadModal";
import { UpdateLeadStageModal } from "./UpdateLeadStageModal";
import {
  LEAD_STATUSES,
  STATUS_COLOR_PRESETS,
  getLeadStatus,
  getSourceIntegrationLabel,
} from "@/lib/constants";
import { formatDate, getInitials, cn } from "@/lib/utils";

function getWhatsAppUrl(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

function groupTimelineByMonth(events = []) {
  const groups = [];
  const map = new Map();

  for (const ev of events) {
    const d = ev.date ? new Date(ev.date) : new Date();
    const label = isNaN(d.getTime())
      ? "Recent"
      : d.toLocaleDateString("en-US", { month: "short", year: "numeric" }).replace(" ", ", ");
    if (!map.has(label)) {
      const group = { label, items: [] };
      map.set(label, group);
      groups.push(group);
    }
    map.get(label).items.push(ev);
  }

  return groups;
}

function getEventIcon(eventTitle = "") {
  const lower = eventTitle.toLowerCase();
  if (lower.includes("portal") || lower.includes("website") || lower.includes("punched")) {
    return Globe;
  }
  if (lower.includes("call") || lower.includes("contact")) {
    return Phone;
  }
  if (lower.includes("assign") || lower.includes("counsellor")) {
    return UserCheck;
  }
  if (lower.includes("email")) {
    return Mail;
  }
  if (lower.includes("viewed") || lower.includes("opened")) {
    return Eye;
  }
  if (lower.includes("note") || lower.includes("form")) {
    return FileText;
  }
  return CheckSquare;
}

export function DesktopLeadDetailView({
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
  counsellorOptions = [],
  collegeOptions = [],
  courseOptions = [],
  unitOptions = [],
  rawCounsellors = [],
  statusOptions = [],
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
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isRevenueLocked =
    Number(lead?.revenue_locked) === 1 || Boolean(lockedLeadIds[lead?.id]);
  const isStatusLocked = isRevenueLocked && currentRoleKey !== "ADMIN";
  const [activeTab, setActiveTab] = useState("activity");
  const [propertiesOpen, setPropertiesOpen] = useState(true);
  const [activityFilter, setActivityFilter] = useState("all");
  const [dateOrder, setDateOrder] = useState("desc");
  const [copiedField, setCopiedField] = useState("");
  const [starred, setStarred] = useState(false);

  // Tasks / Follow-up form
  const [showAddFollowUp, setShowAddFollowUp] = useState(false);
  const [followUpMode, setFollowUpMode] = useState("Phone Call");
  const [followUpOutcome, setFollowUpOutcome] = useState("");
  const [followUpNextDate, setFollowUpNextDate] = useState("");
  const [followUpStatusUpdate, setFollowUpStatusUpdate] = useState("");

  // Note form
  const [newNoteText, setNewNoteText] = useState("");

  // Lead Stage & mandatory Sub-Stage update flow
  const [pendingStatus, setPendingStatus] = useState(null);
  const [pendingSubStage, setPendingSubStage] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [statusNoteError, setStatusNoteError] = useState("");

  const timelineEvents = useMemo(() => {
    const raw = Array.isArray(lead?.timeline) ? [...lead.timeline] : [];
    const filtered = raw.filter((ev) => {
      if (activityFilter === "all") return true;
      const title = (ev.event || "").toLowerCase();
      if (activityFilter === "calls") return title.includes("call") || title.includes("follow");
      if (activityFilter === "assignments") return title.includes("assign") || title.includes("counsellor");
      if (activityFilter === "status") return title.includes("status");
      if (activityFilter === "notes") return title.includes("note");
      if (activityFilter === "email") {
        return ev.source === "SMTP Email" || title.includes("email");
      }
      if (activityFilter === "recaptured") {
        return Boolean(ev.recaptureDetails) || title.includes("re-captured") || title.includes("recaptured");
      }
      if (activityFilter === "views") {
        return ev.source === "Lead Access" || title.includes("lead viewed");
      }
      if (activityFilter === "website") {
        return (
          ev.source === "Website Tracker" ||
          title.includes("website activity") ||
          title.includes("visited") ||
          title.includes("blog")
        );
      }
      return true;
    });

    filtered.sort((a, b) => {
      const ta = new Date(a.date || 0).getTime();
      const tb = new Date(b.date || 0).getTime();
      return dateOrder === "asc" ? ta - tb : tb - ta;
    });

    return filtered;
  }, [lead, activityFilter, dateOrder]);

  const groupedTimeline = useMemo(
    () => groupTimelineByMonth(timelineEvents),
    [timelineEvents]
  );

  if (!open || !lead) return null;

  const effectiveStatuses =
    statusOptions.length > 0
      ? statusOptions.map((st) => ({
          ...(STATUS_COLOR_PRESETS[st.color_key] || STATUS_COLOR_PRESETS.blue),
          id: st.name,
          label: st.name,
          adminOnly: Boolean(st.admin_only),
          subStages: Array.isArray(st.sub_stages) ? st.sub_stages : [],
        }))
      : Object.values(LEAD_STATUSES).map((s) => ({ ...s, subStages: [] }));

  const pendingStageObj = pendingStatus
    ? effectiveStatuses.find(
        (s) => String(s.id).toLowerCase() === String(pendingStatus).toLowerCase()
      )
    : null;
  const pendingSubStageOptions = Array.isArray(pendingStageObj?.subStages)
    ? pendingStageObj.subStages
    : [];

  const statusObj =
    effectiveStatuses.find(
      (s) => String(s.id).toLowerCase() === String(lead.status || "").toLowerCase()
    ) || getLeadStatus(lead.status);
  const whatsappUrl = getWhatsAppUrl(lead.mobile);
  const followUps = Array.isArray(lead.followUps) ? lead.followUps : [];
  const notes = Array.isArray(lead.notes) ? lead.notes : [];
  const relatedLeads = allLeads.filter(
    (l) =>
      l.id !== lead.id &&
      (l.duplicateOfId === lead.id || lead.duplicateOfId === l.id)
  );

  const handleCopy = (val, key) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(""), 1500);
  };

  const handleFollowUpSubmit = (e) => {
    e.preventDefault();
    if (!followUpOutcome.trim()) return;
    onAddFollowUp?.(lead.id, {
      mode: followUpMode,
      outcome: followUpOutcome.trim(),
      nextDate: followUpNextDate || null,
      statusUpdate: followUpStatusUpdate || null,
    });
    setFollowUpOutcome("");
    setFollowUpNextDate("");
    setFollowUpStatusUpdate("");
    setShowAddFollowUp(false);
  };

  const handleNoteSubmit = (e) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;
    onAddNote?.(lead.id, newNoteText.trim());
    setNewNoteText("");
  };

  return (
    <div className="fixed inset-0 z-40 bg-[#FBFBFC] flex flex-col overflow-hidden">
      {/* Top Bar */}
      <div className="h-16 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center pr-3 border-r border-slate-200">
            <img
              src="/logo.jpeg"
              alt="Compare Degree"
              className="h-[52px] w-auto object-contain mix-blend-multiply"
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to CRM Leads
          </button>
          <span className="text-slate-300">|</span>
          <span className="text-xs font-mono text-slate-500">{lead.id}</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onEditLead?.(lead)}
            className="h-8 text-xs gap-1.5"
          >
            <Edit2 className="h-3.5 w-3.5" />
            Edit Lead
          </Button>
          {canDelete && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDeleteLead?.(lead)}
              className="h-8 text-xs gap-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Body */}
      <div className="flex-1 flex gap-4 p-4 overflow-hidden">
        {/* LEFT SIDEBAR */}
        <aside className="w-[320px] shrink-0 overflow-y-auto space-y-3 pr-1">
          {/* Profile Header Card */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="h-14 bg-gradient-to-r from-[#8B1E1E] to-[#6D1414] relative px-4 flex items-center justify-end">
              <span className="text-[11px] font-medium text-white/85">
                {getSourceIntegrationLabel(lead.source)}
              </span>
            </div>
            <div className="px-4 pb-4 -mt-7 relative">
              <div className="flex items-end justify-between mb-2">
                <div className="relative">
                  <div className="h-14 w-14 rounded-xl bg-[#FDF2F2] border-2 border-white shadow-md flex items-center justify-center text-lg font-bold text-[#8B1E1E]">
                    {getInitials(lead.name)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStarred((s) => !s)}
                    className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-white border border-slate-200 flex items-center justify-center shadow-xs cursor-pointer"
                    title="Star lead"
                  >
                    <Star
                      className={cn(
                        "h-3 w-3",
                        starred ? "fill-amber-400 text-amber-400" : "text-slate-400"
                      )}
                    />
                  </button>
                </div>
              </div>

              <h2 className="text-base font-bold text-slate-900 leading-tight">
                {lead.name}
              </h2>
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                <span
                  className={cn(
                    "inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border",
                    statusObj.bg,
                    statusObj.color,
                    statusObj.border
                  )}
                >
                  {lead.status || "New Lead"}
                </span>
              </div>

              {/* Quick Action Grid */}
              <div className="mt-4 grid grid-cols-3 border border-slate-200 rounded-lg overflow-hidden divide-x divide-y divide-slate-200 text-[11px] font-medium text-slate-600">
                {whatsappUrl ? (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-emerald-50 hover:text-emerald-700 transition-colors cursor-pointer"
                    title="Chat on WhatsApp"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-600" />
                    <span>WhatsApp</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="py-2.5 px-1 flex flex-col items-center gap-1 text-slate-300 cursor-not-allowed"
                    title="No valid phone number"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>WhatsApp</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("tasks");
                    setShowAddFollowUp(true);
                  }}
                  className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-[#FDF2F2] hover:text-[#8B1E1E] transition-colors cursor-pointer"
                >
                  <CheckSquare className="h-4 w-4 text-[#8B1E1E]" />
                  <span>Tasks</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickContact?.(lead, "call")}
                  className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-[#FDF2F2] hover:text-[#8B1E1E] transition-colors cursor-pointer"
                >
                  <Phone className="h-4 w-4 text-[#8B1E1E]" />
                  <span>Log Call</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickContact?.(lead, "email")}
                  className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-[#FDF2F2] hover:text-[#8B1E1E] transition-colors cursor-pointer"
                >
                  <Mail className="h-4 w-4 text-[#8B1E1E]" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("notes")}
                  className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-[#FDF2F2] hover:text-[#8B1E1E] transition-colors cursor-pointer"
                >
                  <FileText className="h-4 w-4 text-[#8B1E1E]" />
                  <span>Notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditLead?.(lead)}
                  className="py-2.5 px-1 flex flex-col items-center gap-1 hover:bg-[#FDF2F2] hover:text-[#8B1E1E] transition-colors cursor-pointer"
                >
                  <Edit2 className="h-4 w-4 text-[#8B1E1E]" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          </div>

          {/* Contact Info Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-xs text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#8B1E1E] font-medium min-w-0">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{lead.mobile || "No phone"}</span>
              </div>
              {lead.mobile && (
                <div className="flex items-center gap-1.5">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 hover:text-emerald-700"
                      title="Open in WhatsApp"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(lead.mobile, "mobile")}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Copy phone"
                  >
                    {copiedField === "mobile" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#8B1E1E] font-medium min-w-0">
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{lead.email || "No email"}</span>
              </div>
              {lead.email && (
                <button
                  type="button"
                  onClick={() => handleCopy(lead.email, "email")}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  title="Copy email"
                >
                  {copiedField === "email" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-slate-600">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="truncate">{lead.center || "Unassigned Unit"}</span>
            </div>
          </div>

          {/* Collapsible Lead Properties */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50">
              <button
                type="button"
                onClick={() => setPropertiesOpen((v) => !v)}
                className="flex items-center gap-2 flex-1 text-left cursor-pointer"
              >
                {propertiesOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-500" />
                )}
                Lead Properties
              </button>
              <button
                type="button"
                onClick={() => onEditLead?.(lead)}
                className="p-1 text-slate-400 hover:text-[#8B1E1E] rounded cursor-pointer"
                title="Edit Lead Properties"
              >
                <Edit2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {propertiesOpen && (
              <div className="px-4 pb-4 space-y-3 border-t border-slate-100 pt-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Course</label>
                  <select
                    value={lead.course || ""}
                    onChange={(e) =>
                      onAcademicChange?.(lead.id, {
                        college: lead.college || "",
                        course: e.target.value,
                      })
                    }
                    className="w-full h-8 px-2 rounded-md border border-slate-200 text-xs bg-white outline-none focus:border-[#8B1E1E]"
                  >
                    <option value="">Not specified</option>
                    {lead.course && !courseOptions.includes(lead.course) && (
                      <option value={lead.course}>{lead.course}</option>
                    )}
                    {courseOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">College</label>
                  <select
                    value={lead.college || ""}
                    onChange={(e) =>
                      onAcademicChange?.(lead.id, {
                        college: e.target.value,
                        course: lead.course || "",
                      })
                    }
                    className="w-full h-8 px-2 rounded-md border border-slate-200 text-xs bg-white outline-none focus:border-[#8B1E1E]"
                  >
                    <option value="">Not specified</option>
                    {lead.college && !collegeOptions.includes(lead.college) && (
                      <option value={lead.college}>{lead.college}</option>
                    )}
                    {collegeOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] text-slate-500">Lead Stage &amp; Sub-Stage</label>
                    {isStatusLocked ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Locked
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStageModalOpen(true)}
                        className="text-[10px] font-semibold text-[#8B1E1E] hover:underline cursor-pointer"
                      >
                        Update Stage
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isStatusLocked}
                    onClick={() => setStageModalOpen(true)}
                    className="w-full px-2.5 py-2 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 disabled:opacity-60 disabled:cursor-not-allowed text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <span className={cn("h-2 w-2 rounded-full", statusObj.dot)} />
                        {lead.status || "New Lead"}
                      </span>
                      {!isStatusLocked && (
                        <span className="text-[10px] font-semibold text-[#8B1E1E]">Change</span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] flex items-center gap-1.5">
                      <span className="text-slate-400">Sub-Stage:</span>
                      {lead.sub_stage ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-[#8B1E1E] border border-rose-200 font-semibold text-[10px]">
                          {lead.sub_stage}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic text-[10px]">Not set</span>
                      )}
                    </div>
                  </button>
                </div>

                {(() => {
                  const assignedObj =
                    rawCounsellors.find(
                      (c) =>
                        (lead.counsellor_id && Number(c.id) === Number(lead.counsellor_id)) ||
                        (lead.counsellor &&
                          String(c.name || "").trim().toLowerCase() ===
                            String(lead.counsellor).trim().toLowerCase())
                    ) || null;
                  const ownerUnit = assignedObj
                    ? unitOptions.find(
                        (u) =>
                          (assignedObj.unit_id &&
                            Number(u.id) === Number(assignedObj.unit_id)) ||
                          Number(u.head_user_id) === Number(assignedObj.id)
                      ) || null
                    : null;
                  const resolvedUnit =
                    ownerUnit ||
                    unitOptions.find((u) => Number(u.id) === Number(lead.unit_id)) ||
                    (lead.center
                      ? unitOptions.find(
                          (u) =>
                            String(u.name || "").trim().toLowerCase() ===
                            String(lead.center).trim().toLowerCase()
                        )
                      : null);
                  const displayUnitName =
                    ownerUnit?.name ||
                    assignedObj?.unit_name ||
                    resolvedUnit?.name ||
                    lead.center ||
                    "Unassigned";
                  const unitHeadName =
                    resolvedUnit?.head_name ||
                    (assignedObj?.role === "UnitHead" ? assignedObj.name : null);

                  return (
                    <>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] text-slate-500">
                            Unit / Center
                          </label>
                          {currentRoleKey === "ADMIN" && onTransferLead && (
                            <button
                              type="button"
                              onClick={() => setTransferModalOpen(true)}
                              className="text-[10px] font-semibold text-[#8B1E1E] hover:underline cursor-pointer"
                            >
                              Transfer Lead
                            </button>
                          )}
                        </div>
                        <div className="font-medium text-slate-800">
                          {displayUnitName}
                        </div>
                        {unitHeadName && (
                          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
                            <span>Unit Head:</span>
                            <span className="font-semibold text-purple-700">
                              {unitHeadName}
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Assigned Counsellor
                        </label>
                        {currentRoleKey === "ADMIN" && onTransferLead ? (
                          <button
                            type="button"
                            onClick={() => setTransferModalOpen(true)}
                            className="w-full h-8 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-xs font-medium text-slate-800 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="truncate">{lead.counsellor || "Unassigned"}</span>
                            <span className="text-[10px] font-semibold text-[#8B1E1E]">Change</span>
                          </button>
                        ) : canAssignCounsellor ? (
                          <select
                            value={lead.counsellor || ""}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              onCounsellorChange?.(lead.id, nextName);
                              if (currentRoleKey === "ADMIN" && onUnitChange && nextName) {
                                const nextObj = rawCounsellors.find(
                                  (c) =>
                                    String(c.name || "").trim().toLowerCase() ===
                                    String(nextName).trim().toLowerCase()
                                );
                                if (nextObj?.unit_id) {
                                  const nextUnit = unitOptions.find(
                                    (u) => Number(u.id) === Number(nextObj.unit_id)
                                  );
                                  if (nextUnit && Number(nextUnit.id) !== Number(lead.unit_id)) {
                                    onUnitChange(lead.id, nextUnit);
                                  }
                                }
                              }
                            }}
                            className="w-full h-8 px-2 rounded-md border border-slate-200 text-xs bg-white outline-none focus:border-[#8B1E1E]"
                          >
                            <option value="">Unassigned</option>
                            {rawCounsellors.length > 0
                              ? rawCounsellors.map((c) => {
                                  const unitObj = c.unit_id
                                    ? unitOptions.find((u) => Number(u.id) === Number(c.unit_id))
                                    : unitOptions.find((u) => Number(u.head_user_id) === Number(c.id));
                                  const unitLabel = c.unit_name || unitObj?.name || "No Unit";
                                  return (
                                    <option key={c.id} value={c.name}>
                                      {c.name} — {unitLabel}
                                    </option>
                                  );
                                })
                              : counsellorOptions.map((c, idx) => (
                                  <option key={`${c}-${idx}`} value={c}>
                                    {c}
                                  </option>
                                ))}
                          </select>
                        ) : (
                          <div className="font-medium text-slate-800">
                            {lead.counsellor || "Unassigned"}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}

                <div>
                  <div className="text-[11px] text-slate-500">Punch Date</div>
                  <div className="font-medium text-slate-800 mt-0.5">
                    {formatDate(lead.punchDate)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Metric Tiles */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
              <div className="text-sm font-bold text-slate-900">
                {lead.duplicateCount || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Recaptured</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
              <div className="text-xs font-bold text-slate-900 font-mono truncate">
                {lead.id}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Lead Number</div>
            </div>
          </div>

          {/* Source Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
            <div className="text-xs font-semibold text-slate-800 truncate">
              {lead.source || "Direct Entry"}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Lead Source</div>
          </div>
        </aside>

        {/* RIGHT MAIN PANEL */}
        <main className="flex-1 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden shadow-xs">
          {/* Top Tabs */}
          <div className="border-b-2 border-rose-100 bg-rose-50/35 px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "activity", label: "Activity History" },
                ...(canUseWhatsAppTab ? [{ id: "whatsapp", label: "WhatsApp Chat" }] : []),
                ...(canUseSalesPitchTab ? [{ id: "sales_pitch", label: "Sales Pitch" }] : []),
                { id: "details", label: "Lead Details" },
                { id: "tasks", label: "Tasks", count: followUps.length },
                { id: "notes", label: "Notes", count: notes.length },
                { id: "emi", label: "EMI Calculator" },
                {
                  id: "referrals",
                  label: "Referrals",
                  count: allLeads.filter(
                    (l) => l.referred_by_lead_id === lead.id
                  ).length,
                },
                ...(canUseEmailTab ? [{ id: "email", label: "Email" }] : []),
                ...(canUseRevenueTab ? [{ id: "revenue", label: "Revenue" }] : []),
                { id: "aps", label: "APS Portal" },
              ].map((t) => {
                const isActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer",
                      isActive
                        ? "bg-[#8B1E1E] text-white shadow-sm"
                        : "bg-white/80 text-slate-700 border border-slate-200/80 hover:border-rose-300 hover:bg-rose-50 hover:text-[#8B1E1E]"
                    )}
                  >
                    <span>{t.label}</span>
                    {typeof t.count === "number" && t.count > 0 && (
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none",
                          isActive
                            ? "bg-white text-[#8B1E1E]"
                            : "bg-[#8B1E1E] text-white"
                        )}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isRefreshing}
                onClick={async () => {
                  if (!onRefresh) {
                    window.location.reload();
                    return;
                  }
                  setIsRefreshing(true);
                  try {
                    await onRefresh();
                  } finally {
                    setIsRefreshing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-[12px] font-bold text-[#8B1E1E] hover:bg-[#8B1E1E] hover:text-white transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
                title="Refresh lead details"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
                <span>{isRefreshing ? "Refreshing…" : "Refresh"}</span>
              </button>
            </div>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === "activity" && (
              <div className="max-w-4xl">
                {/* Filter Pills */}
                <div className="flex items-center gap-2.5 mb-6">
                  <select
                    value={activityFilter}
                    onChange={(e) => setActivityFilter(e.target.value)}
                    className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white outline-none focus:border-[#8B1E1E]"
                  >
                    <option value="all">Activity Type: All</option>
                    <option value="calls">Calls & Follow-ups</option>
                    <option value="assignments">Assignments</option>
                    <option value="status">Status Changes</option>
                    <option value="notes">Notes</option>
                    <option value="email">Emails Sent</option>
                    <option value="recaptured">Recaptured Leads</option>
                    <option value="views">Lead Views</option>
                    <option value="website">Website Activity</option>
                  </select>

                  <select
                    value={dateOrder}
                    onChange={(e) => setDateOrder(e.target.value)}
                    className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white outline-none focus:border-[#8B1E1E]"
                  >
                    <option value="desc">Date: Newest First</option>
                    <option value="asc">Date: Oldest First</option>
                  </select>
                </div>

                {groupedTimeline.length === 0 ? (
                  <div className="text-center py-12 text-sm text-slate-500">
                    No activity events recorded yet.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {groupedTimeline.map((group) => (
                      <div key={group.label}>
                        <div className="text-xs font-semibold text-slate-700 mb-4">
                          {group.label}
                        </div>

                        <div className="relative pl-10 space-y-4 before:content-[''] before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                          {group.items.map((ev, idx) => {
                            const Icon = getEventIcon(ev.event);
                            return (
                              <div key={idx} className="relative">
                                <div className="absolute -left-10 top-3 h-8 w-8 rounded-lg bg-[#FDF2F2] border border-rose-200 flex items-center justify-center text-[#8B1E1E]">
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-slate-300 transition-colors">
                                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#8B1E1E]">
                                    <span>{ev.event || "Lead Event"}</span>
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  </div>
                                  {ev.detail && (
                                    <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap leading-relaxed">
                                      {ev.detail}
                                    </p>
                                  )}
                                  {ev.recaptureDetails && (
                                    <div className="mt-3 overflow-x-auto rounded-lg border border-orange-200 bg-orange-50/40">
                                      <table className="w-full text-left text-xs border-collapse">
                                        <thead className="bg-orange-100/70 text-orange-900">
                                          <tr>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Name</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Phone Number</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Email</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">University</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Course</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Website URL</th>
                                            <th className="px-3 py-1.5 font-semibold border-b border-orange-200 whitespace-nowrap">Source</th>
                                          </tr>
                                        </thead>
                                        <tbody className="bg-white text-slate-700">
                                          <tr>
                                            <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-900">
                                              {ev.recaptureDetails.name || "—"}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap font-mono">
                                              {ev.recaptureDetails.mobile || "—"}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                              {ev.recaptureDetails.email || "—"}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                              {ev.recaptureDetails.college || "—"}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                              {ev.recaptureDetails.course || "—"}
                                            </td>
                                            <td className="px-3 py-2 max-w-[220px] truncate">
                                              {ev.recaptureDetails.websiteUrl ? (
                                                /^https?:\/\//i.test(ev.recaptureDetails.websiteUrl) ? (
                                                  <a
                                                    href={ev.recaptureDetails.websiteUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[#8B1E1E] underline hover:opacity-80"
                                                    title={ev.recaptureDetails.websiteUrl}
                                                  >
                                                    {ev.recaptureDetails.websiteUrl}
                                                  </a>
                                                ) : (
                                                  ev.recaptureDetails.websiteUrl
                                                )
                                              ) : (
                                                "—"
                                              )}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[11px] font-semibold">
                                                {ev.recaptureDetails.source || ev.source || "—"}
                                              </span>
                                            </td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                  <div className="text-[11px] text-slate-400 mt-2 flex items-center gap-2">
                                    <span>Added by {ev.actor || "System"}</span>
                                    <span>|</span>
                                    <span>{formatDate(ev.date)}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "details" && (
              <div className="max-w-3xl space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">Full Name</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.name}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">Mobile</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.mobile || "N/A"}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">Email</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.email || "N/A"}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">Lead Source</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.source || "Direct Entry"}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">Course</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.course || "Not specified"}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-[11px] text-slate-500">College</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{lead.college || "Not specified"}</div>
                  </div>
                </div>

                {relatedLeads.length > 0 && (
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
                    <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" />
                      Related / Duplicate Leads ({relatedLeads.length})
                    </div>
                    <div className="space-y-1.5">
                      {relatedLeads.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onViewRelatedLead?.(rel)}
                          className="w-full text-left px-3 py-2 rounded-lg bg-white border border-amber-200 text-xs flex items-center justify-between hover:bg-amber-50 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-800">
                            {rel.name} ({rel.id})
                          </span>
                          <span className="text-slate-500">{rel.source}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "tasks" && (
              <div className="max-w-3xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Follow-ups & Tasks ({followUps.length})
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowAddFollowUp((v) => !v)}
                    className="h-8 text-xs gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Task / Follow-up
                  </Button>
                </div>

                {showAddFollowUp && (
                  <form
                    onSubmit={handleFollowUpSubmit}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={followUpMode}
                        onChange={(e) => setFollowUpMode(e.target.value)}
                        className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        <option value="Phone Call">Phone Call</option>
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="Email">Email</option>
                        <option value="In-person Meeting">In-person Meeting</option>
                      </select>
                      <Input
                        type="datetime-local"
                        value={followUpNextDate}
                        onChange={(e) => setFollowUpNextDate(e.target.value)}
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <Input
                      required
                      placeholder="Outcome / task summary..."
                      value={followUpOutcome}
                      onChange={(e) => setFollowUpOutcome(e.target.value)}
                      className="h-9 text-xs bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowAddFollowUp(false)}
                        className="h-8 text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        className="h-8 text-xs bg-[#8B1E1E] hover:bg-[#6D1414]"
                      >
                        Save Follow-up
                      </Button>
                    </div>
                  </form>
                )}

                {followUps.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-500">
                    No follow-ups logged yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {followUps.map((fu, i) => (
                      <div
                        key={i}
                        className="p-4 rounded-xl border border-slate-200 bg-white space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#8B1E1E]">
                            {fu.mode || "Follow-up"}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDate(fu.date)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">{fu.outcome}</p>
                        {fu.nextDate && (
                          <div className="text-[11px] text-amber-700 flex items-center gap-1 pt-1">
                            <Calendar className="h-3 w-3" />
                            Next: {formatDate(fu.nextDate)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "notes" && (
              <div className="max-w-3xl space-y-4">
                <form onSubmit={handleNoteSubmit} className="flex gap-2">
                  <Input
                    placeholder="Write an internal note about this lead..."
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-9 px-4 text-xs gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Add Note
                  </Button>
                </form>

                {notes.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-500">
                    No internal notes yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notes.map((n, i) => (
                      <div
                        key={i}
                        className="p-4 rounded-xl border border-slate-200 bg-white space-y-1"
                      >
                        <p className="text-xs text-slate-800 whitespace-pre-wrap">
                          {n.text || n.note || String(n)}
                        </p>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2">
                          <span>{n.author || "Counsellor"}</span>
                          {n.date && (
                            <>
                              <span>•</span>
                              <span>{formatDate(n.date)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {canUseWhatsAppTab && activeTab === "whatsapp" && (
              <LeadWhatsAppChatTab key={lead.id} lead={lead} />
            )}

            {canUseSalesPitchTab && activeTab === "sales_pitch" && (
              <LeadSalesPitchTab key={lead.id} lead={lead} />
            )}

            {activeTab === "emi" && (
              <div className="max-w-3xl">
                <EmiCalculatorPanel />
              </div>
            )}

            {activeTab === "referrals" && (
              <ReferralsTab
                lead={lead}
                collegeOptions={collegeOptions}
                courseOptions={courseOptions}
                onViewRelatedLead={onViewRelatedLead}
              />
            )}

            {canUseEmailTab && activeTab === "email" && (
              <LeadEmailTab key={lead.id} lead={lead} />
            )}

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

            {activeTab === "aps" && (
              <div className="relative w-full h-[calc(100vh-11rem)] min-h-[560px] rounded-xl overflow-hidden border border-slate-200 bg-[#1a0507]">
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
          </div>
        </main>
      </div>

      <TransferLeadModal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        lead={lead}
        unitOptions={unitOptions}
        rawCounsellors={rawCounsellors}
        onConfirmTransfer={onTransferLead}
      />

      <UpdateLeadStageModal
        open={stageModalOpen}
        onClose={() => setStageModalOpen(false)}
        lead={lead}
        statusOptions={effectiveStatuses}
        currentRoleKey={currentRoleKey}
        onConfirm={onStatusChange}
      />
    </div>
  );
}
