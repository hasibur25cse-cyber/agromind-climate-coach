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
import { imageBytesMatchClaimedType } from '../services/imageSignature.js';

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

const IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp|heic|heif);base64,([A-Za-z0-9+/=\s]+)$/;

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
  const imageBase64 = match[2].replace(/\s+/g, '');
  const decoded = Buffer.from(imageBase64, 'base64');
  if (decoded.length === 0) {
    throw new AppError('Photo appears to be empty', 400, 'INVALID_IMAGE');
  }
  if (decoded.length > MAX_DIAGNOSIS_PHOTO_BYTES) {
    throw new AppError('Photo is too large. Maximum size is 2 MB.', 400, 'IMAGE_TOO_LARGE');
  }
  if (!imageBytesMatchClaimedType(match[1], decoded)) {
    throw new AppError('Photo content does not match its image type', 400, 'INVALID_IMAGE');
  }
  return { mimeType: `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`, imageBase64 };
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
        // Honest, specific error: not-configured is a server setup issue,
        // anything else is a transient analysis failure worth retrying.
        const notConfigured =
          failureReason === 'not_configured' ||
          failureReason === 'vision_not_supported_by_provider';
        const quota = failureReason === 'http_429';
        throw new AppError(
          notConfigured
            ? body.language === 'en'
              ? 'Photo analysis is not configured on this server yet. Please show the plant to your local agriculture officer.'
              : 'এই সার্ভারে ছবি বিশ্লেষণ এখনো চালু করা হয়নি। অনুগ্রহ করে স্থানীয় কৃষি অফিসারকে গাছটি দেখান।'
            : quota
              ? body.language === 'en'
                ? 'The AI service limit is reached right now. Please try again after a few minutes.'
                : 'এই মুহূর্তে AI সেবার সীমা শেষ হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।'
              : body.language === 'en'
                ? 'The photo could not be analysed just now. Please try again in a moment with a clear, close-up photo of the affected leaf, or show the plant to your local agriculture officer.'
                : 'ছবিটি এখন বিশ্লেষণ করা যায়নি। আক্রান্ত পাতার কাছ থেকে তোলা পরিষ্কার ছবি দিয়ে একটু পরে আবার চেষ্টা করুন, অথবা স্থানীয় কৃষি অফিসারকে গাছটি দেখান।',
          notConfigured ? 503 : 502,
          notConfigured ? 'DIAGNOSIS_NOT_CONFIGURED' : 'DIAGNOSIS_UNAVAILABLE',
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
        const notConfigured =
          failureReason === 'not_configured' ||
          failureReason === 'vision_not_supported_by_provider';
        const quota = failureReason === 'http_429';
        throw new AppError(
          quota
            ? body.language === 'en'
              ? 'The AI service limit is reached right now. Please try again after a few minutes.'
              : 'এই মুহূর্তে AI সেবার সীমা শেষ হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।'
            : notConfigured
            ? body.language === 'en'
              ? 'Label reading is not configured on this server yet. Please read the printing on the sack yourself.'
              : 'এই সার্ভারে লেবেল পড়া এখনো চালু করা হয়নি। অনুগ্রহ করে বস্তার গায়ের লেখা নিজে দেখে নিন।'
            : body.language === 'en'
              ? 'The label could not be read just now. Please try again in a moment with a clear, straight-on photo of the label, or read the printing on the sack yourself.'
              : 'লেবেলটি এখন পড়া যায়নি। লেবেলের সোজাসুজি তোলা পরিষ্কার ছবি দিয়ে একটু পরে আবার চেষ্টা করুন, অথবা বস্তার গায়ের লেখা নিজে দেখে নিন।',
          notConfigured ? 503 : 502,
          notConfigured ? 'OCR_NOT_CONFIGURED' : 'OCR_UNAVAILABLE',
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
