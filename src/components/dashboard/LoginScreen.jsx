"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Eye, EyeOff, Lock, UserCheck, Shield, AlertCircle, ArrowRight } from "lucide-react";

export function LoginScreen({ onLogin }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();

      if (data.success) {
        onLogin(data.roleKey, data.user);
      } else {
        setError(data.error || "Invalid Login ID or password.");
      }
    } catch (err) {
      setError("An error occurred during login. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1d0507] via-[#36090c] to-[#160304] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle grid & radial glow matching portal aesthetic */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:38px_38px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-[#8B1E1E]/25 rounded-full blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-[430px]">
        {/* Main Card */}
        <div className="bg-white p-7 sm:p-10 rounded-3xl shadow-[0_25px_70px_-15px_rgba(0,0,0,0.65)] border border-white/15 transition-all">
          {/* Brand & Header */}
          <div className="text-center mb-7">
            <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-rose-50/60 shadow-2xs border border-rose-100 mb-4">
              <img
                src="/logo.jpeg"
                alt="CMS Logo"
                className="h-14 w-auto object-contain mix-blend-multiply"
              />
            </div>

            <p className="text-sm text-slate-500 mt-1 font-medium">
              Sign in to your CMS
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            {error && (
              <div className="p-3.5 bg-red-50 text-red-700 text-xs sm:text-sm rounded-xl border border-red-200/80 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1">
                <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {/* Login ID field */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Login ID
              </label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <UserCheck className="h-4 w-4" />
                </div>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200/90 bg-[#EDF3FE] hover:bg-[#E7EFFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E] transition-all text-sm text-slate-800 placeholder:text-slate-400 font-medium"
                  placeholder="Enter Employee ID or Email"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            </div>

            {/* Password field */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Password
              </label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200/90 bg-[#EDF3FE] hover:bg-[#E7EFFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E] transition-all text-sm text-slate-800 placeholder:text-slate-400 font-medium"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1.5 rounded-lg transition-colors"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4 text-slate-400" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full py-6 mt-2 text-sm sm:text-base font-semibold shadow-lg shadow-[#8B1E1E]/30 bg-gradient-to-r from-[#A31C24] via-[#8B1E1E] to-[#6E0D12] hover:from-[#8B1E1E] hover:to-[#56090D] active:scale-[0.99] text-white transition-all rounded-xl disabled:opacity-70 flex items-center justify-center gap-2"
            >
              {loading ? (
                <span>Authenticating...</span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          {/* Footer note */}
          <div className="mt-7 pt-5 border-t border-slate-100 text-center">
            <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5 font-medium">
              <Shield className="h-3.5 w-3.5 text-slate-400" />
              <span>Unified Secure Access Portal · CompareDegree LMS</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
