import { connectDB, disconnectDB } from '../config/db.js';
import { logger } from '../config/logger.js';
import { getStorageModes } from '../services/storageModes.js';
import {
  closeVectorPool,
  ingestVerifiedChunks,
  initVectorStore,
} from '../services/vectorStore.js';

/**
 * Track 5 pgvector setup script.
 *
 *   npm run storage:init-vectors   --workspace=server
 *     Create the `vector` extension, embeddings table and HNSW index.
 *
 *   npm run storage:ingest-vectors --workspace=server
 *     Init (idempotent) + embed every verified knowledge chunk from
 *     MongoDB and upsert it into pgvector. Re-run after seeding new
 *     knowledge; existing rows are updated in place.
 *
 * Requires DATABASE_URL (e.g. Neon) and a Gemini embedding key
 * (GEMINI_API_KEY, or LLM_API_KEY with LLM_PROVIDER=gemini).
 * Without them it exits with an explanation and changes nothing.
 */
async function main(): Promise<void> {
  const ingest = process.argv.includes('--ingest');
  const modes = getStorageModes();

  if (!modes.vector.databaseConfigured) {
    logger.error(
      'DATABASE_URL is not set. Create a Postgres database with pgvector ' +
        '(e.g. a free Neon project), set DATABASE_URL on the server, then re-run. ' +
        'See docs/storage.md.',
    );
    process.exitCode = 1;
    return;
  }
  if (ingest && !modes.vector.embeddingsConfigured) {
    logger.error(
      'No embedding key: set GEMINI_API_KEY (or LLM_API_KEY with LLM_PROVIDER=gemini), then re-run.',
    );
    process.exitCode = 1;
    return;
  }

  try {
    await initVectorStore();
    logger.info('pgvector extension, table and index are ready.');

    if (ingest) {
      await connectDB();
      try {
        const result = await ingestVerifiedChunks();
        logger.info(
          result,
          `Ingestion done: ${result.embedded}/${result.total} verified chunks embedded` +
            (result.skipped > 0 ? `, ${result.skipped} skipped (embedding failed)` : ''),
        );
        if (result.embedded === 0) {
          logger.warn(
            'No chunks were embedded — semantic retrieval will fall back to keyword ' +
              'until ingestion succeeds. Check the embedding key and seeded knowledge.',
          );
        }
      } finally {
        await disconnectDB();
      }
    }
  } finally {
    await closeVectorPool();
  }
}

main().catch((error) => {
  logger.error({ err: error }, 'pgvector setup failed');
  process.exitCode = 1;
});
