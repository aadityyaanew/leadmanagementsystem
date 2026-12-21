"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  MessageCircle,
  Search,
  Send,
  RefreshCw,
  Check,
  CheckCheck,
  AlertCircle,
  Clock,
  Lock,
  FileText,
  StickyNote,
  BarChart3,
  ArrowRightLeft,
  XCircle,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLeads } from "@/hooks/useLeads";
import { useToast } from "@/components/ui/Toast";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "mine", label: "My Chats" },
  { id: "unassigned", label: "Unassigned" },
  { id: "team", label: "Team" },
  { id: "unread", label: "Unread" },
  { id: "open", label: "Open" },
  { id: "pending", label: "Follow-ups" },
  { id: "closed", label: "Closed" },
];

function formatTime(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusIcon({ status }) {
  if (status === "read") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" />;
  if (status === "delivered") return <CheckCheck className="h-3.5 w-3.5 text-slate-400" />;
  if (status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-red-500" />;
  return <Check className="h-3.5 w-3.5 text-slate-400" />;
}

export function WhatsAppInboxView() {
  const { session, userRoleKey } = useAuth();
  const { currentRoleKey } = useLeads();
  const { addToast } = useToast();
  const endRef = useRef(null);

  const isAdmin =
    currentRoleKey === "ADMIN" ||
    userRoleKey === "ADMIN" ||
    session?.role === "Admin";
  const canTransfer = isAdmin || session?.role === "UnitHead";

  const [viewMode, setViewMode] = useState("inbox"); // "inbox" | "analytics"
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [notes, setNotes] = useState([]);
  const [windowOpen, setWindowOpen] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [units, setUnits] = useState([]);
  const [counsellors, setCounsellors] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [accessDenied, setAccessDenied] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [composerMode, setComposerMode] = useState("reply");
  const [text, setText] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferUnitId, setTransferUnitId] = useState("");
  const [transferCounsellorId, setTransferCounsellorId] = useState("");

  const loadConversations = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ category, search });
      const res = await fetch(`/api/whatsapp/conversations?${qs.toString()}`);
      if (res.status === 403) {
        setAccessDenied(true);
        setLoadingList(false);
        return;
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.conversations)) {
        setConversations(data.conversations);
        setAccessDenied(false);
      }
    } catch {}
    finally {
      setLoadingList(false);
    }
  }, [category, search]);

  const loadMessages = useCallback(async (convId) => {
    if (!convId) return;
    try {
      const res = await fetch(`/api/whatsapp/messages?conversationId=${encodeURIComponent(convId)}`);
      const data = await res.json();
      if (data.success) {
        setActiveConv(data.conversation);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setNotes(Array.isArray(data.notes) ? data.notes : []);
        setWindowOpen(Boolean(data.windowOpen));
      }
    } catch {}
  }, []);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/analytics");
      const data = await res.json();
      if (data.success) setAnalytics(data);
    } catch {}
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadConversations();
      fetch("/api/whatsapp/templates")
        .then((r) => r.json())
        .then((d) => {
          if (d.success && Array.isArray(d.templates)) {
            setTemplates(d.templates.filter((tpl) => tpl.status === "APPROVED"));
          }
        })
        .catch(() => {});
      fetch("/api/crm/options")
        .then((r) => r.json())
        .then((d) => {
          if (d.success) {
            if (Array.isArray(d.rawUnits)) setUnits(d.rawUnits);
            if (Array.isArray(d.rawCounsellors)) setCounsellors(d.rawCounsellors);
          }
        })
        .catch(() => {});
    }, 0);
    const poll = setInterval(loadConversations, 15000);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
    };
  }, [loadConversations]);

  useEffect(() => {
    if (viewMode === "analytics") {
      const t = setTimeout(loadAnalytics, 0);
      return () => clearTimeout(t);
    }
  }, [viewMode, loadAnalytics]);

  useEffect(() => {
    if (!selectedId) return;
    const t = setTimeout(() => loadMessages(selectedId), 0);
    const poll = setInterval(() => loadMessages(selectedId), 10000);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
    };
  }, [selectedId, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSelectConversation = async (conv) => {
    setSelectedId(conv.id);
    setActiveConv(conv);
    setShowTransfer(false);
    if (conv.unread_count > 0) {
      await fetch(`/api/whatsapp/conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "markRead" }),
      }).catch(() => {});
      loadConversations();
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!selectedId) return;

    if (composerMode === "note") {
      if (!text.trim()) return;
      setSending(true);
      try {
        const res = await fetch(`/api/whatsapp/conversations/${selectedId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "addNote", note: text.trim() }),
        });
        const data = await res.json();
        if (data.success) {
          setText("");
          setNotes(data.notes || []);
          addToast({ title: "Internal Note Saved", description: "Private note added.", type: "info" });
        }
      } finally {
        setSending(false);
      }
      return;
    }

    if (composerMode === "template") {
      const tpl = templates.find((t) => `${t.name}|${t.language}` === selectedTemplate);
      if (!tpl) return;
      setSending(true);
      try {
        const res = await fetch("/api/whatsapp/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: selectedId,
            type: "template",
            template_name: tpl.name,
            template_language: tpl.language || "en",
            body: tpl.body_text || "",
          }),
        });
        const data = await res.json();
        await loadMessages(selectedId);
        loadConversations();
        if (!data.success) {
          addToast({ title: "Send Failed", description: data.error || "Check API settings.", type: "error" });
        } else {
          setSelectedTemplate("");
        }
      } finally {
        setSending(false);
      }
      return;
    }

    if (!text.trim()) return;
    setSending(true);
    try {
      const res = await fetch("/api/whatsapp/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: selectedId,
          type: "text",
          body: text.trim(),
        }),
      });
      const data = await res.json();
      await loadMessages(selectedId);
      loadConversations();
      if (!data.success) {
        addToast({ title: "Send Failed", description: data.error || "Could not send message.", type: "error" });
      } else {
        setText("");
      }
    } finally {
      setSending(false);
    }
  };

  const handleConvAction = async (action, extra = {}) => {
    if (!selectedId) return;
    const res = await fetch(`/api/whatsapp/conversations/${selectedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      addToast({ title: "Error", description: data.error || "Action failed.", type: "error" });
      return;
    }
    setActiveConv(data.conversation);
    setShowTransfer(false);
    loadConversations();
    addToast({ title: "Updated", description: `Conversation ${action} completed.`, type: "success" });
  };

  if (accessDenied) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10 shadow-sm space-y-3">
          <Lock className="h-10 w-10 text-slate-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">WhatsApp Access Disabled</h1>
          <p className="text-xs text-slate-500">
            WhatsApp Business is not enabled for your unit. Contact your Admin to enable unit-level WhatsApp access.
          </p>
        </div>
      </div>
    );
  }

  const transferCounsellors = transferUnitId
    ? counsellors.filter((c) => Number(c.unit_id) === Number(transferUnitId))
    : counsellors;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              WhatsApp Business Inbox
            </h1>
            <p className="text-[11px] text-slate-500">
              Centralized Meta Cloud API messaging synced with Lead Activity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("inbox")}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                viewMode === "inbox" ? "bg-emerald-600 text-white" : "text-slate-600"
              }`}
            >
              Inbox
            </button>
            <button
              type="button"
              onClick={() => setViewMode("analytics")}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg cursor-pointer ${
                viewMode === "analytics" ? "bg-emerald-600 text-white" : "text-slate-600"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Analytics
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              loadConversations();
              if (viewMode === "analytics") loadAnalytics();
            }}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {viewMode === "analytics" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: "Total Conversations", value: analytics?.summary?.totalConversations ?? 0 },
              { label: "Active / Open", value: analytics?.summary?.activeConversations ?? 0 },
              { label: "Unread", value: analytics?.summary?.unreadConversations ?? 0 },
              { label: "Unassigned", value: analytics?.summary?.unassignedConversations ?? 0 },
              { label: "Messages Sent", value: analytics?.summary?.messagesSent ?? 0 },
              { label: "Messages Received", value: analytics?.summary?.messagesReceived ?? 0 },
              { label: "Unanswered", value: analytics?.summary?.unanswered ?? 0 },
              { label: "Avg 1st Response (min)", value: analytics?.summary?.avgFirstResponseMins ?? 0 },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                Unit-wise Conversations
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(analytics?.byUnit || []).map((u) => (
                  <div key={u.name} className="flex items-center justify-between px-4 py-2.5">
                    <span className="font-semibold text-slate-800">{u.name}</span>
                    <span className="text-slate-600">{u.conversations} chats ({u.unread} unread)</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                Counsellor-wise Conversations
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(analytics?.byCounsellor || []).map((c) => (
                  <div key={c.name} className="flex items-center justify-between px-4 py-2.5">
                    <span className="font-semibold text-slate-800">{c.name}</span>
                    <span className="text-slate-600">{c.conversations} chats ({c.unread} unread)</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden h-[calc(100vh-11rem)] min-h-[560px]">
          {/* Left: Conversation List */}
          <div className="lg:col-span-4 border-r border-slate-200 flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, phone, lead ID..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                      category === cat.id
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loadingList ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading conversations…</div>
              ) : conversations.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 px-4">
                  No conversations match this filter yet.
                </div>
              ) : (
                conversations.map((c) => {
                  const selected = Number(selectedId) === Number(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectConversation(c)}
                      className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                        selected ? "bg-emerald-50/80" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-xs text-slate-900 truncate">
                          {c.student_name || `+${c.phone_normalized}`}
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatTime(c.last_message_at || c.created_at)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">
                        {c.last_message_preview || "No messages yet"}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px]">
                        <span className="text-slate-500 truncate">
                          {c.assigned_counsellor_name || "Unassigned"} · {c.unit_name || "No Unit"}
                          {c.lead_id ? ` · ${c.lead_id}` : ""}
                        </span>
                        {c.unread_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-bold">
                            {c.unread_count}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Chat Area */}
          <div className="lg:col-span-8 flex flex-col min-h-0">
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-400">
                <MessageCircle className="h-10 w-10 text-emerald-200 mb-2" />
                <div className="text-sm font-semibold text-slate-600">Select a conversation</div>
                <div className="text-xs">View chat history, send templates, add internal notes, or transfer ownership.</div>
              </div>
            ) : (
              <>
                {/* Chat Header */}
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {activeConv.student_name || `+${activeConv.phone_normalized}`}{" "}
                      <span className="text-xs font-mono font-normal text-slate-500">
                        +{activeConv.phone_normalized}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                      <span>Owner: {activeConv.assigned_counsellor_name || "Unassigned"}</span>
                      <span>· Unit: {activeConv.unit_name || "—"}</span>
                      {windowOpen ? (
                        <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> 24h window open
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Template only
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canTransfer && (
                      <button
                        type="button"
                        onClick={() => {
                          setTransferUnitId(activeConv.unit_id ? String(activeConv.unit_id) : "");
                          setTransferCounsellorId(activeConv.assigned_counsellor_id ? String(activeConv.assigned_counsellor_id) : "");
                          setShowTransfer((p) => !p);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <ArrowRightLeft className="h-3 w-3" /> Transfer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleConvAction(activeConv.status === "closed" ? "reopen" : "close")}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <XCircle className="h-3 w-3" />
                      {activeConv.status === "closed" ? "Reopen" : "Close"}
                    </button>
                  </div>
                </div>

                {/* Inline Transfer Panel */}
                {showTransfer && (
                  <div className="px-4 py-2.5 bg-rose-50/70 border-b border-rose-200 flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={transferUnitId}
                      onChange={(e) => {
                        setTransferUnitId(e.target.value);
                        setTransferCounsellorId("");
                      }}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">Select Unit</option>
                      {units.map((u) => (
                        <option key={u.id} value={String(u.id)}>{u.name}</option>
                      ))}
                    </select>
                    <select
                      value={transferCounsellorId}
                      onChange={(e) => setTransferCounsellorId(e.target.value)}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">Unassigned</option>
                      {transferCounsellors.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name} — {c.unit_name || "No Unit"}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        handleConvAction("transfer", {
                          unit_id: transferUnitId ? Number(transferUnitId) : null,
                          counsellor_id: transferCounsellorId ? Number(transferCounsellorId) : null,
                        })
                      }
                      className="h-8 px-3 rounded-lg bg-[#8B1E1E] text-white font-semibold cursor-pointer"
                    >
                      Confirm Transfer
                    </button>
                  </div>
                )}

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#f7f9f8]">
                  {messages.map((m) => {
                    const isOut = m.direction === "outbound";
                    return (
                      <div key={m.id} className={`flex ${isOut ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-xs shadow-2xs border ${
                            isOut
                              ? "bg-emerald-50 border-emerald-200 rounded-br-sm"
                              : "bg-white border-slate-200 rounded-bl-sm"
                          }`}
                        >
                          {isOut && m.sender_name && (
                            <div className="text-[10px] font-semibold text-emerald-700 mb-0.5">
                              {m.sender_name}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap break-words">{m.body}</div>
                          {m.status === "failed" && m.error_message && (
                            <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200">
                              <span className="truncate">{m.error_message}</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await fetch("/api/whatsapp/messages", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ action: "retry", message_id: m.id }),
                                  });
                                  loadMessages(selectedId);
                                }}
                                className="inline-flex items-center gap-0.5 font-bold underline cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" /> Retry
                              </button>
                            </div>
                          )}
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                            <span>{formatTime(m.created_at)}</span>
                            {isOut && <StatusIcon status={m.status} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {notes.length > 0 && (
                    <div className="pt-3 border-t border-dashed border-amber-200 space-y-1.5">
                      <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
                        <StickyNote className="h-3 w-3" /> Private Internal Notes
                      </div>
                      {notes.map((n) => (
                        <div key={n.id} className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] text-amber-900">
                          <strong>{n.author_name}:</strong> {n.note}
                        </div>
                      ))}
                    </div>
                  )}
                  <div ref={endRef} />
                </div>

                {/* Composer */}
                <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-3 space-y-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: "reply", label: "Reply", icon: MessageCircle },
                      { id: "template", label: "Template", icon: FileText },
                      { id: "note", label: "Internal Note", icon: StickyNote },
                    ].map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setComposerMode(m.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            composerMode === m.id
                              ? m.id === "note"
                                ? "bg-amber-50 text-amber-800 border-amber-300"
                                : "bg-emerald-50 text-emerald-700 border-emerald-300"
                              : "bg-slate-50 text-slate-600 border-slate-200"
                          }`}
                        >
                          <Icon className="h-3 w-3" /> {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {composerMode === "template" ? (
                    <div className="flex gap-2">
                      <select
                        value={selectedTemplate}
                        onChange={(e) => setSelectedTemplate(e.target.value)}
                        className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                      >
                        <option value="">-- Select Approved Template --</option>
                        {templates.map((t) => (
                          <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                            {t.name} ({t.language} · {t.category})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={sending || !selectedTemplate}
                        className="inline-flex items-center gap-1 px-4 h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> Send
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder={
                          composerMode === "note"
                            ? "Write internal note (never sent to student)..."
                            : windowOpen
                            ? "Type a message..."
                            : "24h window closed — use Template tab"
                        }
                        disabled={composerMode === "reply" && !windowOpen}
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs disabled:bg-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={sending || !text.trim() || (composerMode === "reply" && !windowOpen)}
                        className={`inline-flex items-center gap-1 px-4 h-9 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                          composerMode === "note" ? "bg-amber-600" : "bg-emerald-600"
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" /> {composerMode === "note" ? "Save" : "Send"}
                      </button>
                    </div>
                  )}
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
