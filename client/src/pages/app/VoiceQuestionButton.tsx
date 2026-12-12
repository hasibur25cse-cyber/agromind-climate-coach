import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isSpeechRecognitionSupported, startVoiceQuestion, type VoiceSession } from '@/lib/speech';
import { useToast } from '@/providers/ToastProvider';

interface VoiceQuestionButtonProps {
  disabled?: boolean;
  /** Called when a session starts, so the parent can snapshot typed text. */
  onStart?: () => void;
  /**
   * Receives the cumulative transcript (interim updates replace earlier
   * ones); the parent fills the (editable) question box.
   */
  onTranscript: (transcript: string) => void;
}

/**
 * Mic button for asking by voice in Bangla (Web Speech API, bn-BD).
 * Feature-detected: renders nothing where the browser has no speech
 * recognition. The transcript only fills the question box — the farmer
 * reviews/edits it and presses send; no audio leaves the browser to
 * AgroMind (see lib/speech.ts).
 */
export function VoiceQuestionButton({ disabled, onStart, onTranscript }: VoiceQuestionButtonProps) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [supported] = useState(() => isSpeechRecognitionSupported());
  const [listening, setListening] = useState(false);
  const sessionRef = useRef<VoiceSession | null>(null);

  useEffect(() => () => sessionRef.current?.stop(), []);

  if (!supported) return null;

  const toggle = () => {
    if (listening) {
      sessionRef.current?.stop();
      setListening(false);
      return;
    }
    onStart?.();
    const session = startVoiceQuestion({
      language: i18n.language === 'en' ? 'en-US' : 'bn-BD',
      onTranscript: (transcript) => onTranscript(transcript),
      onError: (error) => {
        setListening(false);
        toast({
          description: t(
            error === 'not-allowed' || error === 'service-not-allowed'
              ? 'r3d.voice.permissionDenied'
              : 'r3d.voice.failed',
          ),
          variant: 'error',
        });
      },
      onEnd: () => setListening(false),
    });
    if (session) {
      sessionRef.current = session;
      setListening(true);
    }
  };

  return (
    <Button
      type="button"
      variant={listening ? 'default' : 'outline'}
      onClick={toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? t('r3d.voice.stop') : t('r3d.voice.start')}
      title={t('r3d.voice.hint')}
      className="min-h-11 shrink-0"
    >
      {listening ? (
        <MicOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Mic className="h-4 w-4" aria-hidden="true" />
      )}
      <span className="sr-only sm:not-sr-only">
        {listening ? t('r3d.voice.listening') : t('r3d.voice.start')}
      </span>
    </Button>
  );
}
