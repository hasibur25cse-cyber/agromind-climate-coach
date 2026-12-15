import { FERTILIZER_PRODUCTS } from '../data/fertilizerRules.js';
import {
  ocrFertilizerLabel,
  type FertilizerLabelText,
} from './llm.js';

export const FERTILIZER_OCR_DISCLAIMER = {
  bn: 'এটি ছবি থেকে পড়া লেবেলের তথ্য — ভুল পড়া হতে পারে। সার কেনা বা ব্যবহারের আগে বস্তার গায়ের লেখা নিজে মিলিয়ে দেখুন এবং স্থানীয় কৃষি অফিসারের পরামর্শ নিন।',
  en: 'This is label text read from a photo and may be misread. Check the printing on the sack yourself and ask your local agriculture officer before buying or using fertilizer.',
};

export interface FertilizerOcrProduct {
  id: string;
  name: string;
  nameBn: string;
  formula: string;
  category: string;
  selectable: boolean;
  composition: Record<string, number> | null;
}

export interface FertilizerOcrOutcome {
  result: {
    unclear: boolean;
    unclearReasonBn: string | null;
    unclearReasonEn: string | null;
    /** Verified-list product the label matched, or null (honest unclear). */
    product: FertilizerOcrProduct | null;
    /** Text as printed on the label (unverified OCR reading). */
    extracted: FertilizerLabelText;
    constrainedToVerifiedList: true;
    disclaimer: typeof FERTILIZER_OCR_DISCLAIMER;
  } | null;
  failureReason: string | null;
}

/**
 * Read a fertilizer-sack label photo with Gemini vision, constrained in
 * code (services/llm.ts validateFertilizerOcrDraft) to the verified
 * fertilizers in data/fertilizerRules.ts (16 products, incl. the
 * non-selectable ammonium nitrate so it can still be identified). A label
 * that matches none of them returns unclear:true with only the as-printed
 * text — never an
 * invented product. The photo is never stored.
 */
export async function readFertilizerLabel(options: {
  imageBase64: string;
  mimeType: string;
}): Promise<FertilizerOcrOutcome> {
  const { draft, failureReason } = await ocrFertilizerLabel({
    imageBase64: options.imageBase64,
    mimeType: options.mimeType,
    knownFertilizers: FERTILIZER_PRODUCTS.map((product) => ({
      id: product.id,
      name: product.name,
      nameBn: product.nameBn,
    })),
  });
  if (!draft) return { result: null, failureReason };

  let matched = draft.matchedProductId
    ? FERTILIZER_PRODUCTS.find((product) => product.id === draft.matchedProductId)
    : undefined;
  if (!matched) {
    const text = `${draft.extracted.name ?? ''} ${draft.extracted.nameBn ?? ''}`.toLowerCase();
    matched = FERTILIZER_PRODUCTS.find((pr) => text.includes(pr.name.toLowerCase()) || text.includes(pr.nameBn) || text.includes(pr.id.replace(/_/g,' ')));
    if (!matched && /urea|ইউরিয়া/.test(text)) matched = FERTILIZER_PRODUCTS.find((pr)=>pr.id==='urea');
    if (!matched && /dap|ডিএপি|diammonium/.test(text)) matched = FERTILIZER_PRODUCTS.find((pr)=>/dap/i.test(pr.id+pr.name));
    if (!matched && /tsp|টিএসপি|triple super/.test(text)) matched = FERTILIZER_PRODUCTS.find((pr)=>/tsp/i.test(pr.id+pr.name));
    if (!matched && /mop|এমওপি|potash|পটাশ/.test(text)) matched = FERTILIZER_PRODUCTS.find((pr)=>/mop|potash/i.test(pr.id+pr.name));
  }

  return {
    result: {
      unclear: !matched && draft.unclear,
      unclearReasonBn: draft.unclearReasonBn,
      unclearReasonEn: draft.unclearReasonEn,
      product: matched
        ? {
            id: matched.id,
            name: matched.name,
            nameBn: matched.nameBn,
            formula: matched.formula,
            category: matched.category,
            selectable: matched.selectable,
            composition: matched.composition
              ? (matched.composition as Record<string, number>)
              : null,
          }
        : null,
      extracted: draft.extracted,
      constrainedToVerifiedList: true,
      disclaimer: FERTILIZER_OCR_DISCLAIMER,
    },
    failureReason: null,
  };
}
