import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ImagePlus, ScanText, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { api } from '@/api/endpoints';
import type { OcrFertilizerResult } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { photoToDataUrl } from '@/lib/photoDataUrl';
import { getApiErrorMessage } from '@/lib/errors';


interface OcrFertilizerCardProps {
  /** Where the fertilizer-info CTA leads (farm fertilizer tab or help). */
  fertilizerLink: string;
}

/**
 * Fertilizer-sack label OCR (Round-3 track D): upload a label photo, get
 * the matched verified fertilizer (or an honest "could not match") plus
 * the text as printed. The photo is read once and never stored.
 */
export function OcrFertilizerCard({ fertilizerLink }: OcrFertilizerCardProps) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const language = i18n.language === 'en' ? 'en' : 'bn';

  const fileRef = useRef<HTMLInputElement>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OcrFertilizerResult | null>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ description: t('r3d.ocr.invalidType'), variant: 'error' });
      return;
    }
    try {
      setPhotoDataUrl(await photoToDataUrl(file));
      setResult(null);
    } catch (error) {
      toast({
        description: t(
          error instanceof Error && error.message === 'unsupported_type'
            ? 'r3d.ocr.invalidType'
            : 'r3d.ocr.tooLarge',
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
      setResult(await api.assistant.ocrFertilizer({ imageDataUrl: photoDataUrl, language }));
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const extractedRows = result
    ? (
        [
          [t('r3d.ocr.extractedName'), result.extracted.nameBn ?? result.extracted.name],
          [t('r3d.ocr.extractedNpk'), result.extracted.npk],
          [t('r3d.ocr.extractedWeight'), result.extracted.weight],
          [t('r3d.ocr.extractedManufacturer'), result.extracted.manufacturer],
        ] as Array<[string, string | null]>
      ).filter((row): row is [string, string] => Boolean(row[1]))
    : [];

  const composition = result?.product?.composition
    ? Object.entries(result.product.composition)
        .map(([symbol, percent]) => `${symbol} ${percent}%`)
        .join(', ')
    : null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ScanText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold">{t('r3d.ocr.title')}</p>
            <p className="text-sm text-muted-foreground">{t('r3d.ocr.subtitle')}</p>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label={t('r3d.ocr.choosePhoto')}
          onChange={handleFile}
        />

        {photoDataUrl ? (
          <div className="relative overflow-hidden rounded-xl border border-border">
            <img
              src={photoDataUrl}
              alt={t('r3d.ocr.title')}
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
              {t('r3d.ocr.removePhoto')}
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-5 text-center transition-colors hover:bg-primary/10"
          >
            <ImagePlus className="h-7 w-7 text-primary" aria-hidden="true" />
            <span className="font-medium">{t('r3d.ocr.choosePhoto')}</span>
            <span className="text-xs text-muted-foreground">{t('r3d.ocr.photoHint')}</span>
          </button>
        )}

        <Button type="button" onClick={submit} disabled={!photoDataUrl || busy} className="min-h-11">
          {busy ? t('r3d.ocr.reading') : t('r3d.ocr.submit')}
        </Button>

        {result ? (
          <div className="flex flex-col gap-3 rounded-xl bg-muted/60 p-3.5" aria-live="polite">
            {result.unclear || !result.product ? (
              <div>
                <p className="font-semibold">{t('r3d.ocr.unclearTitle')}</p>
                <p className="mt-1 text-sm">
                  {(language === 'bn' ? result.unclearReasonBn : result.unclearReasonEn) ??
                    t('r3d.ocr.unclearBody')}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{t('r3d.ocr.unclearBody')}</p>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">
                    {language === 'bn' ? result.product.nameBn : result.product.name}
                  </p>
                  <Badge variant="secondary">{result.product.formula}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t('r3d.ocr.matchedNote')}</p>
                {composition ? (
                  <p className="mt-1 text-sm">
                    {t('r3d.ocr.verifiedComposition')}: {composition}
                  </p>
                ) : null}
              </div>
            )}

            {extractedRows.length > 0 ? (
              <div>
                <p className="font-semibold">{t('r3d.ocr.extractedTitle')}</p>
                <dl className="mt-1.5 flex flex-col gap-1 text-sm">
                  {extractedRows.map(([label, value]) => (
                    <div key={label} className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">{label}:</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            <Button asChild variant="outline" className="min-h-11 self-start">
              <Link to={fertilizerLink}>{t('r3d.ocr.openFertilizerInfo')}</Link>
            </Button>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('r3d.ocr.disclaimer')}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
