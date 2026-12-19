import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LabTab } from '../components/LabTab';
import { __resetClientStateForTests, setForcedFixtures } from '../api/client';

describe('LabTab', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
    setForcedFixtures(true);
  });

  it('renders layer sensitivity chart, protected layer callout, and metric toggle', async () => {
    render(<LabTab />);

    await waitFor(() => {
      expect(screen.getByText(/Qwen\/Qwen2\.5-3B-Instruct/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Why Standard English Quantization Damages Romanian/i)).toBeInTheDocument();
    expect(screen.getByText(/Protection Map/i)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /ΔKL Divergence/i }));
    expect(screen.getByRole('button', { name: /ΔKL Divergence/i })).toHaveClass('text-sky-300');
  });

  it('submits custom Romanian sentence to tokenizer lab and renders comparison table', async () => {
    setForcedFixtures(false);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/sensitivity') {
        return {
          ok: true,
          json: async () => ({
            model_name: 'TestModel-3B',
            layers: [
              {
                layer_idx: 0,
                tensor_name: 'blk.0.ffn_down.weight',
                en_kurtosis: 4.1,
                ro_kurtosis: 9.2,
                delta_kl_en: 0.0011,
                delta_kl_ro: 0.0045,
                protected: true,
                assigned_type: 'q6_k',
              },
            ],
          }),
        } as Response;
      }
      if (url === '/api/tokenizer-lab') {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                name: 'Qwen2.5',
                ro_tokens: 18,
                en_tokens: 11,
                ro_words: 10,
                ro_fertility: 1.8,
                inflation_pct: 63.6,
              },
              {
                name: 'RoLlama3',
                ro_tokens: 13,
                en_tokens: 11,
                ro_words: 10,
                ro_fertility: 1.3,
                inflation_pct: 18.2,
              },
            ],
          }),
        } as Response;
      }
      return { ok: false, status: 404, statusText: 'Not Found' } as Response;
    });

    render(<LabTab />);
    const user = userEvent.setup();

    const roInput = screen.getByLabelText(/Romanian Sentence/i);
    await user.clear(roInput);
    await user.type(roInput, 'Legislația fiscală a Republicii Moldova este aplicabilă imediat.');
    await user.click(screen.getByRole('button', { name: /Measure Token Tax/i }));

    await waitFor(() => {
      expect(screen.getByText('Qwen2.5')).toBeInTheDocument();
    });
    expect(screen.getByText('RoLlama3')).toBeInTheDocument();
    expect(screen.getByText('+63.6%')).toBeInTheDocument();
    expect(screen.getByText('+18.2%')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith('/api/tokenizer-lab', expect.any(Object));
  });
});
