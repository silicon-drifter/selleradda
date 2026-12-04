"use client";

import React, { useState } from "react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import {
  Upload,
  FileDown,
  ArrowUpDown,
  CheckCircle2,
  Loader2,
  FileText,
  X,
  PackageCheck,
  Copy,
  Check,
  Layers,
  Trash2,
  Printer,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  AlertTriangle,
} from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

type Marketplace = "flipkart" | "meesho";

interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BatchStats {
  totalPackets: number;
  totalUnits: number;
  multiQtyCount: number;
  skus: Record<string, number>;
  downloadUrl: string;
  fileName: string;
}

export default function LabelCropper() {
  const [files, setFiles] = useState<File[]>([]);
  const [marketplace, setMarketplace] = useState<Marketplace>("flipkart");
  const [sortBySku, setSortBySku] = useState<boolean>(true);
  const [includeManifestSlip, setIncludeManifestSlip] = useState<boolean>(true);
  const [highlightMultiQty, setHighlightMultiQty] = useState<boolean>(true);
  const [processing, setProcessing] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [copiedManifest, setCopiedManifest] = useState<boolean>(false);
  const [stats, setStats] = useState<BatchStats | null>(null);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const addFiles = (incoming: FileList | File[]) => {
    const pdfs = Array.from(incoming).filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (pdfs.length) {
      setFiles((prev) => [...prev, ...pdfs]);
      setStats(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
      e.target.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setStats(null);
  };

  const wipeSessionData = () => {
    if (stats?.downloadUrl) URL.revokeObjectURL(stats.downloadUrl);
    setFiles([]);
    setStats(null);
  };

  const extractLineItemsFromText = (
    text: string,
    platform: Marketplace
  ): { skus: string[]; totalQty: number } => {
    const clean = text.replace(/\s+/g, " ");

    if (platform === "flipkart") {
      // Isolate SKU table section between "SKU ID | Description" and "FMPP/FMPC/AWB/Not for resale"
      const tableSection = clean.match(
        /SKU ID\s*\|\s*Description\s*(?:QTY)?\s*(.+?)(?=\s+(?:FMP[A-Z0-9]+|AWB|Not for resale|Printed at))/i
      );

      if (tableSection && tableSection[1]) {
        const rowsText = tableSection[1].trim();
        // Match rows like: "1 <sku | desc> 1" and "2 <sku | desc> 1"
        const rowRegex = /(?:^|\s)\d+\s+([^|]+?)\s*\|[^|]*?\s+(\d{1,2})(?=\s+\d+\s+[^|]+\||\s*$)/g;
        const foundSkus: string[] = [];
        let qtySum = 0;
        let match;

        while ((match = rowRegex.exec(rowsText)) !== null) {
          const rawSku = match[1].trim().toUpperCase();
          const rowQty = parseInt(match[2], 10);
          if (rawSku) foundSkus.push(rawSku);
          if (!isNaN(rowQty) && rowQty >= 1 && rowQty <= 50) qtySum += rowQty;
        }

        if (foundSkus.length > 0) {
          return {
            skus: foundSkus,
            totalQty: qtySum > 0 ? qtySum : foundSkus.length,
          };
        }
      }

      // Fallback single-item Flipkart match
      const fallbackSku = clean.match(/SKU\s*(?:ID)?\s*[:\-]?\s*([A-Za-z0-9\-_]+)/i);
      const fallbackQty = clean.match(/\b([2-9]|[1-4]\d)\s+(?=FMP[A-Z]\d)/i);
      return {
        skus:
          fallbackSku && fallbackSku[1] && fallbackSku[1].toLowerCase() !== "id"
            ? [fallbackSku[1].toUpperCase()]
            : ["UNASSIGNED-SKU"],
        totalQty: fallbackQty ? parseInt(fallbackQty[1], 10) : 1,
      };
    }

    // Meesho label
    const meeshoSku = clean.match(/SKU\s*[:\-]?\s*([A-Za-z0-9\-_]+)/i);
    const skuName =
      meeshoSku && meeshoSku[1] && meeshoSku[1].toLowerCase() !== "id"
        ? meeshoSku[1].toUpperCase()
        : "UNASSIGNED-SKU";

    const explicitQty = clean.match(/(?:Qty|Quantity)\s*[:\-]?\s*(\d{1,2})\b/i);
    const sizeQtyMatch = clean.match(
      /\b(?:Free\s*Size|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|5XL)\s+([2-9]|[1-4]\d)\b/i
    );
    const qty = explicitQty
      ? parseInt(explicitQty[1], 10)
      : sizeQtyMatch
      ? parseInt(sizeQtyMatch[1], 10)
      : 1;

    return { skus: [skuName], totalQty: qty >= 1 && qty <= 50 ? qty : 1 };
  };

  const extractCourierFromText = (text: string): string => {
    const clean = text.toUpperCase();
    if (/E-KART|EKART/.test(clean)) return "E-Kart";
    if (/SHADOWFAX/.test(clean)) return "Shadowfax";
    if (/DELHIVERY/.test(clean)) return "Delhivery";
    if (/XPRESSBEES/.test(clean)) return "Xpressbees";
    if (/VALMO/.test(clean)) return "Valmo";
    if (/DTDC/.test(clean)) return "DTDC";
    if (/BLUEDART|BLUE DART/.test(clean)) return "BlueDart";
    if (/ECOM EXPRESS/.test(clean)) return "Ecom Express";
    return "Other Courier";
  };

  const drawThermalSummarySlip = async (
    pdfDoc: PDFDocument,
    totalPackets: number,
    totalUnits: number,
    skuCounts: Record<string, number>,
    courierCounts: Record<string, number>,
    platform: Marketplace
  ) => {
    const W = 288;
    const H = 432;
    const page = pdfDoc.addPage([W, H]);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    page.drawRectangle({
      x: 8,
      y: 8,
      width: W - 16,
      height: H - 16,
      borderColor: rgb(0, 0, 0),
      borderWidth: 1.2,
    });

    let y = H - 26;
    page.drawText(`${platform.toUpperCase()} PICK & HANDOVER SLIP`, {
      x: 16,
      y,
      size: 10,
      font: bold,
      color: rgb(0, 0, 0),
    });

    y -= 14;
    const nowText = new Date().toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const countSummary =
      totalUnits > totalPackets
        ? `${totalPackets} Pkts (${totalUnits} Pcs)  |  ${nowText}`
        : `Total: ${totalPackets} Pkts  |  ${nowText}`;

    page.drawText(countSummary, {
      x: 16,
      y,
      size: 7.5,
      font: regular,
      color: rgb(0.15, 0.15, 0.15),
    });

    y -= 10;
    page.drawLine({
      start: { x: 12, y },
      end: { x: W - 12, y },
      thickness: 1,
      color: rgb(0, 0, 0),
    });

    y -= 15;
    page.drawText("COURIER HANDOVER", {
      x: 16,
      y,
      size: 8.5,
      font: bold,
      color: rgb(0, 0, 0),
    });

    y -= 13;
    const couriers = Object.entries(courierCounts);
    for (const [courier, count] of couriers) {
      if (y < 140) break;
      page.drawText(`${courier}: ${count} pkts`, {
        x: 16,
        y,
        size: 8,
        font: regular,
        color: rgb(0, 0, 0),
      });
      page.drawText("Sign: __________", {
        x: 165,
        y,
        size: 8,
        font: regular,
        color: rgb(0.2, 0.2, 0.2),
      });
      y -= 13;
    }

    y -= 4;
    page.drawLine({
      start: { x: 12, y },
      end: { x: W - 12, y },
      thickness: 1,
      color: rgb(0, 0, 0),
    });

    y -= 15;
    page.drawText("SKU PICK-LIST", {
      x: 16,
      y,
      size: 8.5,
      font: bold,
      color: rgb(0, 0, 0),
    });
    page.drawText("PCS", {
      x: W - 36,
      y,
      size: 8.5,
      font: bold,
      color: rgb(0, 0, 0),
    });

    y -= 13;
    const sortedSkus = Object.entries(skuCounts).sort((a, b) => b[1] - a[1]);
    for (const [sku, qty] of sortedSkus) {
      if (y < 26) {
        page.drawText("More SKUs in batch...", {
          x: 16,
          y: 22,
          size: 7.5,
          font: regular,
          color: rgb(0.3, 0.3, 0.3),
        });
        break;
      }
      const safeSku = sku.replace(/[^\x20-\x7E]/g, "-").slice(0, 32);
      page.drawText(safeSku, {
        x: 16,
        y,
        size: 7.5,
        font: regular,
        color: rgb(0, 0, 0),
      });
      page.drawText(String(qty), {
        x: W - 32,
        y,
        size: 8,
        font: bold,
        color: rgb(0, 0, 0),
      });
      y -= 12;
    }
  };

  const detectExactLabelBox = async (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdfJsPage: any,
    width: number,
    height: number,
    platform: Marketplace
  ): Promise<CropBox> => {
    const textContent = await pdfJsPage.getTextContent();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = textContent.items
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((it: any) => it.str && it.str.trim().length > 0)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((it: any) => ({
        str: it.str.trim(),
        x: it.transform[4] as number,
        y: it.transform[5] as number,
        w: (it.width || 0) as number,
        h: (it.height || Math.abs(it.transform[3]) || 10) as number,
      }));

    if (platform === "flipkart") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const topAnchor = items.find((i: any) => /^(STD|PREPAID|COD|Ordered through)$/i.test(i.str));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const bottomAnchor = items.find((i: any) => /Not for resale|Printed at/i.test(i.str));

      const topY = topAnchor ? Math.min(height, topAnchor.y + topAnchor.h + 18) : height * 0.975;
      const botY = bottomAnchor ? bottomAnchor.y - 7 : height * 0.555;

      const labelItems = items.filter(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (i: any) => i.y >= botY - 2 && i.y <= topY + 2 && i.x > width * 0.15 && i.x < width * 0.85
      );

      if (labelItems.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const minX = Math.min(...labelItems.map((i: any) => i.x));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const maxX = Math.max(...labelItems.map((i: any) => i.x + i.w));

        const left = Math.max(0, minX - 10);
        const right = Math.min(width, maxX + 12);

        return {
          x: left,
          y: botY,
          w: right - left,
          h: topY - botY,
        };
      }

      const boxW = width * 0.365;
      return {
        x: width * 0.305,
        y: botY,
        w: boxW,
        h: topY - botY,
      };
    }

    // Meesho label
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const invoiceAnchor = items.find((i: any) => /Tax Invoice|Original For Recipient/i.test(i.str));
    const botY = invoiceAnchor ? invoiceAnchor.y + invoiceAnchor.h + 10 : height * 0.495;
    return {
      x: 16,
      y: botY,
      w: width - 32,
      h: height - botY - 14,
    };
  };

  const triggerDownload = (url: string, fileName: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
  };

  const processAndDownload = async () => {
    if (!files.length) return;
    setProcessing(true);

    try {
      const mergedPdf = await PDFDocument.create();
      const boldFont = await mergedPdf.embedFont(StandardFonts.HelveticaBold);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const allPages: { srcDoc: PDFDocument; pageIndex: number; sku: string; qty: number; pdfJsPage: any }[] = [];
      const skuCounter: Record<string, number> = {};
      const courierCounter: Record<string, number> = {};
      let totalUnitsCount = 0;
      let multiQtyOrders = 0;

      for (const file of files) {
        const arrayBuffer = await file.arrayBuffer();
        const srcDoc = await PDFDocument.load(arrayBuffer);

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        const pdfJsDoc = await loadingTask.promise;

        for (let i = 0; i < srcDoc.getPageCount(); i++) {
          const page = await pdfJsDoc.getPage(i + 1);
          const content = await page.getTextContent();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const pageText = content.items.map((item: any) => item.str).join(" ");
          const { skus: pageSkus, totalQty: qty } = extractLineItemsFromText(pageText, marketplace);
          const primarySku = pageSkus[0] || "UNASSIGNED-SKU";
          const courier = extractCourierFromText(pageText);

          if (pageSkus.length > 1) {
            for (const s of pageSkus) {
              skuCounter[s] = (skuCounter[s] || 0) + 1;
            }
          } else {
            skuCounter[primarySku] = (skuCounter[primarySku] || 0) + qty;
          }

          courierCounter[courier] = (courierCounter[courier] || 0) + 1;
          totalUnitsCount += qty;
          if (qty > 1) multiQtyOrders += 1;

          allPages.push({ srcDoc, pageIndex: i, sku: primarySku, qty, pdfJsPage: page });
        }
      }

      if (sortBySku) {
        allPages.sort((a, b) => a.sku.localeCompare(b.sku));
      }

      if (includeManifestSlip) {
        await drawThermalSummarySlip(
          mergedPdf,
          allPages.length,
          totalUnitsCount,
          skuCounter,
          courierCounter,
          marketplace
        );
      }

      const THERMAL_W = 288;
      const THERMAL_H = 432;

      for (const item of allPages) {
        const origPage = item.srcDoc.getPage(item.pageIndex);
        const { width, height } = origPage.getSize();
        const box = await detectExactLabelBox(item.pdfJsPage, width, height, marketplace);

        const embeddedPage = await mergedPdf.embedPage(origPage, {
          left: box.x,
          bottom: box.y,
          right: box.x + box.w,
          top: box.y + box.h,
        });

        const newPage = mergedPdf.addPage([THERMAL_W, THERMAL_H]);
        const showBanner = highlightMultiQty && item.qty > 1;
        const bannerHeight = showBanner ? 16 : 0;
        const availH = THERMAL_H - bannerHeight;

        const scale = Math.min(THERMAL_W / box.w, availH / box.h);
        const drawW = box.w * scale;
        const drawH = box.h * scale;

        newPage.drawPage(embeddedPage, {
          x: (THERMAL_W - drawW) / 2,
          y: bannerHeight + (availH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        // Safe non-overlapping bottom margin strip for multi-qty orders
        if (showBanner) {
          newPage.drawRectangle({
            x: 8,
            y: 3,
            width: THERMAL_W - 16,
            height: 13,
            color: rgb(0, 0, 0),
          });
          const alertText = `MULTI-QTY ORDER: PACK ${item.qty} PCS`;
          const textWidth = boldFont.widthOfTextAtSize(alertText, 7.5);
          newPage.drawText(alertText, {
            x: (THERMAL_W - textWidth) / 2,
            y: 6.5,
            size: 7.5,
            font: boldFont,
            color: rgb(1, 1, 1),
          });
        }
      }

      const pdfBytes = await mergedPdf.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const fileName = `${marketplace}-4x6-thermal-labels-${Date.now()}.pdf`;

      triggerDownload(url, fileName);

      setStats({
        totalPackets: allPages.length,
        totalUnits: totalUnitsCount,
        multiQtyCount: multiQtyOrders,
        skus: skuCounter,
        downloadUrl: url,
        fileName,
      });
    } catch (err) {
      console.error(err);
      alert("Unable to process PDF. Please ensure the file is not password-protected or corrupted.");
    } finally {
      setProcessing(false);
    }
  };

  const copyPickList = () => {
    if (!stats) return;
    const lines = Object.entries(stats.skus)
      .map(([sku, count]) => `${sku} — ${count} pcs`)
      .join("\n");
    navigator.clipboard.writeText(
      `Picking Manifest (${stats.totalPackets} Packets / ${stats.totalUnits} Pcs):\n${lines}`
    );
    setCopiedManifest(true);
    setTimeout(() => setCopiedManifest(false), 2000);
  };

  const isFlipkart = marketplace === "flipkart";

  return (
    <div className="space-y-6">
      {/* Top Studio Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-zinc-800/80">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              4×6 Thermal Label Studio
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider border ${
                isFlipkart
                  ? "bg-blue-500/15 text-blue-400 border-blue-500/30"
                  : "bg-pink-500/15 text-pink-400 border-pink-500/30"
              }`}
            >
              {isFlipkart ? "Flipkart Mode" : "Meesho Mode"}
            </span>
          </div>
          <p className="text-zinc-400 text-sm mt-1">
            Strips tax invoices, crops exact 4×6 thermal borders, and groups labels by SKU in your browser.
          </p>
        </div>

        {/* Crisp Segmented Marketplace Selector */}
        <div className="flex items-center gap-3 self-start lg:self-center">
          <div
            role="tablist"
            aria-label="Marketplace Format"
            className="inline-flex p-1 rounded-xl bg-zinc-900 border border-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isFlipkart}
              onClick={() => setMarketplace("flipkart")}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                isFlipkart
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isFlipkart ? "bg-amber-300" : "bg-zinc-600"}`} />
              Flipkart
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isFlipkart}
              onClick={() => setMarketplace("meesho")}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                !isFlipkart
                  ? "bg-pink-600 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${!isFlipkart ? "bg-pink-200" : "bg-zinc-600"}`} />
              Meesho
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 Cols): Dropzone, File Queue & Batch Output */}
        <div className="lg:col-span-7 space-y-5">
          {/* Upload Box */}
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-zinc-500" />
                Input Label PDFs
              </span>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={wipeSessionData}
                  className="text-xs font-medium text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                >
                  Clear all ({files.length})
                </button>
              )}
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`group relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-12 px-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? isFlipkart
                    ? "border-blue-500 bg-blue-500/10"
                    : "border-pink-500 bg-pink-500/10"
                  : "border-zinc-700/90 hover:border-zinc-500 bg-zinc-950/70"
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center mb-3.5 transition-transform group-hover:scale-105 ${
                  isFlipkart
                    ? "bg-blue-500/15 text-blue-400 border border-blue-500/25"
                    : "bg-pink-500/15 text-pink-400 border border-pink-500/25"
                }`}
              >
                <Upload className="w-5 h-5" />
              </div>

              <p className="text-sm font-semibold text-zinc-100">
                {isDragging ? "Release to add PDFs" : "Drop shipping label PDFs here or click to browse"}
              </p>
              <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                Supports multi-page & bulk PDFs • 100% local processing, zero server upload
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400">
                  288 × 432 pt (4×6 in)
                </span>
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400">
                  Auto Invoice Strip
                </span>
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" /> Private
                </span>
              </div>

              <input
                type="file"
                accept="application/pdf"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {/* Queued Files List */}
            {files.length > 0 && (
              <div className="mt-4 space-y-2 max-h-56 overflow-y-auto pr-1">
                {files.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800/90 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <p className="font-medium text-zinc-200 truncate">{file.name}</p>
                        <p className="text-[11px] text-zinc-500">{formatBytes(file.size)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 transition cursor-pointer shrink-0"
                      aria-label="Remove file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Processed Output Summary & SKU Breakdown */}
          {stats && (
            <div className="rounded-2xl bg-zinc-900/90 border border-emerald-500/30 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-white">
                        {stats.totalPackets} Labels Ready ({stats.totalUnits} Pcs)
                      </h2>
                      {stats.multiQtyCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-300">
                          <AlertTriangle className="w-3 h-3" /> {stats.multiQtyCount} Multi-Qty
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {Object.keys(stats.skus).length} unique SKU group(s) • 4×6 Thermal PDF
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={wipeSessionData}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-rose-950/50 border border-zinc-800 hover:border-rose-800/60 text-xs font-medium text-zinc-400 hover:text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Wipe
                  </button>

                  <button
                    type="button"
                    onClick={copyPickList}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition cursor-pointer"
                  >
                    {copiedManifest ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-zinc-400" /> Copy List
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerDownload(stats.downloadUrl, stats.fileName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold transition cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Download PDF
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span>SKU Picking Summary (Total Pieces)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(stats.skus).map(([sku, count]) => (
                    <div
                      key={sku}
                      className="bg-zinc-950 border border-zinc-800/90 px-3 py-2 rounded-xl flex items-center justify-between text-xs"
                    >
                      <span className="font-mono text-zinc-300 truncate">{sku}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md ml-2 shrink-0">
                        <PackageCheck className="w-3 h-3" /> {count} pcs
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5 Cols): Output Settings, Live Blueprint Preview & CTA */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" />
                Thermal Output Settings
              </span>
              <span className="text-[11px] font-mono text-zinc-500">4×6 INCH</span>
            </div>

            {/* Compact Toggle Controls */}
            <div className="space-y-2.5">
              {/* Toggle 1: SKU Sort */}
              <div
                onClick={() => setSortBySku(!sortBySku)}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-950/90 hover:bg-zinc-950 border border-zinc-800/90 cursor-pointer transition select-none"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 mt-0.5">
                    <ArrowUpDown className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-zinc-100">Group & Sort by SKU</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                      Prints identical SKUs together for faster packing
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sortBySku}
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                    sortBySku ? "bg-amber-500" : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      sortBySku ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Toggle 2: Handover Slip */}
              <div
                onClick={() => setIncludeManifestSlip(!includeManifestSlip)}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-950/90 hover:bg-zinc-950 border border-zinc-800/90 cursor-pointer transition select-none"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 mt-0.5">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-zinc-100">
                      Page 1 Handover & Pick-List Slip
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                      Adds courier packet counts with signature lines
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeManifestSlip}
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                    includeManifestSlip ? "bg-emerald-500" : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      includeManifestSlip ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Toggle 3: Multi-Qty Packer Alert */}
              <div
                onClick={() => setHighlightMultiQty(!highlightMultiQty)}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-950/90 hover:bg-zinc-950 border border-zinc-800/90 cursor-pointer transition select-none"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-rose-500/10 text-rose-400 mt-0.5">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-zinc-100">
                      Multi-Qty Packer Alert (QTY &gt; 1)
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                      Prints safe bottom strip on 2+ pcs orders (zero barcode overlap)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={highlightMultiQty}
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                    highlightMultiQty ? "bg-rose-500" : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      highlightMultiQty ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Live 4x6 Thermal Blueprint Preview */}
            <div className="rounded-xl bg-zinc-950 border border-zinc-800/90 p-3.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 mb-2.5">
                <span className="font-medium text-zinc-400">PDF Output Structure</span>
                <span>{includeManifestSlip ? "Slip + Labels" : "Labels Only"}</span>
              </div>

              <div className="space-y-2 text-[11px]">
                {includeManifestSlip && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                    <span className="font-semibold">Page 1 • Courier Handover & SKU Slip</span>
                    <span className="font-mono text-[10px] bg-emerald-500/20 px-1.5 py-0.5 rounded">
                      4×6
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
                  <span>
                    {includeManifestSlip ? "Pages 2+ • " : "Pages 1+ • "}
                    {isFlipkart ? "Flipkart" : "Meesho"} Cropped Labels
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {sortBySku ? "SKU Sorted" : "Original Order"}
                    {highlightMultiQty ? " • Qty Alert" : ""}
                  </span>
                </div>
              </div>
            </div>

            {/* Primary Generate CTA */}
            <button
              type="button"
              disabled={!files.length || processing}
              onClick={processAndDownload}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                !files.length || processing
                  ? "bg-zinc-800 text-zinc-500 cursor-not-allowed"
                  : isFlipkart
                  ? "bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20"
                  : "bg-pink-600 hover:bg-pink-500 text-white shadow-lg shadow-pink-600/20"
              }`}
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Cropping & Sorting Labels...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>
                    {files.length > 0
                      ? `Generate 4×6 Thermal PDF (${files.length} ${files.length === 1 ? "file" : "files"})`
                      : "Upload PDFs to Generate"}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}