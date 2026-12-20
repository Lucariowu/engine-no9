import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Gauge,
  Loader2,
} from 'lucide-react';
import { QUANT_LEVELS } from '../api';
import type { ModelComparisonOutput, QuantLevelId } from '../api';

interface OutputColumnProps {
  level: QuantLevelId;
  displayLabel?: string;
  activeModelId?: string;
  filePath?: string;
  isFreshlyQuantized?: boolean;
  canDownloadModel?: boolean;
  output?: ModelComparisonOutput;
  ragEnabled: boolean;
  onSaveWord: (output: ModelComparisonOutput) => void;
  onSaveExcel: (output: ModelComparisonOutput) => void;
  onDownloadModel?: (modelId: string) => void;
}

/** Renders inline bold (**...**) and citation pills ([1]) cleanly without dangerouslySetInnerHTML. */
function renderInline(text: string, ragEnabled: boolean): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\[\d+\])/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (ragEnabled && /^\[\d+\]$/.test(token)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded-full bg-[#E8F0FE] px-1.5 py-0 text-[11px] font-bold text-[#174EA6] align-baseline"
        >
          {token.slice(1, -1)}
        </span>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

function MarkdownOutput({ content, ragEnabled }: { content: string; ragEnabled: boolean }) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown pipe table block — wraps cleanly to avoid horizontal clipping
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        if (current.startsWith('|') && current.endsWith('|')) {
          tableLines.push(current);
          i += 1;
        } else {
          break;
        }
      }

      const parsedRows = tableLines
        .map((line) =>
          line
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim()),
        )
        .filter((cells) => !cells.every((cell) => /^:?-{2,}:?$/.test(cell)));

      if (parsedRows.length > 0) {
        const [header, ...body] = parsedRows;
        blocks.push(
          <div
            key={`table-${i}`}
            className="my-3 overflow-x-auto rounded-2xl ring-1 ring-slate-200/80"
          >
            <table className="w-full table-auto divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#F1F4F9] text-slate-700">
                <tr>
                  {header.map((cell, ci) => (
                    <th
                      key={ci}
                      className="whitespace-normal break-words px-2 py-1.5 font-semibold"
                    >
                      {renderInline(cell, ragEnabled)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {body.map((row, ri) => (
                  <tr key={ri} className="hover:bg-slate-50/70">
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className="break-words px-2 py-1.5 align-top text-slate-700"
                      >
                        {renderInline(cell, ragEnabled)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      continue;
    }

    // Heading
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={`h-${i}`} className="mt-2 text-sm font-bold text-slate-900">
          {renderInline(trimmed.slice(4), ragEnabled)}
        </h4>,
      );
      i += 1;
      continue;
    }

    // Bullet or numbered list
    if (trimmed.startsWith('- ') || /^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        if (current.startsWith('- ') || /^\d+\.\s+/.test(current)) {
          items.push(current.replace(/^(-|\d+\.)\s+/, ''));
          i += 1;
        } else {
          break;
        }
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="my-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700"
        >
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item, ragEnabled)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-slate-700">
        {renderInline(trimmed, ragEnabled)}
      </p>,
    );
    i += 1;
  }

  return <div>{blocks}</div>;
}

export function OutputColumn({
  level,
  displayLabel,
  activeModelId,
  filePath,
  isFreshlyQuantized,
  canDownloadModel = false,
  output,
  ragEnabled,
  onSaveWord,
  onSaveExcel,
  onDownloadModel,
}: OutputColumnProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const spec = QUANT_LEVELS[level];
  const resolvedLabel = displayLabel ?? spec.label;
  const displayModelId = output?.modelId ?? activeModelId ?? spec.modelId;
  const resolvedPath = output?.filePath ?? filePath ?? `artifacts/${displayModelId}.gguf`;
  const hasContent = Boolean(output && output.content.trim().length > 0);
  const showCitations = Boolean(ragEnabled && output && output.citations.length > 0);

  return (
    <article
      aria-label={`${resolvedLabel} output card`}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/80"
    >
      {/* Color-coded pastel header */}
      <div className={`flex flex-col gap-2 px-4 py-3.5 ${spec.pastelBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${spec.pastelBgStrong} ${spec.pastelText}`}
            >
              <span className={`h-2 w-2 rounded-full ${spec.dotColor}`} />
              {resolvedLabel}
            </span>
            {isFreshlyQuantized && (
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Freshly Quantized
              </span>
            )}
            {output && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  output.isLive
                    ? 'bg-emerald-200/80 text-emerald-950'
                    : 'bg-white/80 text-slate-600'
                }`}
              >
                {output.isLive ? 'Live' : 'Demo'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {output ? (
              <>
                <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  <Clock className="h-3 w-3 text-slate-500" />
                  {output.latencyMs > 0 ? `${output.latencyMs} ms` : '…'}
                </span>
                <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  <Gauge className="h-3 w-3 text-slate-500" />
                  {output.tokensPerSec} t/s
                </span>
              </>
            ) : (
              <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                Waiting
              </span>
            )}
          </div>
        </div>

        <p
          title={resolvedPath}
          className="truncate font-mono text-[11px] font-medium text-slate-600"
        >
          {resolvedPath}
          {output?.ramMb ? ` · ${Math.round(output.ramMb)} MB RAM` : ''}
        </p>
      </div>

      {/* Response body */}
      <div className="flex-1 px-4 py-4">
        {output?.error ? (
          <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-900 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Eroare la rularea modelului local</p>
              <p className="mt-0.5 break-words">{output.error}</p>
            </div>
          </div>
        ) : hasContent && output ? (
          <div>
            <MarkdownOutput content={output.content} ragEnabled={ragEnabled} />
            {output.isStreaming && (
              <span
                aria-hidden="true"
                className="animate-caret-blink ml-1 inline-block h-4 w-2 rounded-sm bg-[#1A73E8] align-middle"
              />
            )}
          </div>
        ) : output?.isStreaming ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-[#F8F9FA] px-4 py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#1A73E8]" />
            <p className="text-xs font-semibold text-slate-700">
              {output.statusText || `Running llama.cpp on ${displayModelId}...`}
            </p>
          </div>
        ) : (
          <div className="flex h-full min-h-[150px] flex-col items-center justify-center rounded-2xl bg-[#F8F9FA] px-4 py-8 text-center">
            <div className={`mb-2 h-8 w-8 rounded-2xl ${spec.pastelBgStrong} opacity-80`} />
            <p className="text-sm font-medium text-slate-500">
              {output?.statusText
                ? output.statusText
                : `Trimite un prompt în română pentru a compara ${spec.shortLabel}.`}
            </p>
          </div>
        )}
      </div>

      {/* Grounding drawer */}
      {showCitations && output && (
        <div className="border-t border-slate-100 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setSourcesOpen((prev) => !prev)}
            aria-expanded={sourcesOpen}
            className="flex w-full items-center justify-between text-xs font-semibold text-[#174EA6] transition hover:text-[#1557B0]"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpenCheck className="h-3.5 w-3.5" />
              Sources used ({output.citations.length})
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${sourcesOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {sourcesOpen && (
            <ul className="mt-2.5 space-y-2 pb-1">
              {output.citations.map((citation) => (
                <li
                  key={citation.index}
                  className="rounded-2xl bg-[#F1F4F9] px-3 py-2 text-xs text-slate-700"
                >
                  <p className="font-semibold text-slate-900">
                    <span className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#E8F0FE] text-[10px] font-bold text-[#174EA6]">
                      {citation.index}
                    </span>
                    {citation.sourceName}
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-600">{citation.excerpt}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Per-card export actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-[#F8F9FA]/80 px-4 py-3">
        <button
          type="button"
          disabled={!hasContent || !output || output.isStreaming}
          onClick={() => output && onSaveWord(output)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/80 transition hover:bg-[#E8F0FE] hover:text-[#174EA6] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <FileText className="h-3.5 w-3.5 text-[#1A73E8]" />
          <span>Save as Word (.docx)</span>
        </button>

        <button
          type="button"
          disabled={!hasContent || !output || output.isStreaming}
          onClick={() => output && onSaveExcel(output)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/80 transition hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
          <span>Export to Excel (.xlsx)</span>
        </button>

        {onDownloadModel && (
          <button
            type="button"
            disabled={!canDownloadModel}
            onClick={() => onDownloadModel(displayModelId)}
            title={`Download ${displayModelId}.gguf`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1.5 text-xs font-semibold text-[#174EA6] transition hover:bg-[#D2E3FC] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Model (.gguf)</span>
          </button>
        )}
      </div>
    </article>
  );
}
