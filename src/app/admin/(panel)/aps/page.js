"use client";

import React, { useState } from "react";
import { RefreshCw } from "lucide-react";

const APS_URL = (
  process.env.NEXT_PUBLIC_APS_URL || "https://aps.comparedegree.com"
).replace(/\/+$/, "");

export default function AdminApsPortalPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const handleReload = () => {
    setLoaded(false);
    setReloadKey((k) => k + 1);
  };

  return (
    <div
      className="relative w-full h-[calc(100svh-3.5rem)] lg:h-screen bg-[#1a0507]"
      style={{
        WebkitOverflowScrolling: "touch",
        overscrollBehavior: "contain",
      }}
    >
      {/* Floating Reload Button (clears mobile header, stays visible) */}
      <button
        type="button"
        onClick={handleReload}
        title="Reload APS Portal"
        className="fixed top-[4.25rem] right-3 lg:top-3 lg:right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 bg-white/95 backdrop-blur-sm text-xs font-semibold text-slate-800 hover:bg-white shadow-lg cursor-pointer"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${!loaded ? "animate-spin text-[#8B1E1E]" : ""}`}
        />
        Reload
      </button>

      {!loaded && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1a0507] z-10 text-center px-4">
          <RefreshCw className="h-5 w-5 animate-spin text-rose-300" />
          <p className="text-xs font-medium text-rose-100">
            Loading APS Portal...
          </p>
        </div>
      )}

      <iframe
        key={reloadKey}
        src={APS_URL}
        title="APS Portal"
        onLoad={() => setLoaded(true)}
        scrolling="yes"
        className="w-full h-full border-0 block"
        style={{
          width: "100%",
          height: "100%",
          border: 0,
          display: "block",
          WebkitOverflowScrolling: "touch",
          touchAction: "auto",
        }}
        allow="clipboard-read; clipboard-write; fullscreen"
      />
    </div>
  );
}
