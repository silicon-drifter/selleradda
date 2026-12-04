"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Video,
  Square,
  ScanBarcode,
  Camera,
  Download,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface RecordedClip {
  awb: string;
  url: string;
  duration: string;
  timestamp: string;
}

export default function PackingRecorder() {
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [awbInput, setAwbInput] = useState("");
  const [activeAwb, setActiveAwb] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [clips, setClips] = useState<RecordedClip[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const awbInputRef = useRef<HTMLInputElement | null>(null);

  // Start Webcam
  const initCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraReady(true);
      setTimeout(() => awbInputRef.current?.focus(), 200);
    } catch {
      setCameraError("Camera access denied or no webcam detected. Please allow camera permissions.");
    }
  };

  useEffect(() => {
    initCamera();
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Recording Timer
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  const formatTime = (sec: number) => {
    const mins = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const rem = (sec % 60).toString().padStart(2, "0");
    return `${mins}:${rem}`;
  };

  // Start Recording with Burned-in AWB + Timestamp Watermark
  const startRecording = (awbCode: string) => {
    const cleanAwb = awbCode.trim().toUpperCase();
    if (!cleanAwb || !videoRef.current || !canvasRef.current || !streamRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");

    setActiveAwb(cleanAwb);
    setSeconds(0);
    setRecording(true);
    chunksRef.current = [];

    // Draw live video + tamper-proof overlay onto canvas
    const renderLoop = () => {
      if (!ctx || !videoRef.current) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

      // Top Watermark Strip
      ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
      ctx.fillRect(0, 0, canvas.width, 54);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 22px monospace";
      ctx.fillText(`AWB: ${cleanAwb}`, 20, 35);

      const nowStr = new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      ctx.fillStyle = "#ffffff";
      ctx.font = "18px monospace";
      const textWidth = ctx.measureText(nowStr).width;
      ctx.fillText(nowStr, canvas.width - textWidth - 20, 34);

      animFrameRef.current = requestAnimationFrame(renderLoop);
    };
    renderLoop();

    const canvasStream = canvas.captureStream(25);
    const mediaRecorder = new MediaRecorder(canvasStream, { mimeType: "video/webm" });
    recorderRef.current = mediaRecorder;

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    mediaRecorder.onstop = () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      const blob = new Blob(chunksRef.current, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const fileName = `PACKING-${cleanAwb}.webm`;

      // Auto-download locally
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();

      setClips((prev) => [
        {
          awb: cleanAwb,
          url,
          duration: formatTime(seconds),
          timestamp: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        },
        ...prev,
      ]);
      setAwbInput("");
      setActiveAwb("");
      setTimeout(() => awbInputRef.current?.focus(), 150);
    };

    mediaRecorder.start();
  };

  const stopRecording = () => {
    if (recorderRef.current && recording) {
      recorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (recording) {
      stopRecording();
    } else if (awbInput.trim()) {
      startRecording(awbInput);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Studio Card */}
      <div className="bg-slate-900/65 backdrop-blur-xl border border-slate-800/90 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
        {/* Barcode Scanner / AWB Input Bar */}
        <form onSubmit={handleScanSubmit} className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ScanBarcode className="w-4 h-4 text-amber-400" />
              <span>Scan AWB Barcode or Enter Tracking ID</span>
            </label>
            <span className="text-[11px] text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Auto-saves locally to device
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              ref={awbInputRef}
              type="text"
              value={awbInput}
              disabled={recording}
              onChange={(e) => setAwbInput(e.target.value)}
              placeholder="Scan barcode with USB scanner or type AWB (e.g. FMPC6827068550)..."
              className="flex-1 px-4 py-3.5 rounded-2xl bg-slate-950 border border-slate-800 focus:border-amber-500/70 focus:outline-none text-sm font-mono text-slate-100 placeholder:text-slate-600 disabled:opacity-50"
            />

            {!recording ? (
              <button
                type="submit"
                disabled={!cameraReady || !awbInput.trim()}
                className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:bg-slate-800 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                <Video className="w-4 h-4" /> Start Recording
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="px-6 py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0 animate-pulse"
              >
                <Square className="w-4 h-4 fill-current" /> Stop & Save ({formatTime(seconds)})
              </button>
            )}
          </div>
        </form>

        {/* Live Camera Feed */}
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-video flex items-center justify-center">
          {cameraError ? (
            <div className="text-center p-6 space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-sm text-slate-300">{cameraError}</p>
              <button
                type="button"
                onClick={initCamera}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* Hidden canvas used for watermark burning */}
              <canvas ref={canvasRef} className="hidden" />

              {/* Live HUD Overlay */}
              {recording ? (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between px-3.5 py-2 rounded-xl bg-black/75 backdrop-blur-md border border-rose-500/40 text-xs">
                  <div className="flex items-center gap-2 font-mono font-bold text-amber-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                    <span>REC • {activeAwb}</span>
                  </div>
                  <span className="font-mono text-white font-semibold">{formatTime(seconds)}</span>
                </div>
              ) : (
                cameraReady && (
                  <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-slate-700/60 text-[11px] text-slate-300 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Camera Ready • Timestamp & AWB watermark enabled</span>
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>

      {/* Recorded Clips Log */}
      {clips.length > 0 && (
        <div className="bg-emerald-950/20 border border-emerald-800/50 rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Session Dispatch Videos ({clips.length})</span>
            </div>
            <span className="text-xs text-slate-400">Saved directly to Downloads folder</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {clips.map((clip, i) => (
              <div
                key={`${clip.awb}-${i}`}
                className="bg-slate-950/90 border border-slate-800 p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-slate-200 truncate">{clip.awb}</p>
                  <p className="text-[11px] text-slate-500">
                    Recorded at {clip.timestamp} • {clip.duration}
                  </p>
                </div>
                <a
                  href={clip.url}
                  download={`PACKING-${clip.awb}.webm`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold shrink-0 transition"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" /> Save
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}