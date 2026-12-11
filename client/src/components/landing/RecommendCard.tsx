import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Loader2, Sprout } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useDistricts } from '@/api/hooks';
import type { CropRecommendationResult } from '@/api/types';
import { CropImage } from '@/components/domain/CropImage';
import { seasonImagePath } from '@/components/domain/ItemPhotos';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { districtLabel, resolveDistrictLang, sortDistrictsByName } from '@/lib/districts';

type SeasonKey = 'kharif1' | 'kharif2' | 'rabi';
const SEASONS: SeasonKey[] = ['kharif1', 'kharif2', 'rabi'];

/** Same month rule as the server: Mar–Jun Kharif 1, Jul–Oct Kharif 2, else Rabi. */
function currentSeason(): SeasonKey {
  const month = new Date().getMonth() + 1;
  if (month >= 3 && month <= 6) return 'kharif1';
  if (month >= 7 && month <= 10) return 'kharif2';
  return 'rabi';
}

/**
 * The recommendation dataset (SPAS-Dataset-BD) stores crop names in English.
 * Bangla UI shows these Bangla names so the page stays language-pure;
 * unknown names fall back to the dataset name rather than being hidden.
 */
const CROP_NAME_BN: Record<string, string> = {
  Aman: 'আমন ধান',
  Amra: 'আমড়া',
  Arhar: 'অড়হর ডাল',
  Aus: 'আউশ ধান',
  Banana: 'কলা',
  Barbati: 'বরবটি',
  Beans: 'শিম',
  Betelnut: 'সুপারি',
  'Black Berry': 'জাম',
  Boro: 'বোরো ধান',
  Boroi: 'বরই',
  Cabbage: 'বাঁধাকপি',
  Carrot: 'গাজর',
  Cauliflower: 'ফুলকপি',
  Chalkumra: 'চালকুমড়া',
  Cheena: 'চিনা',
  Chili: 'মরিচ',
  Cucumber: 'শসা',
  Dalim: 'ডালিম',
  Danta: 'ডাঁটা',
  'Danta Shak': 'ডাঁটা শাক',
  'Date Palm': 'খেজুর',
  Garlic: 'রসুন',
  Ginger: 'আদা',
  Gourd: 'লাউ',
  Gram: 'ছোলা',
  'Green Coconut': 'ডাব',
  'Green Palmyra': 'তাল',
  'Green Papaya': 'কাঁচা পেঁপে',
  Groundnut: 'চিনাবাদাম',
  Guava: 'পেয়ারা',
  'Jack Fruit': 'কাঁঠাল',
  Jambura: 'জাম্বুরা',
  Jamrul: 'জামরুল',
  Jhinga: 'ঝিঙা',
  Jute: 'পাট',
  Kakrol: 'কাঁকরোল',
  Karala: 'করলা',
  'Kolmi Shak': 'কলমি শাক',
  'Lal Shak': 'লাল শাক',
  Laushak: 'লাউ শাক',
  Lemon: 'লেবু',
  Lentil: 'মসুর ডাল',
  Malta: 'মাল্টা',
  Mango: 'আম',
  Mashkalai: 'মাষকলাই',
  Motor: 'মটর',
  Mug: 'মুগ ডাল',
  'Mukhi Kachu': 'মুখী কচু',
  'Oal Kachu': 'ওল কচু',
  Onion: 'পেঁয়াজ',
  'Palmyra Palm': 'তাল',
  'Palong Shak': 'পালং শাক',
  Patal: 'পটল',
  Pineapple: 'আনারস',
  Puishak: 'পুঁই শাক',
  Pumpkin: 'মিষ্টি কুমড়া',
  Radish: 'মূলা',
  'Ripe Papaya': 'পাকা পেঁপে',
  Safeda: 'সফেদা',
  Sesame: 'তিল',
  Shalgom: 'শালগম',
  Sugarcane: 'আখ',
  'Sweet Potato': 'মিষ্টি আলু',
  Taramind: 'তেঁতুল',
  Tobacco: 'তামাক',
  Wheat: 'গম',
  'Wood Apple': 'বেল',
};

const MONTH_BN: Record<string, string> = {
  Jan: 'জানুয়ারি',
  January: 'জানুয়ারি',
  Feb: 'ফেব্রুয়ারি',
  February: 'ফেব্রুয়ারি',
  March: 'মার্চ',
  April: 'এপ্রিল',
  May: 'মে',
  June: 'জুন',
  jun: 'জুন',
  July: 'জুলাই',
  Aug: 'আগস্ট',
  August: 'আগস্ট',
  Sep: 'সেপ্টেম্বর',
  September: 'সেপ্টেম্বর',
  Oct: 'অক্টোবর',
  October: 'অক্টোবর',
  Nov: 'নভেম্বর',
  November: 'নভেম্বর',
  Dec: 'ডিসেম্বর',
  December: 'ডিসেম্বর',
  to: 'থেকে',
};

function localiseMonths(value: string, lang: 'bn' | 'en'): string {
  if (lang === 'en' || !value) return value;
  return value
    .split(/\s+/)
    .map((word) => MONTH_BN[word] ?? word)
    .join(' ');
}

const selectClassName =
  'h-12 w-full rounded-xl border border-input bg-card px-3 text-base text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

/**
 * Floating quick crop-recommendation tool on the landing page.
 * Calls the real public endpoint (GET /api/geo/crop-recommendations);
 * results are dataset facts, never example data.
 */
export function RecommendCard() {
  const { t, i18n } = useTranslation();
  const lang = resolveDistrictLang(i18n.language);
  const districtsQuery = useDistricts();
  const districts = useMemo(
    () => sortDistrictsByName(districtsQuery.data?.districts ?? [], lang),
    [districtsQuery.data, lang],
  );

  const [district, setDistrict] = useState('');
  const [season, setSeason] = useState<SeasonKey>(currentSeason);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
  const [validation, setValidation] = useState(false);
  const [result, setResult] = useState<CropRecommendationResult | null>(null);

  const selectedDistrict = districts.find((d) => d.district === district);
  const shownCrops = result?.crops.slice(0, 6) ?? [];
  const moreCount = result ? result.crops.length - shownCrops.length : 0;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!district) {
      setValidation(true);
      return;
    }
    setValidation(false);
    setStatus('loading');
    try {
      const data = await api.geo.cropRecommendations(district, season);
      setResult(data);
      setStatus('done');
    } catch {
      setResult(null);
      setStatus('error');
    }
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-premium">
      <div className="p-5 sm:p-7">
        <h2 className="flex items-start gap-2.5 text-xl sm:text-2xl">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </span>
          {t('landing.recommend.title')}
        </h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">{t('landing.recommend.subtitle')}</p>

        <form onSubmit={onSubmit} className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">{t('landing.recommend.districtLabel')}</span>
            <select
              className={selectClassName}
              value={district}
              onChange={(event) => setDistrict(event.target.value)}
              disabled={districtsQuery.isLoading}
              aria-label={t('landing.recommend.districtLabel')}
            >
              <option value="">{t('landing.recommend.districtPlaceholder')}</option>
              {districts.map((d) => (
                <option key={d.district} value={d.district}>
                  {districtLabel(d, lang)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="block">
            <legend className="mb-1.5 text-sm font-semibold">{t('landing.recommend.seasonLabel')}</legend>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('landing.recommend.seasonLabel')}>
              {SEASONS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={season === key}
                  onClick={() => setSeason(key)}
                  className={cn(
                    'min-h-11 overflow-hidden rounded-xl text-start ring-1 transition-shadow',
                    season === key
                      ? 'ring-2 ring-primary'
                      : 'ring-border hover:ring-primary/50',
                  )}
                >
                  <img
                    src={seasonImagePath(key)}
                    alt=""
                    loading="lazy"
                    className="h-14 w-full object-cover"
                  />
                  <span className="block px-2 py-1.5 text-xs font-semibold">
                    {t(`assistant.season.${key}`)}
                    <span className="block text-2xs font-normal text-muted-foreground">
                      {t(`seasonMonths.${key}`)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <Button type="submit" size="lg" className="h-12 w-full sm:w-auto" disabled={status === 'loading'}>
            {status === 'loading' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t('landing.recommend.loading')}
              </>
            ) : (
              t('landing.recommend.button')
            )}
          </Button>
        </form>

        {validation ? (
          <p className="mt-3 text-sm font-medium text-destructive" role="alert">
            {t('landing.recommend.selectDistrict')}
          </p>
        ) : null}
        {districtsQuery.isError ? (
          <p className="mt-3 text-sm font-medium text-destructive" role="alert">
            {t('landing.recommend.districtsError')}
          </p>
        ) : null}
        {status === 'error' ? (
          <p className="mt-4 rounded-xl border border-destructive/25 bg-destructive-soft px-4 py-3 text-sm leading-7 text-destructive" role="alert">
            {t('landing.recommend.error')}{' '}
            <Link to="/login" className="font-semibold underline underline-offset-2">
              {t('landing.recommend.loginLink')}
            </Link>
          </p>
        ) : null}
      </div>

      {status === 'done' && result ? (
        <div className="border-t border-border">
          <p className="bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground sm:px-7">
            {t('landing.recommend.resultTitle')}
          </p>
          <div className="p-5 sm:p-7">
            {result.matched && shownCrops.length > 0 ? (
              <>
                <p className="text-sm leading-7 text-muted-foreground">
                  {t('landing.recommend.resultIntro', {
                    district: selectedDistrict ? districtLabel(selectedDistrict, lang) : result.district ?? '',
                    season: t(`assistant.season.${result.season}`),
                  })}
                </p>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {shownCrops.map((entry) => (
                    <li
                      key={entry.crop}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-background/60 p-3"
                    >
                      <CropImage
                        cropName={{ Mug: 'mungbean', Chili: 'chilli' }[entry.crop] ?? entry.crop}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0">
                        <p className="font-bold leading-6">
                          {lang === 'bn' ? CROP_NAME_BN[entry.crop] ?? entry.crop : entry.crop}
                        </p>
                        {entry.transplant ? (
                          <p className="text-xs leading-5 text-muted-foreground">
                            {t('landing.recommend.transplant', {
                              value: localiseMonths(entry.transplant, lang),
                            })}
                          </p>
                        ) : null}
                        {entry.harvest ? (
                          <p className="text-xs leading-5 text-muted-foreground">
                            {t('landing.recommend.harvest', {
                              value: localiseMonths(entry.harvest, lang),
                            })}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
                {moreCount > 0 ? (
                  <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                    {t('landing.recommend.moreCrops', { count: moreCount })}
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      {t('landing.hero.primaryCta')}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-sm leading-7 text-muted-foreground">{t('landing.recommend.noData')}</p>
            )}
            <p className="mt-4 border-t border-border pt-3 text-xs leading-6 text-muted-foreground">
              {t('landing.recommend.note')}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
