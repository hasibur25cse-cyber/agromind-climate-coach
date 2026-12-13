/**
 * Read-aloud (Web Speech API) helpers.
 *
 * Fix (2026-12-13): the advice read-aloud button was disabled whenever
 * the device had no installed Bangla voice — which is most phones — so
 * it looked dead. A missing Bangla voice must NOT block reading: we set
 * utterance.lang and let the browser use its default voice (many
 * browsers still pronounce Bangla acceptably, and the user can stop it).
 * Only a browser with no speechSynthesis at all is unsupported.
 *
 * Long single utterances are also unreliable (Chrome silently stops
 * after ~15s / drops cancel()+speak() races), so text is split into
 * short sentence chunks queued one after another.
 */

export function isTtsSupported(win: Window | undefined = typeof window !== 'undefined' ? window : undefined): boolean {
  return Boolean(win && 'speechSynthesis' in win && 'SpeechSynthesisUtterance' in win);
}

/** Split text into speakable chunks (sentences, hard-capped length). */
export function splitSpeechChunks(text: string, maxLength = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^।.!?]+[।.!?]+|\S[^।.!?]*$/g) ?? [clean];
  const chunks: string[] = [];
  for (const sentence of sentences) {
    let rest = sentence.trim();
    while (rest.length > maxLength) {
      const cut = rest.lastIndexOf(' ', maxLength);
      const at = cut > 40 ? cut : maxLength;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks.filter(Boolean);
}

/**
 * Pick the best voice for a language: exact locale, then same language,
 * then null (browser default — still speak, never block).
 */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  language: 'bn' | 'en',
): SpeechSynthesisVoice | null {
  const wanted = language === 'bn' ? 'bn-bd' : 'en-us';
  const norm = (lang: string) => lang.toLowerCase().replace('_', '-');
  return (
    voices.find((voice) => norm(voice.lang) === wanted) ??
    voices.find((voice) => norm(voice.lang).startsWith(`${language}-`)) ??
    voices.find((voice) => norm(voice.lang) === language) ??
    null
  );
}

export interface SpeakOptions {
  language: 'bn' | 'en';
  onEnd?: () => void;
  onError?: () => void;
}

/**
 * Speak text in chunks. Returns false only when speechSynthesis is
 * unavailable. onEnd fires after the last chunk (or on stop via
 * stopSpeaking, which cancels the queue).
 */
export function speakText(text: string, options: SpeakOptions): boolean {
  if (!isTtsSupported()) return false;
  const chunks = splitSpeechChunks(text);
  if (chunks.length === 0) return false;

  const synth = window.speechSynthesis;
  synth.cancel();

  let remaining = chunks.length;
  let finished = false;
  const done = (error: boolean) => {
    if (finished) return;
    finished = true;
    if (error) options.onError?.();
    else options.onEnd?.();
  };

  const voices = synth.getVoices();
  const voice = pickVoice(voices, options.language);

  chunks.forEach((chunk) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = options.language === 'bn' ? 'bn-BD' : 'en-US';
    utterance.rate = options.language === 'bn' ? 0.85 : 0.95;
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      remaining -= 1;
      if (remaining <= 0) done(false);
    };
    utterance.onerror = (event) => {
      // 'interrupted'/'canceled' happen when the user stops playback.
      if (event.error === 'interrupted' || event.error === 'canceled') {
        remaining -= 1;
        if (remaining <= 0) done(false);
        return;
      }
      done(true);
    };
    synth.speak(utterance);
  });

  // Chrome sometimes starts paused after cancel(); nudge it.
  synth.resume();
  return true;
}

export function stopSpeaking(): void {
  if (isTtsSupported()) window.speechSynthesis.cancel();
}
