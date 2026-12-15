import { getCropCatalogEntry, inferCropKeyFromText } from '../data/crops.js';
import { getCropPestProfile } from '../data/pestRisks.js';
import { diagnoseCropPhoto, type DiagnosisDraft } from './llm.js';

export const DIAGNOSIS_DISCLAIMER = {
  bn: 'এটি ছবি দেখে করা আনুমানিক ধারণা — নিশ্চিত রোগ নির্ণয় নয়। ব্যবস্থা নেওয়ার আগে স্থানীয় কৃষি অফিসারকে গাছটি দেখান।',
  en: 'This is an estimate from a photo, not a certain diagnosis. Show the plant to your local agriculture officer before taking action.',
};

export interface PhotoDiagnosis extends DiagnosisDraft {
  /** Resolved catalog crop key, or null when the farmer did not specify. */
  cropKey: string | null;
  /** True when causes were constrained to the verified pest/disease list. */
  constrainedToVerifiedList: boolean;
  disclaimer: typeof DIAGNOSIS_DISCLAIMER;
}

export interface PhotoDiagnosisOutcome {
  diagnosis: PhotoDiagnosis | null;
  failureReason: string | null;
}

/**
 * Resolve the farmer-supplied crop (catalog key or Bangla/English name) to
 * the verified pest/disease list for that crop, then ask Gemini vision to
 * judge the photo against that list only. Without a known crop the model
 * may name well-known problems, still clearly labelled an estimate.
 */
export async function diagnosePhoto(options: {
  imageBase64: string;
  mimeType: string;
  cropKey?: string;
}): Promise<PhotoDiagnosisOutcome> {
  let resolvedKey: string | null = null;
  if (options.cropKey) {
    const lowered = options.cropKey.trim().toLowerCase();
    resolvedKey = getCropCatalogEntry(lowered)
      ? lowered
      : (inferCropKeyFromText(options.cropKey) ?? null);
  }

  const profile = resolvedKey ? getCropPestProfile(resolvedKey) : undefined;
  const knownPests = profile
    ? profile.pests.map((pest) => ({ name: pest.name, nameBn: pest.nameBn }))
    : [];

  const { draft, failureReason } = await diagnoseCropPhoto({
    imageBase64: options.imageBase64,
    mimeType: options.mimeType,
    cropKey: resolvedKey ?? undefined,
    knownPests,
  });
  if (!draft) return { diagnosis: null, failureReason };

  return {
    diagnosis: {
      ...draft,
      cropKey: resolvedKey,
      constrainedToVerifiedList: knownPests.length > 0 && draft.possibleCauses.every(c=>knownPests.some(k=>k.name.toLowerCase()===c.nameEn.toLowerCase()||k.nameBn===c.nameBn)),
      disclaimer: DIAGNOSIS_DISCLAIMER,
    },
    failureReason: null,
  };
}
