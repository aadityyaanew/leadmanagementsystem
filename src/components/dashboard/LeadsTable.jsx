"use client";

import React, { useState, useEffect } from "react";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Phone,
  Mail,
  MoreHorizontal,
  Eye,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Copy,
  GraduationCap,
  MessageCircle,
  GripVertical,
  ArrowRightLeft,
} from "lucide-react";
import { TransferLeadModal } from "./TransferLeadModal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tooltip } from "@/components/ui/Tooltip";
import { DropdownMenu, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/Dropdown";
import { LEAD_STATUSES, COUNSELLORS, STATUS_COLOR_PRESETS, getLeadStatus } from "@/lib/constants";
import { formatDate, formatRelativeTime, getInitials, cn, maskPhone, maskEmail, getLastActivityDate } from "@/lib/utils";

const DEFAULT_COLUMN_ORDER = [
  "name",
  "punchDate",
  "lastActivity",
  "mobile",
  "email",
  "college",
  "course",
  "leadType",
  "counsellor",
  "status",
];
const COLUMN_ORDER_STORAGE_KEY = "crm_leads_table_column_order";

function getWhatsAppUrl(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

export function LeadsTable({
  leads,
  maskContact = false,
  columnsVisibility,
  density = "default",
  sortConfig,
  onSort,
  selectedIds,
  onToggleSelectRow,
  onToggleSelectAll,
  onViewLead,
  onEditLead,
  onDeleteLead,
  onQuickStatusChange,
  onQuickCounsellorChange,
  onTransferLead,
  onQuickContact,
  canDelete,
  canAssignCounsellor,
  // Pagination
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  currentRoleKey = "ADMIN",
}) {
  const [counsellorOptions, setCounsellorOptions] = useState(COUNSELLORS);
  const [rawCounsellors, setRawCounsellors] = useState([]);
  const [rawUnits, setRawUnits] = useState([]);
  const [statusOptions, setStatusOptions] = useState([]);
  const [transferLead, setTransferLead] = useState(null);
  const [columnOrder, setColumnOrder] = useState(DEFAULT_COLUMN_ORDER);
  const [draggedCol, setDraggedCol] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLUMN_ORDER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((k) => DEFAULT_COLUMN_ORDER.includes(k));
          const missing = DEFAULT_COLUMN_ORDER.filter((k) => !valid.includes(k));
          if (valid.length > 0) {
            const merged = [...valid, ...missing];
            queueMicrotask(() => setColumnOrder(merged));
          }
        }
      }
    } catch {}
  }, []);

  const visibleOrderedColumns = columnOrder.filter((key) => columnsVisibility[key]);

  const handleColDragStart = (e, colKey) => {
    setDraggedCol(colKey);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", colKey);
  };

  const handleColDragOver = (e, colKey) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverCol !== colKey) {
      setDragOverCol(colKey);
    }
  };

  const handleColDragLeave = (colKey) => {
    if (dragOverCol === colKey) {
      setDragOverCol(null);
    }
  };

  const handleColDrop = (e, targetCol) => {
    e.preventDefault();
    const sourceCol = draggedCol || e.dataTransfer.getData("text/plain");
    setDraggedCol(null);
    setDragOverCol(null);
    if (!sourceCol || sourceCol === targetCol) return;

    setColumnOrder((prev) => {
      const next = [...prev];
      const fromIdx = next.indexOf(sourceCol);
      const toIdx = next.indexOf(targetCol);
      if (fromIdx === -1 || toIdx === -1) return prev;
      next.splice(fromIdx, 1);
      next.splice(toIdx, 0, sourceCol);
      try {
        window.localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleColDragEnd = () => {
    setDraggedCol(null);
    setDragOverCol(null);
  };

  const renderColumnHeader = (colKey) => {
    const isDragging = draggedCol === colKey;
    const isDragOver = dragOverCol === colKey && draggedCol !== colKey;
    const dragProps = {
      draggable: true,
      onDragStart: (e) => handleColDragStart(e, colKey),
      onDragOver: (e) => handleColDragOver(e, colKey),
      onDragLeave: () => handleColDragLeave(colKey),
      onDrop: (e) => handleColDrop(e, colKey),
      onDragEnd: handleColDragEnd,
      title: "Drag to reorder column",
    };
    const stateClasses = cn(
      "transition-colors group select-none",
      isDragging && "opacity-40",
      isDragOver && "border-l-2 border-l-[#8B1E1E] bg-rose-50/70"
    );

    const grip = (
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-slate-500 cursor-grab active:cursor-grabbing" />
    );

    switch (colKey) {
      case "name":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("name")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[170px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Lead Name</span>
              {getSortIcon("name")}
            </div>
          </th>
        );
      case "punchDate":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("punchDate")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[160px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Punching Date & Time</span>
              {getSortIcon("punchDate")}
            </div>
          </th>
        );
      case "lastActivity":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("lastActivity")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[165px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Last Activity</span>
              {getSortIcon("lastActivity")}
            </div>
          </th>
        );
      case "mobile":
        return (
          <th
            key={colKey}
            {...dragProps}
            className={cn("py-3 px-3.5 hover:bg-slate-100/70 min-w-[140px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Mobile Number</span>
            </div>
          </th>
        );
      case "email":
        return (
          <th
            key={colKey}
            {...dragProps}
            className={cn("py-3 px-3.5 hover:bg-slate-100/70 min-w-[170px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Email ID</span>
            </div>
          </th>
        );
      case "college":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("college")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[150px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>College</span>
              {getSortIcon("college")}
            </div>
          </th>
        );
      case "course":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("course")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[160px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Course</span>
              {getSortIcon("course")}
            </div>
          </th>
        );
      case "leadType":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("leadType")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 text-center min-w-[110px]", stateClasses)}
          >
            <div className="flex items-center justify-center gap-1.5">
              {grip}
              <span>Lead Type</span>
              {getSortIcon("leadType")}
            </div>
          </th>
        );
      case "counsellor":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("counsellor")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[160px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Counsellor / Unit</span>
              {getSortIcon("counsellor")}
            </div>
          </th>
        );
      case "status":
        return (
          <th
            key={colKey}
            {...dragProps}
            onClick={() => onSort("status")}
            className={cn("py-3 px-3.5 cursor-pointer hover:bg-slate-100/70 min-w-[140px]", stateClasses)}
          >
            <div className="flex items-center gap-1.5">
              {grip}
              <span>Lead Stage</span>
              {getSortIcon("status")}
            </div>
          </th>
        );
      default:
        return null;
    }
  };

  const renderColumnCell = (colKey, lead, statusMeta, isDuplicate) => {
    switch (colKey) {
      case "name":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-50 font-bold text-xs text-[#8B1E1E] border border-rose-100">
                {getInitials(lead.name)}
              </div>
              <div className="min-w-0">
                <button
                  onClick={() => onViewLead(lead)}
                  className="font-semibold text-slate-900 hover:text-[#8B1E1E] text-left truncate block max-w-[180px] transition-colors"
                >
                  {lead.name}
                </button>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
                  <span>{lead.id}</span>
                  {lead.source && (
                    <>
                      <span>•</span>
                      <span className="truncate max-w-[100px]">{lead.source}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </td>
        );
      case "punchDate":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="text-slate-800 font-medium">
              {formatDate(lead.punchDate)}
            </div>
            <div className="text-[11px] text-slate-500">
              {formatRelativeTime(lead.punchDate)}
            </div>
          </td>
        );
      case "lastActivity": {
        const lastActivity = getLastActivityDate(lead);
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="text-slate-800 font-medium">
              {lastActivity ? formatDate(lastActivity) : "N/A"}
            </div>
            {lastActivity && (
              <div className="text-[11px] text-slate-500">
                {formatRelativeTime(lastActivity)}
              </div>
            )}
          </td>
        );
      }
      case "mobile":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-slate-800 font-medium">
                {(maskContact || Boolean(lead.is_masked)) && currentRoleKey === "COUNSELLOR"
                  ? maskPhone(lead.mobile)
                  : lead.mobile}
              </span>
              <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                {!((maskContact || Boolean(lead.is_masked)) && currentRoleKey === "COUNSELLOR") && getWhatsAppUrl(lead.mobile) && (
                  <a
                    href={getWhatsAppUrl(lead.mobile)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 rounded text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                    title="Chat on WhatsApp"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  onClick={() => onQuickContact(lead, "call")}
                  className="p-1 rounded text-slate-400 hover:text-emerald-700 hover:bg-emerald-50"
                  title="Call candidate"
                >
                  <Phone className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </td>
        );
      case "email":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="flex items-center gap-1.5 max-w-[200px]">
              <span className="truncate text-slate-600">
                {(maskContact || Boolean(lead.is_masked)) && currentRoleKey === "COUNSELLOR"
                  ? maskEmail(lead.email)
                  : lead.email}
              </span>
              <button
                onClick={() => onQuickContact(lead, "email")}
                className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded text-slate-400 hover:text-[#8B1E1E] hover:bg-rose-50 shrink-0"
                title="Compose Email"
              >
                <Mail className="h-3.5 w-3.5" />
              </button>
            </div>
          </td>
        );
      case "college":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="text-slate-900 font-medium truncate max-w-[160px]">
              {lead.college}
            </div>
            <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
              {lead.city || "India"}
            </div>
          </td>
        );
      case "course":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="text-slate-800 truncate max-w-[170px] font-medium">
              {lead.course}
            </div>
          </td>
        );
      case "leadType":
        return (
          <td key={colKey} className={cn(densityStyles[density], "text-center")}>
            {isDuplicate ? (
              <Tooltip
                content={
                  lead.duplicateOfId
                    ? `Duplicate inquiry of #${lead.duplicateOfId}`
                    : "Repeat lead with matching phone/email"
                }
              >
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <Copy className="h-3 w-3" />
                  <span>Duplicate</span>
                </span>
              </Tooltip>
            ) : (
              <div className="inline-flex items-center gap-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200">
                  <span>Primary</span>
                </span>
                {lead.duplicateCount > 0 && (
                  <Tooltip content={`${lead.duplicateCount} duplicate inquiry recorded`}>
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
                      {lead.duplicateCount}
                    </span>
                  </Tooltip>
                )}
              </div>
            )}
          </td>
        );
      case "counsellor":
        return (
          <td key={colKey} className={densityStyles[density]}>
            <div className="flex flex-col gap-0.5 min-w-0">
              {canAssignCounsellor && currentRoleKey === "ADMIN" && onTransferLead ? (
                <button
                  type="button"
                  onClick={() => setTransferLead(lead)}
                  title="Click to transfer lead (Unit → Counsellor)"
                  className="flex items-center gap-1.5 rounded-md px-1 -mx-1 py-0.5 text-slate-700 hover:bg-rose-50 hover:text-[#8B1E1E] transition-colors text-left cursor-pointer"
                >
                  <div className="h-5 w-5 rounded-full bg-rose-50 text-[#8B1E1E] border border-rose-200/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                    {getInitials(lead.counsellor || "Unassigned")}
                  </div>
                  <span className="truncate max-w-[130px] font-medium text-slate-800">
                    {lead.counsellor || "Unassigned"}
                  </span>
                </button>
              ) : canAssignCounsellor ? (
                <DropdownMenu
                  trigger={
                    <button
                      type="button"
                      className="flex items-center gap-1.5 rounded-md px-1 -mx-1 py-0.5 text-slate-700 hover:bg-slate-100 transition-colors text-left"
                    >
                      <div className="h-5 w-5 rounded-full bg-rose-50 text-[#8B1E1E] border border-rose-200/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                        {getInitials(lead.counsellor || "Unassigned")}
                      </div>
                      <span className="truncate max-w-[130px] font-medium text-slate-800">
                        {lead.counsellor || "Unassigned"}
                      </span>
                    </button>
                  }
                >
                  <DropdownMenuLabel>Reassign Counsellor</DropdownMenuLabel>
                  {rawCounsellors.length > 0
                    ? rawCounsellors.map((c) => (
                        <DropdownMenuItem
                          key={c.id}
                          onClick={() => onQuickCounsellorChange(lead.id, c.name)}
                          className={c.name === lead.counsellor ? "bg-rose-50 text-[#8B1E1E] font-semibold" : ""}
                        >
                          <span className="flex flex-col leading-tight">
                            <span>{c.name}</span>
                            <span className="text-[10px] text-slate-500">
                              {c.unit_name || "No Unit"}
                            </span>
                          </span>
                        </DropdownMenuItem>
                      ))
                    : counsellorOptions.map((c, idx) => (
                        <DropdownMenuItem
                          key={`${c}-${idx}`}
                          onClick={() => onQuickCounsellorChange(lead.id, c)}
                          className={c === lead.counsellor ? "bg-rose-50 text-[#8B1E1E] font-semibold" : ""}
                        >
                          {c}
                        </DropdownMenuItem>
                      ))}
                </DropdownMenu>
              ) : (
                <div className="flex items-center gap-1.5">
                  <div className="h-5 w-5 rounded-full bg-rose-50 text-[#8B1E1E] border border-rose-200/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                    {getInitials(lead.counsellor || "Unassigned")}
                  </div>
                  <span className="truncate max-w-[130px] text-slate-800 font-medium">
                    {lead.counsellor || "Unassigned"}
                  </span>
                </div>
              )}
              <span className="text-[11px] text-slate-500 truncate max-w-[155px] pl-6.5">
                {lead.center || "—"}
              </span>
            </div>
          </td>
        );
      case "status":
        return (
          <td key={colKey} className={densityStyles[density]}>
            {currentRoleKey === "ADMIN" ? (
              <DropdownMenu
                trigger={
                  <button
                    type="button"
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all hover:ring-2 hover:ring-offset-1 hover:ring-slate-300",
                      statusMeta.bg,
                      statusMeta.color,
                      statusMeta.border
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                    <span>{lead.status}</span>
                  </button>
                }
              >
                <DropdownMenuLabel>Change Lead Stage</DropdownMenuLabel>
                {effectiveStatuses.filter((s) => !(s.adminOnly && currentRoleKey === "COUNSELLOR")).map((status) => (
                  <DropdownMenuItem
                    key={status.id}
                    onClick={() => onQuickStatusChange(lead.id, status.id)}
                    className="gap-2"
                  >
                    <span className={cn("h-2 w-2 rounded-full", status.dot)} />
                    <span className={status.id === lead.status ? "font-bold text-[#8B1E1E]" : ""}>
                      {status.label}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenu>
            ) : (
              <span
                title="Open lead to update Lead Stage & Sub-Stage"
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border select-none",
                  statusMeta.bg,
                  statusMeta.color,
                  statusMeta.border
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                <span>{lead.status}</span>
              </span>
            )}
            {lead.sub_stage && (
              <div className="mt-1">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200/80">
                  {lead.sub_stage}
                </span>
              </div>
            )}
          </td>
        );
      default:
        return null;
    }
  };

  useEffect(() => {
    fetch("/api/crm/options")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.counsellors) && data.counsellors.length > 0) {
          setCounsellorOptions(data.counsellors);
        }
        if (data.success && Array.isArray(data.rawCounsellors)) {
          setRawCounsellors(data.rawCounsellors);
        }
        if (data.success && Array.isArray(data.rawUnits)) {
          setRawUnits(data.rawUnits);
        }
        if (data.success && Array.isArray(data.rawStatuses) && data.rawStatuses.length > 0) {
          setStatusOptions(
            data.rawStatuses.map((st) => ({
              ...(STATUS_COLOR_PRESETS[st.color_key] || STATUS_COLOR_PRESETS.blue),
              id: st.name,
              label: st.name,
              adminOnly: Boolean(st.admin_only),
            }))
          );
        }
      })
      .catch(() => { });
  }, []);

  const effectiveStatuses = statusOptions.length > 0 ? statusOptions : Object.values(LEAD_STATUSES);
  const getStatusMeta = (name) =>
    effectiveStatuses.find((s) => String(s.id).toLowerCase() === String(name || "").toLowerCase()) ||
    getLeadStatus(name);

  const allPageIds = leads.map((l) => l.id);
  const isAllSelected = allPageIds.length > 0 && allPageIds.every((id) => selectedIds.includes(id));
  const isSomeSelected = allPageIds.some((id) => selectedIds.includes(id)) && !isAllSelected;

  // Density padding configs
  const densityStyles = {
    compact: "py-2 px-3 text-xs",
    default: "py-3 px-3.5 text-xs sm:text-sm",
    relaxed: "py-4 px-4 text-sm",
  };

  const getSortIcon = (columnKey) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400 group-hover:text-slate-700" />;
    }
    return sortConfig.direction === "asc" ? (
      <ArrowUp className="h-3 w-3 text-[#8B1E1E] font-bold" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#8B1E1E] font-bold" />
    );
  };

  const totalPages = Math.ceil(leads.length / pageSize) || 1;
  const paginatedLeads = leads.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const startIndex = (currentPage - 1) * pageSize + 1;
  const endIndex = Math.min(currentPage * pageSize, leads.length);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden flex flex-col">
      {/* Mobile Numbered Leads View */}
      <div className="md:hidden">
        {paginatedLeads.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-500">
            <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-[#8B1E1E] mb-3">
                <GraduationCap className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">
                No matching leads found
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Try adjusting search query or clearing active filters to see all student records.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = isSomeSelected;
                  }}
                  onChange={() => onToggleSelectAll(allPageIds)}
                  className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E] cursor-pointer"
                  aria-label="Select all on current view"
                />
                <span>
                  Leads #{startIndex}–#{endIndex} of {leads.length}
                </span>
              </label>
              <span className="text-[11px] font-medium text-slate-400">
                Tap lead for audit trail
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {paginatedLeads.map((lead, idx) => {
                const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                const isSelected = selectedIds.includes(lead.id);
                const statusMeta = getStatusMeta(lead.status);
                const isDuplicate = lead.leadType === "Duplicate";

                return (
                  <div
                    key={lead.id}
                    onClick={() => onViewLead(lead)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onViewLead(lead);
                      }
                    }}
                    className={cn(
                      "flex items-center gap-2.5 px-3 py-3 active:bg-slate-100/80 transition-colors cursor-pointer",
                      isSelected && "bg-rose-50/40"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleSelectRow(lead.id)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E] cursor-pointer"
                      aria-label={`Select ${lead.name}`}
                    />

                    {/* Lead Sequential Number Badge */}
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#8B1E1E] border border-rose-200 font-bold text-xs font-mono">
                      {rowNumber}
                    </div>

                    {/* Lead Main Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {lead.name}
                        </span>
                        {isDuplicate && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                            <Copy className="h-2.5 w-2.5" />
                            Dup
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 text-xs">
                        <span className="font-mono font-semibold text-slate-800">
                          {(maskContact || Boolean(lead.is_masked)) && currentRoleKey === "COUNSELLOR"
                            ? maskPhone(lead.mobile)
                            : lead.mobile}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {formatRelativeTime(lead.punchDate)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border",
                            statusMeta.bg,
                            statusMeta.color,
                            statusMeta.border
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                          {lead.status}
                        </span>
                        {columnsVisibility.counsellor && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200/70 max-w-[180px]">
                            <span className="h-3.5 w-3.5 rounded-full bg-white text-[#8B1E1E] flex items-center justify-center text-[8px] font-bold shrink-0">
                              {getInitials(lead.counsellor || "Unassigned")}
                            </span>
                            <span className="truncate">{lead.counsellor || "Unassigned"}</span>
                          </span>
                        )}
                        {lead.course && (
                          <span className="text-[11px] text-slate-500 truncate max-w-[140px]">
                            {lead.course}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-400">
                        <span className="font-mono">{lead.id}</span>
                        {lead.source && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[120px]">{lead.source}</span>
                          </>
                        )}
                        {columnsVisibility.counsellor && lead.center && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[100px]">{lead.center}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Quick Call + WhatsApp + Open Audit Trail */}
                    <div className="flex items-center gap-1 shrink-0">
                      {!((maskContact || Boolean(lead.is_masked)) && currentRoleKey === "COUNSELLOR") && getWhatsAppUrl(lead.mobile) && (
                        <a
                          href={getWhatsAppUrl(lead.mobile)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                          aria-label={`WhatsApp ${lead.name}`}
                          title="Chat on WhatsApp"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickContact(lead, "call");
                        }}
                        className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                        aria-label={`Call ${lead.name}`}
                        title="Call candidate"
                      >
                        <Phone className="h-4 w-4" />
                      </button>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Desktop Table Scrollable Container */}
      <div className="hidden md:block overflow-x-auto w-full">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-700 text-xs font-semibold tracking-wide uppercase">
              {/* Checkbox */}
              <th className="py-3 px-3.5 w-10 text-center">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = isSomeSelected;
                  }}
                  onChange={() => onToggleSelectAll(allPageIds)}
                  className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E] cursor-pointer"
                  aria-label="Select all on current view"
                />
              </th>

              {/* Draggable Columns */}
              {visibleOrderedColumns.map((colKey) => renderColumnHeader(colKey))}

              {/* Actions Header */}
              <th className="py-3 px-3.5 text-right w-24">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {paginatedLeads.length === 0 ? (
              <tr>
                <td
                  colSpan={15}
                  className="py-12 text-center text-slate-500"
                >
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-[#8B1E1E] mb-3">
                      <GraduationCap className="h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-800">
                      No matching leads found
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Try adjusting search query or clearing active filters to see all student records.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedLeads.map((lead) => {
                const isSelected = selectedIds.includes(lead.id);
                const statusMeta = getStatusMeta(lead.status);
                const isDuplicate = lead.leadType === "Duplicate";

                return (
                  <tr
                    key={lead.id}
                    className={cn(
                      "group transition-colors hover:bg-slate-50/90",
                      isSelected && "bg-rose-50/35"
                    )}
                  >
                    {/* Row Select Checkbox */}
                    <td className={cn(densityStyles[density], "text-center")}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectRow(lead.id)}
                        className="h-4 w-4 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E] cursor-pointer"
                        aria-label={`Select ${lead.name}`}
                      />
                    </td>

                    {/* Ordered Columns */}
                    {visibleOrderedColumns.map((colKey) =>
                      renderColumnCell(colKey, lead, statusMeta, isDuplicate)
                    )}

                    {/* Row Actions Menu */}
                    <td className={cn(densityStyles[density], "text-right")}>
                      <DropdownMenu
                        align="right"
                        trigger={
                          <button
                            type="button"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            aria-label="Actions"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        }
                      >
                        <DropdownMenuItem onClick={() => onViewLead(lead)} className="gap-2">
                          <Eye className="h-3.5 w-3.5 text-slate-500" />
                          <span>View Full Profile</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onEditLead(lead)} className="gap-2">
                          <Edit2 className="h-3.5 w-3.5 text-slate-500" />
                          <span>Edit Details</span>
                        </DropdownMenuItem>
                        {currentRoleKey === "ADMIN" && onTransferLead && (
                          <DropdownMenuItem onClick={() => setTransferLead(lead)} className="gap-2">
                            <ArrowRightLeft className="h-3.5 w-3.5 text-[#8B1E1E]" />
                            <span>Transfer Lead</span>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => onQuickContact(lead, "call")} className="gap-2">
                          <Phone className="h-3.5 w-3.5 text-slate-500" />
                          <span>Log Call</span>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {canDelete && (
                          <DropdownMenuItem
                            onClick={() => onDeleteLead(lead)}
                            danger
                            className="gap-2"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete Record</span>
                          </DropdownMenuItem>
                        )}
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {leads.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 px-3.5 sm:px-4 py-3 bg-slate-50/70 text-xs text-slate-600">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3">
            <span>
              Showing <strong className="font-semibold text-slate-900">{startIndex}</strong> to{" "}
              <strong className="font-semibold text-slate-900">{endIndex}</strong> of{" "}
              <strong className="font-semibold text-slate-900">{leads.length}</strong> leads
            </span>

            {/* Page Size Selector */}
            <div className="flex items-center gap-1.5 sm:ml-2 sm:border-l sm:border-slate-200 sm:pl-3">
              <span>Per page:</span>
              <select
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                className="h-8 sm:h-7 rounded border border-slate-300 bg-white px-2 sm:px-1.5 text-xs text-slate-800"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          {/* Page Buttons */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(currentPage - 1)}
              className="h-8 sm:h-7 px-3 sm:px-2 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-1" />
              Previous
            </Button>

            <span className="px-2 font-medium whitespace-nowrap">
              Page {currentPage} of {totalPages}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(currentPage + 1)}
              className="h-8 sm:h-7 px-3 sm:px-2 text-xs"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      <TransferLeadModal
        open={Boolean(transferLead)}
        onClose={() => setTransferLead(null)}
        lead={transferLead}
        unitOptions={rawUnits}
        rawCounsellors={rawCounsellors}
        onConfirmTransfer={onTransferLead}
      />
    </div>
  );
}
