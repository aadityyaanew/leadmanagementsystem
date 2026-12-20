"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Plus,
  ChevronDown,
  LayoutDashboard,
  BarChart3,
  Menu,
  X,
  TrendingUp,
  LogOut,
  ExternalLink,
  Calculator,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { DropdownMenu, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/Dropdown";
import { USER_ROLES } from "@/lib/constants";
import { EmiCalculatorModal } from "@/components/common/EmiCalculatorModal";
import { PayoutCalculatorModal } from "@/components/common/PayoutCalculatorModal";

export function Header({
  currentRoleKey,
  onSwitchRole,
  onLogout,
  onOpenAddModal,
  onResetData,
  totalLeadsCount,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [emiOpen, setEmiOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const currentRole = USER_ROLES[currentRoleKey] || USER_ROLES.ADMIN;
  const reportsHref = currentRoleKey === "ADMIN" ? "/admin/reports" : "/crm/reports";

  return (
    <header className="sticky top-0 z-30 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md shadow-xs transition-all">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Mobile Menu Button + Brand & Logo */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <div className="flex items-center">
            <img src="/logo.jpeg" alt="CMS Logo" className="h-14 sm:h-16 w-auto object-contain mix-blend-multiply" />
          </div>

          <div className="hidden sm:block border-l border-slate-200 pl-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8B1E1E]">
                CMS Pro
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Centralized Lead Management
            </p>
          </div>
        </div>

        {/* Action Controls & Role Switcher */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* EMI Calculator Button */}
          <button
            type="button"
            onClick={() => setEmiOpen(true)}
            title="Open EMI Calculator"
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-[#8B1E1E] hover:bg-rose-50 hover:border-rose-200 transition-colors shadow-2xs"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>EMI</span>
          </button>

          {/* Payout Calculator Button (Admin Only) */}
          {currentRoleKey === "ADMIN" && (
            <button
              type="button"
              onClick={() => setPayoutOpen(true)}
              title="Open Payout Calculator (Admin Only)"
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-[#8B1E1E] hover:bg-rose-100 transition-colors shadow-2xs"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Payout</span>
            </button>
          )}

          {/* Reports Link */}
          <Link
            href={reportsHref}
            title="View Reports"
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-[#8B1E1E] hover:bg-rose-50 hover:border-rose-200 transition-colors shadow-2xs"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Reports</span>
          </Link>

          {/* APS Portal Link */}
          <a
            href="https://aps.comparedegree.com"
            target="_blank"
            rel="noopener noreferrer"
            title="Go to APS Portal"
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-[#8B1E1E] hover:bg-rose-50 hover:border-rose-200 transition-colors shadow-2xs"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>APS</span>
          </a>

          {/* Admin Panel Link - only for ADMIN role */}
          {currentRoleKey === "ADMIN" && (
            <Link
              href="/admin/dashboard"
              title="Go to Admin Panel"
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-[#8B1E1E] hover:bg-rose-100 transition-colors shadow-2xs"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span>Admin Panel</span>
            </Link>
          )}



          {/* Role Switcher Dropdown */}
          <DropdownMenu
            align="right"
            trigger={
              <button
                type="button"
                className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-left text-xs font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 font-bold text-[#8B1E1E] border border-rose-200/60 text-xs">
                  {currentRole.avatar}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="flex items-center gap-1 leading-none">
                    <span className="font-semibold text-slate-800">
                      {currentRole.name}
                    </span>
                    <span className="text-[10px] text-[#8B1E1E] font-semibold">
                      ({currentRole.label})
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 leading-tight">
                    {currentRole.title}
                  </span>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
            }
          >
            <DropdownMenuLabel>My Profile</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-2.5 py-1.5 text-[11px] text-slate-500">
              <span className="font-semibold text-slate-700 block mb-0.5">
                Role Permissions:
              </span>
              <ul className="space-y-0.5 list-disc list-inside text-[10px]">
                {currentRole.permissions.canDeleteLeads ? (
                  <li className="text-emerald-700 font-medium">Can delete leads</li>
                ) : (
                  <li className="text-slate-400">Delete restricted</li>
                )}
                {currentRole.permissions.viewAllLeads ? (
                  <li className="text-[#8B1E1E] font-medium">View all university leads</li>
                ) : (
                  <li className="text-amber-700 font-medium">Assigned leads only</li>
                )}
                {currentRole.permissions.canAssignCounsellor && (
                  <li>Reassign counsellors</li>
                )}
              </ul>
            </div>
            <DropdownMenuSeparator />
            <div className="px-2 py-1 space-y-1">
              <Link
                href={reportsHref}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 hover:text-[#8B1E1E] hover:bg-rose-50 border border-slate-200 transition-colors"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Reports</span>
              </Link>
              {currentRoleKey === "ADMIN" && (
                <Link
                  href="/admin/dashboard"
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold text-[#8B1E1E] bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span>Admin Panel</span>
                </Link>
              )}
              <Link
                href="/profile"
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 hover:text-[#8B1E1E] hover:bg-rose-50 border border-slate-200 transition-colors"
              >
                Change Password / Profile
              </Link>
            </div>
            <DropdownMenuSeparator />
            <div className="px-2 pb-1">
              <Button 
                variant="outline" 
                size="sm" 
                className="w-full text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 gap-1.5"
                onClick={onLogout}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </Button>
            </div>
          </DropdownMenu>

          {/* Quick Add Lead Primary Button */}
          <Button
            onClick={onOpenAddModal}
            className="gap-1.5 shadow-sm font-semibold"
            size="sm"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Punch New Lead</span>
            <span className="sm:hidden">Punch</span>
          </Button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200/80 bg-white px-4 py-3 space-y-1.5 shadow-md">
          <Link
            href={currentRoleKey === "ADMIN" ? "/admin/crm" : "/crm/leads"}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-[#8B1E1E]"
          >
            <TrendingUp className="h-4 w-4 text-slate-400" />
            <span>Leads</span>
          </Link>
          <Link
            href={reportsHref}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-[#8B1E1E]"
          >
            <BarChart3 className="h-4 w-4 text-slate-400" />
            <span>Reports</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setEmiOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-[#8B1E1E]"
          >
            <Calculator className="h-4 w-4 text-slate-400" />
            <span>EMI Calculator</span>
          </button>
          <a
            href="https://aps.comparedegree.com"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-[#8B1E1E]"
          >
            <ExternalLink className="h-4 w-4 text-slate-400" />
            <span>APS</span>
          </a>
          {currentRoleKey === "ADMIN" && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setPayoutOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[#8B1E1E] bg-rose-50/70 hover:bg-rose-100"
            >
              <Wallet className="h-4 w-4 text-[#8B1E1E]" />
              <span>Payout Calculator</span>
            </button>
          )}
          {currentRoleKey === "ADMIN" && (
            <Link
              href="/admin/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[#8B1E1E] bg-rose-50/70 hover:bg-rose-100"
            >
              <LayoutDashboard className="h-4 w-4 text-[#8B1E1E]" />
              <span>Admin Panel</span>
            </Link>
          )}
          <div className="pt-1.5 mt-1.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout?.();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut className="h-4 w-4 text-red-500" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      )}

      <EmiCalculatorModal open={emiOpen} onClose={() => setEmiOpen(false)} />
      {currentRoleKey === "ADMIN" && (
        <PayoutCalculatorModal open={payoutOpen} onClose={() => setPayoutOpen(false)} />
      )}
    </header>
  );
}
