/**
 * Self-check (Self-RAG style, Phase C Round 2): after the LLM drafts an
 * answer from retrieved chunks, this module verifies the draft's CONCRETE
 * claims — numbers (doses, timings, percentages, temperatures), fertilizer /
 * pesticide product names, and variety names — against the retrieved chunk
 * texts. A concrete claim that appears nowhere in the sources is treated as
 * unsupported: the caller regenerates once with a stricter grounding
 * instruction, and if the claim survives regeneration it is stripped
 * sentence-by-sentence rather than shown to the farmer.
 *
 * Deliberately conservative: only machine-checkable claim shapes are
 * extracted. General advice wording is not policed — the generation prompt
 * already restricts the model to the excerpts.
 */

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
}

function normalize(text: string): string {
  return normalizeDigits(text).toLowerCase();
}

/** Product names whose mention in an answer is a concrete, checkable claim. */
const PRODUCT_WATCHLIST = [
  'urea', 'ইউরিয়া',
  'tsp', 'টিএসপি',
  'mop', 'এমওপি',
  'dap', 'ডিএপি',
  'ssp', 'এসএসপি',
  'gypsum', 'জিপসাম',
  'potash', 'পটাশ',
  'zinc', 'জিংক', 'দস্তা',
  'boron', 'বোরন',
  'sulphur', 'sulfur', 'গন্ধক',
  'malathion', 'diazinon', 'carbofuran', 'chlorpyrifos', 'cypermethrin',
  'mancozeb', 'carbendazim', 'propiconazole',
];

const NUMBER_PATTERN = /\d+(?:[.,]\d+)?/g;
const VARIETY_PATTERN = /\b[a-z]*dhan\s?\d+\b|\b[a-z]+-\d+\b/gi;

/** Extract the concrete claims of a text: numbers, watchlist products, variety names. */
export function extractConcreteClaims(text: string): string[] {
  const normalized = normalize(text);
  const claims = new Set<string>();

  for (const match of normalized.matchAll(NUMBER_PATTERN)) {
    claims.add(match[0].replace(/,/g, ''));
  }
  for (const product of PRODUCT_WATCHLIST) {
    if (normalized.includes(product)) claims.add(product);
  }
  for (const match of normalized.matchAll(VARIETY_PATTERN)) {
    claims.add(match[0].replace(/\s+/g, ''));
  }

  return [...claims];
}

/**
 * Claims made in `answer` that appear in NONE of the source chunk texts.
 * An empty result means every concrete claim is traceable to a source.
 */
export function findUnsupportedClaims(answer: string, chunkTexts: string[], question = ''): string[] {
  // Numbers the farmer supplied in the question (their land size, money,
  // counts) are supported by definition — stripping every sentence that
  // repeats them mutilated calculation answers into generic text.
  const corpus = normalize([...chunkTexts, question].join('\n')).replace(/,/g, '');
  return extractConcreteClaims(answer).filter((claim) => !corpus.includes(claim.replace(/,/g, '')));
}

const SENTENCE_SPLIT = /(?<=[।.!?])\s+|\n+/;

/**
 * Remove every sentence that contains an unsupported claim. Returns the
 * remaining text, or '' when nothing supported remains (caller then falls
 * back to the source excerpts themselves).
 */
export function stripUnsupportedSentences(answer: string, unsupportedClaims: string[]): string {
  if (unsupportedClaims.length === 0) return answer.trim();
  const kept = answer
    .split(SENTENCE_SPLIT)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .filter((sentence) => {
      const normalizedSentence = normalize(sentence).replace(/,/g, '');
      return !unsupportedClaims.some((claim) => normalizedSentence.includes(claim));
    });
  return kept.join(' ').trim();
}
