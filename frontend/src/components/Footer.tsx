import { useEffect, useState } from 'react';
import { Database, Radio } from 'lucide-react';
import {
  type BackendMode,
  getBackendMode,
  isForcedFixtures,
  setForcedFixtures,
  subscribeBackendMode,
} from '../api/client';

export function Footer() {
  const [mode, setMode] = useState<BackendMode>(getBackendMode());
  const [forced, setForced] = useState<boolean>(isForcedFixtures());

  useEffect(() => {
    return subscribeBackendMode((next) => {
      setMode(next);
      setForced(isForcedFixtures());
    });
  }, []);

  const toggleMode = () => {
    const nextForced = !forced;
    setForcedFixtures(nextForced);
    setForced(nextForced);
    setMode(getBackendMode());
  };

  const isLive = mode === 'live' && !forced;

  return (
    <footer className="border-t border-[#1E293B] bg-[#0B0F17] py-3">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-slate-500 sm:px-6">
        <div className="flex items-center gap-2">
          <span className="font-mono text-slate-400">RO-Quant Studio</span>
          <span>·</span>
          <span>XMAS FAF Hackathon 2026 — Sigmoid Challenge</span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">100% Sovereign Local Execution</span>
        </div>

        <button
          type="button"
          onClick={toggleMode}
          data-testid="backend-mode-toggle"
          title="Toggle between live backend at localhost:8000 and local demo fixtures"
          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
            isLive
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/15'
          }`}
        >
          {isLive ? (
            <>
              <Radio className="h-3 w-3" />
              <span>Backend: LIVE</span>
            </>
          ) : (
            <>
              <Database className="h-3 w-3" />
              <span>Backend: DEMO FIXTURES</span>
            </>
          )}
        </button>
      </div>
    </footer>
  );
}
