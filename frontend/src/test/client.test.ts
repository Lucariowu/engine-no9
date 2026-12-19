import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetClientStateForTests,
  getBackendMode,
  getBenchmarks,
  getCompileJob,
  getFileDownloadUrl,
  getHealth,
  getModels,
  getSensitivity,
  runArena,
  runPreflight,
  runTokenizerLab,
  setForcedFixtures,
  startCompile,
} from '../api/client';

describe('RO-Quant API client (CONTRACTS.md conformance)', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    __resetClientStateForTests();
  });

  it('uses live backend data when reachable', async () => {
    const mockHealth = {
      status: 'ok',
      hardware: {
        cpu_name: 'Live CPU',
        ram_total_gb: 32,
        ram_used_gb: 10.5,
        cpu_percent: 22.1,
        gpu_device: 'RTX 4060',
        offline_mode: false,
      },
      llama_cpp_ready: true,
      models_count: 3,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockHealth,
    } as Response);

    const res = await getHealth();
    expect(fetchSpy).toHaveBeenCalledWith('/api/health', expect.any(Object));
    expect(res).toEqual(mockHealth);
    expect(getBackendMode()).toBe('live');
  });

  it('falls back to realistic fixtures automatically when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));

    const health = await getHealth();
    expect(health.status).toBe('ok');
    expect(health.hardware.offline_mode).toBe(true);
    expect(getBackendMode()).toBe('fixtures');

    const models = await getModels();
    expect(models.models.length).toBeGreaterThanOrEqual(3);

    const bench = await getBenchmarks();
    expect(bench.models.length).toBeGreaterThan(0);
    expect(bench.cross_task_matrix.length).toBeGreaterThan(0);

    const sens = await getSensitivity();
    expect(sens.layers.length).toBeGreaterThan(0);
    expect(sens.layers.some((l) => l.protected)).toBe(true);
  });

  it('respects explicit forced fixture mode without hitting fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    setForcedFixtures(true);

    expect(getBackendMode()).toBe('fixtures');

    const preflight = await runPreflight({
      repo_id: 'Qwen/Qwen2.5-3B-Instruct',
      hf_token: null,
    });
    expect(preflight.sovereignty_tier).toBe('sovereign');
    expect(preflight.est_quant_gb).toHaveProperty('IQ3_XXS');

    const tok = await runTokenizerLab({
      text_ro: 'Codul Fiscal al Republicii Moldova',
      text_en: 'Tax Code of the Republic of Moldova',
    });
    expect(tok.results.length).toBeGreaterThan(0);

    const arena = await runArena({
      prompt: 'Pe baza articolului 83 din Codul Fiscal RM, generează un fișier Word (.docx)',
      model_a_id: 'qwen25-3b-en-iq3xxs',
      model_b_id: 'qwen25-3b-ro-dyn-iq3xxs',
      enable_tools: true,
      enable_speculative: true,
    });
    expect(arena.model_a.model_id).toBe('qwen25-3b-en-iq3xxs');
    expect(arena.model_b.tool_calls.some((t) => t.download_url?.startsWith('/api/files/'))).toBe(true);

    const job = await startCompile({
      repo_id: 'Qwen/Qwen2.5-3B-Instruct',
      preset_corpus: 'ro_legal',
      custom_text: null,
      target_quant: 'IQ3_XXS',
      dynamic_mixed_precision: true,
      enable_ngram_cache: true,
    });
    expect(job.job_id).toBeTruthy();

    const firstPoll = await getCompileJob(job.job_id);
    expect(firstPoll.status).toBe('queued');
    expect(firstPoll.recipe_flags.length).toBeGreaterThan(0);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('builds safe file download URLs matching GET /api/files/{filename}', () => {
    expect(getFileDownloadUrl('cerere sfs.docx')).toBe('/api/files/cerere%20sfs.docx');
  });
});
