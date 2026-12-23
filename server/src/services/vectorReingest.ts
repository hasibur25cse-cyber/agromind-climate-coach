import { logger } from '../config/logger.js';
import { getStorageModes } from './storageModes.js';
import {
  ingestVerifiedChunks,
  initVectorStore,
  type IngestionResult,
} from './vectorStore.js';

/**
 * Admin-triggered re-ingest of verified knowledge chunks into pgvector.
 *
 * Why this exists: when Google retires an embedding model (as it did
 * text-embedding-004 on 2026-12-23), the stored vectors come from a
 * different vector space than new query embeddings, so semantic search
 * silently degrades to keyword retrieval until every chunk is
 * re-embedded with the new model. The credentials needed (DATABASE_URL,
 * Mongo URI, Gemini key) already live on the server, so the server
 * re-ingests itself — no credential ever leaves the host.
 *
 * Single-flight: one run at a time per process. Ingestion upserts each
 * chunk, so an interrupted run is safe to repeat.
 */

export type ReingestState = 'idle' | 'running' | 'done' | 'partial' | 'failed';
/** Minimum gap after a finished run before another may start (quota guard). */
export const REINGEST_COOLDOWN_MS = 10 * 60 * 1000;

export interface ReingestStatus {
  state: ReingestState;
  /** Vector store + embedding key both configured on this server. */
  configured: boolean;
  total: number;
  embedded: number;
  skipped: number;
  duplicatesSkipped: number;
  startedAt: string | null;
  finishedAt: string | null;
  /** Short failure reason when state is 'failed'; never a secret. */
  error: string | null;
}

export interface ReingestDeps {
  init?: () => Promise<void>;
  ingest?: (onProgress: (progress: {
    total: number;
    embedded: number;
    skipped: number;
  }) => void) => Promise<IngestionResult>;
  configured?: () => boolean;
}

const status: ReingestStatus = {
  state: 'idle',
  configured: false,
  total: 0,
  embedded: 0,
  skipped: 0,
  duplicatesSkipped: 0,
  startedAt: null,
  finishedAt: null,
  error: null,
};

let running: Promise<void> | null = null;

export function getReingestStatus(deps: ReingestDeps = {}): ReingestStatus {
  const configured = deps.configured
    ? deps.configured()
    : getStorageModes().vector.configured;
  return { ...status, configured };
}

/**
 * Start a re-ingest in the background. Returns 'started', or 'running'
 * when a run is already in flight (single-flight), or 'unconfigured'
 * when DATABASE_URL / embedding key are missing.
 */
export function startReingest(
  deps: ReingestDeps = {},
): 'started' | 'running' | 'unconfigured' | 'cooldown' {
  const configured = deps.configured
    ? deps.configured()
    : getStorageModes().vector.configured;
  if (!configured) return 'unconfigured';
  if (running) return 'running';
  if (status.finishedAt && Date.now() - Date.parse(status.finishedAt) < REINGEST_COOLDOWN_MS) return 'cooldown';

  const init = deps.init ?? (() => initVectorStore());
  const ingest =
    deps.ingest ??
    ((onProgress) => ingestVerifiedChunks({ onProgress }));

  status.state = 'running';
  status.total = 0;
  status.embedded = 0;
  status.skipped = 0;
  status.duplicatesSkipped = 0;
  status.startedAt = new Date().toISOString();
  status.finishedAt = null;
  status.error = null;

  running = (async () => {
    try {
      await init();
      const result = await ingest((progress) => {
        status.total = progress.total;
        status.embedded = progress.embedded;
        status.skipped = progress.skipped;
      });
      status.total = result.total;
      status.embedded = result.embedded;
      status.skipped = result.skipped;
      status.duplicatesSkipped = result.duplicatesSkipped;
      status.state = result.skipped > 0 ? 'partial' : 'done';
      logger.info(
        { ...result },
        'Vector store re-ingest finished',
      );
    } catch (error) {
      status.state = 'failed';
      status.error = 'reingest_failed';
      logger.error({ err: error }, 'Vector store re-ingest failed');
    } finally {
      status.finishedAt = new Date().toISOString();
      running = null;
    }
  })();

  return 'started';
}

/** Test helper: wait for any in-flight run to settle. */
export async function waitForReingest(): Promise<void> {
  if (running) await running;
}

/** Test helper: reset module state between cases. */
export function resetReingestState(): void {
  running = null;
  status.state = 'idle';
  status.total = 0;
  status.embedded = 0;
  status.skipped = 0;
  status.duplicatesSkipped = 0;
  status.startedAt = null;
  status.finishedAt = null;
  status.error = null;
}
