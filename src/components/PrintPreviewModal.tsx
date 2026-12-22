import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
} from 'lucide-react';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  buildPages,
  formatSerial,
  type PaddingFormat,
} from '../lib/receiptConfig';
import type {
  DiplomaRecord,
  FeePayment,
  InstituteSettings,
  StudentRecord,
} from '../lib/portalData';
import {
  AdmissionFormSheet,
  DiplomaVerificationSheet,
  DualFeeReceiptSheet,
} from './PrintDocuments';
import { CutGuide, ReceiptCard } from './ReceiptCard';

export interface ReceiptBatchPreviewData {
  startSerial: number;
  count: number;
  padding: PaddingFormat;
}

export type PrintPreviewJob =
  | { kind: 'receipts-a4'; data: ReceiptBatchPreviewData }
  | { kind: 'admission-form'; student: StudentRecord }
  | { kind: 'fee-receipt-dual'; payment: FeePayment; student: StudentRecord | null }
  | { kind: 'diploma-slip'; record: DiplomaRecord };

type PageRangeMode = 'all' | 'current' | 'custom';
type MarginMode = 'narrow' | 'normal' | 'wide';

interface PrintPreviewModalProps {
  job: PrintPreviewJob | null;
  settings: InstituteSettings;
  onClose: () => void;
  onNotify?: (msg: string, tone?: 'success' | 'info' | 'danger') => void;
}

function parsePageRange(raw: string, totalPages: number): number[] {
  const result = new Set<number>();
  const parts = raw.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (match) {
      const start = Math.max(1, Math.min(totalPages, Number(match[1])));
      const end = Math.max(1, Math.min(totalPages, Number(match[2])));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let i = lo; i <= hi; i += 1) result.add(i - 1);
    } else if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      if (num >= 1 && num <= totalPages) result.add(num - 1);
    }
  }
  if (result.size === 0) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  return Array.from(result).sort((a, b) => a - b);
}

export function PrintPreviewModal({
  job,
  settings,
  onClose,
  onNotify,
}: PrintPreviewModalProps) {
  const [scale, setScale] = useState<number>(0.68);
  const [fitScale, setFitScale] = useState<number>(0.68);
  const [autoFit, setAutoFit] = useState<boolean>(true);
  const [currentPageIdx, setCurrentPageIdx] = useState<number>(0);
  const [pageInput, setPageInput] = useState<string>('1');
  const [copies, setCopies] = useState<number>(1);
  const [printerTarget, setPrinterTarget] = useState<'default' | 'pdf'>('default');
  const [rangeMode, setRangeMode] = useState<PageRangeMode>('all');
  const [customRange, setCustomRange] = useState<string>('');
  const [marginMode, setMarginMode] = useState<MarginMode>('narrow');
  const [isPrinting, setIsPrinting] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const printRootRef = useRef<HTMLDivElement | null>(null);

  const receiptPages = useMemo(() => {
    if (!job || job.kind !== 'receipts-a4') return [];
    return buildPages(job.data.startSerial, job.data.count);
  }, [job]);

  const totalPages = job?.kind === 'receipts-a4' ? receiptPages.length : 1;

  // Determine which 0-based page indices are active for printing
  const selectedPageIndices = useMemo(() => {
    if (rangeMode === 'current') {
      return [Math.min(Math.max(0, currentPageIdx), Math.max(0, totalPages - 1))];
    }
    if (rangeMode === 'custom' && customRange.trim()) {
      return parsePageRange(customRange, totalPages);
    }
    return Array.from({ length: totalPages }, (_, i) => i);
  }, [rangeMode, customRange, currentPageIdx, totalPages]);

  const visibleIdxInSelected = useMemo(() => {
    const pos = selectedPageIndices.indexOf(currentPageIdx);
    return pos >= 0 ? pos : 0;
  }, [selectedPageIndices, currentPageIdx]);

  const previewPageIndex = selectedPageIndices[visibleIdxInSelected] ?? 0;

  useEffect(() => {
    if (!job) return;
    setCurrentPageIdx(0);
    setPageInput('1');
    setCopies(1);
    setRangeMode('all');
    setCustomRange('');
    setMarginMode(job.kind === 'receipts-a4' ? 'narrow' : 'normal');
    setAutoFit(true);
    document.documentElement.setAttribute('data-print-preview', 'open');
    document.documentElement.setAttribute('data-print-job', job.kind);

    return () => {
      document.documentElement.removeAttribute('data-print-preview');
      document.documentElement.removeAttribute('data-print-margin');
      document.documentElement.setAttribute('data-print-job', 'receipts-a4');
    };
  }, [job]);

  useEffect(() => {
    if (!job) return;
    document.documentElement.setAttribute('data-print-margin', marginMode);
  }, [job, marginMode]);

  useEffect(() => {
    setPageInput(String(visibleIdxInSelected + 1));
  }, [visibleIdxInSelected]);

  useEffect(() => {
    if (!job) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (visibleIdxInSelected < selectedPageIndices.length - 1) {
          setCurrentPageIdx(selectedPageIndices[visibleIdxInSelected + 1]);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (visibleIdxInSelected > 0) {
          setCurrentPageIdx(selectedPageIndices[visibleIdxInSelected - 1]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [job, onClose, visibleIdxInSelected, selectedPageIndices]);

  useEffect(() => {
    if (!job) return;
    const updateFit = () => {
      const el = canvasRef.current;
      if (!el) return;
      const availW = Math.max(220, el.clientWidth - 64);
      const availH = Math.max(260, el.clientHeight - 56);
      const computed = Math.max(0.26, Math.min(1.15, availW / A4_WIDTH_PX, availH / A4_HEIGHT_PX));
      setFitScale(computed);
      if (autoFit) {
        setScale(computed);
      }
    };

    updateFit();
    const observer = new ResizeObserver(updateFit);
    if (canvasRef.current) observer.observe(canvasRef.current);
    window.addEventListener('resize', updateFit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateFit);
    };
  }, [job, autoFit]);

  if (!job) return null;

  const activeScale = autoFit ? fitScale : scale;
  const scaledWidth = Math.round(A4_WIDTH_PX * activeScale);
  const scaledHeight = Math.round(A4_HEIGHT_PX * activeScale);
  const zoomPercent = Math.round(activeScale * 100);

  const docTitle =
    job.kind === 'receipts-a4'
      ? `Payment Receipts (#${formatSerial(job.data.startSerial, job.data.padding)} – #${formatSerial(job.data.startSerial + job.data.count - 1, job.data.padding)})`
      : job.kind === 'admission-form'
        ? `Admission Form — ${job.student.fullName}`
        : job.kind === 'fee-receipt-dual'
          ? `Fee Receipt — ${job.payment.id}`
          : `Diploma Slip — ${job.record.name}`;

  const handleSetManualZoom = (nextScale: number) => {
    const clamped = Math.max(0.25, Math.min(1.5, Math.round(nextScale * 100) / 100));
    setAutoFit(false);
    setScale(clamped);
  };

  const handleFitToPage = () => {
    setAutoFit(true);
    setScale(fitScale);
  };

  const handlePageJump = () => {
    const num = Number(pageInput);
    if (!Number.isFinite(num)) {
      setPageInput(String(visibleIdxInSelected + 1));
      return;
    }
    const clamped = Math.max(1, Math.min(selectedPageIndices.length, Math.round(num)));
    setCurrentPageIdx(selectedPageIndices[clamped - 1]);
    setPageInput(String(clamped));
  };

  const handleExecutePrint = async () => {
    if (isPrinting) return;
    setIsPrinting(true);
    try {
      const imgs = printRootRef.current?.querySelectorAll('img') || [];
      await Promise.all(
        Array.from(imgs).map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
                window.setTimeout(resolve, 600);
              })
        )
      );
      document.documentElement.setAttribute('data-print-preview', 'open');
      document.documentElement.setAttribute('data-print-job', job.kind);
      document.documentElement.setAttribute('data-print-margin', marginMode);
      await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
      window.print();
    } catch {
      onNotify?.('Could not open the print dialog.', 'danger');
    } finally {
      window.setTimeout(() => setIsPrinting(false), 300);
    }
  };

  // Pages to emit into the print container (repeats selected pages by `copies`)
  const safeCopies = Math.max(1, Math.min(10, Math.round(copies) || 1));
  const printableQueue = Array.from({ length: safeCopies }, (_, copyIndex) =>
    selectedPageIndices.map((pageIndex) => ({ copyIndex, pageIndex }))
  ).flat();

  const totalPrintableSheets = printableQueue.length;

  return (
    <div
      className="print-preview-portal fixed inset-0 z-[80] flex flex-col lg:flex-row bg-[#e6e6e6] dark:bg-[#1a1a1a]"
      role="dialog"
      aria-modal="true"
      aria-label="Print Preview"
    >
      {/* Microsoft Word Backstage-Style Left Print Settings Panel */}
      <aside className="no-print word-print-sidebar w-full lg:w-[310px] shrink-0 bg-[#f3f3f3] dark:bg-[#121212] border-b lg:border-b-0 lg:border-r border-[#d4d4d4] dark:border-neutral-800 flex flex-col max-h-[44vh] lg:max-h-none overflow-y-auto">
        {/* Back Button + Print Heading */}
        <div className="px-5 pt-4 pb-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[#c8c8c8] dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 hover:bg-neutral-200 dark:hover:bg-neutral-800 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Back to app (Esc)"
            aria-label="Back to app"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-neutral-900 dark:text-white leading-tight">
              Print
            </h2>
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 truncate">
              {docTitle}
            </p>
          </div>
        </div>

        {/* Word Primary Print Action + Copies */}
        <div className="px-5 pb-4 flex items-stretch gap-3">
          <button
            type="button"
            onClick={handleExecutePrint}
            disabled={isPrinting}
            className="word-print-btn flex-1 min-h-[68px] rounded-md border border-[#b5b5b5] dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-[#e5f1fb] dark:hover:bg-neutral-800 hover:border-[#2b579a] dark:hover:border-white text-neutral-900 dark:text-white flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Printer className="w-6 h-6" />
            <span className="text-sm font-semibold">
              {isPrinting ? 'Printing...' : 'Print'}
            </span>
          </button>

          <div className="w-[104px] flex flex-col justify-center gap-1.5">
            <label
              htmlFor="wp-copies"
              className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Copies:
            </label>
            <input
              id="wp-copies"
              type="number"
              min={1}
              max={10}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              className="h-9 w-full rounded border border-[#b5b5b5] dark:border-neutral-700 bg-white dark:bg-black px-2.5 text-sm font-semibold text-neutral-900 dark:text-white tabular-nums focus:border-[#2b579a] dark:focus:border-white focus:outline-none"
            />
          </div>
        </div>

        <hr className="border-[#dcdcdc] dark:border-neutral-800 mx-5" />

        {/* Printer Section */}
        <div className="px-5 py-4 space-y-2">
          <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 uppercase tracking-wide">
            Printer
          </div>
          <select
            value={printerTarget}
            onChange={(e) => setPrinterTarget(e.target.value as 'default' | 'pdf')}
            className="h-10 w-full rounded border border-[#b5b5b5] dark:border-neutral-700 bg-white dark:bg-black px-3 text-xs font-semibold text-neutral-900 dark:text-white focus:border-[#2b579a] dark:focus:border-white focus:outline-none"
            aria-label="Select printer destination"
          >
            <option value="default">Default System Printer (Ready)</option>
            <option value="pdf">Microsoft Print to PDF / Save PDF</option>
          </select>
          <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
            {printerTarget === 'pdf'
              ? 'Choose "Save as PDF" in the system print dialog.'
              : 'Ready · Output prints pure white paper with black ink.'}
          </p>
        </div>

        <hr className="border-[#dcdcdc] dark:border-neutral-800 mx-5" />

        {/* Word-style Print Settings Stack */}
        <div className="px-5 py-4 space-y-3 flex-1">
          <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 uppercase tracking-wide">
            Settings
          </div>

          {/* Print Range */}
          <div className="space-y-1.5">
            <select
              value={rangeMode}
              onChange={(e) => setRangeMode(e.target.value as PageRangeMode)}
              className="h-9 w-full rounded border border-[#c6c6c6] dark:border-neutral-700 bg-white dark:bg-black px-2.5 text-xs font-medium text-neutral-900 dark:text-white focus:border-[#2b579a] dark:focus:border-white focus:outline-none"
              aria-label="Page range"
            >
              <option value="all">Print All Pages ({totalPages})</option>
              <option value="current">Print Current Page ({previewPageIndex + 1})</option>
              <option value="custom" disabled={totalPages <= 1}>
                Custom Print Range
              </option>
            </select>
            {rangeMode === 'custom' && totalPages > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="wp-pages"
                  className="text-xs font-medium text-neutral-700 dark:text-neutral-300 shrink-0"
                >
                  Pages:
                </label>
                <input
                  id="wp-pages"
                  type="text"
                  value={customRange}
                  onChange={(e) => setCustomRange(e.target.value)}
                  placeholder={`e.g. 1-${Math.min(3, totalPages)}`}
                  className="h-8 flex-1 min-w-0 rounded border border-[#c6c6c6] dark:border-neutral-700 bg-white dark:bg-black px-2.5 text-xs text-neutral-900 dark:text-white tabular-nums focus:border-[#2b579a] dark:focus:border-white focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Orientation */}
          <div className="h-9 px-2.5 rounded border border-[#d6d6d6] dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/70 flex items-center justify-between text-xs text-neutral-800 dark:text-neutral-200">
            <span className="inline-flex items-center gap-2 font-medium">
              <FileText className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
              Portrait Orientation
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">Locked</span>
          </div>

          {/* Paper Size */}
          <div className="h-9 px-2.5 rounded border border-[#d6d6d6] dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/70 flex items-center justify-between text-xs text-neutral-800 dark:text-neutral-200">
            <span className="font-medium">A4</span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              210 mm × 297 mm
            </span>
          </div>

          {/* Margins */}
          <select
            value={marginMode}
            onChange={(e) => setMarginMode(e.target.value as MarginMode)}
            className="h-9 w-full rounded border border-[#c6c6c6] dark:border-neutral-700 bg-white dark:bg-black px-2.5 text-xs font-medium text-neutral-900 dark:text-white focus:border-[#2b579a] dark:focus:border-white focus:outline-none"
            aria-label="Page margins"
          >
            <option value="narrow">Narrow Margins (5 mm)</option>
            <option value="normal">Normal Margins (10 mm)</option>
            <option value="wide" disabled={job.kind === 'receipts-a4'}>
              Wide Margins (16 mm)
            </option>
          </select>

          {/* Sheets summary */}
          <div className="h-9 px-2.5 rounded border border-[#d6d6d6] dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/70 flex items-center justify-between text-xs text-neutral-800 dark:text-neutral-200">
            <span className="inline-flex items-center gap-2 font-medium">
              <Layers className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
              {job.kind === 'receipts-a4' ? '3 Receipts Per Sheet' : '1 Page Per Sheet'}
            </span>
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 tabular-nums">
              {totalPrintableSheets} {totalPrintableSheets === 1 ? 'sheet' : 'sheets'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setCopies(1);
              setRangeMode('all');
              setCustomRange('');
              setMarginMode(job.kind === 'receipts-a4' ? 'narrow' : 'normal');
              handleFitToPage();
            }}
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset print settings
          </button>
        </div>

        {/* Footer Close Shortcut */}
        <div className="hidden lg:flex items-center justify-between px-5 py-3 border-t border-[#dcdcdc] dark:border-neutral-800 text-[11px] text-neutral-600 dark:text-neutral-400">
          <span>Press Esc to close</span>
          <span className="tabular-nums font-medium">
            {totalPrintableSheets} {totalPrintableSheets === 1 ? 'page' : 'pages'} queued
          </span>
        </div>
      </aside>

      {/* Right Microsoft Word Document Preview Stage */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#e6e6e6] dark:bg-[#1a1a1a] word-preview-stage">
        {/* Scrollable White Paper Stage */}
        <div
          ref={canvasRef}
          className="pp-canvas flex-1 overflow-auto p-6 sm:p-8 flex flex-col items-center justify-start"
        >
          <div
            ref={printRootRef}
            className="pp-print-root my-auto flex flex-col items-center gap-6"
          >
            {printableQueue.map(({ copyIndex, pageIndex }, queueIdx) => {
              // Show only the active page on screen just like Microsoft Word Print Preview,
              // while keeping every queued sheet/copy mounted for @media print.
              const isScreenVisible =
                copyIndex === 0 && pageIndex === previewPageIndex;

              if (job.kind === 'receipts-a4') {
                const serialNumbers = receiptPages[pageIndex] || [];
                const firstOnPage = serialNumbers[0];
                return (
                  <div
                    key={`wp-rcp-${copyIndex}-${pageIndex}-${firstOnPage}`}
                    className={`pp-page-wrap flex flex-col items-center ${
                      isScreenVisible ? '' : 'pp-hidden-screen'
                    }`}
                  >
                    <div
                      className="pp-page-outer bg-white"
                      style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
                    >
                      <div
                        className="pp-page-scale"
                        style={{ transform: `scale(${activeScale})` }}
                      >
                        <div className="a4-page pp-sheet">
                          {serialNumbers.map((serial, idx) => (
                            <Fragment key={serial}>
                              {idx > 0 && <CutGuide />}
                              <ReceiptCard serialLabel={formatSerial(serial, job.data.padding)} />
                            </Fragment>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={`wp-doc-${queueIdx}`}
                  className={`pp-page-wrap flex flex-col items-center ${
                    isScreenVisible ? '' : 'pp-hidden-screen'
                  }`}
                >
                  <div
                    className="pp-page-outer bg-white"
                    style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
                  >
                    <div
                      className="pp-page-scale"
                      style={{ transform: `scale(${activeScale})` }}
                    >
                      <div className={`pp-sheet pp-doc-margin-${marginMode}`}>
                        {job.kind === 'admission-form' && (
                          <AdmissionFormSheet settings={settings} student={job.student} />
                        )}
                        {job.kind === 'fee-receipt-dual' && (
                          <DualFeeReceiptSheet
                            settings={settings}
                            payment={job.payment}
                            student={job.student}
                          />
                        )}
                        {job.kind === 'diploma-slip' && (
                          <DiplomaVerificationSheet record={job.record} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Microsoft Word Print Preview Status Bar */}
        <footer className="no-print word-preview-footer shrink-0 h-11 px-4 bg-[#f3f3f3] dark:bg-[#121212] border-t border-[#d4d4d4] dark:border-neutral-800 flex items-center justify-between gap-4">
          {/* Page Stepper (< [1] of N >) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setCurrentPageIdx(selectedPageIndices[Math.max(0, visibleIdxInSelected - 1)])
              }
              disabled={visibleIdxInSelected <= 0}
              className="w-7 h-7 rounded border border-transparent hover:border-[#c6c6c6] dark:hover:border-neutral-700 hover:bg-white dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={handlePageJump}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePageJump();
              }}
              className="w-10 h-6 rounded border border-[#bdbdbd] dark:border-neutral-700 bg-white dark:bg-black text-center text-xs font-semibold text-neutral-900 dark:text-white tabular-nums focus:outline-none focus:border-[#2b579a] dark:focus:border-white"
              aria-label="Current page number"
            />
            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 tabular-nums">
              of {selectedPageIndices.length}
            </span>
            <button
              type="button"
              onClick={() =>
                setCurrentPageIdx(
                  selectedPageIndices[
                    Math.min(selectedPageIndices.length - 1, visibleIdxInSelected + 1)
                  ]
                )
              }
              disabled={visibleIdxInSelected >= selectedPageIndices.length - 1}
              className="w-7 h-7 rounded border border-transparent hover:border-[#c6c6c6] dark:hover:border-neutral-700 hover:bg-white dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden md:block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 tabular-nums truncate">
            {job.kind === 'receipts-a4'
              ? `Page ${previewPageIndex + 1} · Serials #${formatSerial(
                  (receiptPages[previewPageIndex] || [job.data.startSerial])[0],
                  job.data.padding
                )}–#${formatSerial(
                  (receiptPages[previewPageIndex] || [job.data.startSerial]).slice(-1)[0],
                  job.data.padding
                )}`
              : 'A4 Portrait · 210 × 297 mm'}
            {safeCopies > 1 ? ` · ${safeCopies} copies` : ''}
          </div>

          {/* Word-style Zoom Slider + Percent + Fit to Page */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSetManualZoom(activeScale - 0.1)}
              className="w-6 h-6 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 inline-flex items-center justify-center cursor-pointer"
              aria-label="Zoom out"
              title="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={25}
              max={150}
              step={5}
              value={zoomPercent}
              onChange={(e) => handleSetManualZoom(Number(e.target.value) / 100)}
              className="w-24 sm:w-32 accent-[#2b579a] dark:accent-white cursor-pointer"
              aria-label="Zoom slider"
            />
            <button
              type="button"
              onClick={() => handleSetManualZoom(activeScale + 0.1)}
              className="w-6 h-6 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 inline-flex items-center justify-center cursor-pointer"
              aria-label="Zoom in"
              title="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <span className="w-10 text-right text-xs font-semibold text-neutral-800 dark:text-neutral-200 tabular-nums">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={handleFitToPage}
              className={`w-7 h-7 rounded border inline-flex items-center justify-center cursor-pointer transition-colors ${
                autoFit
                  ? 'border-[#2b579a] bg-[#e5f1fb] text-[#1e3a8a] dark:border-white dark:bg-white dark:text-black'
                  : 'border-transparent hover:border-[#c6c6c6] dark:hover:border-neutral-700 hover:bg-white dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
              }`}
              title="Zoom to Page (Fit)"
              aria-label="Zoom to Page"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
