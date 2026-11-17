import { useTranslation } from 'react-i18next';
import { Satellite } from 'lucide-react';
import { Alert } from '@/components/ui/alert';

export function RemoteSensingNote() {
  const { t } = useTranslation();

  return (
    <Alert variant="info" title={t('remoteSensing.title')}>
      <div className="flex items-start gap-2">
        <Satellite className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p>{t('remoteSensing.body')}</p>
          <p className="text-xs">{t('remoteSensing.groundTruth')}</p>
        </div>
      </div>
    </Alert>
  );
}
