/**
 * Answer-language contract (fix 16, 2026-12-13): a question written in
 * Bangla script is always answered in Bangla, whatever language flag the
 * client sent (a stale PWA / mis-detected UI language must not produce
 * an English answer to a Bangla question). Otherwise the requested
 * language wins; Bangla is the default.
 */

const BANGLA_SCRIPT = /[\u0980-\u09FF]/;

/** True when the text contains Bangla script. */
export function containsBangla(text: string): boolean {
  return BANGLA_SCRIPT.test(text);
}

export function resolveAnswerLanguage(
  question: string,
  requested?: 'bn' | 'en' | null,
): 'bn' | 'en' {
  if (containsBangla(question)) return 'bn';
  return requested === 'en' ? 'en' : 'bn';
}

/** A Bangla answer must actually contain Bangla script. */
export function answerMatchesLanguage(text: string, language: 'bn' | 'en'): boolean {
  if (language === 'bn') return containsBangla(text);
  return true;
}
