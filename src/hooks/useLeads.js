"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { INITIAL_LEADS } from "@/data/initialLeads";
import { USER_ROLES, getSourceIntegrationLabel } from "@/lib/constants";

const ROLE_STORAGE_KEY = "crm_lms_current_role_v1";

function normalizePhone(phone = "") {
  return phone.replace(/[^0-9]/g, "").slice(-10); // get last 10 digits
}

function normalizeEmail(email = "") {
  return email.trim().toLowerCase();
}

function getSessionUser() {
  try {
    const raw = localStorage.getItem("crm_lms_user_v1");
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

function getActorLabel(fallbackRole) {
  const parsed = getSessionUser();
  if (parsed?.name) {
    return parsed.role ? `${parsed.name} (${parsed.role})` : parsed.name;
  }
  return fallbackRole?.name ? `${fallbackRole.name} (${fallbackRole.label || "User"})` : "System";
}

export function useLeads() {
  const [leads, setLeads] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [currentRoleKey, setCurrentRoleKey] = useState("ADMIN");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [maskContact, setMaskContact] = useState(false);
  const leadsRef = useRef(leads);
  const mutationVersionRef = useRef(0);

  useEffect(() => {
    leadsRef.current = leads;
  }, [leads]);

  const fetchLeadsFromDb = useCallback(async () => {
    const reqVersion = mutationVersionRef.current;
    try {
      // Try role-scoped endpoint first
      let res = await fetch("/api/crm/leads", { cache: "no-store" });
      if (!res.ok || res.status === 401) {
        // Fall back to general leads endpoint
        res = await fetch("/api/leads", { cache: "no-store" });
      }
      if (!res.ok) throw new Error("Failed to fetch leads");
      const data = await res.json();
      // Discard stale responses if a local mutation happened while this GET was in flight
      if (mutationVersionRef.current !== reqVersion) return;
      if (data.success && Array.isArray(data.leads)) {
        setLeads(data.leads);
        setMaskContact(Boolean(data.maskContact));
      }
    } catch (e) {
      console.error("Error fetching leads from MySQL API:", e);
      // Fallback to initial leads if database query fails
      setLeads((prev) => (prev.length > 0 ? prev : INITIAL_LEADS));
    } finally {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLeadsFromDb();

    try {
      const savedRole = localStorage.getItem(ROLE_STORAGE_KEY);
      const isAuth = localStorage.getItem("crm_lms_is_auth") === "true";
      if (savedRole && USER_ROLES[savedRole]) {
        setCurrentRoleKey(savedRole);
      }
      setIsAuthenticated(isAuth);
    } catch (e) {
      console.error(e);
    }
  }, [fetchLeadsFromDb]);

  // Auto-refresh leads every 10s when tab is visible and on window focus
  useEffect(() => {
    if (!isAuthenticated && !isLoaded) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        fetchLeadsFromDb();
      }
    };

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchLeadsFromDb();
      }
    }, 10000);

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [isAuthenticated, isLoaded, fetchLeadsFromDb]);

  const login = useCallback((roleKey, sessionData) => {
    if (USER_ROLES[roleKey]) {
      setCurrentRoleKey(roleKey);
      setIsAuthenticated(true);
      try {
        localStorage.setItem(ROLE_STORAGE_KEY, roleKey);
        localStorage.setItem("crm_lms_is_auth", "true");
        if (sessionData) {
          localStorage.setItem("crm_lms_user_v1", JSON.stringify({ ...sessionData, roleKey }));
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const logout = useCallback(async () => {
    setIsAuthenticated(false);
    try {
      localStorage.setItem("crm_lms_is_auth", "false");
      localStorage.removeItem("crm_lms_user_v1");
      // Clear cookie via API
      await fetch("/api/auth/login", { method: "DELETE" }).catch(() => {});
    } catch (e) {
      console.error(e);
    }
  }, []);

  const switchRole = useCallback((roleKey) => {
    if (USER_ROLES[roleKey]) {
      setCurrentRoleKey(roleKey);
      try {
        localStorage.setItem(ROLE_STORAGE_KEY, roleKey);
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const currentRole = USER_ROLES[currentRoleKey] || USER_ROLES.ADMIN;

  // Real-time duplicate detection helper
  const checkDuplicate = useCallback(
    (mobile, email, excludeLeadId = null) => {
      const normMobile = normalizePhone(mobile);
      const normEmail = normalizeEmail(email);

      if (!normMobile && !normEmail) {
        return { isDuplicate: false, matchedLead: null, matchType: null };
      }

      const found = leads.find((l) => {
        if (excludeLeadId && l.id === excludeLeadId) return false;

        const lMobile = normalizePhone(l.mobile);
        const lEmail = normalizeEmail(l.email);

        const matchPhone = normMobile && lMobile && normMobile === lMobile;
        const matchMail = normEmail && lEmail && normEmail === lEmail;

        return matchPhone || matchMail;
      });

      if (!found) {
        return { isDuplicate: false, matchedLead: null, matchType: null };
      }

      const lMobile = normalizePhone(found.mobile);
      const lEmail = normalizeEmail(found.email);
      const matchPhone = normMobile && lMobile && normMobile === lMobile;
      const matchMail = normEmail && lEmail && normEmail === lEmail;

      let matchType = "mobile";
      if (matchPhone && matchMail) matchType = "both";
      else if (matchMail) matchType = "email";

      return {
        isDuplicate: true,
        matchedLead: found,
        matchType,
      };
    },
    [leads]
  );

  // Add a new lead (persists to MySQL)
  const addLead = useCallback(
    async (leadData) => {
      const punchDate = new Date().toISOString();
      const dupCheck = checkDuplicate(leadData.mobile, leadData.email);

      if (dupCheck.isDuplicate) {
        return { isDuplicate: true, duplicateInfo: dupCheck };
      }

      const newId = `LD-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const actor = getActorLabel(currentRole);
      const sessionUser = getSessionUser();
      const effectiveCounsellor =
        leadData.counsellor ||
        (currentRoleKey === "COUNSELLOR" ? sessionUser?.name || currentRole.name : "");

      const newLead = {
        ...leadData,
        counsellor: effectiveCounsellor,
        id: newId,
        leadType: "Primary",
        duplicateOfId: null,
        duplicateCount: 0,
        punchDate,
        notes: leadData.notes || [],
        followUps: leadData.followUps || [],
        timeline: [
          ...(effectiveCounsellor
            ? [
                {
                  date: punchDate,
                  event: "Counsellor Assigned",
                  detail: `Assigned to ${effectiveCounsellor}`,
                  actor,
                },
              ]
            : []),
          {
            date: punchDate,
            event: "Lead Punched",
            detail: `Captured via ${getSourceIntegrationLabel(leadData.source)}`,
            actor,
            source: getSourceIntegrationLabel(leadData.source),
          },
        ],
      };

      // Optimistic update
      setLeads((prev) => {
        return [newLead, ...prev];
      });

      // API call to MySQL
      try {
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lead: newLead,
            updatePrimaryId: null,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.isDuplicate) {
            setLeads((prev) =>
              prev
                .filter((item) => item.id !== newId)
                .map((item) => (data.lead && item.id === data.lead.id ? data.lead : item))
            );
            return {
              isDuplicate: true,
              duplicateInfo: {
                isDuplicate: true,
                matchedLead: data.lead || { id: data.primaryLeadId },
                matchType: "mobile/email",
              },
            };
          }
          if (data.success && data.lead) {
            setLeads((prev) =>
              prev.map((item) => (item.id === newId ? data.lead : item))
            );
            return { lead: data.lead, duplicateInfo: dupCheck };
          }
        }
      } catch (err) {
        console.error("Error saving lead to MySQL:", err);
      }

      return { lead: newLead, duplicateInfo: dupCheck };
    },
    [checkDuplicate, currentRole, currentRoleKey]
  );

  // Update existing lead (persists to MySQL)
  const updateLead = useCallback(
    async (id, updatedFields) => {
      const now = new Date().toISOString();
      const actor = getActorLabel(currentRole);
      const currentLead = leadsRef.current.find((item) => item.id === id);

      const timelineEvents = [...(currentLead?.timeline || [])];
      const newEvents = [];

      if (updatedFields.status && updatedFields.status !== currentLead?.status) {
        newEvents.push({
          date: now,
          event: "Status Updated",
          detail: `Changed from '${currentLead?.status || "None"}' to '${updatedFields.status}'`,
          actor,
        });
      }
      if (updatedFields.counsellor && updatedFields.counsellor !== currentLead?.counsellor) {
        newEvents.push({
          date: now,
          event: "Lead Transferred (Counsellor)",
          detail: `Transferred from '${currentLead?.counsellor || "Unassigned"}' to '${updatedFields.counsellor}'`,
          actor,
        });
      }
      if (updatedFields.center && updatedFields.center !== currentLead?.center) {
        newEvents.push({
          date: now,
          event: "Unit Transferred",
          detail: `Transferred from '${currentLead?.center || "Unassigned"}' to '${updatedFields.center}'`,
          actor,
        });
      }
      if (
        (updatedFields.college && updatedFields.college !== currentLead?.college) ||
        (updatedFields.course && updatedFields.course !== currentLead?.course)
      ) {
        const changes = [];
        if (updatedFields.college && updatedFields.college !== currentLead?.college) {
          changes.push(`College: '${currentLead?.college || "None"}' -> '${updatedFields.college}'`);
        }
        if (updatedFields.course && updatedFields.course !== currentLead?.course) {
          changes.push(`Course: '${currentLead?.course || "None"}' -> '${updatedFields.course}'`);
        }
        newEvents.push({
          date: now,
          event: "Preferred College / Course Updated",
          detail: changes.join(" • "),
          actor,
        });
      }

      if (updatedFields.source && updatedFields.source !== currentLead?.source) {
        const nextSourceLabel = getSourceIntegrationLabel(updatedFields.source);
        newEvents.push({
          date: now,
          event: "Lead Source Updated",
          detail: `Source changed from '${currentLead?.source || "None"}' to '${nextSourceLabel}'`,
          actor,
          source: nextSourceLabel,
        });
      }

      const trackedOtherFields = [
        { key: "name", label: "Name" },
        { key: "mobile", label: "Mobile" },
        { key: "email", label: "Email" },
        { key: "city", label: "City" },
        { key: "score", label: "Score" },
        { key: "leadType", label: "Lead Type" },
      ];
      const otherChanges = [];
      for (const { key, label } of trackedOtherFields) {
        if (
          updatedFields[key] !== undefined &&
          String(updatedFields[key] ?? "") !== String(currentLead?.[key] ?? "")
        ) {
          otherChanges.push(`${label}: '${currentLead?.[key] || "Empty"}' -> '${updatedFields[key]}'`);
        }
      }
      if (otherChanges.length > 0) {
        newEvents.push({
          date: now,
          event: "Lead Details Edited",
          detail: otherChanges.join(" • "),
          actor,
        });
      }

      timelineEvents.unshift(...newEvents);

      const mergedLead = currentLead
        ? { ...currentLead, ...updatedFields, timeline: timelineEvents }
        : { id, ...updatedFields, timeline: timelineEvents };

      mutationVersionRef.current += 1;
      setLeads((prev) => prev.map((item) => (item.id === id ? mergedLead : item)));

      // API call to MySQL (only send changed fields + timeline to avoid overwriting read-only columns)
      try {
        const res = await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            updatedFields: {
              ...updatedFields,
              timeline: timelineEvents,
            },
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          console.error("Error updating lead in MySQL:", data.error || res.status);
          await fetchLeadsFromDb();
        }
      } catch (err) {
        console.error("Error updating lead in MySQL:", err);
        await fetchLeadsFromDb();
      }
    },
    [currentRole, fetchLeadsFromDb]
  );

  // Quick update status
  const updateLeadStatus = useCallback(
    async (id, newStatus, statusNote = "", subStage = "") => {
      const cleanNote = String(statusNote || "").trim();
      const cleanSubStage = String(subStage || "").trim();
      if (!cleanNote && !cleanSubStage) {
        updateLead(id, { status: newStatus, sub_stage: null });
        return;
      }

      const now = new Date().toISOString();
      const actor = getActorLabel(currentRole);
      const currentLead = leadsRef.current.find((lead) => lead.id === id);
      const prevStatus = currentLead?.status || "New Lead";
      const prevSub = currentLead?.sub_stage ? ` (${currentLead.sub_stage})` : "";
      const nextSub = cleanSubStage ? ` (${cleanSubStage})` : "";

      const newNote = {
        id: "note-" + Date.now(),
        date: now,
        author: currentRole.name,
        text: `[Stage → ${newStatus}${cleanSubStage ? ` · ${cleanSubStage}` : ""}]${cleanNote ? ` ${cleanNote}` : ""}`,
      };

      const newTimelineEvent = {
        date: now,
        event: "Lead Stage Changed",
        detail: `Stage changed from "${prevStatus}${prevSub}" to "${newStatus}${nextSub}"${cleanNote ? ` — Note: ${cleanNote}` : ""}`,
        actor,
      };

      const updatedNotes = cleanNote ? [newNote, ...(currentLead?.notes || [])] : [...(currentLead?.notes || [])];
      const updatedTimeline = [newTimelineEvent, ...(currentLead?.timeline || [])];

      mutationVersionRef.current += 1;
      setLeads((prev) =>
        prev.map((lead) =>
          lead.id === id
            ? {
                ...lead,
                status: newStatus,
                sub_stage: cleanSubStage || null,
                notes: updatedNotes,
                timeline: updatedTimeline,
              }
            : lead
        )
      );

      try {
        const res = await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            updatedFields: {
              status: newStatus,
              sub_stage: cleanSubStage || null,
              notes: updatedNotes,
              timeline: updatedTimeline,
            },
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          console.error("Error updating lead stage with sub-stage in MySQL:", data.error || res.status);
          await fetchLeadsFromDb();
        }
      } catch (err) {
        console.error("Error updating lead stage with sub-stage in MySQL:", err);
        await fetchLeadsFromDb();
      }
    },
    [updateLead, currentRole, fetchLeadsFromDb]
  );

  // Delete lead (persists to MySQL)
  const deleteLead = useCallback(
    async (id) => {
      setLeads((prev) => prev.filter((item) => item.id !== id));

      try {
        await fetch(`/api/leads?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
      } catch (err) {
        console.error("Error deleting lead from MySQL:", err);
      }
    },
    []
  );

  // Add a follow-up record (persists to MySQL)
  const addFollowUp = useCallback(
    async (leadId, followUpData) => {
      const now = new Date().toISOString();
      const actor = getActorLabel(currentRole);
      const newFollowUp = {
        id: "fu-" + Date.now(),
        date: now,
        ...followUpData,
      };

      const currentLead = leadsRef.current.find((lead) => lead.id === leadId);
      const newEvents = [
        {
          date: now,
          event: followUpData.disposition ? "Call / Record Punched" : "Follow-up Logged",
          detail: `${followUpData.mode || "Call"}: ${followUpData.outcome || "Follow-up completed"}`,
          actor,
        },
      ];
      if (followUpData.updateStatusTo && followUpData.updateStatusTo !== currentLead?.status) {
        newEvents.unshift({
          date: now,
          event: "Status Updated",
          detail: `Changed from '${currentLead?.status || "None"}' to '${followUpData.updateStatusTo}'`,
          actor,
        });
      }

      const updatedTimeline = [
        ...newEvents,
        ...(currentLead?.timeline || []),
      ];

      const updatedLead = currentLead
        ? {
            ...currentLead,
            status: followUpData.updateStatusTo || currentLead.status,
            followUps: [newFollowUp, ...(currentLead.followUps || [])],
            timeline: updatedTimeline,
          }
        : null;

      if (updatedLead) {
        setLeads((prev) => prev.map((lead) => (lead.id === leadId ? updatedLead : lead)));
      }

      try {
        await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: leadId,
            updatedFields: {
              status: updatedLead ? updatedLead.status : followUpData.updateStatusTo,
              followUps: updatedLead ? updatedLead.followUps : [newFollowUp],
              timeline: updatedTimeline,
            },
            followUpLog: {
              counsellor: followUpData.counsellor || currentLead?.counsellor,
              mode: followUpData.mode,
              outcome: followUpData.outcome,
              disposition: followUpData.disposition,
              notes: followUpData.notes,
              duration: followUpData.duration || 0,
            },
          }),
        });
      } catch (err) {
        console.error("Error saving follow-up to MySQL:", err);
      }
    },
    [currentRole]
  );

  // Add internal note (persists to MySQL)
  const addNote = useCallback(
    async (leadId, noteText, authorName) => {
      const now = new Date().toISOString();
      const newNote = {
        id: "note-" + Date.now(),
        date: now,
        author: authorName || currentRole.name,
        text: noteText,
      };

      const actor = getActorLabel(currentRole);
      const currentLead = leadsRef.current.find((lead) => lead.id === leadId);
      const updatedTimeline = [
        {
          date: now,
          event: "Note Added",
          detail: noteText,
          actor,
        },
        ...(currentLead?.timeline || []),
      ];

      const updatedLead = currentLead
        ? {
            ...currentLead,
            notes: [newNote, ...(currentLead.notes || [])],
            timeline: updatedTimeline,
          }
        : null;

      if (updatedLead) {
        setLeads((prev) => prev.map((lead) => (lead.id === leadId ? updatedLead : lead)));
      }

      try {
        await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: leadId,
            updatedFields: {
              notes: updatedLead ? updatedLead.notes : [newNote],
              timeline: updatedTimeline,
            },
          }),
        });
      } catch (err) {
        console.error("Error saving note to MySQL:", err);
      }
    },
    [currentRole]
  );

  // Bulk lead stage & sub-stage update (persists to MySQL)
  const bulkUpdateStatus = useCallback(
    async (leadIds, newStatus, subStage = "", note = "") => {
      const now = new Date().toISOString();
      const actor = getActorLabel(currentRole);
      const cleanSub = String(subStage || "").trim();
      const cleanNote = String(note || "").trim();
      setLeads((prev) => {
        return prev.map((lead) => {
          if (!leadIds.includes(lead.id)) return lead;
          const prevLabel = `${lead.status || "None"}${lead.sub_stage ? ` (${lead.sub_stage})` : ""}`;
          const nextLabel = `${newStatus}${cleanSub ? ` (${cleanSub})` : ""}`;
          return {
            ...lead,
            status: newStatus,
            sub_stage: cleanSub || null,
            timeline: [
              {
                date: now,
                event: "Bulk Lead Stage Updated",
                detail: `Stage changed from '${prevLabel}' to '${nextLabel}' via bulk action${cleanNote ? ` — Note: ${cleanNote}` : ""}`,
                actor,
              },
              ...(lead.timeline || []),
            ],
          };
        });
      });

      try {
        await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "bulkUpdateStatus",
            leadIds,
            status: newStatus,
            subStage: cleanSub,
            note: cleanNote,
          }),
        });
      } catch (err) {
        console.error("Error bulk updating lead stage in MySQL:", err);
      }
    },
    [currentRole]
  );

  // Bulk assign counsellor (persists to MySQL)
  const bulkAssignCounsellor = useCallback(
    async (leadIds, counsellorName, meta = {}) => {
      const now = new Date().toISOString();
      const actor = getActorLabel(currentRole);
      const { unitId = null, unitName = null, counsellorId = null } = meta || {};
      setLeads((prev) => {
        return prev.map((lead) => {
          if (!leadIds.includes(lead.id)) return lead;
          return {
            ...lead,
            counsellor: counsellorName,
            ...(counsellorId !== null ? { counsellor_id: counsellorId } : {}),
            ...(unitId !== null ? { unit_id: unitId } : {}),
            ...(unitName !== null ? { center: unitName } : {}),
            timeline: [
              {
                date: now,
                event: "Lead Transferred (Bulk)",
                detail: `Transferred from '${lead.counsellor || "Unassigned"}' to '${counsellorName}'${unitName ? ` (${unitName})` : ""} via bulk action`,
                actor,
              },
              ...(lead.timeline || []),
            ],
          };
        });
      });

      try {
        await fetch("/api/leads", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "bulkAssignCounsellor",
            leadIds,
            counsellor: counsellorName,
            counsellorId,
            unitId,
            unitName,
          }),
        });
      } catch (err) {
        console.error("Error bulk assigning counsellor in MySQL:", err);
      }
    },
    [currentRole]
  );

  // Bulk delete leads (persists to MySQL)
  const bulkDeleteLeads = useCallback(
    async (leadIds) => {
      setLeads((prev) => prev.filter((lead) => !leadIds.includes(lead.id)));

      try {
        await fetch(`/api/leads?ids=${encodeURIComponent(leadIds.join(","))}`, {
          method: "DELETE",
        });
      } catch (err) {
        console.error("Error bulk deleting leads in MySQL:", err);
      }
    },
    []
  );

  // Reset to initial sample data in MySQL
  const resetToSampleData = useCallback(async () => {
    setLeads(INITIAL_LEADS);
    try {
      await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
    } catch (err) {
      console.error("Error resetting data in MySQL:", err);
    }
  }, []);

  // Role-filtered leads view
  const visibleLeads = useMemo(() => {
    if (currentRole.permissions.viewAllLeads) {
      return leads;
    }
    // For Counsellor role: strictly leads assigned to the logged-in counsellor's own bucket
    if (currentRoleKey === "COUNSELLOR") {
      const sessionUser = getSessionUser();
      const activeCounsellorName = (sessionUser?.name || currentRole.name || "").trim().toLowerCase();
      const activeCounsellorId = sessionUser?.id;
      return leads.filter((l) => {
        const matchesName =
          activeCounsellorName &&
          (l.counsellor || "").trim().toLowerCase() === activeCounsellorName;
        const matchesId =
          activeCounsellorId &&
          l.counsellor_id &&
          Number(l.counsellor_id) === Number(activeCounsellorId);
        return matchesName || matchesId;
      });
    }
    // For Unit Head: backend already scopes to unit mapped counsellors + unassigned leads
    return leads;
  }, [leads, currentRole, currentRoleKey]);

  // Bulk Upload with Distribution Mode
  const uploadBulkLeads = useCallback(
    async (
      leadsArray,
      { unitIdentifier, unitIdentifiers = [], mode = "distribute", counsellorIds = [], counsellorNames = [] }
    ) => {
      try {
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "bulkUpload",
            leads: leadsArray,
            unitIdentifier,
            unitIdentifiers,
            mode,
            counsellorIds,
            counsellorNames,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to upload leads");
        }
        await fetchLeadsFromDb();
        return data.summary;
      } catch (err) {
        console.error("uploadBulkLeads error:", err);
        throw err;
      }
    },
    [fetchLeadsFromDb]
  );

  // Distribute Unassigned Leads
  const distributeUnassigned = useCallback(
    async ({ unitId, unitName, leadIds = null }) => {
      try {
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "distributeUnassigned",
            unitId,
            unitName,
            leadIds,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to distribute leads");
        }
        await fetchLeadsFromDb();
        return data.summary;
      } catch (err) {
        console.error("distributeUnassigned error:", err);
        throw err;
      }
    },
    [fetchLeadsFromDb]
  );

  // Metrics computation for summary cards
  const metrics = useMemo(() => {
    const total = visibleLeads.length;

    // Leads punched today
    const today = new Date().toISOString().split("T")[0];
    const todayLeads = visibleLeads.filter((l) => l.punchDate && l.punchDate.startsWith(today)).length;

    const primaryLeads = visibleLeads.filter((l) => l.leadType === "Primary").length;
    const duplicateLeads = visibleLeads.filter((l) => l.leadType === "Duplicate").length;

    // 5 Lead Status metrics
    const newLeads = visibleLeads.filter((l) => l.status === "New Lead" || l.status === "Pending").length;
    const registrationPaid = visibleLeads.filter((l) => l.status === "Registration Paid").length;
    const hotLeads = visibleLeads.filter((l) => l.status === "Hot").length;
    const feesPaid = visibleLeads.filter((l) => l.status === "Fees Collected").length;
    const admissionApproved = visibleLeads.filter((l) => l.status === "Admission Approved" || l.status === "Admitted").length;

    const conversionRate = total > 0 ? ((admissionApproved / total) * 100).toFixed(1) : 0;

    return {
      total,
      todayLeads,
      primaryLeads,
      duplicateLeads,
      newLeads,
      registrationPaid,
      hotLeads,
      feesPaid,
      admissionApproved,
      // Compatibility aliases
      pendingAdmissions: newLeads,
      followUpAdmissions: registrationPaid,
      totalAdmitted: admissionApproved,
      conversionRate,
    };
  }, [visibleLeads]);

  return {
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
    refreshLeads: fetchLeadsFromDb,
    metrics,
  };
}
