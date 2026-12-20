import { useTranslation } from 'react-i18next';
import { Copy, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOptionalToast } from '@/providers/ToastProvider';
import { buildShareText, copyShareText, whatsappShareUrl } from '@/lib/share';

/**
 * WhatsApp share + copy fallback for a piece of text (AI answer,
 * market prices, officer advice). The title and source line travel
 * with the text so forwarded content keeps its context.
 */
export function ShareButtons({
  title,
  body,
  className,
}: {
  title: string;
  body: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const toast = useOptionalToast()?.toast ?? (() => undefined);
  const text = buildShareText(title, body, t('share.via'));

  const copy = async () => {
    const ok = await copyShareText(text);
    toast({
      description: ok ? t('share.copied') : t('share.copyFailed'),
      variant: ok ? 'success' : 'warning',
    });
  };

  return (
    <span className={className}>
      <Button asChild variant="outline" size="sm" className="min-h-9">
        <a href={whatsappShareUrl(text)} target="_blank" rel="noreferrer">
          <MessageCircle className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t('share.whatsapp')}
        </a>
      </Button>
      <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={() => void copy()}>
        <Copy className="me-1.5 h-4 w-4" aria-hidden="true" />
        {t('share.copy')}
      </Button>
    </span>
  );
}
