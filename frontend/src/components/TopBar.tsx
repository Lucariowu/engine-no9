import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { AppStatus } from '../api';

interface TopBarProps {
  status: AppStatus;
  statusStage: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export function TopBar({
  status,
  statusStage,
  sidebarOpen,
  onToggleSidebar,
}: TopBarProps) {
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

        {/* Right: Animated horizontal status pill */}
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
      </div>
    </header>
  );
}
