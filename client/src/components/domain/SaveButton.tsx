import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useSavedItems, useToggleSaved } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';

/** Bookmark toggle for an advice record or community post. */
export function SaveButton({ kind, refId }: { kind: 'advice' | 'post'; refId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const savedQuery = useSavedItems();
  const toggle = useToggleSaved();
  const saved = (savedQuery.data ?? []).find((item) => item.kind === kind && item.refId === refId);

  const handle = async () => {
    try {
      await toggle.mutateAsync({ kind, refId, savedId: saved?.id });
      toast({
        description: saved ? t('extras.savedRemoved') : t('extras.saved'),
        variant: 'success',
      });
    } catch {
      toast({ description: t('extras.saveError'), variant: 'warning' });
    }
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-muted-foreground"
      aria-pressed={Boolean(saved)}
      disabled={toggle.isPending || savedQuery.isPending}
      onClick={handle}
    >
      {saved ? (
        <BookmarkCheck className="h-4 w-4 text-primary" aria-hidden="true" />
      ) : (
        <Bookmark className="h-4 w-4" aria-hidden="true" />
      )}
      {saved ? t('extras.saved') : t('extras.save')}
    </Button>
  );
}
