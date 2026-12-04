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
  Clock,
  Trash2,
  Film,
  Keyboard,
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
  const secondsRef = useRef<number>(0);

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

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      setSeconds((s) => {
        const next = s + 1;
        secondsRef.current = next;
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [recording]);

  const formatTime = (sec: number) => {
    const mins = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const rem = (sec % 60).toString().padStart(2, "0");
    return `${mins}:${rem}`;
  };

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
    secondsRef.current = 0;
    setRecording(true);
    chunksRef.current = [];

    const renderLoop = () => {
      if (!ctx || !videoRef.current) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

      // Tamper-proof top watermark bar
      ctx.fillStyle = "rgba(9, 9, 11, 0.78)";
      ctx.fillRect(0, 0, canvas.width, 52);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 21px monospace";
      ctx.fillText(`AWB: ${cleanAwb}`, 20, 34);

      const nowStr = new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      ctx.fillStyle = "#ffffff";
      ctx.font = "17px monospace";
      const textWidth = ctx.measureText(nowStr).width;
      ctx.fillText(nowStr, canvas.width - textWidth - 20, 33);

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

      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();

      setClips((prev) => [
        {
          awb: cleanAwb,
          url,
          duration: formatTime(secondsRef.current),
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

  const clearClips = () => {
    clips.forEach((c) => URL.revokeObjectURL(c.url));
    setClips([]);
  };

  return (
    <div className="space-y-6">
      {/* Top Studio Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-zinc-800/80">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Packing Video Studio
            </h1>
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30">
              SPF Claim Proof
            </span>
          </div>
          <p className="text-zinc-400 text-sm mt-1">
            Scan AWB barcode to record tamper-proof packing videos with burned-in tracking ID & live timestamp.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start lg:self-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            100% Local • Zero Cloud Upload
          </span>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 Cols): Live Camera Monitor */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-zinc-500" />
                Live Dispatch Camera
              </span>

              <div className="flex items-center gap-2">
                {recording ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/30 text-[11px] font-mono font-bold text-rose-400">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                    REC {formatTime(seconds)}
                  </span>
                ) : (
                  cameraReady && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-medium text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Standby
                    </span>
                  )
                )}

                <button
                  type="button"
                  onClick={initCamera}
                  disabled={recording}
                  className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-40 transition cursor-pointer"
                  title="Refresh Camera"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Camera Viewport */}
            <div className="relative rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 aspect-video flex items-center justify-center">
              {cameraError ? (
                <div className="text-center p-6 space-y-3">
                  <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                  <p className="text-sm text-zinc-300 max-w-sm">{cameraError}</p>
                  <button
                    type="button"
                    onClick={initCamera}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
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
                  <canvas ref={canvasRef} className="hidden" />

                  {/* Live Watermark Strip Preview */}
                  <div className="absolute top-0 inset-x-0 px-3.5 py-2 bg-zinc-950/80 backdrop-blur-sm border-b border-zinc-800/80 flex items-center justify-between text-[11px] font-mono">
                    <span className={recording ? "text-amber-400 font-bold" : "text-zinc-400"}>
                      AWB: {recording ? activeAwb : awbInput.trim().toUpperCase() || "WAITING_FOR_SCAN"}
                    </span>
                    <span className="text-zinc-300">LIVE STAMP ON</span>
                  </div>

                  {/* Bottom Recording Pill */}
                  {recording && (
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between px-3.5 py-2 rounded-xl bg-rose-950/85 backdrop-blur-md border border-rose-500/40 text-xs">
                      <span className="font-semibold text-rose-200">
                        Recording packing proof... Scan barcode again or click Stop
                      </span>
                      <span className="font-mono font-bold text-white">{formatTime(seconds)}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 Cols): Barcode Trigger + Saved Clips Log */}
        <div className="lg:col-span-5 space-y-5">
          {/* Scanner Trigger Card */}
          <form
            onSubmit={handleScanSubmit}
            className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <ScanBarcode className="w-3.5 h-3.5 text-amber-400" />
                Barcode Scanner Trigger
              </span>
              <span className="text-[11px] font-mono text-zinc-500 flex items-center gap-1">
                <Keyboard className="w-3 h-3" /> ENTER TO START
              </span>
            </div>

            <div className="space-y-3">
              <input
                ref={awbInputRef}
                type="text"
                value={awbInput}
                disabled={recording}
                onChange={(e) => setAwbInput(e.target.value)}
                placeholder="Scan AWB barcode or type tracking ID..."
                className="w-full px-3.5 py-3 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500/70 focus:outline-none text-sm font-mono text-zinc-100 placeholder:text-zinc-600 disabled:opacity-50"
              />

              {!recording ? (
                <button
                  type="submit"
                  disabled={!cameraReady || !awbInput.trim()}
                  className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-amber-500/15 disabled:shadow-none"
                >
                  <Video className="w-4 h-4" /> Start Packing Recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-rose-600/25"
                >
                  <Square className="w-4 h-4 fill-current" /> Stop & Download ({formatTime(seconds)})
                </button>
              )}
            </div>

            <div className="rounded-xl bg-zinc-950 border border-zinc-800/90 p-3 text-[11px] text-zinc-400 space-y-1">
              <p className="font-semibold text-zinc-300">Fast Packing Workflow:</p>
              <p>1. Keep cursor in AWB box and scan shipping label barcode.</p>
              <p>2. Pack product in front of camera, then press Enter/Stop to auto-save <span className="font-mono text-zinc-300">PACKING-AWB.webm</span>.</p>
            </div>
          </form>

          {/* Session Saved Videos Card */}
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-emerald-400" />
                Recorded Videos ({clips.length})
              </span>
              {clips.length > 0 && (
                <button
                  type="button"
                  onClick={clearClips}
                  className="text-xs text-zinc-500 hover:text-rose-400 inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              )}
            </div>

            {clips.length === 0 ? (
              <div className="rounded-xl bg-zinc-950/70 border border-dashed border-zinc-800 py-8 px-4 text-center">
                <CheckCircle2 className="w-6 h-6 text-zinc-700 mx-auto mb-2" />
                <p className="text-xs text-zinc-400 font-medium">No videos recorded in this session</p>
                <p className="text-[11px] text-zinc-600 mt-0.5">
                  Clips auto-download to your Downloads folder on stop
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {clips.map((clip, i) => (
                  <div
                    key={`${clip.awb}-${i}`}
                    className="bg-zinc-950 border border-zinc-800/90 px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-zinc-200 truncate">{clip.awb}</p>
                      <p className="text-[11px] text-zinc-500 flex items-center gap-2 mt-0.5">
                        <span>{clip.timestamp}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 text-zinc-400">
                          <Clock className="w-3 h-3" /> {clip.duration}
                        </span>
                      </p>
                    </div>
                    <a
                      href={clip.url}
                      download={`PACKING-${clip.awb}.webm`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold shrink-0 transition"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" /> Save
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}