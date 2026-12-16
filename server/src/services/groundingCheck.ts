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
    // Latin names need word boundaries ('dap' inside "adapt" is not a
    // fertilizer claim); Bangla names keep substring matching because
    // Bangla suffixes attach directly (ইউরিয়ার, পটাশের).
    const found = /^[a-z]+$/.test(product)
      ? new RegExp(`(?<![a-z])${product}(?![a-z])`).test(normalized)
      : normalized.includes(product);
    if (found) claims.add(product);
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
  // Calendar timing is well-established general knowledge (labelled an
  // estimate in the answer), not a fabricated figure: day-of-month numbers
  // next to a month name and durations (days/weeks/months) are supported
  // even when the excerpt never mentions them. Without this, every
  // "plant in mid-December–January, seedlings 35–45 days" sentence was
  // stripped and only the "ask the officer" remainder survived. Dose-like
  // numbers (kg, ml, %, per-decimal) remain fully checked.
  const normalizedAnswer = normalize(answer);
  const calendarNumbers = new Set<string>();
  const monthNames =
    'জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর|বৈশাখ|জ্যৈষ্ঠ|আষাঢ়|শ্রাবণ|ভাদ্র|আশ্বিন|কার্তিক|অগ্রহায়ণ|পৌষ|মাঘ|ফাল্গুন|চৈত্র|january|february|march|april|may|june|july|august|september|october|november|december';
  for (const match of normalizedAnswer.matchAll(
    new RegExp(`(\\d{1,2})\\s*(?:${monthNames})|(?:${monthNames})\\s*(\\d{1,2})`, 'gi'),
  )) {
    calendarNumbers.add(match[1] ?? match[2]);
  }
  for (const match of normalizedAnswer.matchAll(
    /(\d+(?:\.\d+)?)\s*(?:-|–|—|থেকে)?\s*(?:\d+(?:\.\d+)?\s*)?(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)/gi,
  )) {
    calendarNumbers.add(match[1]);
    const rangeEnd = /(\d+(?:\.\d+)?)\s*(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)/i.exec(match[0]);
    if (rangeEnd) calendarNumbers.add(rangeEnd[1]);
  }
  const isSupported = (claim: string): boolean => {
    const bare = claim.replace(/,/g, '');
    if (/^[\d.]+$/.test(bare)) {
      // A dose number is supported only by the SAME number in the sources:
      // substring matching let "5 kg" pass because an excerpt said "50 kg".
      return new RegExp(`(?<![\\d.])${bare.replace(/\./g, '\\.')}($|[^\\d.])`).test(corpus);
    }
    if (/^[a-z]/.test(bare)) {
      return new RegExp(`(?<![a-z0-9])${bare.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`).test(corpus);
    }
    return corpus.includes(bare);
  };
  return extractConcreteClaims(answer).filter(
    (claim) => !calendarNumbers.has(claim) && !isSupported(claim),
  );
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
      return !unsupportedClaims.some((claim) =>
        /^[\d.]+$/.test(claim)
          ? new RegExp(`(?<![\\d.])${claim.replace(/\./g, '\\.')}($|[^\\d.])`).test(normalizedSentence)
          : normalizedSentence.includes(claim),
      );
    });
  return kept.join(' ').trim();
}

/** True when an answer mainly defers to an officer/packet (or pleads no
 * information) with no concrete answer of its own — such drafts are
 * rejected and regenerated/general. Concrete content counts only OUTSIDE
 * the deferral sentence itself: "ডিসেম্বরে লাগানোর আগে কর্মকর্তার পরামর্শ
 * নিন।" mentions a month yet still answers nothing, and previously passed. */
export function isDeferralOnlyAnswer(answer: string): boolean {
  const deferral =
    /কর্মকর্তার পরামর্শ|অফিসারের পরামর্শ|কৃষি অফিসার|কৃষি অফিসে|বিশেষজ্ঞের পরামর্শ|প্যাকেটের গায়ে|লেবেলের নির্দেশ|ask (your |the )?(local )?(agriculture )?officer|consult (an?|the) (officer|expert)|check the (packet|label)|visit (your |the )?(local )?(agriculture )?office/i;
  const noInfo =
    /তথ্য (আমার কাছে )?নেই|জানা নেই|বলতে পারছি না|i (do not|don't) have (that |the )?information|no information available/i;
  if (!deferral.test(answer) && !noInfo.test(answer)) return false;
  const ownContent = answer
    .split(SENTENCE_SPLIT)
    .filter((sentence) => !deferral.test(sentence) && !noInfo.test(sentence))
    .join(' ')
    .trim();
  if (!ownContent) return true;
  const concrete =
    /জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর|বৈশাখ|জ্যৈষ্ঠ|আষাঢ়|শ্রাবণ|ভাদ্র|আশ্বিন|কার্তিক|অগ্রহায়ণ|পৌষ|মাঘ|ফাল্গুন|চৈত্র|january|february|march|april|may|june|july|august|september|october|november|december|\d+\s*(দিন|সপ্তাহ|মাস|কেজি|টাকা|days?|weeks?|months?|kg)|প্রথমে|তারপর|করুন|দিন|রাখুন|first|then|step/i.test(ownContent);
  return !concrete;
}
