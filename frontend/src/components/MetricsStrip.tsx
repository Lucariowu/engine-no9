import { Clock, Download, Gauge, HardDrive, MemoryStick, Sparkles } from 'lucide-react';
import { QUANT_LEVELS } from '../api';
import type { QuantLevelId, QuantLevelMetrics } from '../api';

interface MetricsStripProps {
  selectedLevels: QuantLevelId[];
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  canDownload?: boolean;
  onDownloadModel?: (modelId: string) => void;
}

export function MetricsStrip({
  selectedLevels,
  metrics,
  canDownload = false,
  onDownloadModel,
}: MetricsStripProps) {
  const gridCols =
    selectedLevels.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3';

  return (
    <section
      aria-label="Quantization metrics comparison"
      className={`grid grid-cols-1 gap-3.5 ${gridCols}`}
    >
      {selectedLevels.map((level) => {
        const spec = QUANT_LEVELS[level];
        const m = metrics[level];
        if (!m) return null;

        return (
          <div
            key={level}
            className={`flex flex-col gap-3 rounded-2xl p-4 ring-1 ring-inset ring-black/5 ${spec.pastelBg}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${spec.pastelBgStrong} ${spec.pastelText}`}
                >
                  <span className={`h-2 w-2 rounded-full ${spec.dotColor}`} />
                  {m.displayLabel}
                </span>
                {m.isFreshlyQuantized && (
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    New
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  title={m.estQuantTimeDetail}
                  className="tabular-nums inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-700"
                >
                  <Clock className="h-3 w-3 text-[#1A73E8]" />
                  Est. {m.estQuantTimeShort}
                </span>
                {m.reductionPct > 0 && (
                  <span className="tabular-nums rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                    -{m.reductionPct}% size
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <HardDrive className="h-3 w-3" />
                  <span>Size</span>
                </div>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-slate-900">
                  {m.sizeLabel}
                </p>
              </div>

              <div className="rounded-xl bg-white/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Gauge className="h-3 w-3" />
                  <span>Speed</span>
                </div>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-slate-900">
                  {m.tokensPerSec}{' '}
                  <span className="text-[11px] font-medium text-slate-500">t/s</span>
                </p>
              </div>

              <div className="rounded-xl bg-white/80 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <MemoryStick className="h-3 w-3" />
                  <span>RAM</span>
                </div>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-slate-900">
                  {m.memoryGb.toFixed(1)}{' '}
                  <span className="text-[11px] font-medium text-slate-500">GB</span>
                </p>
              </div>
            </div>

            {/* Romanian Fluency Score progress bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className={`inline-flex items-center gap-1 ${spec.pastelText}`}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Romanian Fluency Score
                </span>
                <span className="tabular-nums text-slate-900">
                  {m.romanianFluencyScore}/100
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/85">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${spec.barColor}`}
                  style={{ width: `${m.romanianFluencyScore}%` }}
                />
              </div>
            </div>

            {onDownloadModel && (
              <button
                type="button"
                disabled={!canDownload || !m.existsOnDisk}
                onClick={() => onDownloadModel(m.modelId)}
                title={
                  canDownload && m.existsOnDisk
                    ? `Download ${m.modelId}.gguf`
                    : 'Connect to live backend and quantize to download this .gguf model.'
                }
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                  m.isFreshlyQuantized
                    ? 'bg-[#1A73E8] text-white shadow-sm hover:bg-[#1557B0]'
                    : 'bg-white/90 text-slate-800 ring-1 ring-black/10 hover:bg-white'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .gguf</span>
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
