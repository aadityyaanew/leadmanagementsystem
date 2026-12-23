"use client";

import React, { useState, useMemo, useCallback, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Calendar,
  Copy,
  Clock,
  CheckCircle2,
  Plus,
  RefreshCw,
  PhoneCall,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { MetricCards } from "@/components/dashboard/MetricCards";
import { TableToolbar } from "@/components/dashboard/TableToolbar";
import { LeadsTable } from "@/components/dashboard/LeadsTable";
import { LeadDetailsSheet } from "@/components/dashboard/LeadDetailsSheet";
import { AddEditLeadDialog } from "@/components/dashboard/AddEditLeadDialog";
import { QuickContactModal } from "@/components/dashboard/QuickContactModal";
import { DeleteConfirmDialog } from "@/components/dashboard/DeleteConfirmDialog";
import { BulkActionsBar } from "@/components/dashboard/BulkActionsBar";
import { LoginScreen } from "@/components/dashboard/LoginScreen";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLeads } from "@/hooks/useLeads";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { fireAdmissionConfetti } from "@/lib/confetti";
import { formatDate, getLastActivityDate } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { CENTERS, COUNSELLORS } from "@/lib/constants";
import { exportLeadsToCSV, parseLeadsCSV, assignRoundRobin } from "@/lib/csvUtils";

export function CRMPage({ embedded = false }) {
  const { session } = useAuth();
  const {
    leads,
    visibleLeads,
    isLoaded,
    currentRole,
    currentRoleKey,
    isAuthenticated,
    maskContact,
    login,
    logout,
    switchRole,
    checkDuplicate,
    addLead,
    updateLead,
    updateLeadStatus,
    deleteLead,
    addFollowUp,
    addNote,
    bulkUpdateStatus,
    bulkAssignCounsellor,
    bulkDeleteLeads,
    resetToSampleData,
    uploadBulkLeads,
    distributeUnassigned,
    refreshLeads,
    metrics,
  } = useLeads();

  const { addToast } = useToast();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isLoaded && !embedded) {
      if (!isAuthenticated) {
        router.push("/login");
      } else {
        if (currentRoleKey === "ADMIN" && pathname !== "/admin/crm") {
          router.replace("/admin/crm");
        } else if (currentRoleKey !== "ADMIN" && pathname === "/admin/crm") {
          router.replace("/crm/leads");
        }
      }
    }
  }, [isLoaded, isAuthenticated, currentRoleKey, pathname, router, embedded]);

  // Search & Filters state
  const [searchQuery, setSearchQuery] = useState("");
  const [presetFilter, setPresetFilter] = useState("ALL"); // ALL, TODAY, PRIMARY, DUPLICATE, PENDING, ADMITTED, RECAPTURED
  const [metricDateFrom, setMetricDateFrom] = useState("");
  const [metricDateTo, setMetricDateTo] = useState("");

  const [filters, setFilters] = useState({
    leadType: "ALL",
    status: "ALL",
    subStage: "ALL",
    dateRange: "ALL",
    college: "ALL",
    course: "ALL",
    center: "ALL",
    counsellor: "ALL",
    source: "ALL",
  });

  // Table options state
  const [sortConfig, setSortConfig] = useState({
    key: "lastActivity",
    direction: "desc",
  });

  const [columnsVisibility, setColumnsVisibility] = useState({
    name: true,
    punchDate: true,
    lastActivity: true,
    mobile: true,
    email: true,
    college: true,
    course: true,
    leadType: false,
    counsellor: true,
    status: true,
  });

  const [density, setDensity] = useState("default"); // compact, default, relaxed
  const [selectedIds, setSelectedIds] = useState([]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Dialog & Sheet States
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [viewingLead, setViewingLead] = useState(null);

  const syncLeadUrl = useCallback((leadId) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (leadId) {
      url.searchParams.set("lead", String(leadId));
    } else {
      url.searchParams.delete("lead");
    }
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);

  const openLeadView = useCallback((lead) => {
    setViewingLead(lead);
    syncLeadUrl(lead?.id || null);
  }, [syncLeadUrl]);

  const closeLeadView = useCallback(() => {
    setViewingLead(null);
    syncLeadUrl(null);
  }, [syncLeadUrl]);

  useEffect(() => {
    if (typeof window === "undefined" || viewingLead || leads.length === 0) return;
    const leadParam = new URLSearchParams(window.location.search).get("lead");
    if (!leadParam) return;
    const matched = leads.find((l) => String(l.id) === String(leadParam));
    if (matched) {
      queueMicrotask(() => setViewingLead(matched));
    }
  }, [leads, viewingLead]);

  const activeViewingLead = useMemo(() => {
    if (!viewingLead) return null;
    return leads.find((l) => l.id === viewingLead.id) || viewingLead;
  }, [leads, viewingLead]);

  // Fast live polling (every 5s) while a lead detail view is open so Website Activity auto-updates
  useEffect(() => {
    if (!viewingLead?.id) return;
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshLeads();
      }
    }, 5000);
    return () => clearInterval(intervalId);
  }, [viewingLead?.id, refreshLeads]);

  const [contactModalData, setContactModalData] = useState({
    open: false,
    lead: null,
    type: "call",
  });

  const [deleteConfirmData, setDeleteConfirmData] = useState({
    open: false,
    lead: null,
    isBulk: false,
  });

  // Units and Distribution States
  const [availableUnits, setAvailableUnits] = useState([]);
  const [availableCounsellors, setAvailableCounsellors] = useState([]);
  const [availableSources, setAvailableSources] = useState([]);
  const [importFile, setImportFile] = useState(null);
  const [importSource, setImportSource] = useState("");
  const [importUnit, setImportUnit] = useState("");
  const [selectedImportUnits, setSelectedImportUnits] = useState([]);
  const [importTargetType, setImportTargetType] = useState("unit"); // "unit" | "counsellors"
  const [selectedImportCounsellors, setSelectedImportCounsellors] = useState([]);
  const [importMode, setImportMode] = useState("distribute"); // "distribute" | "upload_only"
  const [isImporting, setIsImporting] = useState(false);
  const [distributionSummary, setDistributionSummary] = useState(null);
  const [isDistributeModalOpen, setIsDistributeModalOpen] = useState(false);
  const [isDistributing, setIsDistributing] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetch("/api/admin/units")
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success && Array.isArray(data.units)) {
          setAvailableUnits(data.units);
        }
      })
      .catch(() => {});
    fetch("/api/crm/options", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success) {
          if (Array.isArray(data.rawCounsellors)) {
            setAvailableCounsellors(data.rawCounsellors);
          }
          if (Array.isArray(data.sources)) {
            setAvailableSources(data.sources);
            setImportSource((prev) => prev || data.sources[0] || "");
          }
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    if (!importFile) return;
    let isMounted = true;
    fetch("/api/crm/options", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success) {
          if (Array.isArray(data.rawCounsellors)) {
            setAvailableCounsellors(data.rawCounsellors);
          }
          if (Array.isArray(data.sources)) {
            setAvailableSources(data.sources);
            setImportSource((prev) => (prev && data.sources.includes(prev) ? prev : data.sources[0] || ""));
          }
        }
      })
      .catch(() => {});
    fetch("/api/admin/units", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success && Array.isArray(data.units)) {
          setAvailableUnits(data.units);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [importFile]);

  // Count unassigned leads within current role's visible scope
  const unassignedCount = useMemo(() => {
    return visibleLeads.filter(
      (l) => !l.counsellor || l.counsellor === "" || l.counsellor === "Unassigned"
    ).length;
  }, [visibleLeads]);

  // Selected unit object for configuration display
  const selectedUnitObj = useMemo(() => {
    if (!importUnit) return availableUnits[0] || null;
    return availableUnits.find(
      (u) => String(u.id) === String(importUnit) || u.name.toLowerCase() === String(importUnit).toLowerCase()
    ) || availableUnits[0] || null;
  }, [importUnit, availableUnits]);

  // Team members selectable during CSV import (Admin: all, Unit Head: own unit only)
  const importableCounsellors = useMemo(() => {
    if (currentRoleKey === "ADMIN") return availableCounsellors;
    const myUnitId = session?.unit_id || selectedUnitObj?.id || null;
    const myUserId = session?.id || null;
    return availableCounsellors.filter((c) => {
      if (myUserId && Number(c.id) === Number(myUserId)) return true;
      if (myUnitId && Number(c.unit_id) === Number(myUnitId)) return true;
      return false;
    });
  }, [currentRoleKey, availableCounsellors, session, selectedUnitObj]);

  // Handle Preset card clicks
  const handleSelectPresetFilter = useCallback((presetId) => {
    setPresetFilter((prev) => (prev === presetId ? "ALL" : presetId));
    setCurrentPage(1);
  }, []);

  const handleFilterChange = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setCurrentPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery("");
    setPresetFilter("ALL");
    setFilters({
      leadType: "ALL",
      status: "ALL",
      subStage: "ALL",
      dateRange: "ALL",
      college: "ALL",
      course: "ALL",
      center: "ALL",
      counsellor: "ALL",
      source: "ALL",
    });
    setCurrentPage(1);
    addToast({
      title: "Filters Cleared",
      description: "All search queries and table filters have been reset.",
      type: "info",
    });
  }, [addToast]);

  const handleToggleColumn = useCallback((colKey) => {
    setColumnsVisibility((prev) => ({
      ...prev,
      [colKey]: !prev[colKey],
    }));
  }, []);

  const handleSort = useCallback((columnKey) => {
    setSortConfig((prev) => {
      if (prev.key === columnKey) {
        return {
          key: columnKey,
          direction: prev.direction === "asc" ? "desc" : "asc",
        };
      }
      return { key: columnKey, direction: "asc" };
    });
  }, []);

  // Multi-selection handlers
  const handleToggleSelectRow = useCallback((id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleToggleSelectAll = useCallback((pageIds) => {
    setSelectedIds((prev) => {
      const allSelected = pageIds.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !pageIds.includes(id));
      }
      return Array.from(new Set([...prev, ...pageIds]));
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  // Core Lead Actions
  const handleSaveLead = useCallback(
    async (leadData) => {
      if (editingLead) {
        await updateLead(editingLead.id, leadData);
        addToast({
          title: "Lead Updated",
          description: `Successfully updated details for ${leadData.name}.`,
          type: "success",
        });
        setEditingLead(null);
      } else {
        const result = await addLead(leadData);
        const createdLead = result?.lead;
        const duplicateInfo = result?.duplicateInfo;

        if (duplicateInfo?.isDuplicate) {
          addToast({
            title: "Duplicate Lead Blocked",
            description: `Duplicate lead cannot be punched. Activity logged to Primary Lead #${duplicateInfo?.matchedLead?.id || ""} (${duplicateInfo?.matchedLead?.counsellor || "Owner"}).`,
            type: "warning",
            duration: 6000,
          });
        } else {
          addToast({
            title: "Lead Punched Successfully",
            description: `Primary Lead #${createdLead?.id || ""} registered for ${leadData.name}.`,
            type: "success",
          });
        }
      }
    },
    [editingLead, updateLead, addLead, addToast]
  );

  const handleQuickStatusChange = useCallback(
    (leadId, newStatus, statusNote = "", subStage = "") => {
      updateLeadStatus(leadId, newStatus, statusNote, subStage);
      const stageLabel = subStage ? `${newStatus} · ${subStage}` : newStatus;
      if (newStatus === "Admission Approved" || newStatus === "Admitted") {
        fireAdmissionConfetti();
        addToast({
          title: "🎉 Admission Approved!",
          description: `Lead stage confirmed as ${stageLabel}! Great job!`,
          type: "success",
        });
      } else {
        addToast({
          title: "Lead Stage Updated",
          description: `Changed to ${stageLabel}.`,
          type: "info",
        });
      }

      // If viewing in sheet/detail view, update state immediately
      if (viewingLead && viewingLead.id === leadId) {
        setViewingLead((prev) => ({
          ...prev,
          status: newStatus,
          sub_stage: subStage || null,
        }));
      }
    },
    [updateLeadStatus, addToast, viewingLead]
  );

  const handleQuickCounsellorChange = useCallback(
    (leadId, newCounsellor) => {
      updateLead(leadId, { counsellor: newCounsellor });
      addToast({
        title: "Counsellor Reassigned",
        description: `Lead assigned to ${newCounsellor}.`,
        type: "info",
      });

      if (viewingLead && viewingLead.id === leadId) {
        setViewingLead((prev) => ({ ...prev, counsellor: newCounsellor }));
      }
    },
    [updateLead, addToast, viewingLead]
  );

  const handleQuickAcademicChange = useCallback(
    (leadId, { college, course }) => {
      updateLead(leadId, { college, course });
      addToast({
        title: "Preferred College & Course Saved",
        description: `${college || "College"} • ${course || "Course"}`,
        type: "success",
      });
    },
    [updateLead, addToast]
  );

  const handleTransferLead = useCallback(
    async (leadId, { unit, counsellor }) => {
      if (currentRoleKey !== "ADMIN") return;
      const nextUnitId = unit?.id ? Number(unit.id) : null;
      const nextCenter = unit?.name || null;
      const nextCounsellor = counsellor?.name || "Unassigned";
      const nextCounsellorId = counsellor?.id ? Number(counsellor.id) : null;

      await updateLead(leadId, {
        unit_id: nextUnitId,
        center: nextCenter,
        counsellor: nextCounsellor,
        counsellor_id: nextCounsellorId,
      });

      addToast({
        title: "Lead Transferred",
        description: `${nextCenter || "Unit"} · ${nextCounsellor}`,
        type: "success",
      });

      if (viewingLead && viewingLead.id === leadId) {
        setViewingLead((prev) => ({
          ...prev,
          unit_id: nextUnitId,
          center: nextCenter,
          counsellor: nextCounsellor,
          counsellor_id: nextCounsellorId,
        }));
      }
    },
    [currentRoleKey, updateLead, addToast, viewingLead]
  );

  const handleQuickUnitChange = useCallback(
    (leadId, unitObj) => {
      if (currentRoleKey !== "ADMIN") return;
      const nextCenter = unitObj?.name || null;
      const nextUnitId = unitObj?.id ? Number(unitObj.id) : null;
      updateLead(leadId, { center: nextCenter, unit_id: nextUnitId });
      if (viewingLead && viewingLead.id === leadId) {
        setViewingLead((prev) => ({ ...prev, center: nextCenter, unit_id: nextUnitId }));
      }
      addToast({
        title: "Unit Updated",
        description: nextCenter ? `Lead moved to ${nextCenter} unit.` : "Lead unit cleared.",
        type: "success",
      });
    },
    [currentRoleKey, updateLead, addToast, viewingLead]
  );

  const handleQuickMaskChange = useCallback(
    (leadId, isMasked) => {
      if (currentRoleKey !== "ADMIN" && currentRoleKey !== "UNIT_HEAD") return;
      const nextVal = isMasked ? 1 : 0;
      updateLead(leadId, { is_masked: nextVal });
      if (viewingLead && viewingLead.id === leadId) {
        setViewingLead((prev) => ({ ...prev, is_masked: nextVal }));
      }
      addToast({
        title: isMasked ? "Lead Masked for Counsellor" : "Lead Unmasked",
        description: isMasked
          ? "Phone and email will appear masked in counsellor list view."
          : "Phone and email are now visible in counsellor list view.",
        type: "info",
      });
    },
    [currentRoleKey, updateLead, addToast, viewingLead]
  );

  const handleDeleteLeadConfirm = useCallback(() => {
    if (deleteConfirmData.isBulk) {
      bulkDeleteLeads(selectedIds);
      addToast({
        title: "Leads Deleted",
        description: `Successfully removed ${selectedIds.length} lead records.`,
        type: "error",
      });
      setSelectedIds([]);
    } else if (deleteConfirmData.lead) {
      deleteLead(deleteConfirmData.lead.id);
      addToast({
        title: "Lead Deleted",
        description: `Lead #${deleteConfirmData.lead.id} permanently removed.`,
        type: "error",
      });
      if (viewingLead && viewingLead.id === deleteConfirmData.lead.id) {
        closeLeadView();
      }
    }
  }, [deleteConfirmData, selectedIds, bulkDeleteLeads, deleteLead, addToast, viewingLead, closeLeadView]);

  const handleQuickContact = useCallback((lead, type) => {
    setContactModalData({
      open: true,
      lead,
      type,
    });
  }, []);

  const handleLogInteraction = useCallback(
    (leadId, interactionData) => {
      addFollowUp(leadId, interactionData);
      addToast({
        title: "Follow-up Logged",
        description: `Recorded ${interactionData.mode} interaction for candidate.`,
        type: "success",
      });
    },
    [addFollowUp, addToast]
  );

  // Bulk actions handlers
  const handleBulkStatusChange = useCallback(
    (newStatus, statusNote = "", subStage = "") => {
      bulkUpdateStatus(selectedIds, newStatus, subStage, statusNote);
      const label = subStage ? `${newStatus} · ${subStage}` : newStatus;
      if (newStatus === "Admission Approved" || newStatus === "Admitted") {
        fireAdmissionConfetti();
      }
      addToast({
        title: "Bulk Lead Stage Updated",
        description: `Updated stage to ${label} for ${selectedIds.length} leads.`,
        type: "success",
      });
      setSelectedIds([]);
    },
    [bulkUpdateStatus, selectedIds, addToast]
  );

  const handleBulkAssignCounsellor = useCallback(
    (counsellorName) => {
      bulkAssignCounsellor(selectedIds, counsellorName);
      addToast({
        title: "Bulk Counsellor Assigned",
        description: `Assigned ${selectedIds.length} leads to ${counsellorName}.`,
        type: "success",
      });
      setSelectedIds([]);
    },
    [bulkAssignCounsellor, selectedIds, addToast]
  );

  const handleBulkTransfer = useCallback(
    ({ unit, counsellor }) => {
      const nextCounsellor = counsellor?.name || "Unassigned";
      bulkAssignCounsellor(selectedIds, nextCounsellor, {
        unitId: unit?.id ? Number(unit.id) : null,
        unitName: unit?.name || null,
        counsellorId: counsellor?.id ? Number(counsellor.id) : null,
      });
      addToast({
        title: "Bulk Leads Transferred",
        description: `Transferred ${selectedIds.length} leads to ${unit?.name || "Unit"} · ${nextCounsellor}.`,
        type: "success",
      });
      setSelectedIds([]);
    },
    [bulkAssignCounsellor, selectedIds, addToast]
  );

  // Export CSV
  const handleExportCSV = useCallback(
    (onlySelected = false) => {
      const recordsToExport = onlySelected
        ? visibleLeads.filter((l) => selectedIds.includes(l.id))
        : visibleLeads;

      if (recordsToExport.length === 0) {
        addToast({
          title: "Nothing to Export",
          description: "No leads matched current export criteria.",
          type: "warning",
        });
        return;
      }

      const headers = [
        "Lead ID",
        "Lead Name",
        "Punching Date & Time",
        "Mobile Number",
        "Email ID",
        "College",
        "Course",
        "Lead Type",
        "Unit Name",
        "Counsellor Name",
        "Lead Status",
        "Source",
      ];

      // Use shared csvUtils instead of inline blob-building
      exportLeadsToCSV(
        recordsToExport,
        `CompareDegree_Leads_${new Date().toISOString().slice(0, 10)}.csv`
      );

      addToast({
        title: "CSV Export Complete",
        description: `Exported ${recordsToExport.length} leads successfully.`,
        type: "success",
      });
    },
    [visibleLeads, selectedIds, addToast]
  );

  const handleImportCSV = useCallback((file) => {
    setImportFile(file);
    setImportMode("distribute");
    setImportTargetType("unit");
    setSelectedImportCounsellors([]);
    if (currentRoleKey === "ADMIN") {
      const firstId = availableUnits[0]?.id;
      setImportUnit(firstId || "");
      setSelectedImportUnits(firstId ? [firstId] : []);
    } else if (session?.unit_id) {
      setImportUnit(session.unit_id);
      setSelectedImportUnits([session.unit_id]);
    } else {
      const firstId = availableUnits[0]?.id;
      setImportUnit(firstId || "");
      setSelectedImportUnits(firstId ? [firstId] : []);
    }
  }, [currentRoleKey, availableUnits, session]);

  const handleConfirmImport = useCallback(async () => {
    if (!importFile) return;

    setIsImporting(true);
    try {
      const { rows, error } = await parseLeadsCSV(importFile);
      if (error) {
        addToast({ title: "Import Error", description: error, type: "error" });
        setIsImporting(false);
        return;
      }

      const useSelfBucket =
        currentRoleKey === "UNIT_HEAD" &&
        importMode === "distribute" &&
        importTargetType === "self";
      const canSelectTeamMembers =
        currentRoleKey === "ADMIN" || currentRoleKey === "UNIT_HEAD";
      const useCounsellorsOnly =
        canSelectTeamMembers &&
        importMode === "distribute" &&
        importTargetType === "counsellors";

      if (useCounsellorsOnly && selectedImportCounsellors.length === 0) {
        addToast({ title: "Counsellors Required", description: "Please select at least one team member for Round Robin distribution.", type: "error" });
        setIsImporting(false);
        return;
      }

      if (useSelfBucket && !session?.id) {
        addToast({ title: "Account Error", description: "Unable to resolve your user ID for My Bucket upload.", type: "error" });
        setIsImporting(false);
        return;
      }

      const targetUnitsList = useCounsellorsOnly || useSelfBucket
        ? currentRoleKey === "ADMIN"
          ? []
          : [session?.unit_id || importUnit || availableUnits[0]?.id].filter(Boolean)
        : currentRoleKey === "ADMIN"
        ? selectedImportUnits
        : [session?.unit_id || importUnit || availableUnits[0]?.id].filter(Boolean);

      if (!useCounsellorsOnly && !useSelfBucket && targetUnitsList.length === 0) {
        addToast({ title: "Unit Required", description: "Please select at least one target unit for import.", type: "error" });
        setIsImporting(false);
        return;
      }

      if (!importSource.trim()) {
        addToast({ title: "Source Required", description: "Please select a lead source for this CSV import.", type: "error" });
        setIsImporting(false);
        return;
      }

      const rowsWithSource = rows.map((r) => ({
        ...r,
        source: importSource.trim() || r.source,
      }));

      const summary = await uploadBulkLeads(rowsWithSource, {
        unitIdentifier: targetUnitsList[0] || null,
        unitIdentifiers: targetUnitsList,
        mode: importMode,
        counsellorIds: useSelfBucket
          ? [session.id]
          : useCounsellorsOnly
          ? selectedImportCounsellors
          : [],
        counsellorNames: [],
      });

      setDistributionSummary(summary);
      setImportFile(null);
      addToast({
        title: importMode === "distribute" ? "Upload & Distribution Complete" : "Upload Complete",
        description: `Processed ${summary.totalUploaded} leads. ${summary.totalAssigned} assigned, ${summary.totalUnassigned} unassigned.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Import Failed", description: err.message || "Failed to process import", type: "error" });
    } finally {
      setIsImporting(false);
    }
  }, [importFile, importSource, importUnit, selectedImportUnits, importMode, importTargetType, selectedImportCounsellors, currentRoleKey, session, availableUnits, uploadBulkLeads, addToast]);

  const handleDistributeUnassignedLeads = useCallback(async () => {
    setIsDistributing(true);
    try {
      let targetUnitId = session?.unit_id;
      if (!targetUnitId && filters.center && filters.center !== "ALL") {
        const matched = availableUnits.find((u) => u.name === filters.center || String(u.id) === String(filters.center));
        if (matched) targetUnitId = matched.id;
      }
      if (!targetUnitId) {
        const rrUnitWithCounsellors = availableUnits.find(
          (u) =>
            Boolean(u.is_active ?? 1) &&
            Boolean(u.round_robin_enabled) &&
            Number(u.eligible_counsellors_count || 0) > 0
        );
        const rrUnit = availableUnits.find(
          (u) => Boolean(u.is_active ?? 1) && Boolean(u.round_robin_enabled)
        );
        targetUnitId =
          rrUnitWithCounsellors?.id ||
          rrUnit?.id ||
          importUnit ||
          availableUnits[0]?.id;
      }
      if (!targetUnitId) {
        addToast({ title: "Unit Required", description: "No unit found to distribute leads.", type: "error" });
        setIsDistributing(false);
        return;
      }

      const summary = await distributeUnassigned({
        unitId: targetUnitId,
      });

      setDistributionSummary({
        ...summary,
        mode: "distribute",
        totalUploaded: summary.totalProcessed,
        totalPrimary: summary.totalProcessed,
        totalAssigned: summary.totalAssigned,
        totalUnassigned: 0,
        totalDuplicates: 0,
      });
      setIsDistributeModalOpen(false);
      addToast({
        title: "Distribution Complete",
        description: `Distributed ${summary.totalAssigned} unassigned leads sequentially via Round Robin.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Distribution Failed", description: err.message || "Failed to distribute leads", type: "error" });
    } finally {
      setIsDistributing(false);
    }
  }, [session, importUnit, availableUnits, distributeUnassigned, addToast]);


  const dateScopedLeads = useMemo(() => {
    if (!metricDateFrom && !metricDateTo) return visibleLeads;
    const fromMs = metricDateFrom
      ? new Date(`${metricDateFrom}T00:00:00`).getTime()
      : null;
    const toMs = metricDateTo
      ? new Date(`${metricDateTo}T23:59:59.999`).getTime()
      : null;
    return visibleLeads.filter((l) => {
      if (!l.punchDate) return false;
      const t = new Date(l.punchDate).getTime();
      if (Number.isNaN(t)) return false;
      if (fromMs !== null && t < fromMs) return false;
      if (toMs !== null && t > toMs) return false;
      return true;
    });
  }, [visibleLeads, metricDateFrom, metricDateTo]);

  const scopedMetrics = useMemo(() => {
    const attemptingAll = visibleLeads.filter(
      (l) => String(l.status || "").toLowerCase() === "attempting to call"
    ).length;
    if (!metricDateFrom && !metricDateTo) {
      return {
        ...metrics,
        attemptingCall: attemptingAll,
        recaptured: visibleLeads.filter((l) => Number(l.duplicateCount || 0) > 0).length,
      };
    }
    const total = dateScopedLeads.length;
    const newLeads = dateScopedLeads.filter((l) => l.status === "New Lead").length;
    const attemptingCall = dateScopedLeads.filter(
      (l) => String(l.status || "").toLowerCase() === "attempting to call"
    ).length;
    const hotLeads = dateScopedLeads.filter((l) => l.status === "Hot").length;
    const registrationPaid = dateScopedLeads.filter((l) => l.status === "Registration Paid").length;
    const feesPaid = dateScopedLeads.filter((l) => l.status === "Fees Collected").length;
    const admissionApproved = dateScopedLeads.filter((l) => l.status === "Admission Approved").length;
    const recaptured = dateScopedLeads.filter((l) => Number(l.duplicateCount || 0) > 0).length;
    const conversionRate = total > 0 ? ((admissionApproved / total) * 100).toFixed(1) : "0.0";
    return {
      ...metrics,
      total,
      newLeads,
      pendingAdmissions: newLeads,
      attemptingCall,
      hotLeads,
      registrationPaid,
      feesPaid,
      admissionApproved,
      totalAdmitted: admissionApproved,
      recaptured,
      conversionRate,
    };
  }, [metrics, visibleLeads, dateScopedLeads, metricDateFrom, metricDateTo]);

  const recapturedCount = scopedMetrics.recaptured;

  const applyQuickDateRange = (preset) => {
    const now = new Date();
    const toIsoDate = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
    if (preset === "ALL") {
      setMetricDateFrom("");
      setMetricDateTo("");
    } else if (preset === "TODAY") {
      const t = toIsoDate(now);
      setMetricDateFrom(t);
      setMetricDateTo(t);
    } else if (preset === "7D") {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setMetricDateFrom(toIsoDate(start));
      setMetricDateTo(toIsoDate(now));
    } else if (preset === "MONTH") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setMetricDateFrom(toIsoDate(start));
      setMetricDateTo(toIsoDate(now));
    }
    setCurrentPage(1);
  };

  // Filtered & Sorted Leads
  const processedLeads = useMemo(() => {
    let result = [...dateScopedLeads];

    // 1. Preset filter (from summary cards or quick tabs)
    if (presetFilter === "TODAY") {
      const today = new Date().toISOString().split("T")[0];
      result = result.filter((l) => l.punchDate && l.punchDate.startsWith(today));
    } else if (presetFilter === "PRIMARY") {
      result = result.filter((l) => l.leadType === "Primary");
    } else if (presetFilter === "DUPLICATE") {
      result = result.filter((l) => l.leadType === "Duplicate");
    } else if (presetFilter === "NEW_LEAD" || presetFilter === "PENDING") {
      result = result.filter((l) => l.status === "New Lead");
    } else if (presetFilter === "ATTEMPTING_TO_CALL") {
      result = result.filter(
        (l) => String(l.status || "").toLowerCase() === "attempting to call"
      );
    } else if (presetFilter === "REGISTRATION_PAID") {
      result = result.filter((l) => l.status === "Registration Paid");
    } else if (presetFilter === "HOT_LEADS") {
      result = result.filter((l) => l.status === "Hot");
    } else if (presetFilter === "FEES_PAID") {
      result = result.filter((l) => l.status === "Fees Collected");
    } else if (presetFilter === "ADMISSION_APPROVED" || presetFilter === "ADMITTED") {
      result = result.filter((l) => l.status === "Admission Approved");
    } else if (presetFilter === "RECAPTURED") {
      result = result.filter((l) => Number(l.duplicateCount || 0) > 0);
    }

    // 2. Global Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((l) => {
        return (
          String(l.name || "").toLowerCase().includes(q) ||
          String(l.mobile || "").toLowerCase().includes(q) ||
          String(l.email || "").toLowerCase().includes(q) ||
          String(l.college || "").toLowerCase().includes(q) ||
          String(l.course || "").toLowerCase().includes(q) ||
          String(l.center || "").toLowerCase().includes(q) ||
          String(l.counsellor || "").toLowerCase().includes(q) ||
          String(l.id || "").toLowerCase().includes(q)
        );
      });
    }

    // 3. Dropdown Filters
    if (filters.leadType !== "ALL") {
      result = result.filter((l) => l.leadType === filters.leadType);
    }
    if (filters.status !== "ALL") {
      result = result.filter((l) => l.status === filters.status);
    }
    if (filters.subStage && filters.subStage !== "ALL") {
      result = result.filter((l) => String(l.sub_stage || "") === String(filters.subStage));
    }
    if (filters.college !== "ALL") {
      result = result.filter((l) => l.college === filters.college);
    }
    if (filters.course !== "ALL") {
      result = result.filter((l) => l.course === filters.course);
    }
    if (filters.center !== "ALL") {
      result = result.filter((l) => l.center === filters.center);
    }
    if (filters.counsellor !== "ALL") {
      result = result.filter((l) => l.counsellor === filters.counsellor);
    }
    if (filters.source && filters.source !== "ALL") {
      result = result.filter((l) => l.source === filters.source);
    }

    // Date range filter
    if (filters.dateRange !== "ALL") {
      const now = new Date();
      if (filters.dateRange === "TODAY") {
        const todayStr = now.toISOString().split("T")[0];
        result = result.filter((l) => l.punchDate && l.punchDate.startsWith(todayStr));
      } else if (filters.dateRange === "YESTERDAY") {
        const yest = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().split("T")[0];
        result = result.filter((l) => l.punchDate && l.punchDate.startsWith(yest));
      } else if (filters.dateRange === "LAST_7_DAYS") {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        result = result.filter((l) => new Date(l.punchDate) >= sevenDaysAgo);
      } else if (filters.dateRange === "THIS_MONTH") {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        result = result.filter((l) => new Date(l.punchDate) >= startOfMonth);
      }
    }

    // 4. Sorting
    result.sort((a, b) => {
      if (sortConfig.key === "lastActivity") {
        const ta = new Date(getLastActivityDate(a) || 0).getTime();
        const tb = new Date(getLastActivityDate(b) || 0).getTime();
        const comparison = ta - tb;
        return sortConfig.direction === "asc" ? comparison : -comparison;
      }

      const fieldA = a[sortConfig.key];
      const fieldB = b[sortConfig.key];

      if (!fieldA && !fieldB) return 0;
      if (!fieldA) return 1;
      if (!fieldB) return -1;

      let comparison = 0;
      if (sortConfig.key === "punchDate") {
        comparison = new Date(fieldA).getTime() - new Date(fieldB).getTime();
      } else if (typeof fieldA === "string") {
        comparison = fieldA.localeCompare(fieldB);
      } else {
        comparison = fieldA > fieldB ? 1 : -1;
      }

      return sortConfig.direction === "asc" ? comparison : -comparison;
    });

    return result;
  }, [dateScopedLeads, presetFilter, searchQuery, filters, sortConfig]);

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-[#FBFBFC] flex items-center justify-center p-4">
        <Skeleton className="h-40 w-full max-w-md rounded-2xl" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return null; // The useEffect will redirect
  }

  // When embedded in a layout (e.g. CRM sidebar layout), skip the outer wrapper and Header
  const importAndDistributeDialogs = (
    <>
      {/* Enhanced Import Config Dialog */}
      <Dialog open={!!importFile} onOpenChange={(open) => !open && !isImporting && setImportFile(null)}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Import Leads</DialogTitle>
            <DialogDescription>
              Upload leads into a designated unit with automatic Round Robin distribution or as unassigned records.
            </DialogDescription>
          </DialogHeader>

          <div className="py-3 space-y-4">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
              <span className="text-slate-500 font-medium">Selected File:</span>
              <span className="font-semibold text-slate-800 truncate max-w-[220px]">{importFile?.name}</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Lead Source <span className="text-red-500">*</span>
              </label>
              <select
                value={importSource}
                onChange={(e) => setImportSource(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E]"
              >
                <option value="">-- Select Lead Source --</option>
                {availableSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>

            {/* Target Unit or Team Members Selection */}
            {(currentRoleKey === "ADMIN" || currentRoleKey === "UNIT_HEAD") && importMode === "distribute" && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Distribute To
                </label>
                <div className={`grid gap-2 ${currentRoleKey === "UNIT_HEAD" ? "grid-cols-3" : "grid-cols-2"}`}>
                  <button
                    type="button"
                    onClick={() => setImportTargetType("unit")}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      importTargetType === "unit"
                        ? "bg-rose-50 border-[#8B1E1E] text-[#8B1E1E]"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {currentRoleKey === "ADMIN" ? "Specific Unit" : "Whole Unit"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTargetType("counsellors")}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      importTargetType === "counsellors"
                        ? "bg-rose-50 border-[#8B1E1E] text-[#8B1E1E]"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {currentRoleKey === "ADMIN" ? "Specific Counsellors" : "Team Members"}
                  </button>
                  {currentRoleKey === "UNIT_HEAD" && (
                    <button
                      type="button"
                      onClick={() => setImportTargetType("self")}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                        importTargetType === "self"
                          ? "bg-rose-50 border-[#8B1E1E] text-[#8B1E1E]"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      My Bucket
                    </button>
                  )}
                </div>
              </div>
            )}

            {currentRoleKey === "UNIT_HEAD" && importMode === "distribute" && importTargetType === "self" ? (
              <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-purple-900">
                <p className="font-semibold">Assign All Leads to Your Bucket ({session?.name || "You"})</p>
                <p className="text-[11px] text-purple-700 mt-0.5">
                  Every new lead in this CSV will be assigned directly to you instead of rotating across the unit.
                </p>
              </div>
            ) : (currentRoleKey === "ADMIN" || currentRoleKey === "UNIT_HEAD") && importMode === "distribute" && importTargetType === "counsellors" ? (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Select Team Members (Round Robin)
                  </label>
                  {importableCounsellors.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImportCounsellors(
                          selectedImportCounsellors.length === importableCounsellors.length
                            ? []
                            : importableCounsellors.map((c) => c.id)
                        )
                      }
                      className="text-[11px] font-semibold text-[#8B1E1E] hover:underline"
                    >
                      {selectedImportCounsellors.length === importableCounsellors.length ? "Clear All" : "Select All"}
                    </button>
                  )}
                </div>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
                  {importableCounsellors.length === 0 ? (
                    <p className="text-xs text-slate-400">No active team members found.</p>
                  ) : (
                    importableCounsellors.map((c) => {
                      const checked = selectedImportCounsellors.includes(c.id);
                      const fallbackUnit = availableUnits.find(
                        (u) =>
                          Number(u.id) === Number(c.unit_id) ||
                          Number(u.head_user_id) === Number(c.id)
                      );
                      const unitLabel = c.unit_name || fallbackUnit?.name || "No Unit";
                      return (
                        <label
                          key={c.id}
                          className="flex items-start gap-2 cursor-pointer text-xs text-slate-700 rounded-lg px-1.5 py-1 hover:bg-white transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedImportCounsellors((prev) =>
                                prev.includes(c.id)
                                  ? prev.filter((id) => id !== c.id)
                                  : [...prev, c.id]
                              )
                            }
                            className="h-3.5 w-3.5 mt-0.5 shrink-0 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-slate-800">{c.name}</span>
                              {c.role && (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-semibold border ${
                                    c.role === "Admin"
                                      ? "bg-rose-50 text-[#8B1E1E] border-rose-200"
                                      : c.role === "UnitHead"
                                      ? "bg-purple-50 text-purple-700 border-purple-200"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {c.role === "UnitHead" ? "Unit Head" : c.role}
                                </span>
                              )}
                            </span>
                            <span className="block text-[11px] text-slate-500 truncate">
                              {c.email || "No email"} · {unitLabel}
                            </span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Selected: {selectedImportCounsellors.length} counsellor(s) will receive leads sequentially via Round Robin.
                </p>
              </div>
            ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Target Unit(s)
                </label>
                {currentRoleKey === "ADMIN" && availableUnits.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedImportUnits(
                        selectedImportUnits.length === availableUnits.length
                          ? []
                          : availableUnits.map((u) => u.id)
                      )
                    }
                    className="text-[11px] font-semibold text-[#8B1E1E] hover:underline"
                  >
                    {selectedImportUnits.length === availableUnits.length ? "Clear All" : "Select All"}
                  </button>
                )}
              </div>
              {currentRoleKey === "ADMIN" ? (
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
                  {availableUnits.length === 0 ? (
                    <p className="text-xs text-slate-400">No units found.</p>
                  ) : (
                    availableUnits.map((u) => {
                      const checked = selectedImportUnits.includes(u.id);
                      return (
                        <label key={u.id} className="flex items-center justify-between gap-2 cursor-pointer text-xs text-slate-700 py-0.5">
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedImportUnits((prev) =>
                                  prev.includes(u.id)
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id]
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-[#8B1E1E] focus:ring-[#8B1E1E]"
                            />
                            <span className="font-medium text-slate-800">{u.name}</span>
                          </span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              Boolean(u.round_robin_enabled)
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {Boolean(u.round_robin_enabled) ? "Round Robin" : "Manual"}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="px-3 py-2 bg-purple-50 rounded-xl border border-purple-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-purple-900">
                    {selectedUnitObj?.name || session?.unit_name || "Your Assigned Unit"}
                  </span>
                  <span className="text-[10px] text-purple-700 font-medium px-2 py-0.5 bg-white rounded-md border border-purple-200">
                    Mapped Unit
                  </span>
                </div>
              )}

              {currentRoleKey === "ADMIN" ? (
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Selected: {selectedImportUnits.length} unit(s)
                </p>
              ) : selectedUnitObj && (
                <div className="mt-2 flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500">Distribution Setting:</span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-[10px] border ${
                      Boolean(selectedUnitObj.round_robin_enabled)
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {Boolean(selectedUnitObj.round_robin_enabled) ? "Round Robin Active" : "Manual Assignment Only"}
                  </span>
                </div>
              )}
            </div>
            )}

            {/* Upload Options: Upload & Distribute vs Upload Only (Requirement 3) */}
            <div className="space-y-2 pt-1">
              <label className="block text-xs font-semibold text-slate-700">
                Distribution Action
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  importMode === "distribute"
                    ? "bg-rose-50/50 border-[#8B1E1E] shadow-2xs"
                    : "bg-white border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="importMode"
                  value="distribute"
                  checked={importMode === "distribute"}
                  onChange={() => setImportMode("distribute")}
                  className="mt-0.5 accent-[#8B1E1E]"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">Upload & Distribute</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Sequentially and evenly distribute authentic leads among active eligible counsellors in this unit via Round Robin.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  importMode === "upload_only"
                    ? "bg-rose-50/50 border-[#8B1E1E] shadow-2xs"
                    : "bg-white border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="importMode"
                  value="upload_only"
                  checked={importMode === "upload_only"}
                  onChange={() => setImportMode("upload_only")}
                  className="mt-0.5 accent-[#8B1E1E]"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">Upload Only (Retain as Unassigned)</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Save leads to this unit without assigning. You can distribute them sequentially later without affecting existing assignments.
                  </p>
                </div>
              </label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setImportFile(null)} disabled={isImporting}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmImport}
              disabled={
                isImporting ||
                !importSource.trim() ||
                ((currentRoleKey === "ADMIN" || currentRoleKey === "UNIT_HEAD") &&
                importMode === "distribute" &&
                importTargetType === "counsellors"
                  ? selectedImportCounsellors.length === 0
                  : currentRoleKey === "ADMIN" && selectedImportUnits.length === 0)
              }
              className="bg-[#8B1E1E] hover:bg-[#6d1414] text-white"
            >
              {isImporting ? "Processing Import..." : importMode === "distribute" ? "Upload & Distribute" : "Upload Only"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Distribute Unassigned Leads Confirmation Dialog (Requirement 3) */}
      <Dialog open={isDistributeModalOpen} onOpenChange={(open) => !open && !isDistributing && setIsDistributeModalOpen(false)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Distribute Unassigned Leads</DialogTitle>
            <DialogDescription>
              Sequentially distribute unassigned leads among eligible active counsellors via Unit Round Robin.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-3">
            <div className="p-3.5 bg-blue-50 rounded-xl border border-blue-100 space-y-1">
              <p className="text-xs text-blue-900 font-semibold">
                Unassigned Leads Ready for Distribution: {unassignedCount}
              </p>
              <p className="text-[11px] text-blue-700">
                Rotation will seamlessly continue from the last assigned counsellor in this unit.
              </p>
            </div>

            <p className="text-[11px] text-slate-500">
              Only unassigned leads will be processed. All existing leads and historical assignments will remain untouched.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsDistributeModalOpen(false)} disabled={isDistributing}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleDistributeUnassignedLeads}
              disabled={isDistributing || unassignedCount === 0}
              className="bg-[#8B1E1E] hover:bg-[#6d1414] text-white"
            >
              {isDistributing ? "Distributing..." : `Distribute ${unassignedCount} Leads`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Distribution Summary Dialog (Requirement 3) */}
      <Dialog open={Boolean(distributionSummary)} onOpenChange={(open) => !open && setDistributionSummary(null)}>
        <DialogContent size="md">
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle>Distribution Summary</DialogTitle>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                {distributionSummary?.mode === "distribute" ? "Round Robin Distributed" : "Uploaded as Unassigned"}
              </span>
            </div>
            <DialogDescription>
              Unit: <span className="font-semibold text-slate-800">{distributionSummary?.unit?.name || "Unit"}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="py-3 space-y-4">
            {/* Counts Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                <p className="text-xs text-slate-500 font-medium">Total Processed</p>
                <p className="text-xl font-bold text-slate-900 mt-0.5">{distributionSummary?.totalUploaded ?? 0}</p>
              </div>
              <div className="p-3 bg-blue-50 rounded-xl border border-blue-100 text-center">
                <p className="text-xs text-blue-600 font-medium">Assigned</p>
                <p className="text-xl font-bold text-blue-800 mt-0.5">{distributionSummary?.totalAssigned ?? 0}</p>
              </div>
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-100 text-center">
                <p className="text-xs text-amber-600 font-medium">Unassigned</p>
                <p className="text-xl font-bold text-amber-800 mt-0.5">{distributionSummary?.totalUnassigned ?? 0}</p>
              </div>
              <div className="p-3 bg-purple-50 rounded-xl border border-purple-100 text-center">
                <p className="text-xs text-purple-600 font-medium">Duplicates</p>
                <p className="text-xl font-bold text-purple-800 mt-0.5">{distributionSummary?.totalDuplicates ?? 0}</p>
              </div>
            </div>

            {/* Counsellor Breakdown */}
            {distributionSummary?.assignmentsByCounsellor && Object.keys(distributionSummary.assignmentsByCounsellor).length > 0 ? (
              <div className="border border-slate-200 rounded-xl p-3 bg-white">
                <h4 className="text-xs font-bold text-slate-800 mb-2 uppercase tracking-wide">
                  Counsellor Assignment Breakdown
                </h4>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {Object.entries(distributionSummary.assignmentsByCounsellor).map(([name, count]) => (
                    <div key={name} className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50">
                      <span className="font-semibold text-slate-800">{name}</span>
                      <span className="font-bold text-[#8B1E1E] bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
                        {count} {count === 1 ? "lead" : "leads"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : distributionSummary?.totalUnassigned > 0 ? (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800">
                All {distributionSummary.totalUnassigned} leads were retained as unassigned. You can distribute them anytime using the &quot;Distribute Unassigned&quot; button.
              </div>
            ) : null}

            {Array.isArray(distributionSummary?.duplicateDetails) && distributionSummary.duplicateDetails.length > 0 && (
              <div className="border border-purple-200 rounded-xl p-3 bg-purple-50/50 space-y-2">
                <h4 className="text-xs font-bold text-purple-900 uppercase tracking-wide">
                  Matched Existing Leads ({distributionSummary.totalDuplicates})
                </h4>
                <p className="text-[11px] text-purple-800">
                  These rows already existed in the CRM and were logged as recaptured inquiries on the primary lead owner&apos;s profile:
                </p>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {distributionSummary.duplicateDetails.map((d, idx) => (
                    <div key={`${d.id}-${idx}`} className="flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded-lg bg-white border border-purple-100">
                      <span className="font-semibold text-slate-800 truncate">{d.name || d.id} ({d.mobile})</span>
                      <span className="text-purple-800 shrink-0">{d.owner} · {d.unit}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button size="sm" onClick={() => setDistributionSummary(null)} className="bg-[#8B1E1E] hover:bg-[#6d1414] text-white">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) {
    return (
      <>
        {/* Top bar with punch button and role info */}
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <span className="font-semibold text-slate-700">{session?.name || currentRole.name}</span>
            <span>·</span>
            <span>{currentRole.label}</span>
          </div>
          <button
            onClick={() => { setEditingLead(null); setIsAddModalOpen(true); }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8B1E1E] text-white text-sm font-semibold hover:bg-[#6d1414] transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Punch New Lead</span>
            <span className="sm:hidden">Punch</span>
          </button>
        </div>
        <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4">
          <MetricCards metrics={scopedMetrics} activePresetFilter={presetFilter} onSelectPresetFilter={handleSelectPresetFilter} />
          {/* Quick Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 text-xs font-medium no-scrollbar">
            <button onClick={() => setPresetFilter("ALL")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 ${presetFilter === "ALL" ? "bg-[#8B1E1E] text-white border-[#8B1E1E] shadow-xs font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>Total ({scopedMetrics.total})</button>
            <button onClick={() => setPresetFilter("NEW_LEAD")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${presetFilter === "NEW_LEAD" || presetFilter === "PENDING" ? "bg-blue-700 text-white border-blue-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}><Clock className="h-3 w-3" />New ({scopedMetrics.newLeads})</button>
            <button onClick={() => setPresetFilter("ATTEMPTING_TO_CALL")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${presetFilter === "ATTEMPTING_TO_CALL" ? "bg-indigo-700 text-white border-indigo-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}><PhoneCall className="h-3 w-3" />Calling ({scopedMetrics.attemptingCall})</button>
            <button onClick={() => setPresetFilter("HOT_LEADS")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${presetFilter === "HOT_LEADS" ? "bg-amber-700 text-white border-amber-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Hot ({scopedMetrics.hotLeads})</button>
            <button onClick={() => setPresetFilter("REGISTRATION_PAID")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 ${presetFilter === "REGISTRATION_PAID" ? "bg-purple-700 text-white border-purple-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>Reg. Paid ({scopedMetrics.registrationPaid})</button>
            <button onClick={() => setPresetFilter("FEES_PAID")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 ${presetFilter === "FEES_PAID" ? "bg-teal-700 text-white border-teal-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>Fees ({scopedMetrics.feesPaid})</button>
            <button onClick={() => setPresetFilter("ADMISSION_APPROVED")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${presetFilter === "ADMISSION_APPROVED" || presetFilter === "ADMITTED" ? "bg-emerald-700 text-white border-emerald-700 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}><CheckCircle2 className="h-3 w-3" />Admitted ({scopedMetrics.admissionApproved})</button>
            <button onClick={() => setPresetFilter("RECAPTURED")} className={`px-3 py-1.5 rounded-lg border transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${presetFilter === "RECAPTURED" ? "bg-orange-600 text-white border-orange-600 font-semibold" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}><RefreshCw className="h-3 w-3" />Recaptured ({recapturedCount})</button>
          </div>
          <TableToolbar searchQuery={searchQuery} onSearchChange={(val) => { setSearchQuery(val); setCurrentPage(1); }} filters={filters} onFilterChange={handleFilterChange} onResetFilters={handleResetFilters} columnsVisibility={columnsVisibility} onToggleColumn={handleToggleColumn} density={density} onDensityChange={setDensity} onExportCSV={() => handleExportCSV(false)} onImportCSV={handleImportCSV} onDistributeUnassigned={() => setIsDistributeModalOpen(true)} unassignedCount={unassignedCount} totalResultsCount={processedLeads.length} />
          <LeadsTable leads={processedLeads} currentRoleKey={currentRoleKey} maskContact={maskContact} columnsVisibility={columnsVisibility} density={density} sortConfig={sortConfig} onSort={handleSort} selectedIds={selectedIds} onToggleSelectRow={handleToggleSelectRow} onToggleSelectAll={handleToggleSelectAll} onViewLead={openLeadView} onEditLead={(lead) => { setEditingLead(lead); setIsAddModalOpen(true); }} onDeleteLead={(lead) => setDeleteConfirmData({ open: true, lead, isBulk: false })} onQuickStatusChange={handleQuickStatusChange} onQuickCounsellorChange={handleQuickCounsellorChange} onTransferLead={handleTransferLead} onQuickContact={handleQuickContact} canDelete={currentRole.permissions.canDeleteLeads} canAssignCounsellor={currentRole.permissions.canAssignCounsellor} currentPage={currentPage} pageSize={pageSize} onPageChange={setCurrentPage} onPageSizeChange={(newSize) => { setPageSize(newSize); setCurrentPage(1); }} />
        </div>
        <BulkActionsBar selectedIds={selectedIds} onClearSelection={handleClearSelection} onBulkStatusChange={handleBulkStatusChange} onBulkAssignCounsellor={handleBulkAssignCounsellor} onBulkTransfer={handleBulkTransfer} onBulkDelete={() => setDeleteConfirmData({ open: true, lead: null, isBulk: true })} onExportSelected={() => handleExportCSV(true)} canDelete={currentRole.permissions.canDeleteLeads} canAssign={currentRole.permissions.canAssignCounsellor} />
        <AddEditLeadDialog open={isAddModalOpen} currentRoleKey={currentRoleKey} onOpenChange={(val) => { setIsAddModalOpen(val); if (!val) setEditingLead(null); }} editingLead={editingLead} onSave={handleSaveLead} checkDuplicate={checkDuplicate} />
        <LeadDetailsSheet open={Boolean(activeViewingLead)} onOpenChange={(open) => { if (!open) closeLeadView(); }} lead={activeViewingLead} onEditLead={(lead) => { setEditingLead(lead); setIsAddModalOpen(true); }} onDeleteLead={(lead) => setDeleteConfirmData({ open: true, lead, isBulk: false })} onStatusChange={handleQuickStatusChange} onCounsellorChange={handleQuickCounsellorChange} onTransferLead={handleTransferLead} onAcademicChange={handleQuickAcademicChange} onUnitChange={handleQuickUnitChange} onMaskChange={handleQuickMaskChange} onAddFollowUp={handleLogInteraction} onAddNote={(leadId, noteText) => { addNote(leadId, noteText, currentRole.name); addToast({ title: "Note Added", description: "Internal note saved.", type: "info" }); }} onQuickContact={handleQuickContact} onViewRelatedLead={openLeadView} onRefresh={refreshLeads} canDelete={currentRole.permissions.canDeleteLeads} canAssignCounsellor={currentRole.permissions.canAssignCounsellor} allLeads={leads} />
        <QuickContactModal open={contactModalData.open} onOpenChange={(val) => setContactModalData((prev) => ({ ...prev, open: val }))} lead={contactModalData.lead} type={contactModalData.type} onLogInteraction={handleLogInteraction} />
        <DeleteConfirmDialog open={deleteConfirmData.open} onOpenChange={(val) => setDeleteConfirmData((prev) => ({ ...prev, open: val }))} targetLead={deleteConfirmData.lead} isBulk={deleteConfirmData.isBulk} count={selectedIds.length} onConfirm={handleDeleteLeadConfirm} />
        {importAndDistributeDialogs}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#FBFBFC] flex flex-col">
      {/* Header */}
      <Header
        currentRoleKey={currentRoleKey}
        onSwitchRole={switchRole}
        onLogout={logout}
        onOpenAddModal={() => {
          setEditingLead(null);
          setIsAddModalOpen(true);
        }}

        totalLeadsCount={leads.length}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full px-3 sm:px-5 lg:px-6 py-4">
        {/* Role Scoping Banner (for Counsellor view) */}

        {/* Date Range Filter for Metrics & Tabs */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200/90 rounded-xl px-3 py-2 shadow-2xs">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            <Calendar className="h-3.5 w-3.5 text-[#8B1E1E] shrink-0" />
            <span className="font-semibold text-slate-700 mr-1">Date Range:</span>
          {(() => {
            const now = new Date();
            const toIso = (d) =>
              `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const todayIso = toIso(now);
            const sevenDaysAgo = new Date(now);
            sevenDaysAgo.setDate(now.getDate() - 6);
            const sevenDaysIso = toIso(sevenDaysAgo);
            const monthStartIso = toIso(new Date(now.getFullYear(), now.getMonth(), 1));

            const isAll = !metricDateFrom && !metricDateTo;
            const isToday = metricDateFrom === todayIso && metricDateTo === todayIso;
            const is7D = metricDateFrom === sevenDaysIso && metricDateTo === todayIso;
            const isMonth = metricDateFrom === monthStartIso && metricDateTo === todayIso;

            const btnCls = (active) =>
              `px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`;

            return (
              <>
                <button type="button" onClick={() => applyQuickDateRange("ALL")} className={btnCls(isAll)}>
                  All Time
                </button>
                <button type="button" onClick={() => applyQuickDateRange("TODAY")} className={btnCls(isToday)}>
                  Today
                </button>
                <button type="button" onClick={() => applyQuickDateRange("7D")} className={btnCls(is7D)}>
                  Last 7 Days
                </button>
                <button type="button" onClick={() => applyQuickDateRange("MONTH")} className={btnCls(isMonth)}>
                  This Month
                </button>
              </>
            );
          })()}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            <input
              type="date"
              value={metricDateFrom}
              onChange={(e) => {
                setMetricDateFrom(e.target.value);
                setCurrentPage(1);
              }}
              className="h-7 px-2 rounded-md border border-slate-200 text-[11px] text-slate-700 outline-none focus:border-[#8B1E1E]"
              aria-label="From date"
            />
            <span className="text-slate-400 text-[11px]">to</span>
            <input
              type="date"
              value={metricDateTo}
              onChange={(e) => {
                setMetricDateTo(e.target.value);
                setCurrentPage(1);
              }}
              className="h-7 px-2 rounded-md border border-slate-200 text-[11px] text-slate-700 outline-none focus:border-[#8B1E1E]"
              aria-label="To date"
            />
            {(metricDateFrom || metricDateTo) && (
              <button
                type="button"
                onClick={() => applyQuickDateRange("ALL")}
                className="px-2 py-1 rounded-md text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Top Summary Metrics Cards */}
        <MetricCards
          metrics={scopedMetrics}
          activePresetFilter={presetFilter}
          onSelectPresetFilter={handleSelectPresetFilter}
        />

        {/* Quick Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-2 text-xs font-medium no-scrollbar">
          <button
            onClick={() => setPresetFilter("ALL")}
            className={`px-3 py-1.5 rounded-lg border transition-all ${
              presetFilter === "ALL"
                ? "bg-[#8B1E1E] text-white border-[#8B1E1E] shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Total Leads ({scopedMetrics.total})
          </button>
          <button
            onClick={() => setPresetFilter("NEW_LEAD")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "NEW_LEAD" || presetFilter === "PENDING"
                ? "bg-blue-700 text-white border-blue-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Clock className="h-3 w-3" />
            <span>New Leads ({scopedMetrics.newLeads})</span>
          </button>
          <button
            onClick={() => setPresetFilter("ATTEMPTING_TO_CALL")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "ATTEMPTING_TO_CALL"
                ? "bg-indigo-700 text-white border-indigo-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <PhoneCall className="h-3 w-3" />
            <span>Attempting to call ({scopedMetrics.attemptingCall})</span>
          </button>
          <button
            onClick={() => setPresetFilter("HOT_LEADS")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "HOT_LEADS"
                ? "bg-amber-700 text-white border-amber-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            <span>Hot Leads ({scopedMetrics.hotLeads})</span>
          </button>
          <button
            onClick={() => setPresetFilter("REGISTRATION_PAID")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "REGISTRATION_PAID"
                ? "bg-purple-700 text-white border-purple-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
            <span>Registration Paid ({scopedMetrics.registrationPaid})</span>
          </button>
          <button
            onClick={() => setPresetFilter("FEES_PAID")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "FEES_PAID"
                ? "bg-teal-700 text-white border-teal-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
            <span>Fees Collected ({scopedMetrics.feesPaid})</span>
          </button>
          <button
            onClick={() => setPresetFilter("ADMISSION_APPROVED")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "ADMISSION_APPROVED" || presetFilter === "ADMITTED"
                ? "bg-emerald-700 text-white border-emerald-700 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>Admission Approved ({scopedMetrics.admissionApproved})</span>
          </button>
          <button
            onClick={() => setPresetFilter("RECAPTURED")}
            className={`px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
              presetFilter === "RECAPTURED"
                ? "bg-orange-600 text-white border-orange-600 shadow-xs font-semibold"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <RefreshCw className="h-3 w-3" />
            <span>Recaptured ({recapturedCount})</span>
          </button>
        </div>

        {/* Powerful Table Toolbar */}
        <TableToolbar
          searchQuery={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            setCurrentPage(1);
          }}
          filters={filters}
          onFilterChange={handleFilterChange}
          onResetFilters={handleResetFilters}
          columnsVisibility={columnsVisibility}
          onToggleColumn={handleToggleColumn}
          density={density}
          onDensityChange={setDensity}
          onExportCSV={() => handleExportCSV(false)}
          onImportCSV={handleImportCSV}
          onDistributeUnassigned={() => setIsDistributeModalOpen(true)}
          unassignedCount={unassignedCount}
          totalResultsCount={processedLeads.length}
        />

        {/* Leads Data Table or Loading Skeleton */}
        {!isLoaded ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : (
          <LeadsTable
            leads={processedLeads}
            currentRoleKey={currentRoleKey}
            maskContact={maskContact}
            columnsVisibility={columnsVisibility}
            density={density}
            sortConfig={sortConfig}
            onSort={handleSort}
            selectedIds={selectedIds}
            onToggleSelectRow={handleToggleSelectRow}
            onToggleSelectAll={handleToggleSelectAll}
            onViewLead={openLeadView}
            onEditLead={(lead) => {
              setEditingLead(lead);
              setIsAddModalOpen(true);
            }}
            onDeleteLead={(lead) => {
              setDeleteConfirmData({
                open: true,
                lead,
                isBulk: false,
              });
            }}
            onQuickStatusChange={handleQuickStatusChange}
            onQuickCounsellorChange={handleQuickCounsellorChange}
            onTransferLead={handleTransferLead}
            onQuickContact={handleQuickContact}
            canDelete={currentRole.permissions.canDeleteLeads}
            canAssignCounsellor={currentRole.permissions.canAssignCounsellor}
            currentPage={currentPage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
          />
        )}
      </main>

      {/* Bulk Actions Floating Bar */}
      <BulkActionsBar
        selectedIds={selectedIds}
        onClearSelection={handleClearSelection}
        onBulkStatusChange={handleBulkStatusChange}
        onBulkAssignCounsellor={handleBulkAssignCounsellor}
        onBulkTransfer={handleBulkTransfer}
        onBulkDelete={() => {
          setDeleteConfirmData({
            open: true,
            lead: null,
            isBulk: true,
          });
        }}
        onExportSelected={() => handleExportCSV(true)}
        canDelete={currentRole.permissions.canDeleteLeads}
        canAssign={currentRole.permissions.canAssignCounsellor}
      />

      {/* Add / Edit Lead Dialog */}
      <AddEditLeadDialog
        open={isAddModalOpen}
        currentRoleKey={currentRoleKey}
        onOpenChange={(val) => {
          setIsAddModalOpen(val);
          if (!val) setEditingLead(null);
        }}
        editingLead={editingLead}
        onSave={handleSaveLead}
        checkDuplicate={checkDuplicate}
      />

      {/* Complete Lead Profile Sheet / Drawer */}
      <LeadDetailsSheet
        open={Boolean(activeViewingLead)}
        onOpenChange={(open) => {
          if (!open) closeLeadView();
        }}
        lead={activeViewingLead}
        onEditLead={(lead) => {
          setEditingLead(lead);
          setIsAddModalOpen(true);
        }}
        onDeleteLead={(lead) => {
          setDeleteConfirmData({
            open: true,
            lead,
            isBulk: false,
          });
        }}
        onStatusChange={handleQuickStatusChange}
        onCounsellorChange={handleQuickCounsellorChange}
        onTransferLead={handleTransferLead}
        onAcademicChange={handleQuickAcademicChange}
        onUnitChange={handleQuickUnitChange}
        onMaskChange={handleQuickMaskChange}
        onAddFollowUp={handleLogInteraction}
        onAddNote={(leadId, noteText) => {
          addNote(leadId, noteText, currentRole.name);
          addToast({
            title: "Note Added",
            description: "Internal counsellor note saved.",
            type: "info",
          });
        }}
        onQuickContact={handleQuickContact}
        onViewRelatedLead={openLeadView}
        onRefresh={refreshLeads}
        canDelete={currentRole.permissions.canDeleteLeads}
        canAssignCounsellor={currentRole.permissions.canAssignCounsellor}
        allLeads={leads}
      />

      {/* Quick Contact Modal (Call log / Email) */}
      <QuickContactModal
        open={contactModalData.open}
        onOpenChange={(val) =>
          setContactModalData((prev) => ({ ...prev, open: val }))
        }
        lead={contactModalData.lead}
        type={contactModalData.type}
        onLogInteraction={handleLogInteraction}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        open={deleteConfirmData.open}
        onOpenChange={(val) =>
          setDeleteConfirmData((prev) => ({ ...prev, open: val }))
        }
        targetLead={deleteConfirmData.lead}
        isBulk={deleteConfirmData.isBulk}
        count={selectedIds.length}
        onConfirm={handleDeleteLeadConfirm}
      />
      {importAndDistributeDialogs}
    </div>
  );
}
