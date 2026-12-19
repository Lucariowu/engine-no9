import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  FlaskConical,
  HardDrive,
  ShieldCheck,
  Swords,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getHealth } from '../api/client';
import type { HealthResponse } from '../types/contracts';

export type StudioTab = 'arena' | 'compiler' | 'lab' | 'benchmarks';

interface StatusBarProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
}

const TABS: { id: StudioTab; label: string; shortLabel: string; icon: typeof Swords }[] = [
  { id: 'compiler', label: '1. Quantize & Compile', shortLabel: 'Quantize', icon: Wrench },
  { id: 'arena', label: '2. Sovereign Runner', shortLabel: 'Runner', icon: Swords },
  { id: 'lab', label: '3. Layer & Token Lab', shortLabel: 'Lab', icon: FlaskConical },
  { id: 'benchmarks', label: '4. Quantization Benchmarks', shortLabel: 'Benchmarks', icon: BarChart3 },
];

export function StatusBar({ activeTab, onSelectTab }: StatusBarProps) {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const data = await getHealth();
      if (active) setHealth(data);
    };
    void poll();
    const interval = setInterval(() => {
      void poll();
    }, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const hw = health?.hardware;
  const offline = hw?.offline_mode ?? true;
  const ramPct = hw && hw.ram_total_gb > 0 ? Math.round((hw.ram_used_gb / hw.ram_total_gb) * 100) : 0;

  return (
    <header className="sticky top-0 z-40 border-b border-[#1E293B] bg-[#0B0F17]/95 backdrop-blur-md">
      {/* Top Telemetry Strip */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Brand Identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <ShieldCheck className="h-4.5 w-4.5" strokeWidth={2} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-slate-100">
                RO-Quant Studio
              </span>
              <span className="hidden rounded border border-[#1E293B] bg-[#0F1623] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-400 sm:inline">
                MD · Sovereign
              </span>
            </div>
            <p className="hidden text-[11px] leading-none text-slate-500 sm:block">
              Sovereign Romanian Model Compiler & Runtime
            </p>
          </div>
        </div>

        {/* Center/Right Live Hardware & Sovereignty Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Air-gapped vs Online Pill */}
          <div
            data-testid="network-mode-pill"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide ${
              offline
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
            }`}
          >
            {offline ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <WifiOff className="h-3 w-3" />
                <span>AIR-GAPPED OFFLINE</span>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                <Wifi className="h-3 w-3" />
                <span>ONLINE (HF READY)</span>
              </>
            )}
          </div>

          {/* Hardware Readout */}
          {hw && (
            <div className="hidden items-center gap-3 rounded-md border border-[#1E293B] bg-[#0F1623] px-3 py-1 font-mono text-[11px] text-slate-300 lg:flex">
              <span className="inline-flex items-center gap-1.5 text-slate-400" title={hw.cpu_name}>
                <Cpu className="h-3.5 w-3.5 text-sky-400" />
                <span className="max-w-[180px] truncate text-slate-200">{hw.cpu_name}</span>
              </span>
              <span className="h-3 w-px bg-[#1E293B]" />
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Activity className="h-3 w-3 text-sky-400" />
                <span className="text-slate-400">CPU</span>
                <span className="text-slate-100">{hw.cpu_percent.toFixed(1)}%</span>
              </span>
              <span className="h-3 w-px bg-[#1E293B]" />
              <span className="inline-flex items-center gap-1 tabular-nums">
                <HardDrive className="h-3 w-3 text-emerald-400" />
                <span className="text-slate-400">RAM</span>
                <span className="text-slate-100">
                  {hw.ram_used_gb.toFixed(1)}/{hw.ram_total_gb.toFixed(1)} GB
                </span>
                <span className="text-slate-500">({ramPct}%)</span>
              </span>
              <span className="h-3 w-px bg-[#1E293B]" />
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  hw.gpu_device
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {hw.gpu_device ? hw.gpu_device : 'CPU-ONLY'}
              </span>
            </div>
          )}

          {/* Compact RAM/CPU pill for smaller screens */}
          {hw && (
            <div className="inline-flex items-center gap-2 rounded-md border border-[#1E293B] bg-[#0F1623] px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-300 lg:hidden">
              <span>{hw.ram_used_gb.toFixed(1)}/{hw.ram_total_gb.toFixed(1)}GB</span>
              <span className="text-slate-600">·</span>
              <span>{hw.cpu_percent.toFixed(0)}%</span>
              <span className="rounded bg-slate-800 px-1 text-[10px]">
                {hw.gpu_device ? 'GPU' : 'CPU'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Primary studio navigation"
        className="border-t border-[#1E293B]/80 bg-[#0B0F17]"
      >
        <div className="mx-auto flex max-w-[1440px] items-center gap-1 overflow-x-auto px-4 sm:px-6">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    isActive ? 'text-sky-400' : 'text-slate-500'
                  }`}
                />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-sky-400" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
