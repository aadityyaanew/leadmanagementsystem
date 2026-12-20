import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString) {
  if (!dateString) return "N/A";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function formatRelativeTime(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return "";

  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return "just now";
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays === 1) return "yesterday";
  if (diffInDays < 30) return `${diffInDays}d ago`;
  return formatDate(dateString);
}

export function getInitials(name) {
  if (!name || typeof name !== "string") return "";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join("");
}

export function maskPhone(phone) {
  const raw = String(phone || "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length <= 4) return "*".repeat(digits.length || 4);
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskEmail(email) {
  const raw = String(email || "").trim();
  if (!raw) return "";
  const atIndex = raw.indexOf("@");
  if (atIndex <= 0) return "***";
  const local = raw.slice(0, atIndex);
  const domain = raw.slice(atIndex);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
}

export function getLastActivityDate(lead) {
  if (!lead) return null;
  const candidates = [];

  const pushDate = (val) => {
    if (!val) return;
    const t = new Date(val).getTime();
    if (!isNaN(t)) candidates.push({ t, iso: new Date(t).toISOString() });
  };

  if (Array.isArray(lead.timeline)) {
    for (const item of lead.timeline) pushDate(item?.date);
  }
  if (Array.isArray(lead.followUps)) {
    for (const item of lead.followUps) pushDate(item?.date);
  }
  if (Array.isArray(lead.notes)) {
    for (const item of lead.notes) pushDate(item?.date);
  }
  pushDate(lead.updated_at);
  pushDate(lead.punchDate);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.t - a.t);
  return candidates[0].iso;
}
