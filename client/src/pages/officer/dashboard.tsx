import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Download,
  MapPin,
  Search,
  Sprout,
  Users,
  X,
  AlertTriangle,
  ClipboardList,
  Mail,
  MessageSquareText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { OfficerInbox } from './OfficerInbox';
import { OfficerAssistantCard } from './OfficerAssistantCard';
import { AnnouncementForm } from '@/components/domain/AnnouncementForm';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PageHeader, EmptyState, ErrorState, ActivationState, PageSkeleton } from '@/components/common/States';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { RiskBadge } from '@/components/common/RiskBadge';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { DistrictRiskChartCard } from '@/components/domain/viz/VizCards';
import { OfficerSegmentsCard } from '@/components/domain/viz/InsightsCards';
import { OfficerAnalyticsCard, WeatherIndexCard } from '@/components/domain/viz/AnalyticsCards';
import MapView, { type MapMarker } from '@/components/domain/MapView';
import { useAreaRisk, useFarms, useFarmRisks, useOfficerAnalytics, useOfficerThreads } from '@/api/hooks';
import { useDistricts } from '@/api/hooks';
import { districtLabel, resolveDistrictLang, sortDistrictsByName } from '@/lib/districts';
import { useOfficerFarmSummary } from '@/api/hooks';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { displayCrops } from '@/lib/crops';
import { downloadCsv, formatDate, formatDateTime, formatNumber, formatPhone } from '@/lib/utils';
import type { Farm } from '@/api/types';

export default function OfficerDashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [district, setDistrict] = useState(user?.district ?? '');
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('all');
  const [selectedFarm, setSelectedFarm] = useState<Farm | null>(null);
  usePageTitle(t('officer.title'));

  const farmsQuery = useFarms(1, 100, district || undefined);
  const districtsQuery = useDistricts();
  const areaRiskQuery = useAreaRisk(district || undefined);
  const farmRisksQuery = useFarmRisks(district || undefined);
  const summaryQuery = useOfficerFarmSummary(selectedFarm?.id, Boolean(selectedFarm));
  const threadsQuery = useOfficerThreads();
  const analyticsQuery = useOfficerAnalytics();
  const scrollToId = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const summary = summaryQuery.data ?? null;
  const drawerFarm = summary?.farm ?? selectedFarm;
  const drawerCrops = drawerFarm ? displayCrops(drawerFarm) : [];

  const isOfficer = user?.role === 'officer';
  const districtList = districtsQuery.data?.districts ?? [];
  const canonicalUserDistrict = useMemo(() => {
    if (!isOfficer || !user?.district) return '';
    const target = user.district.trim().toLowerCase();
    const match = districtList.find(
      (item) => item.district.trim().toLowerCase() === target || item.districtBn === user.district!.trim(),
    );
    return match?.district ?? user.district.trim();
  }, [districtList, isOfficer, user?.district]);

  useEffect(() => {
    if (canonicalUserDistrict) setDistrict(canonicalUserDistrict);
  }, [canonicalUserDistrict]);

  const districtOptions = useMemo(() => {
    if (!isOfficer) return sortDistrictsByName(districtList, resolveDistrictLang(i18n.language));
    if (!canonicalUserDistrict) return [];
    const own = districtList.find((item) => item.district === canonicalUserDistrict);
    return own ? [own] : [{ district: canonicalUserDistrict, districtBn: canonicalUserDistrict, upazilas: [] }];
  }, [canonicalUserDistrict, districtList, isOfficer, i18n.language]);

  const farms = farmsQuery.data?.data ?? [];
  const riskByFarm = useMemo(
    () => new Map((farmRisksQuery.data ?? []).map((risk) => [risk.farmId, risk])),
    [farmRisksQuery.data],
  );
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return farms.filter((farm) => {
      const level = riskByFarm.get(farm.id)?.highestRiskLevel ?? 'unknown';
      if (riskFilter !== 'all' && level !== riskFilter) return false;
      if (!query) return true;
      return (
        farm.name.toLowerCase().includes(query) ||
        farm.district.toLowerCase().includes(query) ||
        farm.upazila.toLowerCase().includes(query) ||
        farm.crop.name.toLowerCase().includes(query)
      );
    });
  }, [farms, search, riskFilter, riskByFarm]);

  const cropCount = useMemo(() => new Set(farms.map((farm) => farm.crop.name)).size, [farms]);
  const farmerCount = useMemo(() => new Set(farms.map((farm) => farm.owner)).size, [farms]);
  const markers: MapMarker[] = useMemo(
    () =>
      filtered
        .filter((farm) => farm.location?.coordinates?.length === 2)
        .map((farm) => {
          const level = riskByFarm.get(farm.id)?.highestRiskLevel ?? 'unknown';
          return {
            id: farm.id,
            name: farm.name,
            latitude: farm.location.coordinates[1],
            longitude: farm.location.coordinates[0],
            subtitle: `${farm.upazila}, ${farm.district}`,
            detail: farm.crop.name,
            level,
            riskLabel: t(`riskLevel.${level}`),
          };
        }),
    [filtered, riskByFarm, t],
  );

  const handleExport = () => {
    if (filtered.length === 0) {
      toast({ description: t('officer.csvEmpty'), variant: 'warning' });
      return;
    }
    const headers = {
      farm: t('common.farm'),
      owner: t('common.owner'),
      district: t('common.district'),
      upazila: t('common.upazila'),
      crop: t('common.crop'),
      variety: t('wizard.varietyLabel'),
      stage: t('common.stage'),
      size: t('common.size'),
      risk: t('common.risk'),
      created: t('common.createdAt'),
    };
    const rows = filtered.map((farm) => ({
      [headers.farm]: farm.name,
      [headers.owner]: farm.owner,
      [headers.district]: farm.district,
      [headers.upazila]: farm.upazila,
      [headers.crop]: farm.crop.name,
      [headers.variety]: farm.crop.variety ?? '',
      [headers.stage]: farm.crop.stage ? t(`cropStage.${farm.crop.stage}`) : '',
      [headers.size]: farm.sizeInDecimal ?? '',
      [headers.risk]: t(`riskLevel.${riskByFarm.get(farm.id)?.highestRiskLevel ?? 'unknown'}`),
      [headers.created]: formatDate(farm.createdAt, i18n.language),
    }));
    downloadCsv(`agromind-farms-${new Date().toISOString().slice(0, 10)}.csv`, rows, Object.values(headers));
    toast({ description: t('officer.csvSuccess'), variant: 'success' });
  };

  const riskCounts = areaRiskQuery.data?.farmsAtRisk;

  return (
    <>
      <PageHeader
        eyebrow={user?.district ? `${t('common.district')}: ${user.district}` : undefined}
        title={t('officer.title')}
        description={t('officer.subtitle')}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('officer.csvExport')}
            </Button>
          </>
        }
      />

      {areaRiskQuery.error ? (
        <Alert
          variant="info"
          title={t('officer.activationTitle')}
          className="mb-5"
        >
          {t('officer.activationBody')}
        </Alert>
      ) : null}

      <div id="officer-inbox" className="scroll-mt-20">
        <OfficerInbox />
      </div>
      <div className="mb-5">
        <OfficerAssistantCard />
      </div>
      <div className="mb-5">
        <AnnouncementForm role="officer" />
      </div>
      {/* Stat cards: always numeric (0 included, never blank) and clickable
          to the matching section below (fixes #20/#23). */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[
          {
            label: t('officer.farmCount'),
            value: farmsQuery.data?.pagination.total ?? analyticsQuery.data?.totals.farms ?? 0,
            icon: Sprout,
            tone: 'bg-primary-soft text-primary',
            onClick: () => scrollToId('officer-farmers'),
          },
          {
            label: t('officer.farmerCount'),
            value: analyticsQuery.data?.totals.farmers ?? farmerCount,
            icon: Users,
            tone: 'bg-tab-rotation-soft text-tab-rotation',
            onClick: () => scrollToId('officer-farmers'),
          },
          {
            label: t('common.crop'),
            value: analyticsQuery.data?.totals.crops ?? cropCount,
            icon: ClipboardList,
            tone: 'bg-tab-fertilizer-soft text-tab-fertilizer',
            onClick: () => scrollToId('officer-farmers'),
          },
          {
            label: t('officer.atRiskHigh'),
            value: riskCounts?.high ?? analyticsQuery.data?.totals.highRiskFarms ?? 0,
            icon: AlertTriangle,
            tone: 'bg-destructive-soft text-destructive',
            onClick: () => {
              setRiskFilter('high');
              scrollToId('officer-farmers');
            },
          },
          {
            label: t('officer.messageCount'),
            value:
              analyticsQuery.data?.program.farmerMessages ??
              (threadsQuery.data ?? []).reduce((sum, thread) => sum + thread.messageCount, 0),
            icon: Mail,
            tone: 'bg-tab-impact-soft text-tab-impact',
            onClick: () => scrollToId('officer-inbox'),
          },
          {
            label: t('officer.adviceCount'),
            value: analyticsQuery.data?.program.adviceGiven ?? 0,
            icon: MessageSquareText,
            tone: 'bg-tab-advice-soft text-tab-advice',
            onClick: () => scrollToId('officer-analytics'),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="text-start"
              aria-label={`${item.label}: ${formatNumber(item.value, i18n.language)}`}
            >
              <Card className="premium-card-hover h-full">
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{item.label}</p>
                    <p className="metric-value mt-1.5 text-2xl">{formatNumber(item.value, i18n.language)}</p>
                  </div>
                  <span className={`icon-tile h-10 w-10 ring-1 ring-black/5 dark:ring-white/10 ${item.tone}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <p className="mb-5 text-xs text-muted-foreground">{t('officer.riskUnknownNote')}</p>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('officer.mapTitle')}
            </CardTitle>
            <CardDescription>{t('officer.mapSubtitle')}</CardDescription>
          </CardHeader>
          <CardContent>
            {farmsQuery.isPending ? (
              <div className="h-[380px] animate-pulse rounded-xl bg-muted" aria-hidden="true" />
            ) : markers.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title={t('officer.emptyTitle')}
                description={t('officer.emptyBody')}
                className="py-10"
              />
            ) : (
              <MapView
                markers={markers}
                heightClass="h-[380px]"
                onSelect={(id) => setSelectedFarm(filtered.find((farm) => farm.id === id) ?? null)}
                ariaLabel={t('officer.mapTitle')}
              />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground" aria-label={t('officer.mapLegend')}>
              {(['high', 'moderate', 'low', 'unknown'] as const).map((level) => (
                <span key={level} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full bg-risk-${level}`} aria-hidden="true" />
                  {t(`riskLevel.${level}`)}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('officer.areaRiskTitle')}</CardTitle>
            <CardDescription>{t('officer.mapSubtitle')}</CardDescription>
          </CardHeader>
          <CardContent>
            {areaRiskQuery.error ? (
              <ActivationState compact title={t('officer.areaRiskPending')} description={t('officer.activationBody')} />
            ) : areaRiskQuery.isPending ? (
              <div className="h-40 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
            ) : areaRiskQuery.data ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-border/80 bg-gradient-to-br from-sand/50 to-card p-3.5 text-sm">
                  <p className="font-semibold">{areaRiskQuery.data.district ?? t('officer.allDistricts')}</p>
                  {areaRiskQuery.data.upazila ? (
                    <p className="text-xs text-muted-foreground">{areaRiskQuery.data.upazila}</p>
                  ) : null}
                  <p className="mt-1 text-2xs text-muted-foreground">
                    {t('officer.evaluatedAt')}: {formatDateTime(areaRiskQuery.data.evaluatedAt, i18n.language)}
                  </p>
                  <p className="mt-1 text-2xs text-muted-foreground">
                    {t('officer.totalFarms')}: {formatNumber(areaRiskQuery.data.totalFarms, i18n.language)}
                  </p>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {(['high', 'moderate', 'low', 'unknown'] as const).map((level) => (
                    <div
                      key={level}
                      className={`rounded-xl border p-2 ${
                        level === 'high'
                          ? 'border-risk-high/20 bg-risk-high-soft/70'
                          : level === 'moderate'
                            ? 'border-risk-moderate/20 bg-risk-moderate-soft/70'
                            : level === 'low'
                              ? 'border-risk-low/20 bg-risk-low-soft/70'
                              : 'border-border/70 bg-muted/40'
                      }`}
                    >
                      <p className="metric-value text-lg">{formatNumber(areaRiskQuery.data!.farmsAtRisk[level], i18n.language)}</p>
                      <p className="text-2xs text-muted-foreground">{t(`riskLevel.${level}`)}</p>
                    </div>
                  ))}
                </div>
                {areaRiskQuery.data.farmsWithoutRiskData > 0 ? (
                  <p className="text-2xs text-muted-foreground">
                    {t('officer.farmsWithoutRiskData', {
                      value: formatNumber(areaRiskQuery.data.farmsWithoutRiskData, i18n.language),
                    })}
                  </p>
                ) : null}
                <div>
                  <p className="text-xs font-semibold">{t('officer.dominantRisks')}</p>
                  <ul className="mt-2 space-y-1.5">
                    {areaRiskQuery.data.dominantRisks.map((risk) => (
                      <li key={risk.riskType} className="flex items-center justify-between text-xs">
                        <span>{t(`riskType.${risk.riskType}`)}</span>
                        <Badge variant="outline">{formatNumber(risk.count, i18n.language)}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {areaRiskQuery.data ? <DistrictRiskChartCard areaRisk={areaRiskQuery.data} /> : null}

      <OfficerSegmentsCard />

      <div id="officer-analytics" className="scroll-mt-20">
        <OfficerAnalyticsCard />
      </div>

      <WeatherIndexCard />

      <Card className="mt-5 scroll-mt-20" id="officer-farmers">
        <CardHeader>
          <CardTitle className="text-base">{t('officer.farmersTitle')}</CardTitle>
          <CardDescription>{t('officer.farmersSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid gap-3 md:grid-cols-3">
            <div className="relative md:col-span-1">
              <Label htmlFor="officer-search" className="sr-only">
                {t('common.search')}
              </Label>
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id="officer-search"
                className="ps-9"
                placeholder={t('officer.searchPlaceholder')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="officer-district" className="sr-only">
                {t('officer.filterDistrict')}
              </Label>
              <SearchableSelect
                id="officer-district"
                value={district}
                onChange={setDistrict}
                options={districtOptions.map((item) => ({
                  value: item.district,
                  label: districtLabel(item, resolveDistrictLang(i18n.language)),
                  searchText: `${item.district} ${item.districtBn}`,
                }))}
                placeholder={t('common.districtSearchPlaceholder')}
                emptyOptionLabel={!isOfficer ? t('officer.allDistricts') : undefined}
                allowClear={!isOfficer}
              />
            </div>
            <div>
              <Label htmlFor="officer-risk" className="sr-only">
                {t('officer.filterRisk')}
              </Label>
              <Select
                id="officer-risk"
                value={riskFilter}
                onChange={(event) => setRiskFilter(event.target.value)}
              >
                <option value="all">{t('officer.allRisks')}</option>
                <option value="high">{t('riskLevel.high')}</option>
                <option value="moderate">{t('riskLevel.moderate')}</option>
                <option value="low">{t('riskLevel.low')}</option>
                <option value="unknown">{t('riskLevel.unknown')}</option>
              </Select>
            </div>
          </div>

          {farmsQuery.error ? (
            <ErrorState error={farmsQuery.error} title={t('officer.errorTitle')} onRetry={() => farmsQuery.refetch()} />
          ) : farmsQuery.isPending ? (
            <PageSkeleton />
          ) : filtered.length === 0 ? (
            <EmptyState icon={Users} title={t('officer.emptyTitle')} description={t('officer.emptyBody')} />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('common.farm')}</TableHead>
                      <TableHead>{t('common.district')}</TableHead>
                      <TableHead>{t('common.crop')}</TableHead>
                      <TableHead>{t('common.stage')}</TableHead>
                      <TableHead>{t('common.size')}</TableHead>
                      <TableHead>{t('common.risk')}</TableHead>
                      <TableHead className="text-end">{t('common.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((farm) => (
                      <TableRow key={farm.id}>
                        <TableCell>
                          <p className="font-semibold">{farm.name}</p>
                          <p className="text-2xs text-muted-foreground">
                            {t('common.owner')}: {farm.owner.slice(-8)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p>{farm.district}</p>
                          <p className="text-2xs text-muted-foreground">{farm.upazila}</p>
                        </TableCell>
                        <TableCell>
                          <p>{farm.crop.name}</p>
                          <p className="text-2xs text-muted-foreground">{farm.crop.variety ?? '—'}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          {farm.crop.stage ? t(`cropStage.${farm.crop.stage}`) : '—'}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          {farm.sizeInDecimal ? `${formatNumber(farm.sizeInDecimal, i18n.language)} ${t('units.decimal')}` : '—'}
                        </TableCell>
                        <TableCell>
                          <RiskBadge level={riskByFarm.get(farm.id)?.highestRiskLevel ?? 'unknown'} />
                        </TableCell>
                        <TableCell className="text-end">
                          <Button variant="ghost" size="sm" onClick={() => setSelectedFarm(farm)}>
                            {t('common.viewDetails')}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <ul className="space-y-2 md:hidden">
                {filtered.map((farm) => (
                  <li key={farm.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedFarm(farm)}
                      className="flex w-full items-start justify-between gap-3 rounded-xl border border-border/80 bg-card p-3.5 text-start shadow-xs transition-colors hover:border-primary/30 hover:bg-card/80"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{farm.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {farm.upazila}, {farm.district} · {farm.crop.name}
                        </p>
                        <p className="mt-1 text-2xs text-muted-foreground">
                          {formatDate(farm.createdAt, i18n.language)}
                        </p>
                      </div>
                      <RiskBadge level={riskByFarm.get(farm.id)?.highestRiskLevel ?? 'unknown'} />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-2xs text-muted-foreground">{t('officer.csvNote')}</p>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedFarm)} onOpenChange={(open) => !open && setSelectedFarm(null)}>
        <DialogContent className="inset-y-0 end-0 start-auto top-0 left-auto h-full max-h-none w-full max-w-md translate-x-0 translate-y-0 rounded-none border-y-0 border-e-0 p-6 sm:max-w-md">
          {selectedFarm ? (
            <>
              <DialogHeader className="pe-10">
                <DialogTitle>{selectedFarm.name}</DialogTitle>
                <DialogDescription>
                  {selectedFarm.upazila}, {selectedFarm.district}
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 space-y-4 overflow-y-auto">
                <div className="rounded-xl border border-border p-4">
                  <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('officer.drawerFarmTitle')}</p>
                  <dl className="mt-2 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t('common.crop')}</dt>
                      <dd className="font-semibold">{selectedFarm.crop.name}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t('common.stage')}</dt>
                      <dd className="font-semibold">
                        {selectedFarm.crop.stage ? t(`cropStage.${selectedFarm.crop.stage}`) : t('common.notAvailable')}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t('common.size')}</dt>
                      <dd className="font-semibold tabular-nums">
                        {selectedFarm.sizeInDecimal
                          ? `${formatNumber(selectedFarm.sizeInDecimal, i18n.language)} ${t('units.decimal')}`
                          : t('common.notAvailable')}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t('common.owner')}</dt>
                      <dd className="max-w-[60%] text-end font-semibold">{summary?.contactName ?? t('common.notAvailable')}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('farm.owner.phone')}</dt>
                    <dd className="max-w-[60%] text-end font-semibold">{summary?.contactPhone ? formatPhone(summary.contactPhone) : t('common.notAvailable')}</dd>  
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t('common.createdAt')}</dt>
                      <dd className="font-semibold">{formatDate(selectedFarm.createdAt, i18n.language)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-border p-4">
                  <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('officer.summaryCrops')}</p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {drawerCrops.map((display) => (
              <li key={display.id ?? display.entry.name} className="flex items-center justify-between gap-3">
                <span className="font-semibold">{display.entry.name}</span>
                <span className="text-end text-xs text-muted-foreground">
                  {display.entry.stage ? t(`cropStage.${display.entry.stage}`) : t('common.notAvailable')}
                  {display.entry.areaValue != null ? ` · ${formatNumber(display.entry.areaValue, i18n.language)} ${t(`units.${display.entry.areaUnit ?? 'decimal'}`)}` : null}
                </span>
              </li>
          ))}
                  </ul>
                </div>
                {drawerFarm?.cropHistory && drawerFarm?.cropHistory.length > 0 ? (
              <CollapsibleSection title={t('farm.history.title')}>
                <ul className="space-y-2 text-sm">
                  {drawerFarm.cropHistory.map((archived, index) => (
                <li key={`${archived.name}-${archived.year}-${index}`} className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{archived.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`season.${archived.season}`)} · {archived.year}
                  </span>
                </li>
            ))}
              </ul>
              </CollapsibleSection>
          ) : null}
              <div className="rounded-xl border border-border p-4">                    
                  <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('officer.drawerRisk')}</p>
                  {riskByFarm.get(selectedFarm.id) ? (
                    <div className="mt-2 space-y-2">
                      <RiskBadge level={riskByFarm.get(selectedFarm.id)!.highestRiskLevel} />
                      {Object.entries(riskByFarm.get(selectedFarm.id)!.levels).map(([type, value]) => (
                        <div key={type} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold">{t(`riskType.${type}`)}</span>
                          <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                            <RiskBadge level={value.level} />
                            <span>
                              {value.computedAt
                                ? formatDateTime(value.computedAt, i18n.language)
                                : t('common.notAvailable')}
                            </span>
                            {value.ruleId ? <span className="font-mono text-2xs">{value.ruleId}</span> : null}
                          </span>
                        </div>
                      ))}
                      <p className="border-t border-border/70 pt-2 text-2xs leading-5 text-muted-foreground">
                        {t('aboutAi.cycloneRoadmap')}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">{t('officer.drawerRiskUnavailable')}</p>
                  )}
                </div>

                {selectedFarm.notes ? (
                  <div className="rounded-xl border border-border p-4">
                    <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('common.notes')}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{selectedFarm.notes}</p>
                  </div>
                ) : null}

                <Button asChild className="w-full">
                  <Link to={`/app/farms/${selectedFarm.id}`}>
                    {t('officer.viewFarmer')}
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" className="w-full" onClick={() => setSelectedFarm(null)}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('officer.closeDrawer')}
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
