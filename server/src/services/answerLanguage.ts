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

const ROMAN_BANGLA=/\b(dhan|lagano|lagabo|korbo|kotbo|kobe|theke|kivabe|ki|amar|amader|chaash|chash|fosol|saar|sar|pani|jomi|bigha|koto|hobe|chai|bolen|bolun|kora|korte|sur[uo]|shuru|akhon|ekhon|ajke|kalke|gach|pata|rog|pokha|murgi|goru|mach|chhagol|kokhon|poka|lagse|lagche|somossa|upay|kemon|janaben|bolben|korben|diben|niben|hoyechhe|hoyeche|jacche|asche|khabar|osudh|bij|mati|alu|begun|morich|peaj|rosun|holud|ada|sorshe|gom|bhutta|kacha|paka|bhalo|kharap|beshi|kom|taka|dam|bazar|krishi|khamar)\b/i;
export function isRomanBangla(text:string):boolean{const hits=text.toLowerCase().match(new RegExp(ROMAN_BANGLA.source,'gi'))??[];return hits.length>=2;}
export function resolveAnswerLanguage(
  question: string,
  requested?: 'bn' | 'en' | null,
): 'bn' | 'en' {
  if (containsBangla(question) || isRomanBangla(question)) return 'bn';
  return requested === 'en' ? 'en' : 'bn';
}

/** A Bangla answer must actually contain Bangla script. */
export function answerMatchesLanguage(text: string, language: 'bn' | 'en'): boolean {
  if (language === 'bn') return containsBangla(text);
  // English contract was previously unchecked: a mostly-Bangla reply to an
  // English question was accepted as-is. Bangla terms inside an English
  // answer are fine; a Bangla-majority answer is not.
  const banglaChars = (text.match(/[\u0980-\u09FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  return latinChars > 0 && banglaChars <= latinChars;
}
