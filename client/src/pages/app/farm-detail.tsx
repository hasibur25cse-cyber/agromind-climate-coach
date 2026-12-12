import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  CalendarDays,
  FlaskConical,
  History,
  MapPin,
  Pencil,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Sprout,
  Trash2,
  TrendingUp,
  Droplets,
  Ruler,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { OfficerContactCard } from './OfficerContactCard';
import { useDeleteFarm, useFarm, useUpdateFarm } from '@/api/hooks';
import type { SoilTest } from '@/api/types';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useToast } from '@/providers/ToastProvider';
import { formatDate, formatNumber } from '@/lib/utils';
import { RiskTab } from './tabs/RiskTab';
import { AdviceTab } from './tabs/AdviceTab';
import { BacktestTab } from './tabs/BacktestTab';
import { ImpactTab } from './tabs/ImpactTab';
import { RotationTab } from './tabs/RotationTab';
import { FertilizerTab } from './tabs/FertilizerTab';
import { FarmCropsSection } from './FarmCropsSection';
import { FarmNdviCard } from './FarmNdviCard';
import { FarmAnomalyCard } from '@/components/domain/viz/InsightsCards';
import { FarmLedgerCard } from './FarmLedgerCard';
import { useAuth } from '@/providers/AuthProvider';

const validTabs = ['risk', 'advice', 'backtest', 'impact', 'rotation', 'fertilizer'] as const;
type FarmTab = (typeof validTabs)[number];

function SoilTestDialog({
  farmId,
  current,
  open,
  onOpenChange,
}: {
  farmId: string;
  current?: SoilTest | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const updateFarm = useUpdateFarm(farmId);
  const [values, setValues] = useState({
    ph: current?.ph?.toString() ?? '',
    organicMatterPercent: current?.organicMatterPercent?.toString() ?? '',
    nitrogenPpm: current?.nitrogenPpm?.toString() ?? '',
    phosphorusPpm: current?.phosphorusPpm?.toString() ?? '',
    potassiumPpm: current?.potassiumPpm?.toString() ?? '',
    testedAt: current?.testedAt ? current.testedAt.slice(0, 10) : '',
  });

  useEffect(() => {
    if (!open) return;
    setValues({
      ph: current?.ph?.toString() ?? '',
      organicMatterPercent: current?.organicMatterPercent?.toString() ?? '',
      nitrogenPpm: current?.nitrogenPpm?.toString() ?? '',
      phosphorusPpm: current?.phosphorusPpm?.toString() ?? '',
      potassiumPpm: current?.potassiumPpm?.toString() ?? '',
      testedAt: current?.testedAt ? current.testedAt.slice(0, 10) : '',
    });
  }, [current, open]);

  const set = (key: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) =>
    setValues((previous) => ({ ...previous, [key]: event.target.value }));

  const save = async () => {
    const soilTest: SoilTest = {
      ...(values.ph ? { ph: Number(values.ph) } : {}),
      ...(values.organicMatterPercent ? { organicMatterPercent: Number(values.organicMatterPercent) } : {}),
      ...(values.nitrogenPpm ? { nitrogenPpm: Number(values.nitrogenPpm) } : {}),
      ...(values.phosphorusPpm ? { phosphorusPpm: Number(values.phosphorusPpm) } : {}),
      ...(values.potassiumPpm ? { potassiumPpm: Number(values.potassiumPpm) } : {}),
      ...(values.testedAt ? { testedAt: values.testedAt } : {}),
    };

    try {
      await updateFarm.mutateAsync({ soilTest });
      toast({ description: t('farm.soilTestSaved'), variant: 'success' });
      onOpenChange(false);
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.soilTestTitle')}</DialogTitle>
          <DialogDescription>{t('wizard.soilTestHint')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="edit-soil-ph">{t('wizard.soilTest.ph')}</Label>
            <Input id="edit-soil-ph" type="number" min="0" max="14" step="0.1" value={values.ph} onChange={set('ph')} />
          </div>
          <div>
            <Label htmlFor="edit-soil-om">{t('wizard.soilTest.organicMatter')}</Label>
            <Input id="edit-soil-om" type="number" min="0" step="0.01" value={values.organicMatterPercent} onChange={set('organicMatterPercent')} />
          </div>
          <div>
            <Label htmlFor="edit-soil-n">{t('wizard.soilTest.nitrogen')}</Label>
            <Input id="edit-soil-n" type="number" min="0" step="0.1" value={values.nitrogenPpm} onChange={set('nitrogenPpm')} />
          </div>
          <div>
            <Label htmlFor="edit-soil-p">{t('wizard.soilTest.phosphorus')}</Label>
            <Input id="edit-soil-p" type="number" min="0" step="0.1" value={values.phosphorusPpm} onChange={set('phosphorusPpm')} />
          </div>
          <div>
            <Label htmlFor="edit-soil-k">{t('wizard.soilTest.potassium')}</Label>
            <Input id="edit-soil-k" type="number" min="0" step="0.1" value={values.potassiumPpm} onChange={set('potassiumPpm')} />
          </div>
          <div>
            <Label htmlFor="edit-soil-tested-at">{t('wizard.soilTest.testedAt')}</Label>
            <Input id="edit-soil-tested-at" type="date" value={values.testedAt} onChange={set('testedAt')} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('wizard.soilTestSourceHint')}</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button onClick={save} loading={updateFarm.isPending} loadingLabel={t('common.saving')}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FarmDetailPage() {
  const { t, i18n } = useTranslation();
  const { farmId } = useParams<{ farmId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [soilTestOpen, setSoilTestOpen] = useState(false);
  const [gpsUpdating, setGpsUpdating] = useState(false);

  const { user } = useAuth();
  const farmQuery = useFarm(farmId);
  const deleteFarm = useDeleteFarm();
  const updateFarm = useUpdateFarm(farmId ?? '');
  const farm = farmQuery.data;
  const handleGpsUpdate = () => {
    if (!farm || !('geolocation' in navigator)) {
      toast({ description: t('wizard.gpsUnsupported'), variant: 'error' });
      return;
    }
    setGpsUpdating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        if (longitude < 88 || longitude > 93 || latitude < 20.5 || latitude > 27) {
          setGpsUpdating(false);
          toast({ description: t('wizard.gpsOutOfBounds'), variant: 'error' });
          return;
        }
        try {
          await updateFarm.mutateAsync({
            location: { type: 'Point', coordinates: [longitude, latitude] },
            locationSource: 'gps',
          });
          toast({ description: t('farm.location.updated'), variant: 'success' });
        } catch {
          toast({ description: t('farm.location.updateFailed'), variant: 'error' });
        } finally {
          setGpsUpdating(false);
        }
      },
      () => {
        setGpsUpdating(false);
        toast({ description: t('wizard.gpsDenied'), variant: 'error' });
      },
      { enableHighAccuracy: true, timeout: 15000 },
  );
  };
  const requestedTab = searchParams.get('tab');
  const tab: FarmTab = validTabs.includes(requestedTab as FarmTab) ? (requestedTab as FarmTab) : 'risk';

  usePageTitle(farm?.name ?? t('farm.title'));

  const onTabChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { replace: true });
  };

  const handleDelete = async () => {
    if (!farm) return;
    try {
      await deleteFarm.mutateAsync(farm.id);
      toast({ description: t('farm.deleteSuccess'), variant: 'success' });
      navigate('/app', { replace: true });
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  if (farmQuery.isPending) return <PageSkeleton />;

  if (farmQuery.error || !farm) {
    return (
      <>
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link to="/app">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('common.backToDashboard')}
          </Link>
        </Button>
        <ErrorState
          error={farmQuery.error}
          title={t('farm.notFoundTitle')}
          description={t('farm.notFoundBody')}
          onRetry={farmQuery.error ? () => farmQuery.refetch() : undefined}
        />
      </>
    );
  }

  return (
    <>
      <div className="relative mb-5 overflow-hidden rounded-2xl bg-banner p-4 text-banner-foreground shadow-sm sm:p-5">
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-accent/70"
          aria-hidden="true"
        />
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ms-2 mb-2 text-banner-foreground hover:bg-banner-foreground/10 hover:text-banner-foreground"
        >
          <Link to="/app">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('common.backToDashboard')}
          </Link>
        </Button>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl tracking-[-0.025em] sm:text-4xl">{farm.name}</h1>
              <Badge variant="outline" className="gap-1 border-banner-foreground/30 bg-banner-foreground/10 text-banner-foreground">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {farm.upazila}, {farm.district}
              </Badge>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-banner-foreground/85">
              <span className="inline-flex items-center gap-1.5">
                <Sprout className="h-4 w-4" aria-hidden="true" />
                {farm.crop.name}
                {farm.crop.variety ? ` (${farm.crop.variety})` : ''}
              </span>
              {farm.crop.stage ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  {t(`cropStage.${farm.crop.stage}`)}
                </span>
              ) : null}
              {farm.crop.plantingDate ? (
                <span>
                  {t('common.plantingDate')}: {formatDate(farm.crop.plantingDate, i18n.language)}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/app/farms/${farm.id}/report`}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {t('report.open')}
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSoilTestOpen(true)}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {t('farm.editFarm')}
            </Button>
            <SoilTestDialog
              farmId={farm.id}
              current={farm.soilTest}
              open={soilTestOpen}
              onOpenChange={setSoilTestOpen}
            />
            <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
              <DialogTrigger asChild>
                <Button variant="danger" size="sm">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('farm.deleteFarm')}
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('farm.deleteConfirmTitle')}</DialogTitle>
                  <DialogDescription>{t('farm.deleteConfirmBody')}</DialogDescription>
                </DialogHeader>
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-sm font-semibold">{farm.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {farm.upazila}, {farm.district} · {farm.crop.name}
                  </p>
                </div>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">{t('common.cancel')}</Button>
                  </DialogClose>
                  <Button
                    variant="danger"
                    onClick={handleDelete}
                    loading={deleteFarm.isPending}
                    loadingLabel={t('common.saving')}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t('farm.deleteConfirmAction')}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <div className="mb-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Ruler,
            tileClassName: 'bg-primary-soft text-primary ring-primary/15',
            cardClassName: 'border-primary/25 bg-gradient-to-br from-primary-soft/50 to-card',
            label: t('common.size'),
            value:
              farm.sizeInDecimal !== null && farm.sizeInDecimal !== undefined
                ? `${formatNumber(farm.sizeInDecimal, i18n.language)} ${t('units.decimal')}`
                : t('common.notAvailable'),
          },
          { icon: Sprout, label: t('common.soil'), value: farm.soilType ?? t('common.notAvailable'), tileClassName: 'bg-clay-soft text-clay ring-clay/20', cardClassName: 'border-clay/25 bg-gradient-to-br from-clay-soft/60 to-card' },
          { icon: Droplets, label: t('common.water'), value: farm.waterSource ?? t('common.notAvailable'), tileClassName: 'bg-water-soft text-water ring-water/20', cardClassName: 'border-water/25 bg-gradient-to-br from-water-soft/50 to-card' },
          { icon: CalendarDays, label: t('common.createdAt'), value: formatDate(farm.createdAt, i18n.language), tileClassName: 'bg-warning-soft text-warning ring-warning/20', cardClassName: 'border-warning/25 bg-gradient-to-br from-warning-soft/50 to-card' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className={`premium-card-hover ${item.cardClassName}`}>
              <CardContent className="flex items-center gap-3 p-3.5">
                <span className={`icon-tile h-9 w-9 ring-1 ${item.tileClassName}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{item.label}</p>
                  <p className="mt-0.5 truncate text-sm font-semibold" title={item.value}>
                    {item.value}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary-soft/60 to-card px-4 py-3 shadow-xs">
      <span className="inline-flex min-w-0 items-center gap-2 text-sm">
      <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="font-semibold">{t('farm.location.label')}</span>
        <span className="text-muted-foreground">
          {t(`farm.location.${farm.locationSource ?? 'district'}`)}
          {' · '}
          {farm.location.coordinates[1].toFixed(4)}, {farm.location.coordinates[0].toFixed(4)}          
    </span>
      </span>
        <Button
          variant="outline"
          size="sm"
          onClick={handleGpsUpdate}
          disabled={gpsUpdating || updateFarm.isPending}
          loading={gpsUpdating || updateFarm.isPending}
          loadingLabel={t('farm.location.updating')}
          >
        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          {t('farm.location.updateWithGps')}
        </Button>
      </div>

      <OfficerContactCard farmId={farm.id} />
      {farm.soilTest ? (
        <div className="mb-5 rounded-2xl border border-border/80 bg-gradient-to-r from-sand/50 to-card px-4 py-3.5 text-sm shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              {t('wizard.soilTestTitle')}
            </span>
            {farm.soilTest.testedAt ? (
              <span className="text-xs text-muted-foreground">
                {formatDate(farm.soilTest.testedAt, i18n.language)}
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {farm.soilTest.ph !== undefined ? <span>{t('wizard.soilTest.ph')}: {farm.soilTest.ph}</span> : null}
            {farm.soilTest.organicMatterPercent !== undefined ? (
              <span>{t('wizard.soilTest.organicMatter')}: {farm.soilTest.organicMatterPercent}</span>
            ) : null}
            {farm.soilTest.nitrogenPpm !== undefined ? (
              <span>{t('wizard.soilTest.nitrogen')}: {farm.soilTest.nitrogenPpm}</span>
            ) : null}
            {farm.soilTest.phosphorusPpm !== undefined ? (
              <span>{t('wizard.soilTest.phosphorus')}: {farm.soilTest.phosphorusPpm}</span>
            ) : null}
            {farm.soilTest.potassiumPpm !== undefined ? (
              <span>{t('wizard.soilTest.potassium')}: {farm.soilTest.potassiumPpm}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {farm.notes ? (
        <div className="mb-5 rounded-2xl border border-border/80 bg-card/70 px-4 py-3.5 text-sm shadow-xs">
          <span className="font-semibold">{t('common.notes')}: </span>
          <span className="text-muted-foreground">{farm.notes}</span>
        </div>
      ) : null}
      <FarmCropsSection farm={farm} />
      <FarmNdviCard farmId={farm.id} />
      <FarmAnomalyCard farmId={farm.id} />
      <FarmLedgerCard farmId={farm.id} canWrite={Boolean(user && user.id === farm.owner)} />

      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList aria-label={t('farm.tabsLabel')}>
          <TabsTrigger value="risk" className="hover:bg-tab-risk-soft hover:text-tab-risk data-[state=active]:bg-tab-risk data-[state=active]:text-white data-[state=active]:ring-tab-risk/40">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabRisk')}
          </TabsTrigger>
          <TabsTrigger value="advice" className="hover:bg-tab-advice-soft hover:text-tab-advice data-[state=active]:bg-tab-advice data-[state=active]:text-white data-[state=active]:ring-tab-advice/40">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabAdvice')}
          </TabsTrigger>
          <TabsTrigger value="backtest" className="hover:bg-tab-backtest-soft hover:text-tab-backtest data-[state=active]:bg-tab-backtest data-[state=active]:text-white data-[state=active]:ring-tab-backtest/40">
            <History className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabBacktest')}
          </TabsTrigger>
          <TabsTrigger value="impact" className="hover:bg-tab-impact-soft hover:text-tab-impact data-[state=active]:bg-tab-impact data-[state=active]:text-white data-[state=active]:ring-tab-impact/40">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabImpact')}
          </TabsTrigger>
          <TabsTrigger value="rotation" className="hover:bg-tab-rotation-soft hover:text-tab-rotation data-[state=active]:bg-tab-rotation data-[state=active]:text-white data-[state=active]:ring-tab-rotation/40">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabRotation')}
          </TabsTrigger>
          <TabsTrigger value="fertilizer" className="hover:bg-tab-fertilizer-soft hover:text-tab-fertilizer data-[state=active]:bg-tab-fertilizer data-[state=active]:text-white data-[state=active]:ring-tab-fertilizer/40">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            {t('farm.tabFertilizer')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="risk" className="rounded-3xl border border-tab-risk/20 bg-tab-risk-soft/25 p-4 sm:p-5">
          <RiskTab farm={farm} />
        </TabsContent>
        <TabsContent value="advice" className="rounded-3xl border border-tab-advice/20 bg-tab-advice-soft/25 p-4 sm:p-5">
          <AdviceTab farm={farm} />
        </TabsContent>
        <TabsContent value="backtest" className="rounded-3xl border border-tab-backtest/20 bg-tab-backtest-soft/25 p-4 sm:p-5">
          <BacktestTab farm={farm} />
        </TabsContent>
        <TabsContent value="impact" className="rounded-3xl border border-tab-impact/20 bg-tab-impact-soft/25 p-4 sm:p-5">
          <ImpactTab farm={farm} />
        </TabsContent>
        <TabsContent value="rotation" className="rounded-3xl border border-tab-rotation/20 bg-tab-rotation-soft/25 p-4 sm:p-5">
          <RotationTab farm={farm} />
        </TabsContent>
        <TabsContent value="fertilizer" className="rounded-3xl border border-tab-fertilizer/20 bg-tab-fertilizer-soft/25 p-4 sm:p-5">
          <FertilizerTab farm={farm} />
        </TabsContent>
      </Tabs>
    </>
  );
}
