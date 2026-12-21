"use client";

import React, { useState, useEffect } from "react";
import {
  Mail,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  Lock,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/hooks/useAuth";
import { formatDate } from "@/lib/utils";

function applyPlaceholders(text = "", lead = {}, senderName = "") {
  return String(text || "")
    .replace(/\{\{\s*name\s*\}\}/gi, lead.name || "Student")
    .replace(/\{\{\s*course\s*\}\}/gi, lead.course || "your preferred program")
    .replace(/\{\{\s*college\s*\}\}/gi, lead.college || "our partner universities")
    .replace(/\{\{\s*counsellor\s*\}\}/gi, senderName || lead.counsellor || "Compare Degree Team")
    .replace(/\{\{\s*email\s*\}\}/gi, lead.email || "")
    .replace(/\{\{\s*mobile\s*\}\}/gi, lead.mobile || "");
}

export function LeadEmailTab({ lead }) {
  const { session, userRoleKey } = useAuth();
  const isAdmin = userRoleKey === "ADMIN" || session?.role === "Admin";
  const leadId = lead?.id || "";
  const lockedEmail =
    lead?.email && String(lead.email).includes("@") ? String(lead.email).trim() : "";

  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [emails, setEmails] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [syncingReplies, setSyncingReplies] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  const handleSyncReplies = async () => {
    if (!leadId || syncingReplies) return;
    setSyncingReplies(true);
    setError("");
    try {
      const res = await fetch(
        `/api/crm/send-email?leadId=${encodeURIComponent(leadId)}&sync=1`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (data?.success && Array.isArray(data.emails)) {
        setEmails(data.emails);
        const imported = Number(data.importedReplies || 0);
        setSuccessMsg(
          imported > 0
            ? `Fetched ${imported} new email ${imported === 1 ? "reply" : "replies"} from inbox.`
            : "Checked inbox — no new replies yet."
        );
      } else {
        setError(data?.error || "Could not check inbox for replies.");
      }
    } catch {
      setError("Network error while checking replies.");
    } finally {
      setSyncingReplies(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/admin/email-templates", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.success && Array.isArray(data.templates)) {
          setTemplates(data.templates);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!leadId) return;
    let active = true;

    const loadHistory = () => {
      fetch(`/api/crm/send-email?leadId=${encodeURIComponent(leadId)}`, {
        cache: "no-store",
      })
        .then((res) => res.json())
        .then((data) => {
          if (!active) return;
          if (data?.success && Array.isArray(data.emails)) {
            setEmails(data.emails);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingHistory(false);
        });
    };

    loadHistory();

    // Auto-poll every 15s while tab is visible so replies appear automatically
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadHistory();
      }
    }, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        loadHistory();
      }
    };
    window.addEventListener("focus", handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibility);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [leadId]);

  const handleApplyTemplate = (tpl) => {
    setSelectedTemplateId(String(tpl.id || tpl.name));
    setSubject(applyPlaceholders(tpl.subject, lead, session?.name));
    setMessage(applyPlaceholders(tpl.body, lead, session?.name));
    setError("");
    setSuccessMsg("");
  };

  const handleSend = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!lockedEmail) {
      setError("This lead does not have a valid email address on file.");
      return;
    }
    if (!isAdmin && !selectedTemplateId) {
      setError("Please select an Admin-approved email template to send.");
      return;
    }
    if (!subject.trim()) {
      setError("Please enter an email subject.");
      return;
    }
    if (!message.trim()) {
      setError("Please write your message before sending.");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/crm/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          templateId: selectedTemplateId ? Number(selectedTemplateId) : undefined,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to send email via SMTP server.");
        return;
      }

      setSuccessMsg(`Email sent to ${lockedEmail} successfully!`);
      if (isAdmin) {
        setSelectedTemplateId("");
        setSubject("");
        setMessage("");
      }
      if (data.email) {
        setEmails((prev) => [data.email, ...prev]);
      }
    } catch {
      setError("Network error while sending email. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      {/* Composer Card */}
      <form
        onSubmit={handleSend}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Mail className="h-4 w-4 text-[#8B1E1E]" />
              <span>Send Email to Lead</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sent directly via configured SMTP server
            </p>
          </div>
        </div>

        {/* Admin-Managed Templates */}
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 mr-1">
            <Sparkles className="h-3 w-3 text-[#8B1E1E]" />
            Admin Templates:
          </span>
          {templates.length === 0 ? (
            <span className="text-[11px] text-slate-400">
              No active templates configured.
            </span>
          ) : (
            templates.map((tpl) => {
              const isSelected = String(tpl.id || tpl.name) === selectedTemplateId;
              return (
                <button
                  key={tpl.id || tpl.name}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#8B1E1E] border-[#8B1E1E] text-white"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-[#8B1E1E]"
                  }`}
                >
                  {tpl.name}
                </button>
              );
            })
          )}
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

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Lock className="h-3 w-3 text-slate-400" />
              <span>To (Locked to Lead Email)</span>
            </label>
            <Input
              type="email"
              value={lockedEmail}
              readOnly
              disabled
              placeholder="No email address on file for this lead"
              className="h-9 text-xs bg-slate-50 text-slate-600 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1">
              {!isAdmin && <Lock className="h-3 w-3 text-slate-400" />}
              <span>
                Subject {!isAdmin && "(Locked to Admin Template)"}
              </span>
              {isAdmin && <span className="text-rose-600">*</span>}
            </label>
            <Input
              required
              type="text"
              value={subject}
              readOnly={!isAdmin}
              disabled={!isAdmin}
              onChange={(e) => {
                if (isAdmin) setSubject(e.target.value);
              }}
              placeholder={
                isAdmin
                  ? "Enter email subject or pick a template..."
                  : "Select an Admin template above..."
              }
              className={`h-9 text-xs ${
                !isAdmin ? "bg-slate-50 text-slate-600 cursor-not-allowed" : ""
              }`}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1">
              {!isAdmin && <Lock className="h-3 w-3 text-slate-400" />}
              <span>
                Message {!isAdmin && "(Locked to Admin Template)"}
              </span>
              {isAdmin && <span className="text-rose-600">*</span>}
            </label>
            <textarea
              required
              rows={7}
              value={message}
              readOnly={!isAdmin}
              disabled={!isAdmin}
              onChange={(e) => {
                if (isAdmin) setMessage(e.target.value);
              }}
              placeholder={
                isAdmin
                  ? `Write your email to ${lead?.name || "this lead"} or pick a template...`
                  : "Select an Admin-approved template above to preview and send."
              }
              className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs leading-relaxed text-slate-800 outline-none resize-y ${
                !isAdmin
                  ? "bg-slate-50 text-slate-600 cursor-not-allowed"
                  : "focus:border-[#8B1E1E] focus:ring-2 focus:ring-[#8B1E1E]/15"
              }`}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Closing signature added automatically:{" "}
            <strong className="text-slate-700">
              {session?.name || "Your Name"}
            </strong>
          </span>
          <Button
            type="submit"
            disabled={sending || !lockedEmail || (!isAdmin && !selectedTemplateId)}
            size="sm"
            className="h-9 px-4 text-xs gap-1.5 bg-[#8B1E1E] hover:bg-[#6D1414] cursor-pointer shrink-0 disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Send Email
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Sent Emails History */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Email History ({emails.length})
          </h4>
          <button
            type="button"
            onClick={handleSyncReplies}
            disabled={syncingReplies}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-3 w-3 ${syncingReplies ? "animate-spin text-[#8B1E1E]" : ""}`}
            />
            {syncingReplies ? "Checking..." : "Check Replies"}
          </button>
        </div>

        {loadingHistory ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
            Loading email history...
          </div>
        ) : emails.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 py-8 px-4 text-center text-xs text-slate-500">
            No emails sent to {lead?.name || "this lead"} yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {emails.map((item) => {
              const isInbound = item.direction === "inbound";
              const openCount = Number(item.open_count || 0);
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-1.5 ${
                    isInbound
                      ? "border-emerald-200 bg-emerald-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-bold text-slate-900">
                          {item.subject}
                        </p>
                        {isInbound ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Reply Received
                          </span>
                        ) : openCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                            Opened ({openCount})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                            Sent
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {isInbound ? (
                          <>
                            From: <span className="font-medium text-slate-700">{item.sent_by_name || item.to_email}</span>
                          </>
                        ) : (
                          <>
                            To: <span className="font-medium text-slate-700">{item.to_email}</span>
                            {item.sent_by_name ? ` · Sent by ${item.sent_by_name}` : ""}
                            {item.sent_by_role
                              ? ` (${item.sent_by_role === "UnitHead" ? "Unit Head" : item.sent_by_role})`
                              : ""}
                          </>
                        )}
                      </p>
                    </div>
                    <span className="text-[10px] text-slate-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <Clock className="h-3 w-3" />
                      {item.created_at ? formatDate(item.created_at) : ""}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed pt-1 border-t border-slate-100">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
