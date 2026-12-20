import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { extractMarkdownTable } from '../api';

describe('RoQuant single-page Material You app', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Default fetch stub simulates offline backend so demo tests are deterministic
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
  });

  it('renders TopBar, collapsible ConfigSidebar, and Side-by-Side Comparison workspace', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'RoQuant' })).toBeInTheDocument();
    expect(screen.getByText('Romanian-Aware Quantizer')).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: 'Configuration sidebar' });
    expect(sidebar).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /Quantize & Load/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Side-by-Side Comparison' })).toBeInTheDocument();
    expect(screen.getByText('Idle')).toBeInTheDocument();
    expect(screen.getByText('Demo Mode')).toBeInTheDocument();
  });

  it('collapses and expands the configuration sidebar', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Hide configuration sidebar/i }));
    expect(screen.queryByRole('complementary', { name: 'Configuration sidebar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show configuration sidebar/i }));
    expect(screen.getByRole('complementary', { name: 'Configuration sidebar' })).toBeInTheDocument();
  });

  it('loads demo preset with metrics, approximate quantization times, HTML tables, and RAG drawer', () => {
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: /Load Demo Preset/i })[0]);

    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Qwen2.5-7B-Instruct-F16.gguf')).toBeInTheDocument();
    expect(screen.getByText('Codul_Fiscal_RM_2026.pdf')).toBeInTheDocument();

    const metricsRegion = screen.getByRole('region', { name: 'Quantization metrics comparison' });
    expect(within(metricsRegion).getByText(/Est\. ~2\.5 min/i)).toBeInTheDocument();
    expect(within(metricsRegion).getByText(/Est\. ~3 min/i)).toBeInTheDocument();
    expect(within(metricsRegion).getByText(/Est\. ~1\.5 min/i)).toBeInTheDocument();

    // 3 output columns rendered with Markdown tables
    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    const tables = within(outputRegion).getAllByRole('table');
    expect(tables.length).toBe(3);

    // Collapsible Sources used drawer
    const sourcesToggles = screen.getAllByRole('button', { name: /Sources used/i });
    expect(sourcesToggles.length).toBe(3);
    fireEvent.click(sourcesToggles[0]);
    expect(screen.getByText(/Codul Fiscal al RM, Art. 96/i)).toBeInTheDocument();
  });

  it('enforces 2 to 3 quantization level selections and preserves sorted order', () => {
    render(<App />);

    const q4 = screen.getByRole('button', { name: /Q4_K_M · 7B RO/i });
    const iq3_7b = screen.getByRole('button', { name: /IQ3_XXS · 7B RO/i });
    const iq3_3b = screen.getByRole('button', { name: /IQ3_XXS · 3B RO/i });
    const iq2 = screen.getByRole('button', { name: /IQ2_M · 3B Ultra/i });

    expect(screen.getByText('3/3 selected')).toBeInTheDocument();

    // Cannot add 4th
    fireEvent.click(iq3_3b);
    expect(iq3_3b).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/maximum 3 niveluri/i)).toBeInTheDocument();

    // Remove Q4_K_M, add IQ3_XXS · 3B RO, then re-add Q4_K_M after removing IQ2_M -> verify order
    fireEvent.click(q4);
    expect(screen.getByText('2/3 selected')).toBeInTheDocument();
    fireEvent.click(iq3_3b);
    expect(iq3_3b).toHaveAttribute('aria-pressed', 'true');

    // Cannot drop below 2
    fireEvent.click(iq3_7b);
    fireEvent.click(iq3_3b);
    expect(iq3_3b).toHaveAttribute('aria-pressed', 'true');
    expect(iq2).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/cel puțin 2 niveluri/i)).toBeInTheDocument();

    // Re-add IQ3_XXS · 7B RO -> should sort back BEFORE IQ3_XXS · 3B RO and IQ2_M
    fireEvent.click(iq3_7b);
    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    const cards = within(outputRegion).getAllByRole('article');
    expect(cards.length).toBe(3);
    expect(cards[0]).toHaveAttribute('aria-label', 'IQ3_XXS · 7B RO output card');
    expect(cards[1]).toHaveAttribute('aria-label', 'IQ3_XXS · 3B RO output card');
    expect(cards[2]).toHaveAttribute('aria-label', 'IQ2_M · 3B Ultra output card');
  });

  it('connects to live backend, runs POST /api/run sequentially, and shows real model outputs', async () => {
    const runCalls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/models') {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'qwen25-7b-ro-q4km', size_mb: 4466.13, exists_on_disk: true },
              { id: 'qwen25-7b-ro-dyn-iq3xxs', size_mb: 3072.0, exists_on_disk: true },
              { id: 'qwen25-3b-ro-dyn-iq2m', size_mb: 1314.34, exists_on_disk: true },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/benchmarks') {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'qwen25-7b-ro-q4km', size_mb: 4466.13, ram_mb: 5120, ro_words_per_sec: 16.4, qa_accuracy_pct: 90, ppl_ro: 6.63 },
              { id: 'qwen25-7b-ro-dyn-iq3xxs', size_mb: 3072.0, ram_mb: 3680, ro_words_per_sec: 19.8, qa_accuracy_pct: 86, ppl_ro: 7.28 },
              { id: 'qwen25-3b-ro-dyn-iq2m', size_mb: 1314.34, ram_mb: 1850, ro_words_per_sec: 41.2, qa_accuracy_pct: 70, ppl_ro: 9.4 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/sources') {
        return new Response(
          JSON.stringify({
            sources: [
              { id: 'kb-md', name: 'kb_moldova_official.txt', source_type: 'txt', chars: 4200, chunks: 12, builtin: true },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/run') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { model_id: string };
        runCalls.push(body.model_id);
        return new Response(
          JSON.stringify({
            model_id: body.model_id,
            model_name: body.model_id,
            text: `Răspuns real de la ${body.model_id}: TVA este 20%.`,
            ro_words_per_sec: 18.2,
            tokens_per_sec: 24.5,
            latency_ms: 1450,
            ram_mb: 3200,
            tool_calls: [],
            error: null,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Live Backend')).toBeInTheDocument();
      expect(screen.getByText('kb_moldova_official.txt')).toBeInTheDocument();
    });

    const input = screen.getByLabelText('Shared Romanian prompt');
    fireEvent.change(input, { target: { value: 'Care este cota TVA în Moldova?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison prompt' }));

    await waitFor(() => {
      expect(screen.getByText(/Răspuns real de la qwen25-7b-ro-q4km/i)).toBeInTheDocument();
      expect(screen.getByText(/Răspuns real de la qwen25-7b-ro-dyn-iq3xxs/i)).toBeInTheDocument();
      expect(screen.getByText(/Răspuns real de la qwen25-3b-ro-dyn-iq2m/i)).toBeInTheDocument();
    });

    // Executed sequentially in precision order
    expect(runCalls).toEqual([
      'qwen25-7b-ro-q4km',
      'qwen25-7b-ro-dyn-iq3xxs',
      'qwen25-3b-ro-dyn-iq2m',
    ]);
    expect(screen.getAllByText('Live').length).toBe(3);
    expect(screen.getAllByText('1450 ms').length).toBe(3);
    expect(screen.getAllByText('24.5 t/s').length).toBe(3);

    // Download the quantized .gguf model directly from the card/metrics button
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const downloadBtns = screen.getAllByRole('button', { name: /^Download \.gguf$/i });
    expect(downloadBtns[0]).not.toBeDisabled();
    fireEvent.click(downloadBtns[0]);
    await waitFor(() => {
      expect(screen.getByText(/Downloading qwen25-7b-ro-q4km\.gguf/i)).toBeInTheDocument();
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('adds and removes RAG URL sources and toggles grounding switch', async () => {
    render(<App />);

    const urlInput = screen.getByLabelText('RAG source URL');
    fireEvent.change(urlInput, { target: { value: 'https://www.legis.md/codul-fiscal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add RAG URL' }));

    await waitFor(() => {
      expect(screen.getByText('www.legis.md/codul-fiscal')).toBeInTheDocument();
    });

    const ragSwitch = screen.getByRole('switch', { name: 'Enable RAG grounding' });
    expect(ragSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(ragSwitch);
    expect(ragSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Remove source www.legis.md\/codul-fiscal/i }));
    expect(screen.queryByText('www.legis.md/codul-fiscal')).not.toBeInTheDocument();
  });

  it('triggers per-card Word/Excel exports and global TopBar export menu with toast feedback', async () => {
    const createObjectURLMock = vi.fn(() => 'blob:roquant-mock');
    const revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURLMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURLMock,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /Load Demo Preset/i })[0]);

    // Per-card Word export (standalone model document)
    fireEvent.click(screen.getAllByRole('button', { name: /Save as Word \(\.docx\)/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Saved qwen25-7b-ro-q4km\.docx/i)).toBeInTheDocument();
    });

    // Per-card Excel export (standalone model table)
    fireEvent.click(screen.getAllByRole('button', { name: /Export to Excel \(\.xlsx\)/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Exported qwen25-7b-ro-q4km\.xlsx/i)).toBeInTheDocument();
    });

    // Global TopBar Export dropdown generates ONE standalone Excel file per output (3 files, no comparison report)
    fireEvent.click(screen.getByRole('button', { name: /^Export$/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Generate Excel \(\.xlsx\) per output/i }));
    await waitFor(() => {
      expect(screen.getByText(/Generated 3 Excel \(\.xlsx\) documents/i)).toBeInTheDocument();
    });

    expect(createObjectURLMock).toHaveBeenCalledTimes(5);
    expect(clickSpy).toHaveBeenCalledTimes(5);
  });

  it('updates metrics, quantization time estimates, and card model IDs when selecting a local model file', async () => {
    render(<App />);

    const fileInput = screen.getByLabelText('Upload base model file');
    const localModel = new File(['GGUF'], 'smoke_qwen25_05b_f16.gguf', {
      type: 'application/octet-stream',
    });
    Object.defineProperty(localModel, 'size', { value: 949 * 1024 * 1024 });

    fireEvent.change(fileInput, { target: { files: [localModel] } });

    await waitFor(() => {
      expect(screen.getByText('smoke_qwen25_05b_f16.gguf')).toBeInTheDocument();
      expect(screen.getByText(/Selected smoke_qwen25_05b_f16\.gguf/i)).toBeInTheDocument();
    });

    const metricsRegion = screen.getByRole('region', { name: 'Quantization metrics comparison' });
    expect(within(metricsRegion).getAllByText(/Est\. ~20s/i).length).toBe(2);
    expect(within(metricsRegion).getByText(/Est\. ~15s/i)).toBeInTheDocument();
    expect(within(metricsRegion).getByText('Q4_K_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).getByText('IQ3_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).getByText('IQ2_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).queryByText(/7B|3B/)).not.toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: 'Configuration sidebar' });
    expect(within(sidebar).getByText('Q4_K_M · 0.5B')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ3_M · 0.5B')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ2_M · 0.5B')).toBeInTheDocument();

    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    expect(within(outputRegion).getByText('Q4_K_M · 0.5B')).toBeInTheDocument();
    expect(within(outputRegion).getByText('IQ3_M · 0.5B')).toBeInTheDocument();
    expect(within(outputRegion).getByText('IQ2_M · 0.5B')).toBeInTheDocument();
    expect(within(outputRegion).getByText(/artifacts\/live-smoke_qwen25_05b_f16-q4_k_m\.gguf/i)).toBeInTheDocument();
  });

  it('parses Markdown tables cleanly for Excel export', () => {
    const sample = `### Header\n\n| Taxa | Cota |\n| --- | --- |\n| TVA | 20% |\n| CAS | 24% |`;
    expect(extractMarkdownTable(sample)).toEqual([
      ['Taxa', 'Cota'],
      ['TVA', '20%'],
      ['CAS', '24%'],
    ]);
  });
});
