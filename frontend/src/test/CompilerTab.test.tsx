import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompilerTab } from '../components/CompilerTab';
import { __resetClientStateForTests, setForcedFixtures } from '../api/client';

describe('CompilerTab', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
    setForcedFixtures(true);
  });

  it('inspects sovereign and gated HF repos and renders compatibility card', async () => {
    render(<CompilerTab />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /Inspect Repo/i }));
    await waitFor(() => {
      expect(screen.getByTestId('preflight-card')).toBeInTheDocument();
    });
    expect(screen.getByTestId('sovereignty-badge')).toHaveTextContent('Apache-2.0 — Sovereign');
    expect(screen.getByText(/Fits 15 GB Laptop/i)).toBeInTheDocument();

    // Switch to gated Llama chip
    await user.click(screen.getByRole('button', { name: 'meta-llama/Llama-3.2-3B-Instruct' }));
    await waitFor(() => {
      expect(screen.getByTestId('sovereignty-badge')).toHaveTextContent('Gated');
    });
    expect(screen.getByText(/Repository is gated on Hugging Face/i)).toBeInTheDocument();

    // Reveal optional HF_TOKEN input
    await user.click(screen.getByRole('button', { name: /Optional HF_TOKEN/i }));
    expect(screen.getByLabelText(/HF_TOKEN/i)).toBeInTheDocument();
  });

  it('starts a compile job and displays progress, CLI recipe, and completed Modelfile', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/compile') {
        return {
          ok: true,
          json: async () => ({ job_id: 'job-test-123' }),
        } as Response;
      }
      if (url === '/api/compile/job-test-123') {
        return {
          ok: true,
          json: async () => ({
            job_id: 'job-test-123',
            status: 'completed',
            stage: 'Completed — GGUF artifact verified',
            progress_pct: 100,
            logs: ['[00:00.1] Loaded repo', '[00:05.0] Compiled GGUF'],
            recipe_flags: ['--tensor-type "blk.0.ffn_down.weight=q6_k"', 'IQ3_XXS'],
            output_gguf: 'artifacts/qwen25-3b-ro.gguf',
            output_size_mb: 1480.5,
            modelfile: 'FROM ./artifacts/qwen25-3b-ro.gguf\nPARAMETER temperature 0.2',
            error: null,
          }),
        } as Response;
      }
      return { ok: false, status: 404, statusText: 'Not Found' } as Response;
    });

    setForcedFixtures(false);
    render(<CompilerTab />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /Compile Sovereign GGUF/i }));

    await waitFor(() => {
      expect(screen.getByTestId('compile-status-badge')).toHaveTextContent('completed');
    });
    expect(screen.getByText(/blk\.0\.ffn_down\.weight=q6_k/)).toBeInTheDocument();
    expect(screen.getByText(/Generated Ollama Modelfile/i)).toBeInTheDocument();
    expect(screen.getByText(/PARAMETER temperature 0\.2/)).toBeInTheDocument();
  });
});
