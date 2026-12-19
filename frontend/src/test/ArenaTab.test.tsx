import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArenaTab } from '../components/ArenaTab';
import { __resetClientStateForTests, setForcedFixtures } from '../api/client';

describe('ArenaTab', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
  });

  it('renders side-by-side results, delta badge, and direct tool download links', async () => {
    setForcedFixtures(true);
    render(<ArenaTab />);

    await waitFor(() => {
      expect(screen.getByLabelText('Model A (Baseline)')).toHaveValue('qwen25-3b-en-iq3xxs');
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Run Comparison/i }));

    await waitFor(() => {
      expect(screen.getByTestId('speed-delta-badge')).toBeInTheDocument();
    });

    // Download links in Model B (sovereign) should point directly to /api/files/...
    const modelB = within(screen.getByTestId('arena-column-sovereign'));
    const docxLink = modelB.getByRole('link', { name: /Download DOCX/i });
    expect(docxLink).toHaveAttribute('href', '/api/files/cerere_sfs_art83_cod_fiscal.docx');

    const xlsxLink = modelB.getByRole('link', { name: /Download XLSX/i });
    expect(xlsxLink).toHaveAttribute('href', '/api/files/termene_si_amenzi_mdl_art83.xlsx');

    // Collapsible JSON arguments toggle
    const argsButtons = modelB.getAllByRole('button', { name: /Args/i });
    await user.click(argsButtons[0]);
    expect(modelB.getByText(/temei_legal/i)).toBeInTheDocument();
  });

  it('switches scenario presets and renders error states cleanly', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/sources') {
        return {
          ok: true,
          json: async () => ({
            sources: [
              {
                id: 'builtin-kb-moldova',
                name: 'kb_moldova_official.txt',
                source_type: 'builtin',
                chars: 3250,
                chunks: 22,
                created_at: '2026-12-19T00:00:00+00:00',
                builtin: true,
              },
            ],
          }),
        } as Response;
      }
      if (url === '/api/models') {
        return {
          ok: true,
          json: async () => ({
            models: [
              {
                id: 'en-base',
                name: 'Baseline EN',
                file_path: 'a.gguf',
                size_mb: 1400,
                calibration: 'en_baseline',
                quant_type: 'IQ3_XXS',
                exists_on_disk: true,
              },
              {
                id: 'ro-dyn',
                name: 'RO-Quant Dyn',
                file_path: 'b.gguf',
                size_mb: 1480,
                calibration: 'ro_full',
                quant_type: 'IQ3_XXS-RO-Dyn',
                exists_on_disk: true,
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          model_a: {
            model_id: 'en-base',
            model_name: 'Baseline EN',
            text: '',
            ro_words_per_sec: 0,
            tokens_per_sec: 0,
            latency_ms: 0,
            ram_mb: 0,
            tool_calls: [],
            error: 'Model failed to load GGUF tensor metadata',
          },
          model_b: {
            model_id: 'ro-dyn',
            model_name: 'RO-Quant Dyn',
            text: 'Concediul anual are durata de 28 zile calendaristice.',
            ro_words_per_sec: 12.1,
            tokens_per_sec: 21.0,
            latency_ms: 2100,
            ram_mb: 2150,
            tool_calls: [],
            error: null,
          },
        }),
      } as Response;
    });

    render(<ArenaTab />);
    const user = userEvent.setup();

    await waitFor(() => {
      expect(screen.getByLabelText('Model A (Baseline)')).toHaveValue('en-base');
    });

    await user.click(screen.getByRole('button', { name: /Diacritic-less Citizen Query/i }));
    expect(screen.getByLabelText('Romanian scenario prompt')).toHaveValue(
      'explica pe intelesul tuturor care sunt conditiile de concediu anual conform codului muncii al RM',
    );

    await user.click(screen.getByRole('button', { name: /Run Comparison/i }));

    await waitFor(() => {
      expect(screen.getByText('Model failed to load GGUF tensor metadata')).toBeInTheDocument();
    });
    expect(screen.getByText(/Concediul anual are durata de 28 zile/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/arena/run', expect.any(Object));
  });

  it('imports pasted text source and removes it cleanly in fixture mode', async () => {
    setForcedFixtures(true);
    render(<ArenaTab />);
    const user = userEvent.setup();

    await waitFor(() => {
      expect(screen.getByText('kb_moldova_official.txt')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Paste Text/i }));
    await user.type(
      screen.getByPlaceholderText(/Numele sursei/i),
      'Contract_Demo.txt',
    );
    await user.type(
      screen.getByPlaceholderText(/Lipiți textul oficial/i),
      'Acest contract prevede plata în 15 zile lucrătoare.',
    );
    await user.click(screen.getByRole('button', { name: /Add Source/i }));

    await waitFor(() => {
      expect(screen.getByText('Contract_Demo.txt')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Remove source Contract_Demo.txt/i }));
    await waitFor(() => {
      expect(screen.queryByText('Contract_Demo.txt')).not.toBeInTheDocument();
    });
  });
});
