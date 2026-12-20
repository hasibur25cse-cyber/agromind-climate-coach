import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, ImagePlus, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { api } from '@/api/endpoints';
import type { DiagnoseResult } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { photoToDataUrl } from '@/lib/photoDataUrl';
import { getApiErrorMessage } from '@/lib/errors';
import { useOptionalAuth } from '@/providers/AuthProvider';
import {
  addDiagnosisHistory,
  clearDiagnosisHistory,
  loadDiagnosisHistory,
  type DiagnosisHistoryEntry,
} from '@/lib/diagnosisHistory';
import { formatDateTime } from '@/lib/utils';


interface DiagnoseCardProps {
  /** Where the officer-contact CTA leads (farm detail or help page). */
  officerLink: string;
}

/**
 * Photo-based crop disease identification (plan ২, feature ২): upload a
 * leaf/plant photo, get ranked possible causes from the verified
 * pest/disease list plus safe next steps. Always labelled an estimate.
 */
export function DiagnoseCard({ officerLink }: DiagnoseCardProps) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const language = i18n.language === 'en' ? 'en' : 'bn';

  const fileRef = useRef<HTMLInputElement>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DiagnoseResult | null>(null);
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const [history, setHistory] = useState<DiagnosisHistoryEntry[]>([]);

  useEffect(() => {
    setHistory(loadDiagnosisHistory(userId));
  }, [userId]);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ description: t('assistant.diagnose.invalidType'), variant: 'error' });
      return;
    }
    try {
      // Downscales big phone photos under the API's 2 MB cap instead of
      // rejecting them before analysis.
      setPhotoDataUrl(await photoToDataUrl(file));
      setResult(null);
    } catch (error) {
      toast({
        description: t(
          error instanceof Error && error.message === 'unsupported_type'
            ? 'assistant.diagnose.invalidType'
            : 'assistant.diagnose.tooLarge',
        ),
        variant: 'error',
      });
    }
  };

  const removePhoto = () => {
    setPhotoDataUrl(null);
    setResult(null);
  };

  const submit = async () => {
    if (!photoDataUrl || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const diagnosis = await api.assistant.diagnose({
        imageDataUrl: photoDataUrl,
        language,
      });
      setResult(diagnosis);
      // History keeps date + crop + result only — never the photo.
      const top = diagnosis.possibleCauses[0];
      if (userId) setHistory(
        addDiagnosisHistory(userId, {
          at: new Date().toISOString(),
          crop: diagnosis.cropKey,
          resultBn: top?.nameBn ?? null,
          resultEn: top?.nameEn ?? null,
          unclear: diagnosis.unclear,
        }),
      );
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const actions = result ? (language === 'bn' ? result.actionsBn : result.actionsEn) : [];

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Camera className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold">{t('assistant.diagnose.title')}</p>
            <p className="text-sm text-muted-foreground">{t('assistant.diagnose.subtitle')}</p>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label={t('assistant.diagnose.choosePhoto')}
          onChange={handleFile}
        />

        {photoDataUrl ? (
          <div className="relative overflow-hidden rounded-xl border border-border">
            <img
              src={photoDataUrl}
              alt={t('assistant.diagnose.title')}
              className="max-h-64 w-full object-cover"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="absolute right-2 top-2 min-h-11"
              onClick={removePhoto}
              disabled={busy}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              {t('assistant.diagnose.removePhoto')}
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-5 text-center transition-colors hover:bg-primary/10"
          >
            <ImagePlus className="h-7 w-7 text-primary" aria-hidden="true" />
            <span className="font-medium">{t('assistant.diagnose.choosePhoto')}</span>
            <span className="text-xs text-muted-foreground">{t('assistant.diagnose.photoHint')}</span>
          </button>
        )}


        <Button type="button" onClick={submit} disabled={!photoDataUrl || busy} className="min-h-11">
          {busy ? t('assistant.diagnose.analyzing') : t('assistant.diagnose.submit')}
        </Button>

        {history.length > 0 ? (
          <div className="rounded-xl border border-border/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{t('assistant.diagnoseHistory.title')}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  clearDiagnosisHistory(userId);
                  setHistory([]);
                }}
              >
                {t('assistant.diagnoseHistory.clear')}
              </Button>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('assistant.diagnoseHistory.subtitle')}
            </p>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm">
              {history.map((entry, index) => (
                <li key={`${entry.at}-${index}`} className="flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground">{formatDateTime(entry.at, language)}</span>
                  <span className="font-medium">
                    {entry.unclear
                      ? t('assistant.diagnoseHistory.unclear')
                      : ((language === 'bn' ? entry.resultBn : entry.resultEn) ??
                        t('assistant.diagnoseHistory.unclear'))}
                  </span>
                  <span className="text-muted-foreground">
                    {entry.crop ?? t('assistant.diagnoseHistory.cropUnknown')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {result ? (
          <div className="flex flex-col gap-3 rounded-xl bg-muted/60 p-3.5" aria-live="polite">
            {result.unclear ? (
              <div>
                <p className="font-semibold">{t('assistant.diagnose.unclearTitle')}</p>
                <p className="mt-1 text-sm">
                  {(language === 'bn' ? result.unclearReasonBn : result.unclearReasonEn) ??
                    t('assistant.diagnose.unclearBody')}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('assistant.diagnose.unclearBody')}
                </p>
              </div>
            ) : (
              <>
                <div>
                  <p className="font-semibold">{t('assistant.diagnose.possibleCauses')}</p>
                  <ul className="mt-2 flex flex-col gap-2.5">
                    {result.possibleCauses.map((cause) => (
                      <li key={cause.nameEn} className="rounded-lg bg-background/70 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {language === 'bn' ? cause.nameBn : cause.nameEn}
                          </span>
                          <Badge variant={cause.likelihood === 'high' ? 'default' : 'secondary'}>
                            {t(`assistant.diagnose.likelihood.${cause.likelihood}`)}
                          </Badge>
                        </div>
                        {(language === 'bn' ? cause.signsBn : cause.signsEn) ? (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {language === 'bn' ? cause.signsBn : cause.signsEn}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
                {actions.length > 0 ? (
                  <div>
                    <p className="font-semibold">{t('assistant.diagnose.actions')}</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
                      {actions.map((action) => (
                        <li key={action}>{action}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}

            {result.seeOfficer ? (
              <p className="text-sm font-medium">{t('assistant.diagnose.seeOfficer')}</p>
            ) : null}
            <Button asChild variant="outline" className="min-h-11 self-start">
              <Link to={officerLink}>{t('assistant.diagnose.contactOfficer')}</Link>
            </Button>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('assistant.diagnose.disclaimer')}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
