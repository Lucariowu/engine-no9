import type {
  ArenaResult,
  ArenaRunRequest,
  ArenaRunResponse,
  BenchmarksResponse,
  CompileCreateResponse,
  CompileJobResponse,
  CompileRequest,
  HFPreflightRequest,
  HFPreflightResponse,
  HealthResponse,
  LayerSensitivityResponse,
  ModelsResponse,
  SingleRunRequest,
  SourceDeleteResponse,
  SourceItem,
  SourcesResponse,
  TokenizerLabRequest,
  TokenizerLabResponse,
} from '../types/contracts';
import {
  FIXTURE_BENCHMARKS,
  FIXTURE_HEALTH,
  FIXTURE_MODELS,
  FIXTURE_SENSITIVITY,
  buildFixtureCompileJob,
  getFixtureArenaRun,
  getFixturePreflight,
  getFixtureTokenizerLab,
} from './fixtures';

export type BackendMode = 'live' | 'fixtures';

type ModeListener = (mode: BackendMode) => void;

const API_BASE = '';
const FETCH_TIMEOUT_MS = 4000;

let activeMode: BackendMode = 'live';
let forceFixtures = false;
const listeners = new Set<ModeListener>();

// Track simulated compile jobs & fixture sources when running in fixture mode
const fixtureJobs = new Map<string, { req: CompileRequest; polls: number }>();
const BUILTIN_FIXTURE_SOURCE: SourceItem = {
  id: 'builtin-kb-moldova',
  name: 'kb_moldova_official.txt',
  source_type: 'builtin',
  chars: 3250,
  chunks: 22,
  created_at: '2026-12-19T00:00:00+00:00',
  builtin: true,
};
let fixtureSources: SourceItem[] = [BUILTIN_FIXTURE_SOURCE];

function emitMode() {
  listeners.forEach((fn) => fn(activeMode));
}

export function getBackendMode(): BackendMode {
  return activeMode;
}

export function isForcedFixtures(): boolean {
  return forceFixtures;
}

export function setForcedFixtures(enabled: boolean): void {
  forceFixtures = enabled;
  activeMode = enabled ? 'fixtures' : 'live';
  emitMode();
}

export function subscribeBackendMode(listener: ModeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setLiveStatus(isLive: boolean) {
  if (forceFixtures) return;
  const next: BackendMode = isLive ? 'live' : 'fixtures';
  if (next !== activeMode) {
    activeMode = next;
    emitMode();
  }
}

async function fetchJson<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const data = (await res.json()) as T;
    setLiveStatus(true);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// 1. GET /api/health
export async function getHealth(): Promise<HealthResponse> {
  if (forceFixtures) return FIXTURE_HEALTH;
  try {
    return await fetchJson<HealthResponse>('/api/health', {}, 2500);
  } catch {
    setLiveStatus(false);
    return FIXTURE_HEALTH;
  }
}

// 2. GET /api/models
export async function getModels(): Promise<ModelsResponse> {
  if (forceFixtures) return FIXTURE_MODELS;
  try {
    return await fetchJson<ModelsResponse>('/api/models');
  } catch {
    setLiveStatus(false);
    return FIXTURE_MODELS;
  }
}

// 3. POST /api/hf/preflight
export async function runPreflight(req: HFPreflightRequest): Promise<HFPreflightResponse> {
  if (forceFixtures) return getFixturePreflight(req);
  try {
    return await fetchJson<HFPreflightResponse>(
      '/api/hf/preflight',
      { method: 'POST', body: JSON.stringify(req) },
      12000,
    );
  } catch {
    setLiveStatus(false);
    return getFixturePreflight(req);
  }
}

// 4. POST /api/compile
export async function startCompile(req: CompileRequest): Promise<CompileCreateResponse> {
  if (forceFixtures) {
    const jobId = `demo-job-${Date.now().toString(36)}`;
    fixtureJobs.set(jobId, { req, polls: 0 });
    return { job_id: jobId };
  }
  try {
    return await fetchJson<CompileCreateResponse>(
      '/api/compile',
      { method: 'POST', body: JSON.stringify(req) },
      8000,
    );
  } catch {
    setLiveStatus(false);
    const jobId = `demo-job-${Date.now().toString(36)}`;
    fixtureJobs.set(jobId, { req, polls: 0 });
    return { job_id: jobId };
  }
}

// 5. GET /api/compile/{job_id}
export async function getCompileJob(jobId: string): Promise<CompileJobResponse> {
  const local = fixtureJobs.get(jobId);
  if (forceFixtures || local) {
    if (!local) {
      return {
        job_id: jobId,
        status: 'failed',
        stage: 'Unknown job',
        progress_pct: 0,
        logs: ['Demo job not found in local memory.'],
        recipe_flags: [],
        output_gguf: null,
        output_size_mb: null,
        modelfile: null,
        error: 'Job not found',
      };
    }
    const job = buildFixtureCompileJob(jobId, local.req, local.polls);
    local.polls += 1;
    return job;
  }
  try {
    return await fetchJson<CompileJobResponse>(`/api/compile/${encodeURIComponent(jobId)}`);
  } catch {
    setLiveStatus(false);
    throw new Error(`Unable to poll compile job ${jobId}`);
  }
}

// 6. GET /api/benchmarks
export async function getBenchmarks(): Promise<BenchmarksResponse> {
  if (forceFixtures) return FIXTURE_BENCHMARKS;
  try {
    return await fetchJson<BenchmarksResponse>('/api/benchmarks');
  } catch {
    setLiveStatus(false);
    return FIXTURE_BENCHMARKS;
  }
}

// 7. GET /api/sensitivity
export async function getSensitivity(): Promise<LayerSensitivityResponse> {
  if (forceFixtures) return FIXTURE_SENSITIVITY;
  try {
    return await fetchJson<LayerSensitivityResponse>('/api/sensitivity');
  } catch {
    setLiveStatus(false);
    return FIXTURE_SENSITIVITY;
  }
}

// 8. POST /api/tokenizer-lab
export async function runTokenizerLab(req: TokenizerLabRequest): Promise<TokenizerLabResponse> {
  if (forceFixtures) return getFixtureTokenizerLab(req);
  try {
    return await fetchJson<TokenizerLabResponse>(
      '/api/tokenizer-lab',
      { method: 'POST', body: JSON.stringify(req) },
      10000,
    );
  } catch {
    setLiveStatus(false);
    return getFixtureTokenizerLab(req);
  }
}

// 9. POST /api/arena/run
export async function runArena(req: ArenaRunRequest): Promise<ArenaRunResponse> {
  if (forceFixtures) return getFixtureArenaRun(req);
  try {
    return await fetchJson<ArenaRunResponse>(
      '/api/arena/run',
      { method: 'POST', body: JSON.stringify(req) },
      60000,
    );
  } catch {
    setLiveStatus(false);
    return getFixtureArenaRun(req);
  }
}

// 9b. POST /api/run (single-model Sovereign Runner)
export async function runModel(req: SingleRunRequest): Promise<ArenaResult> {
  if (forceFixtures) {
    return getFixtureArenaRun({
      prompt: req.prompt,
      model_a_id: req.model_id,
      model_b_id: req.model_id,
      enable_tools: req.enable_tools,
      enable_speculative: req.enable_speculative,
    }).model_b;
  }
  try {
    return await fetchJson<ArenaResult>(
      '/api/run',
      { method: 'POST', body: JSON.stringify(req) },
      120000,
    );
  } catch {
    setLiveStatus(false);
    return getFixtureArenaRun({
      prompt: req.prompt,
      model_a_id: req.model_id,
      model_b_id: req.model_id,
      enable_tools: req.enable_tools,
      enable_speculative: req.enable_speculative,
    }).model_b;
  }
}

// 10. GET /api/files/{filename}
export function getFileDownloadUrl(filename: string): string {
  return `/api/files/${encodeURIComponent(filename)}`;
}

// 11. Offline Reference Sources (RAG import & management)
export async function getSources(): Promise<SourcesResponse> {
  if (forceFixtures) return { sources: [...fixtureSources] };
  try {
    return await fetchJson<SourcesResponse>('/api/sources');
  } catch {
    setLiveStatus(false);
    return { sources: [...fixtureSources] };
  }
}

export async function uploadSourceFile(file: File): Promise<SourceItem> {
  if (forceFixtures) {
    const item: SourceItem = {
      id: `demo-src-${Date.now().toString(36)}`,
      name: file.name,
      source_type: file.name.split('.').pop()?.toLowerCase() ?? 'txt',
      chars: Math.max(file.size, 120),
      chunks: Math.max(1, Math.round(file.size / 400)),
      created_at: new Date().toISOString(),
      builtin: false,
    };
    fixtureSources = [BUILTIN_FIXTURE_SOURCE, item, ...fixtureSources.filter((s) => !s.builtin)];
    return item;
  }
  const form = new FormData();
  form.append('file', file);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${API_BASE}/api/sources/upload`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { detail?: string };
        if (err.detail) detail = err.detail;
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(detail);
    }
    setLiveStatus(true);
    return (await res.json()) as SourceItem;
  } finally {
    clearTimeout(timer);
  }
}

export async function importSourceText(name: string, text: string): Promise<SourceItem> {
  if (forceFixtures) {
    const item: SourceItem = {
      id: `demo-src-${Date.now().toString(36)}`,
      name: name.trim() || 'text_importat.txt',
      source_type: 'text',
      chars: text.trim().length,
      chunks: Math.max(1, text.trim().split(/\n\s*\n+/).length),
      created_at: new Date().toISOString(),
      builtin: false,
    };
    fixtureSources = [BUILTIN_FIXTURE_SOURCE, item, ...fixtureSources.filter((s) => !s.builtin)];
    return item;
  }
  const res = await fetch(`${API_BASE}/api/sources/text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, text }),
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail);
  }
  setLiveStatus(true);
  return (await res.json()) as SourceItem;
}

export async function deleteSource(id: string): Promise<SourceDeleteResponse> {
  if (forceFixtures) {
    fixtureSources = fixtureSources.filter((s) => s.id !== id || s.builtin);
    return { deleted: true, id };
  }
  const res = await fetch(`${API_BASE}/api/sources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail);
  }
  setLiveStatus(true);
  return (await res.json()) as SourceDeleteResponse;
}

// Internal helper for tests
export function __resetClientStateForTests(): void {
  activeMode = 'live';
  forceFixtures = false;
  fixtureJobs.clear();
  fixtureSources = [BUILTIN_FIXTURE_SOURCE];
  listeners.clear();
}
