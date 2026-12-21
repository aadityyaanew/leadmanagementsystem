"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  MessageCircle,
  Send,
  Check,
  CheckCheck,
  AlertCircle,
  Clock,
  FileText,
  StickyNote,
  RefreshCw,
  RotateCcw,
  Lock,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

function formatMsgTime(val) {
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
  if (status === "read") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" title="Read" />;
  if (status === "delivered") return <CheckCheck className="h-3.5 w-3.5 text-slate-400" title="Delivered" />;
  if (status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-red-500" title="Failed" />;
  return <Check className="h-3.5 w-3.5 text-slate-400" title="Sent" />;
}

export function LeadWhatsAppChatTab({ lead }) {
  const { addToast } = useToast();
  const leadId = lead?.id;
  const endRef = useRef(null);

  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [notes, setNotes] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [windowOpen, setWindowOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [text, setText] = useState("");
  const [composerMode, setComposerMode] = useState("reply"); // "reply" | "template" | "note"
  const [selectedTemplate, setSelectedTemplate] = useState("");

  const loadChat = useCallback(async () => {
    if (!leadId) return;
    try {
      const res = await fetch(`/api/whatsapp/messages?leadId=${encodeURIComponent(leadId)}`);
      const data = await res.json();
      if (data.success) {
        setConversation(data.conversation || null);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setNotes(Array.isArray(data.notes) ? data.notes : []);
        setWindowOpen(Boolean(data.windowOpen));
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadChat();
      fetch("/api/whatsapp/templates")
        .then((r) => r.json())
        .then((d) => {
          if (d.success && Array.isArray(d.templates)) {
            setTemplates(d.templates.filter((tpl) => tpl.status === "APPROVED"));
          }
        })
        .catch(() => {});
    }, 0);
    const poll = setInterval(loadChat, 12000);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
    };
  }, [loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!leadId) return;

    if (composerMode === "note") {
      if (!text.trim()) return;
      setSending(true);
      try {
        let convId = conversation?.id;
        if (!convId) {
          const cRes = await fetch("/api/whatsapp/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lead_id: leadId }),
          });
          const cData = await cRes.json();
          if (!cRes.ok || !cData.success) throw new Error(cData.error || "Failed to create conversation");
          convId = cData.conversation.id;
          setConversation(cData.conversation);
        }
        const res = await fetch(`/api/whatsapp/conversations/${convId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "addNote", note: text.trim() }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to save note");
        setText("");
        setNotes(data.notes || []);
        addToast({ title: "Internal Note Saved", description: "Private note added (not sent to student).", type: "info" });
      } catch (err) {
        addToast({ title: "Error", description: err.message, type: "error" });
      } finally {
        setSending(false);
      }
      return;
    }

    if (composerMode === "template") {
      const tpl = templates.find((t) => `${t.name}|${t.language}` === selectedTemplate);
      if (!tpl) {
        addToast({ title: "Select Template", description: "Please pick an approved template.", type: "error" });
        return;
      }
      setSending(true);
      try {
        const res = await fetch("/api/whatsapp/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversation?.id,
            lead_id: leadId,
            type: "template",
            template_name: tpl.name,
            template_language: tpl.language || "en",
            body: tpl.body_text || "",
          }),
        });
        const data = await res.json();
        await loadChat();
        if (!data.success) {
          addToast({ title: "Template Not Delivered", description: data.error || "Check WhatsApp API settings.", type: "error" });
        } else {
          setSelectedTemplate("");
          addToast({ title: "Template Sent", description: `Sent "${tpl.name}" via WhatsApp.`, type: "success" });
        }
      } catch (err) {
        addToast({ title: "Error", description: err.message, type: "error" });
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
          conversation_id: conversation?.id,
          lead_id: leadId,
          type: "text",
          body: text.trim(),
        }),
      });
      const data = await res.json();
      await loadChat();
      if (!data.success) {
        addToast({ title: "Send Failed", description: data.error || "Could not send message.", type: "error" });
      } else {
        setText("");
      }
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSending(false);
    }
  };

  const handleRetry = async (messageId) => {
    try {
      const res = await fetch("/api/whatsapp/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry", message_id: messageId }),
      });
      const data = await res.json();
      await loadChat();
      addToast({
        title: data.success ? "Message Retried" : "Retry Failed",
        description: data.success ? "Message sent successfully." : data.error || "Retry failed.",
        type: data.success ? "success" : "error",
      });
    } catch {}
  };

  return (
    <div className="flex flex-col h-[calc(100vh-15rem)] min-h-[460px] rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <MessageCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">
              {lead?.name} · {conversation?.phone_normalized ? `+${conversation.phone_normalized}` : lead?.mobile || "No Phone"}
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              {windowOpen ? (
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <Clock className="h-3 w-3" /> 24h window open (free-form enabled)
                </span>
              ) : (
                <span className="text-amber-700 font-semibold flex items-center gap-1">
                  <Lock className="h-3 w-3" /> 24h window closed — use an approved template
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={loadChat}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-emerald-700 transition-colors cursor-pointer"
          title="Refresh chat"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#f7f9f8]">
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">Loading WhatsApp conversation…</div>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <MessageCircle className="h-8 w-8 text-emerald-300 mx-auto" />
            <div className="text-xs font-semibold text-slate-600">No WhatsApp messages yet for this lead</div>
            <div className="text-[11px] text-slate-400">
              Send an approved template message below to start the conversation.
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isOut = m.direction === "outbound";
            return (
              <div key={m.id} className={`flex ${isOut ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs shadow-2xs border ${
                    isOut
                      ? "bg-emerald-50 border-emerald-200 text-slate-900 rounded-br-sm"
                      : "bg-white border-slate-200 text-slate-800 rounded-bl-sm"
                  }`}
                >
                  {isOut && m.sender_name && (
                    <div className="text-[10px] font-semibold text-emerald-700 mb-0.5">
                      {m.sender_name}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words">{m.body}</div>
                  {m.status === "failed" && m.error_message && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded bg-red-50 border border-red-200 px-2 py-1 text-[10px] text-red-700">
                      <span className="truncate">{m.error_message}</span>
                      <button
                        type="button"
                        onClick={() => handleRetry(m.id)}
                        className="inline-flex items-center gap-0.5 font-bold underline shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" /> Retry
                      </button>
                    </div>
                  )}
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                    <span>{formatMsgTime(m.created_at)}</span>
                    {isOut && <StatusIcon status={m.status} />}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Internal Notes Preview */}
        {notes.length > 0 && (
          <div className="pt-3 border-t border-dashed border-amber-200 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1">
              <StickyNote className="h-3 w-3" /> Internal Notes (Private — never sent to student)
            </div>
            {notes.slice(0, 5).map((n) => (
              <div
                key={n.id}
                className="rounded-lg bg-amber-50/80 border border-amber-200 px-3 py-1.5 text-[11px] text-amber-900"
              >
                <span className="font-semibold">{n.author_name || "Staff"}:</span> {n.note}
                <span className="block text-[9px] text-amber-700/70 mt-0.5">{formatMsgTime(n.created_at)}</span>
              </div>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Mode Switcher + Composer */}
      <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-2.5 space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { id: "reply", label: "Reply", icon: MessageCircle },
            { id: "template", label: "Template", icon: FileText },
            { id: "note", label: "Internal Note", icon: StickyNote },
          ].map((m) => {
            const Icon = m.icon;
            const active = composerMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setComposerMode(m.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? m.id === "note"
                      ? "bg-amber-50 text-amber-800 border-amber-300"
                      : "bg-emerald-50 text-emerald-700 border-emerald-300"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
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
              className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
            >
              <option value="">-- Select Approved Meta Template --</option>
              {templates.map((t) => (
                <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                  {t.name} ({t.language} · {t.category})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={sending || !selectedTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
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
                  ? "Write a private internal note (not sent to student)..."
                  : windowOpen
                  ? "Type your WhatsApp reply..."
                  : "24h window closed — switch to Template tab to message"
              }
              disabled={composerMode === "reply" && !windowOpen}
              className="flex-1 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={sending || !text.trim() || (composerMode === "reply" && !windowOpen)}
              className={`inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                composerMode === "note"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              <Send className="h-3.5 w-3.5" /> {composerMode === "note" ? "Save" : "Send"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
