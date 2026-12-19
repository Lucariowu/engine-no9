import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';
import type { AppStatus } from '../api';

interface TopBarProps {
  status: AppStatus;
  statusStage: string;
  backendConnected: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onLoadDemo: () => void;
  onExportComparison: (format: 'docx' | 'xlsx') => void;
  canExport: boolean;
}

export function TopBar({
  status,
  statusStage,
  backendConnected,
  sidebarOpen,
  onToggleSidebar,
  onLoadDemo,
  onExportComparison,
  canExport,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const statusConfig = {
    idle: {
      label: 'Idle',
      pillClass: 'bg-slate-100 text-slate-700',
      dotClass: 'bg-slate-400',
    },
    quantizing: {
      label: statusStage || 'Quantizing',
      pillClass: 'animate-m3-shimmer text-[#174EA6] ring-1 ring-[#1A73E8]/25',
      dotClass: 'bg-[#1A73E8]',
    },
    ready: {
      label: 'Ready',
      pillClass: 'bg-emerald-100/90 text-emerald-900',
      dotClass: 'bg-emerald-500',
    },
  }[status];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#FDFBFF]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Sidebar toggle + Brand mark + Pill badge */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? 'Hide configuration sidebar' : 'Show configuration sidebar'}
            title={sidebarOpen ? 'Hide configuration sidebar' : 'Show configuration sidebar'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F4F9] text-slate-700 transition hover:bg-[#E2E8F0] active:scale-95"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-5 w-5" />
            ) : (
              <PanelLeftOpen className="h-5 w-5" />
            )}
          </button>

          <div className="flex items-center gap-2.5">
            {/* Minimal playful geometric logo */}
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#1A73E8] text-white shadow-sm">
              <span className="h-4 w-4 rounded-full bg-white/90" />
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#FDFBFF] bg-emerald-400" />
              <span className="absolute -top-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#FDFBFF] bg-amber-300" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">RoQuant</h1>
              <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#174EA6]">
                Romanian-Aware Quantizer
              </span>
            </div>
          </div>
        </div>

        {/* Center: Animated horizontal status pill + backend mode pill */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex max-w-full items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-all duration-300 ${statusConfig.pillClass}`}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
              {status === 'quantizing' && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#1A73E8] opacity-60" />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${statusConfig.dotClass}`}
              />
            </span>
            <span className="truncate">
              {status === 'quantizing' ? `Quantizing · ${statusStage}` : statusConfig.label}
            </span>
          </div>

          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              backendConnected
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {backendConnected ? 'Live Backend' : 'Demo Mode'}
          </span>
        </div>

        {/* Right: Demo Preset + Export Dropdown */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-2 rounded-full bg-[#E8F0FE] px-4 py-2 text-sm font-semibold text-[#174EA6] transition hover:bg-[#D2E3FC] active:scale-[0.98]"
          >
            <Sparkles className="h-4 w-4" />
            <span>Load Demo Preset</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F4F9] px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-[#E2E8F0] active:scale-[0.98]"
            >
              <Download className="h-4 w-4 text-[#1A73E8]" />
              <span>Export</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 origin-top-right rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200/80"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canExport}
                  onClick={() => {
                    setMenuOpen(false);
                    onExportComparison('docx');
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 transition hover:bg-[#E8F0FE] hover:text-[#174EA6] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                    <FileText className="h-4 w-4" />
                  </span>
                  <span>Generate Word (.docx) per output</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canExport}
                  onClick={() => {
                    setMenuOpen(false);
                    onExportComparison('xlsx');
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 transition hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <FileSpreadsheet className="h-4 w-4" />
                  </span>
                  <span>Generate Excel (.xlsx) per output</span>
                </button>
                {!canExport && (
                  <p className="px-3.5 pb-2 pt-1 text-xs text-slate-500">
                    Run a prompt first to generate documents from each output.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
