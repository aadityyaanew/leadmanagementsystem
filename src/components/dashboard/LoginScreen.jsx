"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import {
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  Shield,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Mail,
  KeyRound,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";

export function LoginScreen({ onLogin }) {
  const [step, setStep] = useState("credentials"); // "credentials" | "otp"
  const [loginMode, setLoginMode] = useState("password"); // "password" | "whatsapp_otp" | "email_otp"
  const [otpChannel, setOtpChannel] = useState("auto");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [otp, setOtp] = useState("");
  const [tempToken, setTempToken] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setInfoMessage("");
    setLoading(true);

    try {
      const isPasswordMode = loginMode === "password";
      const endpoint = isPasswordMode ? "/api/auth/login" : "/api/auth/request-otp";
      const requestedChannel =
        loginMode === "whatsapp_otp"
          ? "whatsapp"
          : loginMode === "email_otp"
            ? "email"
            : "auto";
      const payload = isPasswordMode
        ? { identifier, password }
        : { identifier, channel: requestedChannel };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success && data.otpRequired) {
        setTempToken(data.tempToken);
        setOtpChannel(data.channel || requestedChannel);
        setMaskedEmail(data.maskedEmail || data.maskedPhone || "your registered contact");
        setOtp("");
        setStep("otp");
        setResendCooldown(30);
        const destLabel =
          data.channel === "whatsapp"
            ? `WhatsApp (${data.maskedPhone || data.maskedEmail || "your registered number"})`
            : data.maskedEmail || "your email";
        setInfoMessage(`A 6-digit OTP has been sent to ${destLabel}.`);
      } else if (data.success) {
        onLogin(data.roleKey, data.user);
      } else {
        setError(data.error || "Invalid Login ID or password.");
      }
    } catch {
      setError("An error occurred during login. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");
    setInfoMessage("");

    const cleanOtp = otp.replace(/\D/g, "").trim();
    if (cleanOtp.length !== 6) {
      setError("Please enter the 6-digit verification code sent to your email.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tempToken, otp: cleanOtp }),
      });
      const data = await res.json();

      if (data.success) {
        onLogin(data.roleKey, data.user);
      } else {
        setError(data.error || "Invalid OTP code.");
      }
    } catch {
      setError("Could not verify OTP. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return;
    setError("");
    setInfoMessage("");
    setResending(true);

    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tempToken, channel: otpChannel }),
      });
      const data = await res.json();

      if (data.success) {
        setOtp("");
        setResendCooldown(30);
        const destLabel =
          data.channel === "whatsapp"
            ? `WhatsApp (${data.maskedPhone || data.maskedEmail || maskedEmail})`
            : data.maskedEmail || maskedEmail;
        setInfoMessage(`A fresh OTP has been sent to ${destLabel}.`);
      } else {
        setError(data.error || "Failed to resend OTP.");
      }
    } catch {
      setError("Network error while resending OTP. Please try again.");
    } finally {
      setResending(false);
    }
  };

  const handleBackToCredentials = () => {
    setStep("credentials");
    setOtp("");
    setTempToken("");
    setError("");
    setInfoMessage("");
    setResendCooldown(0);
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
              {step === "credentials"
                ? loginMode === "whatsapp_otp"
                  ? "Receive a 6-digit login OTP on WhatsApp"
                  : loginMode === "email_otp"
                    ? "Receive a 6-digit login OTP on Email"
                    : "Sign in with password & 2-step OTP"
                : otpChannel === "whatsapp"
                  ? "WhatsApp OTP verification"
                  : "Email OTP verification"}
            </p>
          </div>

          {step === "credentials" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {/* Login Method Toggle */}
              <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-xl border border-slate-200/70 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("password");
                    setError("");
                  }}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    loginMode === "password"
                      ? "bg-white text-[#8B1E1E] shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Password + OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("whatsapp_otp");
                    setError("");
                  }}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    loginMode === "whatsapp_otp"
                      ? "bg-white text-emerald-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Verify via WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("email_otp");
                    setError("");
                  }}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    loginMode === "email_otp"
                      ? "bg-white text-[#8B1E1E] shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Email OTP
                </button>
              </div>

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
                    placeholder={
                      loginMode === "whatsapp_otp"
                        ? "Enter WhatsApp Number, Email, or Employee ID"
                        : "Enter Employee ID or Email"
                    }
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                  />
                </div>
              </div>

              {/* Password field (Password + OTP mode only) */}
              {loginMode === "password" && (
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
              )}

              {/* Submit Button */}
              <Button
                type="submit"
                disabled={loading}
                className="w-full py-6 mt-2 text-sm sm:text-base font-semibold shadow-lg shadow-[#8B1E1E]/30 bg-gradient-to-r from-[#A31C24] via-[#8B1E1E] to-[#6E0D12] hover:from-[#8B1E1E] hover:to-[#56090D] active:scale-[0.99] text-white transition-all rounded-xl disabled:opacity-70 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <span>{loginMode === "password" ? "Verifying & sending OTP..." : "Sending OTP..."}</span>
                ) : (
                  <>
                    <span>
                      {loginMode === "whatsapp_otp"
                        ? "Verify via WhatsApp"
                        : loginMode === "email_otp"
                          ? "Send Email OTP"
                          : "Verify & Send OTP"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {infoMessage && (
                <div className="p-3.5 bg-emerald-50 text-emerald-800 text-xs sm:text-sm rounded-xl border border-emerald-200/80 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMessage}</span>
                </div>
              )}

              {error && (
                <div className="p-3.5 bg-red-50 text-red-700 text-xs sm:text-sm rounded-xl border border-red-200/80 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1">
                  <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/70 flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-[#8B1E1E]/10 text-[#8B1E1E] flex items-center justify-center flex-shrink-0">
                  <Mail className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Code sent to
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-slate-700 truncate">
                    {maskedEmail}
                  </p>
                </div>
              </div>

              {/* OTP input field */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  6-Digit OTP Code
                </label>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    autoFocus
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200/90 bg-[#EDF3FE] hover:bg-[#E7EFFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/25 focus:border-[#8B1E1E] transition-all text-center text-lg tracking-[0.45em] font-bold text-slate-800 placeholder:text-slate-400 placeholder:tracking-[0.25em]"
                    placeholder="000000"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  The code expires in 10 minutes. Check spam/junk if you don&apos;t see it.
                </p>
              </div>

              <Button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full py-6 mt-2 text-sm sm:text-base font-semibold shadow-lg shadow-[#8B1E1E]/30 bg-gradient-to-r from-[#A31C24] via-[#8B1E1E] to-[#6E0D12] hover:from-[#8B1E1E] hover:to-[#56090D] active:scale-[0.99] text-white transition-all rounded-xl disabled:opacity-70 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <span>Verifying OTP...</span>
                ) : (
                  <>
                    <span>Verify & Sign In</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={handleBackToCredentials}
                  className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-700 font-semibold transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Login</span>
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || resending}
                  className="inline-flex items-center gap-1.5 text-[#8B1E1E] hover:text-[#6E0D12] disabled:text-slate-400 font-semibold transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                  <span>
                    {resending
                      ? "Sending..."
                      : resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend OTP"}
                  </span>
                </button>
              </div>
            </form>
          )}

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
