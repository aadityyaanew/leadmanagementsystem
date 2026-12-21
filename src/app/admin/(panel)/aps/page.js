"use client";

import React, { useState, useEffect, useRef } from "react";
import { RefreshCw } from "lucide-react";

const APS_URL = (
  process.env.NEXT_PUBLIC_APS_URL || "https://aps.comparedegree.com"
).replace(/\/+$/, "");

export default function AdminApsPortalPage() {
  const containerRef = useRef(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w > 0 && h > 0) {
        setSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener("resize", updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  const handleReload = () => {
    setLoaded(false);
    setReloadKey((k) => k + 1);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[calc(100dvh-3.5rem)] lg:h-dvh bg-[#1a0507] overflow-hidden"
    >
      {/* Floating Reload Button */}
      <button
        type="button"
        onClick={handleReload}
        title="Reload APS Portal"
        className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 bg-white/95 backdrop-blur-sm text-xs font-semibold text-slate-800 hover:bg-white shadow-lg cursor-pointer"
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
        width={size.width > 0 ? size.width : "100%"}
        height={size.height > 0 ? size.height : "100%"}
        style={{
          display: "block",
          border: 0,
          width: size.width > 0 ? `${size.width}px` : "100%",
          height: size.height > 0 ? `${size.height}px` : "100%",
          maxWidth: "none",
          maxHeight: "none",
          transform: "none",
        }}
        allow="clipboard-read; clipboard-write; fullscreen"
      />
    </div>
  );
}
