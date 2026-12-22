"use client";

import { useEffect, useState } from "react";
import { PerformanceCalculatorView } from "@/components/performance/PerformanceCalculatorView";
import { AdminPerformanceView } from "@/components/performance/AdminPerformanceView";

export default function CRMPerformancePage() {
  const [role, setRole] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d) => {
        if (mounted) setRole(d?.session?.role || "Counsellor");
      })
      .catch(() => {
        if (mounted) setRole("Counsellor");
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!role) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-400 animate-pulse">
        Loading…
      </div>
    );
  }

  if (role === "UnitHead" || role === "Admin") {
    return <AdminPerformanceView />;
  }

  return <PerformanceCalculatorView />;
}
