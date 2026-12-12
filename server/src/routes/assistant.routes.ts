import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { advisorRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/AppError.js';
import { diagnosePhoto } from '../services/diagnosis.js';
import { readFertilizerLabel } from '../services/fertilizerOcr.js';
import { appendEvalLog } from '../services/evalLog.js';

const router = Router();

/** Hard cap for an assistant photo: ~2 MB of decoded image data. */
export const MAX_DIAGNOSIS_PHOTO_BYTES = 2 * 1024 * 1024;

const diagnoseSchema = z.object({
  // Base64 data URL; length-capped so the decoded-size check stays cheap.
  imageDataUrl: z.string().min(1).max(3_200_000),
  cropKey: z.string().trim().max(60).optional(),
  language: z.enum(['bn', 'en']).default('bn'),
});

const ocrFertilizerSchema = z.object({
  imageDataUrl: z.string().min(1).max(3_200_000),
  language: z.enum(['bn', 'en']).default('bn'),
});

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

/** Validate a jpeg/png/webp data URL and enforce the decoded-size cap. */
function parseAssistantImage(imageDataUrl: string): { mimeType: string; imageBase64: string } {
  const match = IMAGE_DATA_URL.exec(imageDataUrl.trim());
  if (!match) {
    throw new AppError(
      'Photo must be a JPEG, PNG or WebP image sent as a data URL',
      400,
      'INVALID_IMAGE',
    );
  }
  const imageBase64 = match[2];
  const bytes = Buffer.from(imageBase64, 'base64').length;
  if (bytes === 0) {
    throw new AppError('Photo appears to be empty', 400, 'INVALID_IMAGE');
  }
  if (bytes > MAX_DIAGNOSIS_PHOTO_BYTES) {
    throw new AppError('Photo is too large. Maximum size is 2 MB.', 400, 'IMAGE_TOO_LARGE');
  }
  return { mimeType: `image/${match[1]}`, imageBase64 };
}

// POST /api/assistant/diagnose
// Photo-based crop disease/pest identification. The photo is judged by
// Gemini vision against the crop's verified pest/disease list and is never
// stored. Any LLM failure is an honest 502 — no fabricated diagnosis.
router.post(
  '/diagnose',
  authenticate,
  advisorRateLimiter,
  validate({ body: diagnoseSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof diagnoseSchema>;
      const { mimeType, imageBase64 } = parseAssistantImage(body.imageDataUrl);

      const { diagnosis, failureReason } = await diagnosePhoto({
        imageBase64,
        mimeType,
        cropKey: body.cropKey,
      });
      if (!diagnosis) {
        throw new AppError(
          'ছবি বিশ্লেষণ এখন করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা স্থানীয় কৃষি অফিসারকে গাছটি দেখান।',
          502,
          'DIAGNOSIS_UNAVAILABLE',
        );
      }

      await AuditLog.create({
        actor: req.user!.id,
        action: 'photo_diagnosis',
        entity: 'assistant',
        meta: {
          language: body.language,
          cropKey: diagnosis.cropKey,
          constrainedToVerifiedList: diagnosis.constrainedToVerifiedList,
          unclear: diagnosis.unclear,
          causeCount: diagnosis.possibleCauses.length,
          failureReason,
        },
      });

      res.status(200).json({ success: true, data: diagnosis });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/assistant/ocr-fertilizer
// Fertilizer-sack label OCR (Round-3 track D). Gemini vision reads the
// label; the match is constrained in code to the verified fertilizers (16 products in fertilizerRules.ts)
// and a non-matching/unreadable label returns unclear:true with only the
// as-printed text. The photo is never stored. Any LLM failure is an
// honest 502 — no fabricated reading, no doses.
router.post(
  '/ocr-fertilizer',
  authenticate,
  advisorRateLimiter,
  validate({ body: ocrFertilizerSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof ocrFertilizerSchema>;
      const { mimeType, imageBase64 } = parseAssistantImage(body.imageDataUrl);

      const { result, failureReason } = await readFertilizerLabel({ imageBase64, mimeType });
      if (!result) {
        throw new AppError(
          'লেবেল এখন পড়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা বস্তার গায়ের লেখা নিজে দেখে নিন।',
          502,
          'OCR_UNAVAILABLE',
        );
      }

      await AuditLog.create({
        actor: req.user!.id,
        action: 'fertilizer_ocr',
        entity: 'assistant',
        meta: {
          language: body.language,
          matchedProductId: result.product?.id ?? null,
          unclear: result.unclear,
          constrainedToVerifiedList: result.constrainedToVerifiedList,
          failureReason,
        },
      });
      // Opt-in JSONL eval log: outcome only, never the photo or label text.
      await appendEvalLog({
        event: 'fertilizer_ocr',
        matchedProductId: result.product?.id ?? null,
        unclear: result.unclear,
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

export const assistantRoutes = router;
