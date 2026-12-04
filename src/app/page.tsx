"use client";

import React, { useState } from "react";
import { Scissors, Video, ShieldCheck } from "lucide-react";
import LabelCropper from "../components/LabelCropper";
import PackingRecorder from "../components/PackingRecorder";

type ActiveTool = "cropper" | "recorder";

export default function SellerToolsHub() {
  const [activeTool, setActiveTool] = useState<ActiveTool>("cropper");

  return (
    <main className="min-h-screen bg-[#06080d] text-slate-100 relative overflow-hidden selection:bg-amber-500/30">
      {/* Subtle Grid Pattern + Ambient Glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
          backgroundSize: "36px 36px",
        }}
      />
      <div className="pointer-events-none absolute -top-44 left-1/2 -translate-x-1/2 w-[720px] h-[360px] rounded-full blur-[140px] bg-amber-500/10" />

      {/* Top Navigation Bar */}
      <header className="relative border-b border-slate-800/80 bg-slate-950/75 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-md shadow-amber-500/20">
              <Scissors className="w-4 h-4 stroke-[2.5]" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-white">
              LabelStudio
            </span>
          </div>

          {/* Tool Switcher Tabs */}
          <nav
            aria-label="Seller Tools"
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800"
          >
            <button
              type="button"
              onClick={() => setActiveTool("cropper")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTool === "cropper"
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Label Cropper</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool("recorder")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTool === "recorder"
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Packing Recorder</span>
            </button>
          </nav>

          {/* Privacy Badge */}
          <div className="hidden md:flex items-center gap-1.5 text-xs font-medium text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 px-3 py-1.5 rounded-full shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Zero-Server Privacy</span>
          </div>
        </div>
      </header>

      {/* Active Tool Workspace */}
      <div className="relative max-w-4xl mx-auto px-5 py-10 md:py-12">
        {activeTool === "cropper" ? <LabelCropper /> : <PackingRecorder />}
      </div>
    </main>
  );
}