import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Crosshair,
  Loader2,
  LocateFixed,
  MapPin,
  Plus,
  Save,
  Sprout,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label, FieldError, FieldHint, RequiredMark } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/common/States';
import { applyServerFieldErrors, getApiErrorMessage } from '@/lib/errors';
import {
  DistrictSelect,
  SearchableSelect,
  UpazilaSelect,
  type SearchableOption,
} from '@/components/common/SearchableSelect';
import MapView from '@/components/domain/MapView';
import { CropPlanningInsights } from './CropPlanningInsights';
import { useCreateFarm, useCropCatalog, useDistricts } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';
import { resolveDistrictLang, sortDistrictsByName } from '@/lib/districts';
import { SOIL_TYPES, WATER_SOURCES, soilTypeLabel, waterSourceLabel } from '@/lib/labels';
import type { CreateFarmInput, CropAreaUnit, CropStage, CropTaskType, DistrictRef, FarmCropInput } from '@/api/types';

const DEFAULT_CENTER: [number, number] = [23.8103, 90.4125];
const BD_BOUNDS = { minLat: 20.4, maxLat: 26.8, minLng: 87.9, maxLng: 92.8 };
const TOTAL_STEPS = 4;

const BANGLADESH_HINT = 'Bangladesh';

const wizardSchema = z.object({
  name: z.string(),
  sizeInDecimal: z.string(),
  cropName: z.string(),
  variety: z.string(),
  plantingDate: z.string(),
  stage: z.string(),
  district: z.string(),
  upazila: z.string(),
  soilType: z.string(),
  soilPh: z.string(),
  soilOrganicMatter: z.string(),
  soilNitrogen: z.string(),
  soilPhosphorus: z.string(),
  soilPotassium: z.string(),
  soilTestedAt: z.string(),
  soilSourceNote: z.string(),
  waterSource: z.string(),
  notes: z.string(),
  ownerName: z.string(),
  ownerPhone: z.string(),
  cropAreaValue: z.string(),
  cropAreaUnit: z.string(),
  cropExpectedHarvestDate: z.string(),
  cropNextTaskType: z.string(),
  cropNextTaskDate: z.string(),
  consent: z.boolean(),
});

type WizardValues = z.infer<typeof wizardSchema>;

interface LocationState {
  latitude: number;
  longitude: number;
  accuracy?: number;
  source: 'gps' | 'map' | 'district';
}

function getCurrentDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export default function NewFarmPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const districtsQuery = useDistricts();
  const cropsQuery = useCropCatalog();
  const createFarm = useCreateFarm();
  const [step, setStep] = useState(0);
  const [location, setLocation] = useState<LocationState | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [gpsState, setGpsState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [recenter, setRecenter] = useState<[number, number] | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [extraCrops, setExtraCrops] = useState<ExtraCropForm[]>([]);
  const updateExtraCrop = (index: number, field: keyof ExtraCropForm, value: string) => {
      setExtraCrops((current) =>
          current.map((extra, i) => (i === index ? { ...extra, [field]: value } : extra)),
                );
  };
  const addExtraCrop = () => {
      setExtraCrops((current) => (current.length >= 10 ? current : [...current, EMPTY_EXTRA_CROP]));
  };
  const removeExtraCrop = (index: number) => {
      setExtraCrops((current) => current.filter((_, i) => i !== index));
  };
  const reverseController = useRef<AbortController | null>(null);
  usePageTitle(t('wizard.title'));

  const districts = useMemo(
    () => sortDistrictsByName(districtsQuery.data?.districts ?? [], resolveDistrictLang(i18n.language)),
    [districtsQuery.data, i18n.language],
  );
  const today = getCurrentDate();

  const schema = useMemo(
    () =>
      z
        .object({
          name: z
            .string()
            .trim()
            .min(1, t('wizard.farmNameRequired'))
            .max(100, t('validation.maxLength', { max: 100 })),
          sizeInDecimal: z
            .string()
            .trim()
            .refine(
              (value) => value === '' || (Number.isFinite(Number(value)) && Number(value) > 0),
              t('validation.positiveNumber'),
            ),
          cropName: z.string().trim().min(1, t('wizard.cropRequired')),
          variety: z.string().trim().max(80, t('validation.maxLength', { max: 80 })),
          plantingDate: z
            .string()
            .refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), t('validation.date'))
            .refine((value) => value === '' || new Date(value) <= new Date(), t('backtest.dateFuture')),
          stage: z.union([z.literal(''), z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'])]),
          ownerName: z.string().trim().max(100, t('validation.maxLength', { max: 100 })),
          ownerPhone: z.string().trim().max(30, t('validation.maxLength', { max: 30 })),
          cropAreaValue: z.string().trim().refine((value) => value === '' || (Number.isFinite(Number(value)) && Number(value) >= 0), t('validation.positiveNumber')),
          cropAreaUnit: z.union([z.literal(''), z.enum(['decimal', 'bigha'])]),
          cropExpectedHarvestDate: z.string().refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), t('validation.date')),
          cropNextTaskType: z.union([z.literal(''), z.enum(['irrigation', 'fertilizer', 'pesticide', 'observation', 'other'])]),
          cropNextTaskDate: z.string().refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), t('validation.date')),
          district: z.string().trim().min(1, t('wizard.locationRequired')),
          upazila: z.string().trim().min(1, t('wizard.locationRequired')),
          soilType: z.string().trim().max(80, t('validation.maxLength', { max: 80 })),
          soilPh: z.string().trim().refine((value) => value === '' || Number(value) >= 0, t('validation.positiveNumber')),
          soilOrganicMatter: z
            .string()
            .trim()
            .refine((value) => value === '' || Number(value) >= 0, t('validation.positiveNumber')),
          soilNitrogen: z.string().trim().refine((value) => value === '' || Number(value) >= 0, t('validation.positiveNumber')),
          soilPhosphorus: z
            .string()
            .trim()
            .refine((value) => value === '' || Number(value) >= 0, t('validation.positiveNumber')),
          soilPotassium: z
            .string()
            .trim()
            .refine((value) => value === '' || Number(value) >= 0, t('validation.positiveNumber')),
          soilTestedAt: z
            .string()
            .refine((value) => value === '' || !Number.isNaN(new Date(value).getTime()), t('validation.date')),
          soilSourceNote: z.string().trim().max(200, t('validation.maxLength', { max: 200 })),
          waterSource: z.string().trim().max(80, t('validation.maxLength', { max: 80 })),
          notes: z.string().trim().max(1000, t('validation.maxLength', { max: 1000 })),
          consent: z.boolean().refine((value) => value === true, t('wizard.consentRequired')),
        })
        .strict(),
    [t],
  );

  const form = useForm<WizardValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      ownerName: '',
      ownerPhone: '',
      sizeInDecimal: '',
      cropName: '',
      variety: '',
      plantingDate: '',
      stage: '',
      cropAreaValue: '',
      cropAreaUnit: 'decimal',
      cropExpectedHarvestDate: '',
      cropNextTaskType: '',
      cropNextTaskDate: '',
      district: '',
      upazila: '',
      soilType: '',
      soilPh: '',
      soilOrganicMatter: '',
      soilNitrogen: '',
      soilPhosphorus: '',
      soilPotassium: '',
      soilTestedAt: '',
      soilSourceNote: '',
      waterSource: '',
      notes: '',
      consent: false,
    },
    mode: 'onTouched',
  });

  const selectedDistrictName = form.watch('district');
  const selectedDistrict: DistrictRef | undefined = districts.find((item) => item.district === selectedDistrictName);

  // Round 2, Phase B2 (point 9): resolve the typed primary-crop name to a
  // catalog key so the planning step can show that crop's market outlook and
  // pest/weather risks. Matches the English name, Bangla name, or an alias.
  const cropNameValue = form.watch('cropName');
  const selectedCatalogCrop = useMemo(() => {
    const typed = (cropNameValue ?? '').trim();
    if (!typed) return undefined;
    const lowered = typed.toLowerCase();
    return (cropsQuery.data ?? []).find(
      (crop) =>
        crop.nameEn.toLowerCase() === lowered ||
        crop.nameBn === typed ||
        (crop.aliases ?? []).some((alias) => alias.toLowerCase() === lowered),
    );
  }, [cropsQuery.data, cropNameValue]);
  // Searchable crop suggestions: label/value in the UI language (as the old
  // datalist stored), typing either language (or an alias) filters.
  const cropOptions = useMemo<SearchableOption[]>(
    () =>
      (cropsQuery.data ?? []).map((crop) => {
        const label = i18n.language === 'en' ? crop.nameEn : crop.nameBn;
        return {
          value: label,
          label,
          searchText: `${crop.nameEn} ${crop.nameBn} ${(crop.aliases ?? []).join(' ')}`,
        };
      }),
    [cropsQuery.data, i18n.language],
  );

  useEffect(() => {
    if (!selectedDistrict) return;
    form.setValue('upazila', '');
    setLocation({
      latitude: selectedDistrict.coordinates.latitude,
      longitude: selectedDistrict.coordinates.longitude,
      source: 'district',
    });
    setRecenter([selectedDistrict.coordinates.latitude, selectedDistrict.coordinates.longitude]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDistrictName]);

  useEffect(
    () => () => {
      reverseController.current?.abort();
    },
    [],
  );

  const reverseGeocode = async (latitude: number, longitude: number) => {
    reverseController.current?.abort();
    const controller = new AbortController();
    reverseController.current = controller;
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&accept-language=${i18n.language === 'en' ? 'en' : 'bn'}`,
        { signal: controller.signal, headers: { Accept: 'application/json' } },
      );
      if (!response.ok) return;
      const data = (await response.json()) as {
        address?: Record<string, string | undefined>;
      };
      const address = data.address ?? {};
      const districtCandidate =
        address.state_district ?? address.district ?? address.county ?? address.city ?? '';
      const upazilaCandidate =
        address.city_district ?? address.suburb ?? address.town ?? address.village ?? address.municipality ?? '';

      const match = districts.find(
        (district) =>
          district.district.toLowerCase() === districtCandidate.toLowerCase() ||
          district.districtBn === districtCandidate ||
          districtCandidate.toLowerCase().includes(district.district.toLowerCase()),
      );
      if (match) {
        form.setValue('district', match.district, { shouldValidate: true });
        const upazilaMatch = match.upazilas.find(
          (upazila) =>
            upazila.name.toLowerCase() === upazilaCandidate.toLowerCase() || upazila.nameBn === upazilaCandidate,
        );
        if (upazilaMatch) form.setValue('upazila', upazilaMatch.name, { shouldValidate: true });
        else if (upazilaCandidate) {
          const partial = match.upazilas.find((upazila) =>
            upazilaCandidate.toLowerCase().includes(upazila.name.toLowerCase()),
          );
          if (partial) form.setValue('upazila', partial.name, { shouldValidate: true });
        }
      }
    } catch {
      /* GPS still works without reverse geocoding */
    }
  };

  const useGps = () => {
    if (!('geolocation' in navigator)) {
      toast({ description: t('wizard.gpsUnsupported'), variant: 'warning' });
      return;
    }
    setGpsState('loading');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (
          latitude < BD_BOUNDS.minLat ||
          latitude > BD_BOUNDS.maxLat ||
          longitude < BD_BOUNDS.minLng ||
          longitude > BD_BOUNDS.maxLng
        ) {
          toast({ description: t('wizard.gpsOutOfBounds'), variant: 'warning' });
          setGpsState('idle');
          return;
        }
        setLocation({ latitude, longitude, accuracy, source: 'gps' });
        setRecenter([latitude, longitude]);
        setLocationError(null);
        setGpsState('success');
        toast({ description: t('wizard.gpsSuccess'), variant: 'success' });
        void reverseGeocode(latitude, longitude);
      },
      () => {
        setGpsState('idle');
        toast({ description: t('wizard.gpsDenied'), variant: 'warning' });
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  };

  const validateStep = async (): Promise<boolean> => {
    setStepError(null);
    if (step === 0) {
      const validFields = await form.trigger(['name', 'district', 'upazila']);
      if (!location) {
        setLocationError(t('wizard.locationRequired'));
        return false;
      }
      setLocationError(null);
      return validFields;
    }
    if (step === 1) {
      return form.trigger(['cropName', 'variety', 'plantingDate', 'stage', 'sizeInDecimal', 'cropAreaValue', 'cropAreaUnit', 'cropExpectedHarvestDate', 'cropNextTaskType', 'cropNextTaskDate']);
    }
    if (step === 2) {
      return form.trigger([
        'soilType',
        'soilPh',
        'soilOrganicMatter',
        'soilNitrogen',
        'soilPhosphorus',
        'soilPotassium',
        'soilTestedAt',
        'soilSourceNote',
        'waterSource',
        'notes',
      ]);
    }
    return true;
  };

  const goNext = async () => {
    const valid = await validateStep();
    if (!valid) {
      setStepError(t('wizard.stepInvalid'));
      return;
    }
    setStep((current) => Math.min(current + 1, TOTAL_STEPS - 1));
  };

  const goBack = () => {
    setStepError(null);
    setStep((current) => Math.max(current - 1, 0));
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (!location) {
      setLocationError(t('wizard.locationRequired'));
      setStep(0);
      return;
    }

      const primaryCrop = toCropInput({
          name: values.cropName,
        variety: values.variety,
        areaValue: values.cropAreaValue,
        areaUnit: values.cropAreaUnit,
        plantingDate: values.plantingDate,
        stage: values.stage,
        expectedHarvestDate: values.cropExpectedHarvestDate,
        nextTaskType: values.cropNextTaskType,
        nextTaskDate: values.cropNextTaskDate,
      });
    const payload: CreateFarmInput = {
      name: values.name.trim(),
      ...(values.ownerName.trim() ? { ownerName: values.ownerName.trim() } : {}),
      ...(values.ownerPhone.trim() ? { ownerPhone: values.ownerPhone.trim() } : {}),
      location: {
        type: 'Point',
        coordinates: [location.longitude, location.latitude],
      },
      locationSource: location.source,
      district: values.district,
      upazila: values.upazila,
      crop: {
        name: values.cropName.trim(),
        ...(values.variety.trim() ? { variety: values.variety.trim() } : {}),
        ...(values.plantingDate ? { plantingDate: values.plantingDate } : {}),
        ...(values.stage ? { stage: values.stage as CropStage } : {}),
      },
      crops: [
          ...(primaryCrop ? [primaryCrop] : []),
        ...extraCrops
          .map(toCropInput)
        .filter((entry): entry is FarmCropInput => entry !== null),
],
      ...(values.sizeInDecimal ? { sizeInDecimal: Number(values.sizeInDecimal) } : {}),
      ...(values.soilType.trim() ? { soilType: values.soilType.trim() } : {}),
      ...(values.soilPh || values.soilOrganicMatter || values.soilNitrogen || values.soilPhosphorus || values.soilPotassium || values.soilTestedAt || values.soilSourceNote.trim()
        ? {
            soilTest: {
              ...(values.soilPh ? { ph: Number(values.soilPh) } : {}),
              ...(values.soilOrganicMatter ? { organicMatterPercent: Number(values.soilOrganicMatter) } : {}),
              ...(values.soilNitrogen ? { nitrogenPpm: Number(values.soilNitrogen) } : {}),
              ...(values.soilPhosphorus ? { phosphorusPpm: Number(values.soilPhosphorus) } : {}),
              ...(values.soilPotassium ? { potassiumPpm: Number(values.soilPotassium) } : {}),
              ...(values.soilTestedAt ? { testedAt: values.soilTestedAt } : {}),
              ...(values.soilSourceNote.trim() ? { sourceNote: values.soilSourceNote.trim() } : {}),
            },
          }
        : {}),
      ...(values.waterSource.trim() ? { waterSource: values.waterSource.trim() } : {}),
      ...(values.notes.trim() ? { notes: values.notes.trim() } : {}),
    };
    try {
      const farm = await createFarm.mutateAsync(payload);
      setCreatedId(farm.id);
      toast({ description: t('wizard.successTitle'), variant: 'success' });
    } catch (error) {
      // Field-level server validation (details[]) under the exact
      // input; nested server paths map to wizard field names.
      const applied = applyServerFieldErrors(
        error,
        (field, message) => form.setError(field as keyof WizardValues, { message }),
        [
          'name', 'district', 'upazila', 'sizeInDecimal', 'cropName', 'variety',
          'plantingDate', 'stage', 'ownerName', 'ownerPhone', 'soilType',
          'waterSource', 'notes',
        ],
        {
          'crop.name': 'cropName',
          'crop.variety': 'variety',
          'crop.plantingDate': 'plantingDate',
          'crop.stage': 'stage',
        },
      );
      form.setError('root.server', {
        message: applied ? getApiErrorMessage(error, t) : t('wizard.saveError'),
      });
    }
  });

  const stepFieldsets = [
    {
      title: t('wizard.locationTitle'),
      body: t('wizard.locationBody'),
    },
    { title: t('wizard.cropTitle'), body: t('wizard.cropBody') },
    { title: t('wizard.soilTitle'), body: t('wizard.soilBody') },
    { title: t('wizard.reviewTitle'), body: t('wizard.reviewBody') },
  ];

  if (createdId) {
    return (
      <>
        <PageHeader title={t('wizard.successTitle')} description={t('wizard.successBody')} />
        <Card className="mx-auto max-w-2xl text-center">
          <CardContent className="p-8 sm:p-12">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <h2 className="text-xl">{t('wizard.successTitle')}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted-foreground">{t('wizard.successBody')}</p>
            <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
              <Button asChild>
                <Link to={`/app/farms/${createdId}`}>{t('wizard.goToFarm')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/app">{t('wizard.goToDashboard')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('wizard.title')}
        description={t('wizard.subtitle')}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/app">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('common.backToDashboard')}
            </Link>
          </Button>
        }
      />

      <div className="mx-auto max-w-3xl">
        <div className="mb-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span>{t('wizard.progress', { current: step + 1, total: TOTAL_STEPS })}</span>
            <span className="text-muted-foreground">{stepFieldsets[step].title}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={TOTAL_STEPS} aria-valuenow={step + 1}>
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }}
            />
          </div>
          <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label={t('wizard.subtitle')}>
            {[t('wizard.stepLocation'), t('wizard.stepCrop'), t('wizard.stepSoil'), t('wizard.stepReview')].map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    if (index < step) setStep(index);
                  }}
                  disabled={index > step}
                  aria-current={index === step ? 'step' : undefined}
                  className={cn(
                    'flex w-full flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-2xs font-semibold transition',
                    index === step ? 'text-primary' : index < step ? 'text-foreground hover:bg-muted' : 'text-muted-foreground/60',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-6 w-6 place-items-center rounded-full border text-2xs',
                      index < step
                        ? 'border-primary bg-primary text-primary-foreground'
                        : index === step
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-muted/50',
                    )}
                  >
                    {index < step ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{stepFieldsets[step].title}</CardTitle>
            <CardDescription>{stepFieldsets[step].body}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} noValidate>
              {stepError ? (
                <Alert variant="warning" className="mb-4">
                  {stepError}
                </Alert>
              ) : null}
              {form.formState.errors.root?.server?.message ? (
                <Alert variant="danger" className="mb-4" title={t('wizard.saveError')}>
                  {form.formState.errors.root.server.message}
                </Alert>
              ) : null}

              {step === 0 ? (
                <div className="space-y-5">
                  <div>
                    <Label htmlFor="farm-name">
                      {t('wizard.farmNameLabel')}
                      <RequiredMark />
                    </Label>
                    <Input
                      id="farm-name"
                      className="mt-1.5"
                      placeholder={t('wizard.farmNamePlaceholder')}
                      aria-invalid={Boolean(form.formState.errors.name)}
                      {...form.register('name')}
                    />
                    {form.formState.errors.name ? (
                      <FieldError>{form.formState.errors.name.message}</FieldError>
                    ) : (
                      <FieldHint>{t('wizard.farmNameHint')}</FieldHint>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="owner-name">{t('farm.owner.name')}</Label>
                    <Input
                        id="owner-name"
                      className="mt-1.5"
                      placeholder={t('farm.owner.name')}
                      aria-invalid={Boolean(form.formState.errors.ownerName)}
                      {...form.register('ownerName')}
                  />
                      {form.formState.errors.ownerName ? (
                    <FieldError>{form.formState.errors.ownerName.message}</FieldError>
                  ) : null}
                    </div>
                    <div>
                      <Label htmlFor="owner-phone">{t('farm.owner.phone')}</Label>
                      <Input
                          id="owner-phone"
                        type="tel"
                        className="mt-1.5"
                        placeholder={t('farm.owner.phone')}
                        aria-invalid={Boolean(form.formState.errors.ownerPhone)}
                        {...form.register('ownerPhone')}
                    />
                      {form.formState.errors.ownerPhone ? (
                    <FieldError>{form.formState.errors.ownerPhone.message}</FieldError>
              ) : null}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="district">
                        {t('wizard.districtLabel')}
                        <RequiredMark />
                      </Label>
                      <DistrictSelect
                        id="district"
                        name="district"
                        className="mt-1.5"
                        placeholder={t('wizard.districtPlaceholder')}
                        ariaInvalid={Boolean(form.formState.errors.district)}
                        value={selectedDistrictName}
                        onChange={(district) => {
                          form.setValue('district', district, {
                            shouldValidate: true,
                            shouldTouch: true,
                          });
                          // Upazila belongs to the old district; never keep it.
                          form.setValue('upazila', '');
                        }}
                        onBlur={() => void form.trigger('district')}
                      />
                      {form.formState.errors.district ? (
                        <FieldError>{form.formState.errors.district.message}</FieldError>
                      ) : null}
                    </div>
                    <div>
                      <Label htmlFor="upazila">
                        {t('wizard.upazilaLabel')}
                        <RequiredMark />
                      </Label>
                      <UpazilaSelect
                        id="upazila"
                        name="upazila"
                        className="mt-1.5"
                        district={selectedDistrictName}
                        placeholder={
                          selectedDistrict ? t('wizard.upazilaPlaceholder') : t('wizard.upazilaHint')
                        }
                        ariaInvalid={Boolean(form.formState.errors.upazila)}
                        value={form.watch('upazila')}
                        onChange={(upazila) =>
                          form.setValue('upazila', upazila, {
                            shouldValidate: true,
                            shouldTouch: true,
                          })
                        }
                        onBlur={() => void form.trigger('upazila')}
                      />
                      {form.formState.errors.upazila ? (
                        <FieldError>{form.formState.errors.upazila.message}</FieldError>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-sm font-semibold">
                        <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                        {t('wizard.coordinatesLabel')}
                      </p>
                      <Button type="button" variant="outline" size="sm" onClick={useGps} disabled={gpsState === 'loading'}>
                        {gpsState === 'loading' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {gpsState === 'loading' ? t('wizard.gpsLoading') : t('wizard.useGps')}
                      </Button>
                    </div>
                    <MapView
                      markers={
                        location
                          ? [
                              {
                                id: 'new-farm',
                                name: form.watch('name') || t('wizard.title'),
                                latitude: location.latitude,
                                longitude: location.longitude,
                                subtitle: selectedDistrict
                                  ? `${selectedDistrict.upazilas.find((u) => u.name === form.watch('upazila'))?.nameBn ?? ''} ${selectedDistrict.districtBn}`
                                  : BANGLADESH_HINT,
                                level: 'unknown',
                              },
                            ]
                          : []
                      }
                      center={location ? [location.latitude, location.longitude] : DEFAULT_CENTER}
                      zoom={location ? 12 : 7}
                      heightClass="h-[320px] sm:h-[360px]"
                      onPick={(latitude, longitude) => {
                        setLocation({ latitude, longitude, source: 'map' });
                        setLocationError(null);
                      }}
                      draggableId={location ? 'new-farm' : null}
                      onDragEnd={(_, latitude, longitude) => {
                        setLocation((current) =>
                          current ? { ...current, latitude, longitude, source: 'map' } : current,
                        );
                      }}
                      recenter={recenter}
                      autoFit={false}
                      ariaLabel={t('wizard.mapHint')}
                    />
                    <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
                      <p className="text-xs text-muted-foreground">{t('wizard.mapHint')}</p>
                      {location ? (
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                          <LocateFixed className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
                          {location.accuracy ? ` · ±${Math.round(location.accuracy)} m` : ''}
                        </p>
                      ) : null}
                    </div>
                    {selectedDistrict && location?.source === 'district' ? (
                      <FieldHint>{t('wizard.coordinatesHint')}</FieldHint>
                    ) : null}
                    {locationError ? <FieldError>{locationError}</FieldError> : null}
                    <p className="mt-2 rounded-lg bg-muted/50 px-3 py-2 text-2xs leading-5 text-muted-foreground">
                      {t('wizard.areaRiskNote')}
                    </p>
                  </div>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="crop-name">
                        {t('wizard.cropLabel')}
                        <RequiredMark />
                      </Label>
                      <SearchableSelect
                        id="crop-name"
                        name="cropName"
                        className="mt-1.5"
                        placeholder={t('wizard.cropPlaceholder')}
                        ariaInvalid={Boolean(form.formState.errors.cropName)}
                        options={cropOptions}
                        allowCustom
                        value={cropNameValue}
                        onChange={(cropName) =>
                          form.setValue('cropName', cropName, {
                            shouldValidate: true,
                            shouldTouch: true,
                          })
                        }
                        onBlur={() => void form.trigger('cropName')}
                      />
                      {form.formState.errors.cropName ? (
                        <FieldError>{form.formState.errors.cropName.message}</FieldError>
                      ) : null}
                    </div>
                    <div>
                      <Label htmlFor="variety">{t('wizard.varietyLabel')}</Label>
                      <Input
                        id="variety"
                        className="mt-1.5"
                        placeholder={t('wizard.varietyPlaceholder')}
                        {...form.register('variety')}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="planting-date">{t('wizard.plantingDateLabel')}</Label>
                      <Input
                        id="planting-date"
                        type="date"
                        max={today}
                        className="mt-1.5"
                        aria-invalid={Boolean(form.formState.errors.plantingDate)}
                        {...form.register('plantingDate')}
                      />
                      {form.formState.errors.plantingDate ? (
                        <FieldError>{form.formState.errors.plantingDate.message}</FieldError>
                      ) : null}
                    </div>
                    <div>
                      <Label htmlFor="crop-stage">{t('wizard.stageLabel')}</Label>
                      <Select id="crop-stage" className="mt-1.5" {...form.register('stage')}>
                        <option value="">{t('wizard.stageUnknown')}</option>
                        {(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as CropStage[]).map((stage) => (
                          <option key={stage} value={stage}>
                            {t(`cropStage.${stage}`)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="crop-area">{t('farm.crops.area')}</Label>
                      <div className="mt-1.5 flex gap-2">
                        <Input
                            id="crop-area"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          className="flex-1"
                          aria-invalid={Boolean(form.formState.errors.cropAreaValue)}
                          {...form.register('cropAreaValue')}
                      />
                      <Select id="crop-area-unit" className="w-32 shrink-0" {...form.register('cropAreaUnit')}>
                        {(['decimal', 'bigha'] as CropAreaUnit[]).map((unit) => (
                    <option key={unit} value={unit}>
                      {t(`units.${unit}`)}
                    </option>
              ))}
                      </Select>
                      </div>
                      {form.formState.errors.cropAreaValue ? (
                    <FieldError>{form.formState.errors.cropAreaValue.message}</FieldError>
              ) : null}
                    </div>
                    <div>
                      <Label htmlFor="crop-harvest">{t('farm.crops.expectedHarvest')}</Label>
                      <Input
                          id="crop-harvest"
                        type="date"
                        className="mt-1.5"
                        aria-invalid={Boolean(form.formState.errors.cropExpectedHarvestDate)}
                        {...form.register('cropExpectedHarvestDate')}
                    />
                      {form.formState.errors.cropExpectedHarvestDate ? (
                    <FieldError>{form.formState.errors.cropExpectedHarvestDate.message}</FieldError>
              ) : null}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="crop-next-task-type">{t('farm.crops.nextTaskType')}</Label>
                      <Select id="crop-next-task-type" className="mt-1.5" {...form.register('cropNextTaskType')}>
                          <option value="">{t('common.notAvailable')}</option>
                        {(['irrigation', 'fertilizer', 'pesticide', 'observation', 'other'] as CropTaskType[]).map((task) => (
                    <option key={task} value={task}>
                      {t(`cropTask.${task}`)}
                    </option>
            ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="crop-next-task-date">{t('farm.crops.nextTaskDate')}</Label>
                      <Input
                          id="crop-next-task-date"
                        type="date"
                        className="mt-1.5"
                        aria-invalid={Boolean(form.formState.errors.cropNextTaskDate)}
                        {...form.register('cropNextTaskDate')}
                    />
                      {form.formState.errors.cropNextTaskDate ? (
                    <FieldError>{form.formState.errors.cropNextTaskDate.message}</FieldError>
              ) : null}
                    </div>
                  </div>
              

 
          {selectedCatalogCrop ? (
                    <CropPlanningInsights cropKey={selectedCatalogCrop.key} />
                  ) : null}
          <div className="max-w-xs">
                    <Label htmlFor="size">{t('wizard.sizeLabel')}</Label>
                    <Input
                      id="size"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className="mt-1.5"
                      placeholder={t('wizard.sizePlaceholder')}
                      aria-invalid={Boolean(form.formState.errors.sizeInDecimal)}
                      {...form.register('sizeInDecimal')}
                    />
                    {form.formState.errors.sizeInDecimal ? (
                      <FieldError>{form.formState.errors.sizeInDecimal.message}</FieldError>
                    ) : null}
                  </div>
                  <div className="rounded-xl border border-border/70 p-4">
                    <h3 className="text-sm font-semibold">{t('wizard.moreCropsTitle')}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{t('wizard.moreCropsHint')}</p>
                    {extraCrops.map((extra, index) => (
                    <ExtraCropFields key={index} index={index} value={extra} cropOptions={cropOptions} onChange={updateExtraCrop} onRemove={removeExtraCrop} />
              ))}
                    {extraCrops.length < 10 ? (
                    <Button type="button" variant="outline" size="sm" className="mt-4" onClick={addExtraCrop}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      {t('farm.crops.add')}
                    </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="soil">{t('wizard.soilLabel')}</Label>
                      <SearchableSelect
                        id="soil"
                        name="soilType"
                        className="mt-1.5"
                        placeholder={t('wizard.soilPlaceholder')}
                        options={SOIL_TYPES.map((value) => ({
                          value,
                          label: t(`soilTypes.${value}`),
                          searchText: value,
                        }))}
                        allowCustom
                        value={form.watch('soilType')}
                        onChange={(soilType) => form.setValue('soilType', soilType)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="water">{t('wizard.waterLabel')}</Label>
                      <SearchableSelect
                        id="water"
                        name="waterSource"
                        className="mt-1.5"
                        placeholder={t('wizard.waterPlaceholder')}
                        options={WATER_SOURCES.map((value) => ({
                          value,
                          label: t(`waterSources.${value}`),
                          searchText: value,
                        }))}
                        allowCustom
                        value={form.watch('waterSource')}
                        onChange={(waterSource) => form.setValue('waterSource', waterSource)}
                      />
                    </div>
                  </div>

                  <details className="rounded-xl border border-border/70 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">
                      {t('wizard.soilTestTitle')}
                    </summary>
                    <p className="mt-1 text-xs text-muted-foreground">{t('wizard.soilTestHint')}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="soil-ph">{t('wizard.soilTest.ph')}</Label>
                        <Input id="soil-ph" type="number" min="0" step="0.1" className="mt-1.5" {...form.register('soilPh')} />
                      </div>
                      <div>
                        <Label htmlFor="soil-om">{t('wizard.soilTest.organicMatter')}</Label>
                        <Input id="soil-om" type="number" min="0" step="0.01" className="mt-1.5" {...form.register('soilOrganicMatter')} />
                      </div>
                      <div>
                        <Label htmlFor="soil-n">{t('wizard.soilTest.nitrogen')}</Label>
                        <Input id="soil-n" type="number" min="0" step="0.1" className="mt-1.5" {...form.register('soilNitrogen')} />
                      </div>
                      <div>
                        <Label htmlFor="soil-p">{t('wizard.soilTest.phosphorus')}</Label>
                        <Input id="soil-p" type="number" min="0" step="0.1" className="mt-1.5" {...form.register('soilPhosphorus')} />
                      </div>
                      <div>
                        <Label htmlFor="soil-k">{t('wizard.soilTest.potassium')}</Label>
                        <Input id="soil-k" type="number" min="0" step="0.1" className="mt-1.5" {...form.register('soilPotassium')} />
                      </div>
                      <div>
                        <Label htmlFor="soil-tested-at">{t('wizard.soilTest.testedAt')}</Label>
                        <Input id="soil-tested-at" type="date" max={today} className="mt-1.5" {...form.register('soilTestedAt')} />
                      </div>
                      <div className="sm:col-span-2">
                        <Label htmlFor="soil-source">{t('wizard.soilTest.sourceNote')}</Label>
                        <Input id="soil-source" type="text" maxLength={200} placeholder={t('wizard.soilTest.sourceNotePlaceholder')} className="mt-1.5" {...form.register('soilSourceNote')} />
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{t('wizard.soilTestSourceHint')}</p>
                  </details>

                  <div>
                    <Label htmlFor="notes">{t('wizard.notesLabel')}</Label>
                    <Textarea
                      id="notes"
                      className="mt-1.5"
                      rows={4}
                      maxLength={1000}
                      placeholder={t('wizard.notesPlaceholder')}
                      {...form.register('notes')}
                    />
                    <FieldHint>{t('common.optional')}</FieldHint>
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-4">
                  <dl className="divide-y divide-border rounded-xl border border-border bg-muted/20 px-4">
                    {[
                      { label: t('wizard.farmNameLabel'), value: form.watch('name') },
                  { label: t('farm.owner.name'), value: form.watch('ownerName') || t('common.notAvailable') },
                  { label: t('farm.owner.phone'), value: form.watch('ownerPhone') || t('common.notAvailable') },
                      {
                        label: t('wizard.coordinatesLabel'),
                        value: location
                          ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
                          : t('common.notAvailable'),
                      },
                      {
                        label: `${t('wizard.upazilaLabel')}, ${t('wizard.districtLabel')}`,
                        value: `${form.watch('upazila')}, ${form.watch('district')}`,
                      },
                      {
                        label: t('wizard.cropLabel'),
                        value: [form.watch('cropName'), form.watch('variety'), ...extraCrops.map((extra) => extra.name)].filter(Boolean).join(' · '),
                      },
                      {
                        label: t('wizard.stageLabel'),
                        value: form.watch('stage')
                          ? t(`cropStage.${form.watch('stage')}`)
                          : t('wizard.stageUnknown'),
                      },
                      {
                        label: t('wizard.plantingDateLabel'),
                        value: form.watch('plantingDate') || t('common.notAvailable'),
                      },
                      {
                        label: t('wizard.sizeLabel'),
                        value: form.watch('sizeInDecimal')
                          ? `${form.watch('sizeInDecimal')} ${t('units.decimal')}`
                          : t('common.notAvailable'),
                      },
                      {
                        label: t('wizard.soilLabel'),
                        value: soilTypeLabel(t, form.watch('soilType'), t('common.notAvailable')),
                      },
                      {
                        label: t('wizard.waterLabel'),
                        value: waterSourceLabel(t, form.watch('waterSource'), t('common.notAvailable')),
                      },
                      {
                        label: t('wizard.notesLabel'),
                        value: form.watch('notes') || t('common.notAvailable'),
                      },
                    ].map((row) => (
                      <div key={row.label} className="flex items-start justify-between gap-4 py-3 text-sm">
                        <dt className="text-muted-foreground">{row.label}</dt>
                        <dd className="max-w-[60%] break-words text-end font-semibold">{row.value}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <h3 className="text-sm font-semibold">{t('wizard.consentTitle')}</h3>
                    <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t('wizard.consentText')}</p>
                    <Checkbox
                      className="mt-3"
                      label={t('wizard.consentCheckbox')}
                      aria-invalid={Boolean(form.formState.errors.consent)}
                      {...form.register('consent')}
                    />
                    {form.formState.errors.consent ? (
                      <FieldError>{form.formState.errors.consent.message}</FieldError>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={goBack} disabled={step === 0}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  {t('common.back')}
                </Button>
                {step < TOTAL_STEPS - 1 ? (
                  <Button type="button" onClick={goNext}>
                    {t('common.next')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button type="submit" loading={createFarm.isPending} loadingLabel={t('wizard.saving')}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {t('wizard.submit')}
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-2xs text-muted-foreground">
          <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
          {t('wizard.subtitle')}
        </p>
      </div>

      {districtsQuery.error ? (
        <Alert variant="warning" className="mx-auto mt-4 max-w-3xl" title={t('errors.genericTitle')}>
          {t('wizard.areaRiskNote')}
        </Alert>
      ) : null}

      {districtsQuery.isPending ? (
        <p className="mt-2 text-center text-xs text-muted-foreground" role="status">
          {t('common.loading')}
        </p>
      ) : null}
    </>
  );
}

interface ExtraCropForm {
  name: string;
  variety: string;
  areaValue: string;
  areaUnit: string;
  plantingDate: string;
  stage: string;
  expectedHarvestDate: string;
  nextTaskType: string;
  nextTaskDate: string;
}

const EMPTY_EXTRA_CROP: ExtraCropForm = {
  name: '',
  variety: '',
  areaValue: '',
  areaUnit: 'decimal',
  plantingDate: '',
  stage: '',
  expectedHarvestDate: '',
  nextTaskType: '',
  nextTaskDate: '',
};

function toCropInput(entry: ExtraCropForm): FarmCropInput | null {
  const name = entry.name.trim();
  if (!name) return null;
  const variety = entry.variety.trim();
  return {
    name,
    ...(variety ? { variety } : {}),
    ...(entry.areaValue ? { areaValue: Number(entry.areaValue) } : {}),
    ...(entry.areaUnit ? { areaUnit: entry.areaUnit as CropAreaUnit } : {}),
    ...(entry.plantingDate ? { plantingDate: entry.plantingDate } : {}),
    ...(entry.stage ? { stage: entry.stage as CropStage } : {}),
    ...(entry.expectedHarvestDate ? { expectedHarvestDate: entry.expectedHarvestDate } : {}),
    ...(entry.nextTaskType && entry.nextTaskDate
      ? { nextTask: { type: entry.nextTaskType as CropTaskType, date: entry.nextTaskDate } }
      : {}),
  };
}

function ExtraCropFields({
  index,
  value,
  cropOptions,
  onChange,
  onRemove,
}: {
  index: number;
  value: ExtraCropForm;
  cropOptions: SearchableOption[];
  onChange: (index: number, field: keyof ExtraCropForm, value: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useTranslation();
  const prefix = `extra-crop-${index}`;
  return (
    <div className="mt-4 space-y-4 rounded-xl border border-border/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{t('wizard.extraCropLabel', { index: index + 1 })}</h4>
        <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(index)}>
          {t('common.delete')}
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${prefix}-name`}>{t('farm.crops.name')}</Label>
          <SearchableSelect
            id={`${prefix}-name`}
            className="mt-1.5"
            placeholder={t('wizard.cropPlaceholder')}
            options={cropOptions}
            allowCustom
            value={value.name}
            onChange={(name) => onChange(index, 'name', name)}
          />
        </div>
        <div>
          <Label htmlFor={`${prefix}-variety`}>{t('farm.crops.variety')}</Label>
          <Input
            id={`${prefix}-variety`}
            className="mt-1.5"
            value={value.variety}
            onChange={(event) => onChange(index, 'variety', event.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${prefix}-planting-date`}>{t('common.plantingDate')}</Label>
          <Input
            id={`${prefix}-planting-date`}
            type="date"
            className="mt-1.5"
            value={value.plantingDate}
            onChange={(event) => onChange(index, 'plantingDate', event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor={`${prefix}-stage`}>{t('farm.crops.stage')}</Label>
          <Select
            id={`${prefix}-stage`}
            className="mt-1.5"
            value={value.stage}
            onChange={(event) => onChange(index, 'stage', event.target.value)}
          >
            <option value="">{t('wizard.stageUnknown')}</option>
            {(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as CropStage[]).map((stage) => (
              <option key={stage} value={stage}>
                {t(`cropStage.${stage}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${prefix}-area`}>{t('farm.crops.area')}</Label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id={`${prefix}-area`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className="flex-1"
              value={value.areaValue}
              onChange={(event) => onChange(index, 'areaValue', event.target.value)}
            />
            <Select
              id={`${prefix}-area-unit`}
              className="w-32 shrink-0"
              value={value.areaUnit}
              onChange={(event) => onChange(index, 'areaUnit', event.target.value)}
            >
              {(['decimal', 'bigha'] as CropAreaUnit[]).map((unit) => (
                <option key={unit} value={unit}>
                  {t(`units.${unit}`)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor={`${prefix}-harvest`}>{t('farm.crops.expectedHarvest')}</Label>
          <Input
            id={`${prefix}-harvest`}
            type="date"
            className="mt-1.5"
            value={value.expectedHarvestDate}
            onChange={(event) => onChange(index, 'expectedHarvestDate', event.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${prefix}-next-task-type`}>{t('farm.crops.nextTaskType')}</Label>
          <Select
            id={`${prefix}-next-task-type`}
            className="mt-1.5"
            value={value.nextTaskType}
            onChange={(event) => onChange(index, 'nextTaskType', event.target.value)}
          >
            <option value="">{t('common.notAvailable')}</option>
            {(['irrigation', 'fertilizer', 'pesticide', 'observation', 'other'] as CropTaskType[]).map((task) => (
              <option key={task} value={task}>
                {t(`cropTask.${task}`)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${prefix}-next-task-date`}>{t('farm.crops.nextTaskDate')}</Label>
          <Input
            id={`${prefix}-next-task-date`}
            type="date"
            className="mt-1.5"
            value={value.nextTaskDate}
            onChange={(event) => onChange(index, 'nextTaskDate', event.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
