/**
 * Bangla voice question input (Round-3 track D) via the browser Web
 * Speech API (SpeechRecognition, bn-BD).
 *
 * Honest handling: recognition runs in the browser (the browser vendor's
 * speech service may process the audio — that is outside AgroMind). Only
 * the resulting text transcript enters the app, fills the question box for
 * the farmer to edit, and is then sent as a normal typed question. No
 * audio is uploaded to or stored by AgroMind. Browsers without the API
 * simply do not show the mic button (feature detection below).
 */

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function recognitionConstructor(
  scope: Record<string, unknown> = globalThis as Record<string, unknown>,
): SpeechRecognitionConstructor | null {
  const ctor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionConstructor) : null;
}

export function isSpeechRecognitionSupported(
  scope?: Record<string, unknown>,
): boolean {
  return recognitionConstructor(scope) !== null;
}

/** Join final + interim transcripts from a recognition event. */
export function transcriptFromEvent(event: SpeechRecognitionEventLike): string {
  let text = '';
  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    text += event.results[index][0].transcript;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Append a voice transcript to whatever is already typed (the farmer can
 * still edit everything before sending).
 */
export function mergeTranscript(existing: string, transcript: string): string {
  const clean = transcript.replace(/\s+/g, ' ').trim();
  if (!clean) return existing;
  const base = existing.trimEnd();
  return base ? `${base} ${clean}` : clean;
}

export interface VoiceSession {
  stop: () => void;
}

/**
 * Start one bn-BD recognition session. Returns null when unsupported.
 * onTranscript receives interim+final text as it arrives; onError receives
 * the browser error code (e.g. 'not-allowed', 'no-speech').
 */
export function startVoiceQuestion(options: {
  language?: string;
  onTranscript: (transcript: string, isFinal: boolean) => void;
  onError: (error: string) => void;
  onEnd: () => void;
  scope?: Record<string, unknown>;
}): VoiceSession | null {
  const Ctor = recognitionConstructor(options.scope);
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = options.language ?? 'bn-BD';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.onresult = (event) => {
    const transcript = transcriptFromEvent(event);
    if (!transcript) return;
    const last = event.results[event.results.length - 1];
    options.onTranscript(transcript, Boolean(last?.isFinal));
  };
  recognition.onerror = (event) => options.onError(event.error ?? 'unknown');
  recognition.onend = () => options.onEnd();
  try {
    recognition.start();
  } catch {
    options.onError('start_failed');
    return null;
  }
  return { stop: () => recognition.stop() };
}
