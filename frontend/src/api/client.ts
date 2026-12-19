import type {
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

// Track simulated compile jobs when running in fixture mode
const fixtureJobs = new Map<string, { req: CompileRequest; polls: number }>();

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

// 10. GET /api/files/{filename}
export function getFileDownloadUrl(filename: string): string {
  return `/api/files/${encodeURIComponent(filename)}`;
}

// Internal helper for tests
export function __resetClientStateForTests(): void {
  activeMode = 'live';
  forceFixtures = false;
  fixtureJobs.clear();
  listeners.clear();
}
