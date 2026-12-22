"use client";

import React, { useState, useEffect } from "react";
import { ArrowLeft, CheckCircle, XCircle, KeyRound, User, Mail, Shield, Building2, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { getRoleLabel, getRoleBadgeClass } from "@/lib/auth";

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    fetch("/api/auth/profile")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.user) {
          setUser(data.user);
          setForm({
            name: data.user.name || "",
            email: data.user.email || "",
            phone: data.user.phone || "",
            newPassword: "",
            confirmPassword: "",
          });
        }
        setLoading(false);
      })
      .catch(() => {
        // Fallback to admin profile if auth profile had error
        fetch("/api/admin/profile")
          .then((res) => res.json())
          .then((data) => {
            if (data.success && (data.user || data.admin)) {
              const u = data.user || data.admin;
              setUser(u);
              setForm({
                name: u.name || "",
                email: u.email || "",
                phone: u.phone || "",
                newPassword: "",
                confirmPassword: "",
              });
            }
            setLoading(false);
          })
          .catch(() => setLoading(false));
      });
  }, []);

  const isAdmin = user?.role === "Admin";

  const handleSave = async (e) => {
    e.preventDefault();
    setToast(null);

    if (!isAdmin && !form.newPassword) {
      setToast({
        type: "error",
        msg: "Enter a new password to update. Contact Admin to change your name, email, or phone.",
      });
      return;
    }

    if (form.newPassword) {
      if (form.newPassword.length < 4) {
        setToast({ type: "error", msg: "New password must be at least 4 characters long." });
        return;
      }
      if (form.newPassword !== form.confirmPassword) {
        setToast({ type: "error", msg: "Passwords do not match. Please verify your new password." });
        return;
      }
    }

    setSaving(true);

    try {
      const payload = isAdmin
        ? {
            name: form.name,
            email: form.email,
            phone: form.phone,
            ...(form.newPassword ? { password: form.newPassword } : {}),
          }
        : { password: form.newPassword };

      const res = await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success) {
        setToast({
          type: "success",
          msg: isAdmin
            ? form.newPassword
              ? "Profile and password updated successfully!"
              : "Profile information updated successfully!"
            : "Password updated successfully!",
        });
        setForm((p) => ({ ...p, newPassword: "", confirmPassword: "" }));
        if (data.user) {
          setUser(data.user);
        }
      } else {
        setToast({ type: "error", msg: data.error || "Failed to update profile." });
      }
    } catch (err) {
      setToast({ type: "error", msg: "An error occurred while saving." });
    } finally {
      setSaving(false);
    }
  };

  const handleGoBack = () => {
    if (user?.role === "Admin") {
      router.push("/admin/dashboard");
    } else {
      router.push("/crm/dashboard");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-slate-400 text-sm font-medium animate-pulse">Loading profile…</div>
      </div>
    );
  }

  const roleLabel = user?.role ? getRoleLabel(user.role) : "Profile";
  const roleBadge = user?.role ? getRoleBadgeClass(user.role) : "";

  return (
    <div className="min-h-screen bg-[#FBFBFC]">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.jpeg" alt="CMS Logo" className="h-9 w-auto object-contain mix-blend-multiply" />
            <div className="border-l border-slate-200 pl-3">
              <h1 className="text-base font-bold text-slate-800 leading-tight">My Profile & Security</h1>
              <p className="text-[11px] text-slate-400">Manage account information and password</p>
            </div>
          </div>
          <button
            onClick={handleGoBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-2xl mx-auto py-10 px-4">
        {/* User Badge Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6 flex flex-col sm:flex-row items-center sm:items-start gap-4">
          <div className="h-16 w-16 rounded-2xl bg-rose-50 border border-rose-200/70 flex items-center justify-center text-xl font-bold text-[#8B1E1E] flex-shrink-0">
            {user?.avatar || (user?.name || "U").slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900">{user?.name || "User"}</h2>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border self-center sm:self-auto ${roleBadge}`}>
                {roleLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 mt-2 text-xs text-slate-500">
              {user?.employee_id && (
                <span>Login ID: <strong className="text-slate-700 font-mono">{user.employee_id}</strong></span>
              )}
              {user?.email && (
                <span>Email: <strong className="text-slate-700">{user.email}</strong></span>
              )}
              {user?.unit_name && (
                <span className="flex items-center gap-1 text-purple-700 font-medium">
                  <Building2 className="h-3 w-3" /> Unit: {user.unit_name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Edit Profile Form */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="flex items-center gap-2.5 mb-6 pb-4 border-b border-slate-100">
            <User className="h-5 w-5 text-[#8B1E1E]" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Account Details & Password</h3>
              <p className="text-xs text-slate-500">Update your details or set a new password below</p>
            </div>
          </div>

          {toast && (
            <div
              className={`flex items-center gap-2 px-4 py-3 rounded-xl mb-6 text-sm font-medium border ${
                toast.type === "error"
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {toast.type === "error" ? <XCircle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
              {toast.msg}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-5">
            {!isAdmin && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Your name, email, and phone number can only be updated by an Administrator. You can change your password below.
              </div>
            )}

            {/* Full Name */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required={isAdmin}
                readOnly={!isAdmin}
                disabled={!isAdmin}
                className={`w-full px-4 py-2.5 rounded-xl border border-slate-200 transition-all text-sm ${
                  isAdmin
                    ? "focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E]"
                    : "bg-slate-100 text-slate-500 cursor-not-allowed"
                }`}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                readOnly={!isAdmin}
                disabled={!isAdmin}
                className={`w-full px-4 py-2.5 rounded-xl border border-slate-200 transition-all text-sm ${
                  isAdmin
                    ? "focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E]"
                    : "bg-slate-100 text-slate-500 cursor-not-allowed"
                }`}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="user@example.com"
              />
            </div>

            {/* Phone */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Contact Phone Number
              </label>
              <input
                type="tel"
                readOnly={!isAdmin}
                disabled={!isAdmin}
                className={`w-full px-4 py-2.5 rounded-xl border border-slate-200 transition-all text-sm ${
                  isAdmin
                    ? "focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E]"
                    : "bg-slate-100 text-slate-500 cursor-not-allowed"
                }`}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </div>

            {/* Change Password Section */}
            <div className="pt-4 mt-4 border-t border-slate-100">
              <div className="flex items-center gap-2 mb-3">
                <KeyRound className="h-4 w-4 text-[#8B1E1E]" />
                <span className="text-sm font-bold text-slate-800">Change Password</span>
                <span className="text-xs text-slate-400 font-normal">(Leave blank if keeping current)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* New Password */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all text-sm"
                      placeholder="••••••••"
                      value={form.newPassword}
                      onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/30 focus:border-[#8B1E1E] transition-all text-sm"
                      placeholder="••••••••"
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4">
              <Button
                type="submit"
                disabled={saving}
                className="w-full py-3 bg-[#8B1E1E] hover:bg-[#6d1414] text-white font-semibold rounded-xl disabled:opacity-70 shadow-sm"
              >
                {saving ? "Saving Changes..." : "Save Profile & Password"}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
