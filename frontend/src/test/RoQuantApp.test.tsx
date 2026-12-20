import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { extractMarkdownTable } from '../api';

describe('RoQuant single-page Material You app', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
  });

  it('renders clean TopBar, ConfigSidebar, and Workspace without removed controls', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'RoQuant' })).toBeInTheDocument();
    expect(screen.getByText('Romanian-Aware Quantizer')).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: 'Configuration sidebar' });
    expect(sidebar).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /Quantize & Load/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Side-by-Side Comparison' })).toBeInTheDocument();
    expect(screen.getByText('Idle')).toBeInTheDocument();

    // English baseline section renders all 3 control pills
    expect(within(sidebar).getByText('Romanian-calibrated')).toBeInTheDocument();
    expect(within(sidebar).getByText('English baseline (control)')).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /IQ3_XXS · 7B EN/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /IQ3_XXS · 3B EN/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /IQ2_M · 3B EN/i })).toBeInTheDocument();

    // Removed elements must not appear
    expect(screen.queryByText('Live Backend')).not.toBeInTheDocument();
    expect(screen.queryByText('Demo Mode')).not.toBeInTheDocument();
    expect(screen.queryByText('Live · Local')).not.toBeInTheDocument();
    expect(screen.queryByText('Local · Demo')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Load Demo Preset/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Export$/i })).not.toBeInTheDocument();
  });

  it('collapses and expands the configuration sidebar', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Hide configuration sidebar/i }));
    expect(screen.queryByRole('complementary', { name: 'Configuration sidebar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show configuration sidebar/i }));
    expect(screen.getByRole('complementary', { name: 'Configuration sidebar' })).toBeInTheDocument();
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

    // Remove Q4_K_M, add IQ3_XXS · 3B RO -> 3 selected
    fireEvent.click(q4);
    expect(screen.getByText('2/3 selected')).toBeInTheDocument();
    fireEvent.click(iq3_3b);
    expect(iq3_3b).toHaveAttribute('aria-pressed', 'true');

    // Remove IQ3_XXS · 7B RO -> cannot drop below 2
    fireEvent.click(iq3_7b);
    fireEvent.click(iq3_3b);
    expect(iq3_3b).toHaveAttribute('aria-pressed', 'true');
    expect(iq2).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/cel puțin 2 niveluri/i)).toBeInTheDocument();

    // Re-add IQ3_XXS · 7B RO -> RAW stays first, then sorted quantized levels (4 cards total)
    fireEvent.click(iq3_7b);
    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    const cards = within(outputRegion).getAllByRole('article');
    expect(cards.length).toBe(4);
    expect(cards[0]).toHaveAttribute('aria-label', 'Raw Initial · 7B output card');
    expect(cards[1]).toHaveAttribute('aria-label', 'IQ3_XXS · 7B RO output card');
    expect(cards[2]).toHaveAttribute('aria-label', 'IQ3_XXS · 3B RO output card');
    expect(cards[3]).toHaveAttribute('aria-label', 'IQ2_M · 3B Ultra output card');
  });

  it('places English baseline directly beside its Romanian pair and runs it via POST /api/run', async () => {
    const runCalls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/models') {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'qwen25-7b-q8_0', file_path: 'work/qwen25-7b-q8_0.gguf', size_mb: 7720.0, exists_on_disk: true },
              { id: 'qwen25-7b-ro-q4km', file_path: 'artifacts/qwen25-7b-ro-q4km.gguf', size_mb: 4466.13, exists_on_disk: true },
              { id: 'qwen25-7b-ro-dyn-iq3xxs', file_path: 'artifacts/qwen25-7b-ro-dyn-iq3xxs.gguf', size_mb: 3072.0, exists_on_disk: true },
              { id: 'qwen25-7b-en-iq3xxs', file_path: 'artifacts/qwen25-7b-en-iq3xxs.gguf', size_mb: 3071.97, exists_on_disk: true },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/sources') {
        return new Response(JSON.stringify({ sources: [] }), { status: 200 });
      }
      if (url === '/api/run') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { model_id: string };
        runCalls.push(body.model_id);
        return new Response(
          JSON.stringify({
            model_id: body.model_id,
            model_name: body.model_id,
            text: `Output from ${body.model_id}`,
            ro_words_per_sec: 19.0,
            tokens_per_sec: 22.0,
            completion_tokens: 37,
            latency_ms: 1200,
            ram_mb: 3100,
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
      expect(screen.getByText('Raw Initial · 7B')).toBeInTheDocument();
    });

    // Swap out IQ2_M · 3B Ultra for English baseline IQ3_XXS · 7B EN
    fireEvent.click(screen.getByRole('button', { name: /IQ2_M · 3B Ultra/i }));
    fireEvent.click(screen.getByRole('button', { name: /IQ3_XXS · 7B EN/i }));

    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    const cards = within(outputRegion).getAllByRole('article');
    expect(cards[0]).toHaveAttribute('aria-label', 'Raw Initial · 7B output card');
    expect(cards[1]).toHaveAttribute('aria-label', 'Q4_K_M · 7B RO output card');
    expect(cards[2]).toHaveAttribute('aria-label', 'IQ3_XXS · 7B RO output card');
    expect(cards[3]).toHaveAttribute('aria-label', 'IQ3_XXS · 7B EN output card');

    const input = screen.getByLabelText('Shared Romanian prompt');
    fireEvent.change(input, { target: { value: 'Explică scurt TVA în Moldova.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison prompt' }));

    await waitFor(() => {
      expect(screen.getAllByText('Live').length).toBe(4);
    });
    expect(runCalls).toEqual([
      'qwen25-7b-q8_0',
      'qwen25-7b-ro-q4km',
      'qwen25-7b-ro-dyn-iq3xxs',
      'qwen25-7b-en-iq3xxs',
    ]);
    // Token count pill displayed next to t/s
    expect(screen.getAllByText('37 tok').length).toBe(4);
  });

  it('pulls a model from Hugging Face and generates an external API key with cURL snippet', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/models') {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'qwen25-7b-q8_0', file_path: 'work/qwen25-7b-q8_0.gguf', size_mb: 7720.0, exists_on_disk: true },
              { id: 'qwen25-7b-ro-q4km', file_path: 'artifacts/qwen25-7b-ro-q4km.gguf', size_mb: 4466.13, exists_on_disk: true },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/sources') {
        return new Response(JSON.stringify({ sources: [] }), { status: 200 });
      }
      if (url === '/api/hf/pull') {
        return new Response(
          JSON.stringify({
            job_id: 'hf1',
            status: 'completed',
            stage: 'Found cached base model: smoke_qwen25_05b_f16.gguf',
            repo_id: 'Qwen/Qwen2.5-0.5B-Instruct',
            filename: 'smoke_qwen25_05b_f16.gguf',
            size_bytes: 949 * 1024 * 1024,
          }),
          { status: 200 },
        );
      }
      if (url === '/api/keys') {
        return new Response(
          JSON.stringify({
            api_key: 'rq_live_testkey123456',
            model_id: 'qwen25-7b-ro-q4km',
            use_sources: false,
            source_ids: [],
            endpoint: '/api/v1/chat/completions',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Raw Initial · 7B')).toBeInTheDocument();
    });

    // Feature 2: External API key panel
    const getKeyBtns = screen.getAllByRole('button', { name: /Get API Key/i });
    fireEvent.click(getKeyBtns[0]);
    await waitFor(() => {
      expect(screen.getByText('External API Access')).toBeInTheDocument();
      expect(screen.getByText('rq_live_testkey123456')).toBeInTheDocument();
      expect(screen.getByText(/\/api\/v1\/chat\/completions/i)).toBeInTheDocument();
    });

    // Feature 1: Pull model from Hugging Face
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pull Model' }));
    await waitFor(() => {
      expect(screen.getByText('smoke_qwen25_05b_f16.gguf')).toBeInTheDocument();
      expect(screen.getAllByText('Raw Initial · 0.5B').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('connects to live backend, runs POST /api/run sequentially, keeps single Download .gguf button, and exports per-card documents', async () => {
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

    const runCalls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/models') {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'qwen25-7b-q8_0', file_path: 'work/qwen25-7b-q8_0.gguf', size_mb: 7720.0, exists_on_disk: true },
              { id: 'qwen25-7b-ro-q4km', file_path: 'artifacts/qwen25-7b-ro-q4km.gguf', size_mb: 4466.13, exists_on_disk: true },
              { id: 'qwen25-7b-ro-dyn-iq3xxs', file_path: 'artifacts/qwen25-7b-ro-dyn-iq3xxs.gguf', size_mb: 3072.0, exists_on_disk: true },
              { id: 'qwen25-3b-ro-dyn-iq2m', file_path: 'artifacts/qwen25-3b-ro-dyn-iq2m.gguf', size_mb: 1314.34, exists_on_disk: true },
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
            text: `| Taxa | Cota |\n| --- | --- |\n| TVA | 20% |`,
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
      expect(screen.getByText('kb_moldova_official.txt')).toBeInTheDocument();
    });

    const input = screen.getByLabelText('Shared Romanian prompt');
    fireEvent.change(input, { target: { value: 'Care este cota TVA în Moldova?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison prompt' }));

    await waitFor(() => {
      expect(screen.getAllByText('Live').length).toBe(4);
    });

    expect(runCalls).toEqual([
      'qwen25-7b-q8_0',
      'qwen25-7b-ro-q4km',
      'qwen25-7b-ro-dyn-iq3xxs',
      'qwen25-3b-ro-dyn-iq2m',
    ]);
    expect(screen.getAllByText('1450 ms').length).toBe(4);
    expect(screen.getAllByText('24.5 t/s').length).toBe(4);

    // Download .gguf lives ONLY on the 3 quantized cards in MetricsStrip (not on RAW or OutputColumn)
    const metricsRegion = screen.getByRole('region', { name: 'Quantization metrics comparison' });
    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    expect(within(metricsRegion).getByText('Initial')).toBeInTheDocument();
    expect(within(metricsRegion).getAllByRole('button', { name: /^Download \.gguf$/i }).length).toBe(3);
    expect(within(outputRegion).queryByRole('button', { name: /Download Model \(\.gguf\)/i })).not.toBeInTheDocument();

    // No fake/estimated fluency score or Est. time badges
    expect(screen.queryByText(/Romanian Fluency Score/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Est\./i)).not.toBeInTheDocument();

    // Real measured speed and RAM from POST /api/run populate all 4 top MetricsStrip cards
    expect(within(metricsRegion).getAllByText(/24\.5/).length).toBe(4);
    expect(within(metricsRegion).getAllByText('3.13 GB').length).toBe(4);

    fireEvent.click(within(metricsRegion).getAllByRole('button', { name: /^Download \.gguf$/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Downloading qwen25-7b-ro-q4km\.gguf/i)).toBeInTheDocument();
    });

    // Per-card standalone Word and Excel exports (card index 0 is RAW, index 1 is Q4_K_M)
    fireEvent.click(within(outputRegion).getAllByRole('button', { name: /Save as Word \(\.docx\)/i })[1]);
    await waitFor(() => {
      expect(screen.getByText(/Saved qwen25-7b-ro-q4km\.docx/i)).toBeInTheDocument();
    });
    fireEvent.click(within(outputRegion).getAllByRole('button', { name: /Export to Excel \(\.xlsx\)/i })[1]);
    await waitFor(() => {
      expect(screen.getByText(/Exported qwen25-7b-ro-q4km\.xlsx/i)).toBeInTheDocument();
    });

    expect(createObjectURLMock).toHaveBeenCalledTimes(2);
    expect(clickSpy).toHaveBeenCalledTimes(3);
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

  it('updates metrics, quantization time estimates, and 0.5B labels when selecting a local model file', async () => {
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
    // RAW shows the real selected file size; quantized cards stay Pending until quantized
    expect(within(metricsRegion).getByText('Raw Initial · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).getByText('949 MB')).toBeInTheDocument();
    expect(within(metricsRegion).getAllByText('Pending').length).toBe(3);
    expect(within(metricsRegion).getAllByText('—').length).toBe(8);
    expect(within(metricsRegion).queryByText(/Romanian Fluency Score/i)).not.toBeInTheDocument();
    expect(within(metricsRegion).queryByText(/Est\./i)).not.toBeInTheDocument();
    expect(within(metricsRegion).getByText('Q4_K_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).getByText('IQ3_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).getByText('IQ2_M · 0.5B')).toBeInTheDocument();
    expect(within(metricsRegion).queryByText(/7B|3B/)).not.toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: 'Configuration sidebar' });
    expect(within(sidebar).getByText('Q4_K_M · 0.5B')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ3_M · 0.5B')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ2_M · 0.5B')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ3_M · 0.5B EN')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ3_XXS · 0.5B EN')).toBeInTheDocument();
    expect(within(sidebar).getByText('IQ2_M · 0.5B EN')).toBeInTheDocument();

    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    expect(within(outputRegion).getByText('Raw Initial · 0.5B')).toBeInTheDocument();
    expect(within(outputRegion).getByText('work/smoke_qwen25_05b_f16.gguf')).toBeInTheDocument();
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
