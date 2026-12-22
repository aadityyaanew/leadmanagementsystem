"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Bell,
  Send,
  Trash2,
  CheckCheck,
  RefreshCw,
  AlertTriangle,
  Info,
  Siren,
  Users,
  Building2,
  Globe,
  Eye,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

function priorityMeta(priority) {
  if (priority === "urgent") {
    return {
      label: "Urgent",
      badge: "bg-red-100 text-red-800 border-red-200",
      card: "border-red-200 bg-red-50/40",
      icon: Siren,
    };
  }
  if (priority === "warning") {
    return {
      label: "Important",
      badge: "bg-amber-100 text-amber-800 border-amber-200",
      card: "border-amber-200 bg-amber-50/40",
      icon: AlertTriangle,
    };
  }
  return {
    label: "Info",
    badge: "bg-sky-100 text-sky-800 border-sky-200",
    card: "border-slate-200 bg-white",
    icon: Info,
  };
}

export function NotificationsView() {
  const { addToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [form, setForm] = useState({
    title: "",
    message: "",
    priority: "info",
    target_type: "all",
    target_unit_ids: [],
    target_user_ids: [],
  });

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications");
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast({ title: "Error", description: json.error || "Failed to load notifications", type: "error" });
      } else {
        setData(json);
      }
    } catch {
      addToast({ title: "Error", description: "Network error loading notifications", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    const t = setTimeout(loadNotifications, 0);
    return () => clearTimeout(t);
  }, [loadNotifications]);

  const canPush = Boolean(data?.canPush);
  const notifications = Array.isArray(data?.notifications) ? data.notifications : [];
  const units = Array.isArray(data?.units) ? data.units : [];
  const users = Array.isArray(data?.users) ? data.users : [];
  const unreadCount = Number(data?.unreadCount || 0);

  const unitNameMap = new Map(units.map((u) => [Number(u.id), u.name]));
  const userNameMap = new Map(users.map((u) => [Number(u.id), u.name]));

  const handleSend = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to send notification");
      }
      setForm({
        title: "",
        message: "",
        priority: "info",
        target_type: "all",
        target_unit_ids: [],
        target_user_ids: [],
      });
      addToast({ title: "Notification Sent", description: "Recipients will see it immediately in their Notifications tab.", type: "success" });
      loadNotifications();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    } finally {
      setSending(false);
    }
  };

  const handleMarkRead = async (id) => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notification_id: id }),
      });
      loadNotifications();
    } catch {}
  };

  const handleMarkAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read", notification_ids: unreadIds }),
      });
      addToast({ title: "Done", description: "All notifications marked as read.", type: "success" });
      loadNotifications();
    } catch {}
  };

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`/api/notifications?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete");
      addToast({ title: "Deleted", description: "Notification removed.", type: "success" });
      loadNotifications();
    } catch (err) {
      addToast({ title: "Error", description: err.message, type: "error" });
    }
  };

  const toggleId = (field, id) => {
    const numId = Number(id);
    setForm((prev) => {
      const list = prev[field];
      return {
        ...prev,
        [field]: list.includes(numId) ? list.filter((x) => x !== numId) : [...list, numId],
      };
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-[#8B1E1E] text-white flex items-center justify-center shadow-sm">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Notifications
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#8B1E1E] text-white">
                  {unreadCount} new
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-500">
              {canPush
                ? "Push targeted announcements to all users, specific units, or selected counsellors & unit heads."
                : "Announcements and updates sent by Admin for you and your unit."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={loadNotifications}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Admin-Only Push Composer */}
      {canPush && (
        <form
          onSubmit={handleSend}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Send className="h-4 w-4 text-[#8B1E1E]" /> Push New Notification
            </h2>
            <select
              value={form.priority}
              onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="info">Info</option>
              <option value="warning">Important</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <input
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="Notification title (e.g. Monthly Target Update)"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900"
          />

          <textarea
            required
            rows={3}
            value={form.message}
            onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
            placeholder="Write the notification message..."
            className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-800"
          />

          {/* Audience Selector */}
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, target_type: "all" }))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  form.target_type === "all"
                    ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                    : "bg-slate-50 text-slate-700 border-slate-200"
                }`}
              >
                <Globe className="h-3.5 w-3.5" /> All Users
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, target_type: "units" }))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  form.target_type === "units"
                    ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                    : "bg-slate-50 text-slate-700 border-slate-200"
                }`}
              >
                <Building2 className="h-3.5 w-3.5" /> Specific Units
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, target_type: "users" }))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  form.target_type === "users"
                    ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                    : "bg-slate-50 text-slate-700 border-slate-200"
                }`}
              >
                <Users className="h-3.5 w-3.5" /> Specific Counselors / Unit Heads
              </button>
            </div>

            {form.target_type === "units" && (
              <div className="flex flex-wrap gap-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50">
                {units.length === 0 ? (
                  <span className="text-xs text-slate-400">No active units found.</span>
                ) : (
                  units.map((u) => {
                    const checked = form.target_unit_ids.includes(Number(u.id));
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleId("target_unit_ids", u.id)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                          checked
                            ? "bg-[#FDF2F2] border-[#8B1E1E] text-[#8B1E1E]"
                            : "bg-white border-slate-200 text-slate-600"
                        }`}
                      >
                        {checked ? "✓ " : ""}{u.name}
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {form.target_type === "users" && (
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-3 rounded-xl border border-slate-200 bg-slate-50">
                {users.length === 0 ? (
                  <span className="text-xs text-slate-400">No active counsellors or unit heads found.</span>
                ) : (
                  users.map((u) => {
                    const checked = form.target_user_ids.includes(Number(u.id));
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleId("target_user_ids", u.id)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                          checked
                            ? "bg-[#FDF2F2] border-[#8B1E1E] text-[#8B1E1E]"
                            : "bg-white border-slate-200 text-slate-600"
                        }`}
                      >
                        {checked ? "✓ " : ""}{u.name}{" "}
                        <span className="text-[10px] opacity-70">
                          ({u.role === "UnitHead" ? "UH" : "C"} · {u.unit_name || "No Unit"})
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-[#8B1E1E] text-white text-xs font-bold hover:bg-[#6d1414] disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> {sending ? "Sending..." : "Push Notification"}
            </button>
          </div>
        </form>
      )}

      {/* Notifications List */}
      <div className="space-y-3">
        {loading && !data ? (
          <div className="py-12 text-center text-sm text-slate-400 animate-pulse">
            Loading notifications…
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center">
            <Bell className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">No notifications yet</p>
            <p className="text-xs text-slate-400 mt-1">
              {canPush ? "Push your first announcement using the form above." : "You're all caught up!"}
            </p>
          </div>
        ) : (
          notifications.map((n) => {
            const meta = priorityMeta(n.priority);
            const PIcon = meta.icon;
            const targetLabel =
              n.target_type === "all"
                ? "All Users"
                : n.target_type === "units"
                  ? `Units: ${n.target_unit_ids.map((id) => unitNameMap.get(id) || `#${id}`).join(", ")}`
                  : `Users: ${n.target_user_ids.map((id) => userNameMap.get(id) || `#${id}`).join(", ")}`;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-all ${meta.card} ${
                  !n.is_read ? "ring-1 ring-[#8B1E1E]/20" : "opacity-90"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badge}`}>
                        <PIcon className="h-3 w-3" /> {meta.label}
                      </span>
                      {!n.is_read && !canPush && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8B1E1E] text-white">
                          NEW
                        </span>
                      )}
                      {canPush && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          {targetLabel}
                        </span>
                      )}
                      {canPush && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <Eye className="h-3 w-3" /> {n.read_count} read
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {n.message}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      From {n.created_by_name || "Admin"} · {new Date(n.created_at).toLocaleString("en-IN")}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark read
                      </button>
                    )}
                    {canPush && (
                      <button
                        type="button"
                        onClick={() => handleDelete(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Delete notification"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
