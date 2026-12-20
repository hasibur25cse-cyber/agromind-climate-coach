import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Square, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOptionalToast } from '@/providers/ToastProvider';
import { isTtsSupported, speakText, stopSpeaking } from '@/lib/tts';

/**
 * Read-aloud button reusing lib/tts.ts (Web Speech, Bangla-first).
 * Used on market-price and risk cards so low-literacy farmers can
 * hear the numbers instead of reading them.
 */
export function ListenButton({ text, className }: { text: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const toast = useOptionalToast()?.toast ?? (() => undefined);
  const [speaking, setSpeaking] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopSpeaking();
    };
  }, []);

  const toggle = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!isTtsSupported()) {
      toast({ description: t('listen.unsupported'), variant: 'warning' });
      return;
    }
    const started = speakText(text, {
      language: i18n.language === 'en' ? 'en' : 'bn',
      onEnd: () => {
        if (mountedRef.current) setSpeaking(false);
      },
      onError: () => {
        if (mountedRef.current) setSpeaking(false);
      },
    });
    if (started) setSpeaking(true);
    else toast({ description: t('listen.unsupported'), variant: 'warning' });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={toggle}
      aria-pressed={speaking}
    >
      {speaking ? (
        <Square className="me-1.5 h-4 w-4" aria-hidden="true" />
      ) : (
        <Volume2 className="me-1.5 h-4 w-4" aria-hidden="true" />
      )}
      {speaking ? t('listen.stop') : t('listen.listen')}
    </Button>
  );
}
