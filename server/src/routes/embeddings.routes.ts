import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { embeddingsRateLimiter } from '../middleware/rateLimiter.js';
import {
  EMBEDDING_DIMENSIONS,
  embedText,
  isEmbeddingsConfigured,
  resolveEmbeddingModel,
} from '../services/embeddings.js';

/**
 * Embeddings / model-serving endpoint (Round 3, track C).
 *
 *   POST /api/embeddings        { text } or { texts: [...] } -> vectors
 *   GET  /api/embeddings/status -> honest configured/model/dimensions
 *
 * Authenticated + rate-limited + zod-validated with a hard batch cap.
 * Vectors come from the existing Gemini embeddings service
 * (services/embeddings.ts, gemini-embedding-001 at 768 dims). When no
 * embedding key is configured the endpoint returns an honest 503 —
 * never a fabricated/hash vector. If the upstream fails for any item
 * the whole request fails with 502 rather than returning partial or
 * invented vectors.
 */

export const EMBEDDINGS_MAX_BATCH = 16;
export const EMBEDDINGS_MAX_TEXT_LENGTH = 2_000;

const embeddingsBodySchema = z
  .object({
    text: z.string().trim().min(1).max(EMBEDDINGS_MAX_TEXT_LENGTH).optional(),
    texts: z
      .array(z.string().trim().min(1).max(EMBEDDINGS_MAX_TEXT_LENGTH))
      .min(1)
      .max(EMBEDDINGS_MAX_BATCH)
      .optional(),
    taskType: z.enum(['RETRIEVAL_QUERY', 'RETRIEVAL_DOCUMENT']).default('RETRIEVAL_QUERY'),
  })
  .refine((body) => Boolean(body.text) !== Boolean(body.texts), {
    message: 'Provide exactly one of "text" or "texts"',
  });

type EmbeddingsBody = z.infer<typeof embeddingsBodySchema>;

const router = Router();

router.get(
  '/status',
  authenticate,
  (_req: Request, res: Response): void => {
    res.status(200).json({
      success: true,
      data: {
        configured: isEmbeddingsConfigured(),
        model: resolveEmbeddingModel(),
        dimensions: EMBEDDING_DIMENSIONS,
        maxBatch: EMBEDDINGS_MAX_BATCH,
        maxTextLength: EMBEDDINGS_MAX_TEXT_LENGTH,
      },
    });
  },
);

router.post(
  '/',
  authenticate,
  embeddingsRateLimiter,
  validate({ body: embeddingsBodySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isEmbeddingsConfigured()) {
        throw new AppError(
          'Embeddings are not configured on this server (set GEMINI_API_KEY, or LLM_API_KEY with LLM_PROVIDER=gemini). No vector can be produced.',
          503,
          'EMBEDDINGS_NOT_CONFIGURED',
        );
      }
      const body = req.body as EmbeddingsBody;
      const texts = body.texts ?? [body.text as string];
      const embeddings: Array<{ index: number; values: number[] }> = [];
      for (let index = 0; index < texts.length; index += 1) {
        const values = await embedText(texts[index], body.taskType);
        if (!values) {
          throw new AppError(
            'The embedding model did not return a vector; nothing was fabricated. Please retry later.',
            502,
            'EMBEDDING_UPSTREAM_FAILED',
          );
        }
        embeddings.push({ index, values });
      }
      res.status(200).json({
        success: true,
        data: {
          model: resolveEmbeddingModel(),
          dimensions: EMBEDDING_DIMENSIONS,
          taskType: body.taskType,
          count: embeddings.length,
          embeddings,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const embeddingsRoutes = router;
