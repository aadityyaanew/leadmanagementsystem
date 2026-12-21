"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

export default function RootPortal() {
  const { isAuthenticated, userRoleKey, isLoaded } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoaded) return;
    if (isAuthenticated) {
      if (userRoleKey === "ADMIN") {
        router.replace("/admin/dashboard");
      } else {
        router.replace("/crm/dashboard");
      }
    } else {
      router.replace("/login");
    }
  }, [isLoaded, isAuthenticated, userRoleKey, router]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center">
      <div className="text-slate-400 text-sm font-medium animate-pulse">Redirecting...</div>
    </div>
  );
}
