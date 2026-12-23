import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CloudSun,
  Cpu,
  Database,
  LifeBuoy,
  MessageSquareText,
  MessagesSquare,
  RefreshCw,
  Server,
  Sprout,
  Store,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { PageHeader, ErrorState, EmptyState, StatsSkeleton, ListSkeleton } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { AdminStatsChartCard } from '@/components/domain/viz/VizCards';
import { OfficerAnalyticsCard, WeatherIndexCard } from '@/components/domain/viz/AnalyticsCards';
import { AiStatusCard } from '@/components/domain/AiStatusCard';
import { AnnouncementForm } from '@/components/domain/AnnouncementForm';
import { OpsInsightsCards } from './OpsInsightsCards';
import { VectorReingestCard } from './VectorReingestCard';
import {
  useAdminAuditLog,
  useAdminStats,
  useAdminSystemHealth,
  queryKeys,
} from '@/api/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDateTime, formatNumber } from '@/lib/utils';

const AUDIT_ACTIONS = [
  'login',
  'register',
  'farm_create',
  'farm_delete',
  'risk_refresh',
  'risk_alert',
  'advice_generate',
  'advice_feedback',
  'fertilizer_compatibility_check',
  'officer_approve',
  'officer_revoke',
  'user_role_change',
  'support_report_update',
  'community_post_delete',
  'knowledge_source_create',
  'knowledge_source_update',
  'knowledge_source_delete',
  'knowledge_chunk_create',
  'knowledge_chunk_update',
  'knowledge_chunk_delete',
  'data_export',
  'account_delete',
  'vector_store_reingest_start',
];

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

const AUDIT_ACTION_SET = new Set<string>(AUDIT_ACTIONS);
const AUDIT_ENTITY_SET = new Set([
  'farm', 'user', 'advice_record', 'community_post', 'knowledge_source',
  'knowledge_chunk', 'support_report', 'system', 'advisor', 'agent',
  'assistant', 'rotation_plan', 'scheduler', 'vector_store',
]);

/** Language-pure audit labels — never render the raw stored token. */
function actionLabel(t: (key: string) => string, action: string): string {
  return t(`admin.dashboard.auditAction.${AUDIT_ACTION_SET.has(action) ? action : 'other'}`);
}

function entityLabel(t: (key: string) => string, entity: string): string {
  return t(`admin.dashboard.auditEntity.${AUDIT_ENTITY_SET.has(entity) ? entity : 'other'}`);
}

export default function AdminDashboardPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [auditPage, setAuditPage] = useState(1);
  const [auditAction, setAuditAction] = useState('');
  usePageTitle(t('admin.dashboard.title'));

  const statsQuery = useAdminStats();
  const healthQuery = useAdminSystemHealth();
  const auditQuery = useAdminAuditLog(auditPage, 12, auditAction || undefined);

  const stats = statsQuery.data;
  const health = healthQuery.data;
  const audit = auditQuery.data;
  const pendingOfficers = stats?.users.pendingOfficers ?? 0;

  const refreshedAt = useMemo(
    () => (stats ? formatDateTime(stats.generatedAt, i18n.language) : null),
    [stats, i18n.language],
  );

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.adminHealth });
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiStatus });
    void queryClient.invalidateQueries({ queryKey: queryKeys.adminAuditLog(auditPage, auditAction || undefined) });
  };

  return (
    <>
      <PageHeader
        title={t('admin.dashboard.title')}
        description={t('admin.dashboard.subtitle')}
        actions={
          <Button variant="outline" onClick={refreshAll} loading={statsQuery.isFetching || healthQuery.isFetching} loadingLabel={t('common.loading')}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('admin.dashboard.refresh')}
          </Button>
        }
      />

      <div className="-mt-4 mb-5 min-h-5 text-xs text-muted-foreground">
        {refreshedAt ? (
          <p>
            {t('admin.dashboard.generatedAt')}: {refreshedAt}
          </p>
        ) : null}
      </div>

      {pendingOfficers > 0 ? (
        <Alert variant="warning" title={t('admin.dashboard.officersNeedApproval', { count: pendingOfficers })} className="mb-5">
          <Link to="/admin/users" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4">
            {t('admin.dashboard.openUsers')}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Alert>
      ) : null}

      {statsQuery.error ? (
        <ErrorState error={statsQuery.error} onRetry={() => statsQuery.refetch()} className="mb-6" />
      ) : statsQuery.isPending || !stats ? (
        <StatsSkeleton cards={8} />
      ) : (
        <>
          <h2 className="sr-only">{t('admin.dashboard.title')}</h2>
          <section aria-label={t('admin.dashboard.usersCard')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Users}
              tone="primary"
              label={t('admin.dashboard.usersCard')}
              value={formatNumber(stats.users.total, i18n.language)}
              hint={`${t('roles.farmer')} ${formatNumber(stats.users.farmers, i18n.language)} · ${t('roles.officer')} ${formatNumber(stats.users.officers, i18n.language)} · ${t('roles.admin')} ${formatNumber(stats.users.admins, i18n.language)}`}
            />
            <StatCard
              icon={Sprout}
              tone="success"
              label={t('admin.dashboard.farmsCard')}
              value={formatNumber(stats.farms.total, i18n.language)}
              hint={`${formatNumber(stats.farms.districtsCovered, i18n.language)} ${t('admin.dashboard.districtsCovered')} · ${formatNumber(stats.farms.withRiskData, i18n.language)} ${t('admin.dashboard.farmsWithRisk')}`}
            />
            <StatCard
              icon={AlertTriangle}
              tone={stats.risks.farmsWithActiveAlerts > 0 ? 'warning' : 'default'}
              label={t('admin.dashboard.alertsCard')}
              value={formatNumber(stats.risks.farmsWithActiveAlerts, i18n.language)}
              hint={`${t('admin.dashboard.highRisk')} ${formatNumber(stats.risks.latestByLevel.high, i18n.language)} · ${t('admin.dashboard.moderateRisk')} ${formatNumber(stats.risks.latestByLevel.moderate, i18n.language)} · ${t('admin.dashboard.unknownRisk')} ${formatNumber(stats.risks.latestByLevel.unknown, i18n.language)}`}
            />
            <StatCard
              icon={MessageSquareText}
              tone="accent"
              label={t('admin.dashboard.adviceCard')}
              value={formatNumber(stats.advice.total, i18n.language)}
              hint={`${t('admin.dashboard.advice7d')}: ${formatNumber(stats.advice.last7Days, i18n.language)} · ${t('admin.dashboard.escalated')}: ${formatNumber(stats.advice.escalated, i18n.language)}`}
            />
          </section>

          <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={BookOpenCheck}
              tone="amber"
              label={t('admin.dashboard.knowledgeCard')}
              value={formatNumber(stats.knowledge.verifiedChunks, i18n.language)}
              hint={`${t('admin.dashboard.verifiedChunks')} / ${formatNumber(stats.knowledge.chunks, i18n.language)} · ${formatNumber(stats.knowledge.verifiedSources, i18n.language)} / ${formatNumber(stats.knowledge.sources, i18n.language)} ${t('common.sources')}`}
            />
            <StatCard
              icon={Activity}
              tone="lime"
              label={t('admin.dashboard.feedbackCard')}
              value={formatNumber(stats.feedback.total, i18n.language)}
              hint={
                stats.feedback.positiveRatePercent === null
                  ? t('common.dataUnavailable')
                  : `${t('admin.dashboard.positiveRate')}: ${formatNumber(stats.feedback.positiveRatePercent, i18n.language)}%`
              }
            />
            <StatCard
              icon={ClipboardCheck}
              tone="teal"
              label={t('admin.dashboard.backtestsCard')}
              value={formatNumber(stats.backtests.total, i18n.language)}
              hint={`${t('admin.dashboard.newUsers7d')}: ${formatNumber(stats.users.newLast7Days, i18n.language)}`}
            />
            <StatCard
              icon={CloudSun}
              tone="blue"
              label={t('admin.dashboard.weatherCacheCard')}
              value={formatNumber(stats.weatherCache.entries, i18n.language)}
              hint={`${t('admin.dashboard.staleEntries')}: ${formatNumber(stats.weatherCache.staleEntries, i18n.language)}`}
            />
            <StatCard
              icon={LifeBuoy}
              tone={stats.support.open > 0 ? 'warning' : 'default'}
              label={t('admin.dashboard.supportCard')}
              value={formatNumber(stats.support.total, i18n.language)}
              hint={`${t('admin.dashboard.supportOpenHint')}: ${formatNumber(stats.support.open, i18n.language)}`}
            />
          </section>

          <AdminStatsChartCard stats={stats} />

          <OfficerAnalyticsCard />

          <WeatherIndexCard />
        </>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">{t('admin.dashboard.healthTitle')}</CardTitle>
                <CardDescription>{t('admin.dashboard.healthSubtitle')}</CardDescription>
              </div>
              {health ? (
                <Badge variant={health.status === 'ok' ? 'success' : 'warning'}>
                  {health.status === 'ok' ? t('admin.dashboard.statusOk') : t('admin.dashboard.statusDegraded')}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {healthQuery.error ? (
              <ErrorState error={healthQuery.error} onRetry={() => healthQuery.refetch()} compact />
            ) : healthQuery.isPending || !health ? (
              <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="h-[5.75rem] animate-pulse rounded-xl bg-muted" />
                ))}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-3.5">
                  <span className="icon-tile h-9 w-9 bg-primary-soft text-primary ring-1 ring-primary/10">
                    <Database className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">{t('admin.dashboard.database')}</p>
                    <p className="mt-0.5 text-sm font-semibold">
                      {health.database.ready ? t('admin.dashboard.statusOk') : t('admin.dashboard.statusDegraded')}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-3.5">
                  <span className="icon-tile h-9 w-9 bg-accent-soft text-accent ring-1 ring-accent/10">
                    <Cpu className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">{t('admin.dashboard.llm')}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold">
                      {health.llm.configured ? health.llm.model : t('admin.dashboard.notConfigured')}
                    </p>
                    <p className="text-2xs text-muted-foreground">
                      {health.llm.configured ? t('admin.dashboard.configured') : t('admin.dashboard.notConfigured')} · {health.llm.provider}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-3.5">
                  <span className="icon-tile h-9 w-9 bg-success-soft text-success ring-1 ring-success/10">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">{t('admin.dashboard.uptime')}</p>
                    <p className="mt-0.5 text-sm font-semibold">{formatUptime(health.uptimeSeconds)}</p>
                    <p className="text-2xs text-muted-foreground">{t('admin.dashboard.version')} {health.version}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-3.5">
                  <span className="icon-tile h-9 w-9 bg-warning-soft text-warning ring-1 ring-warning/10">
                    <Server className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">{t('admin.dashboard.cacheEntries')}</p>
                    <p className="mt-0.5 text-sm font-semibold">
                      {formatNumber(health.weatherCache.entries, i18n.language)}
                      {health.weatherCache.staleEntries > 0
                        ? ` · ${formatNumber(health.weatherCache.staleEntries, i18n.language)} ${t('admin.dashboard.staleEntries')}`
                        : ''}
                    </p>
                    <p className="text-2xs text-muted-foreground">
                      {t('admin.dashboard.lastCacheAt')}: {formatDateTime(health.weatherCache.newestFetchedAt, i18n.language)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('admin.dashboard.quickLinks')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/knowledge">
                <span className="inline-flex items-center gap-2">
                  <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openKnowledge')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/users">
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openUsers')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/officer">
                <span className="inline-flex items-center gap-2">
                  <Sprout className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openOfficer')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/officers">
                <span className="inline-flex items-center gap-2">
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openOfficers')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/farms">
                <span className="inline-flex items-center gap-2">
                  <Sprout className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openFarms')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/advice">
                <span className="inline-flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openAdvice')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/messages">
                <span className="inline-flex items-center gap-2">
                  <MessagesSquare className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openMessages')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/support">
                <span className="inline-flex items-center gap-2">
                  <LifeBuoy className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openSupport')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/community">
                <span className="inline-flex items-center gap-2">
                  <UsersRound className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openCommunity')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/admin/market">
                <span className="inline-flex items-center gap-2">
                  <Store className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.openMarket')}
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <AiStatusCard className="mt-6" />

      <OpsInsightsCards />

      <div className="mt-6">
        <AnnouncementForm role="admin" />
      </div>

      <VectorReingestCard />

      <Card className="mt-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">{t('admin.dashboard.auditTitle')}</CardTitle>
              <CardDescription>{t('admin.dashboard.auditSubtitle')}</CardDescription>
            </div>
            <div className="w-full sm:w-56">
              <label htmlFor="audit-action" className="sr-only">
                {t('admin.dashboard.action')}
              </label>
              <SearchableSelect
                id="audit-action"
                value={auditAction}
                onChange={(next) => {
                  setAuditAction(next);
                  setAuditPage(1);
                }}
                options={AUDIT_ACTIONS.map((action) => ({
                  value: action,
                  label: actionLabel(t, action),
                  searchText: action,
                }))}
                placeholder={t('admin.dashboard.allActions')}
                emptyOptionLabel={t('admin.dashboard.allActions')}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {auditQuery.error ? (
            <ErrorState error={auditQuery.error} onRetry={() => auditQuery.refetch()} compact />
          ) : auditQuery.isPending ? (
            <ListSkeleton rows={4} />
          ) : (audit?.data.length ?? 0) === 0 ? (
            <EmptyState
              icon={Activity}
              title={t('admin.dashboard.auditEmptyTitle')}
              description={t('admin.dashboard.auditEmptyBody')}
            />
          ) : (
            <>
              <ul className="divide-y divide-border">
                {audit?.data.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-1.5 py-3 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <Badge variant="outline" className="font-mono text-2xs">
                          {actionLabel(t, entry.action)}
                        </Badge>
                        <span className="text-muted-foreground">{entityLabel(t, entry.entity)}</span>
                        {entry.entityId ? (
                          <span className="font-mono text-2xs text-muted-foreground">#{entry.entityId.slice(-6)}</span>
                        ) : null}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {t('admin.dashboard.actor')}: {entry.actorName ?? (entry.actor === 'system' ? t('admin.dashboard.systemActor') : entry.actor)}
                        {entry.actorRole ? ` · ${t(`roles.${entry.actorRole}`)}` : ''}
                      </p>
                    </div>
                    <time className="shrink-0 text-2xs text-muted-foreground" dateTime={entry.at}>
                      {formatDateTime(entry.at, i18n.language)}
                    </time>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-2xs text-muted-foreground">
                  {t('admin.dashboard.pageOf', {
                    page: formatNumber(audit?.pagination.page ?? 1, i18n.language),
                    total: formatNumber(audit?.pagination.totalPages ?? 1, i18n.language),
                  })}
                  {' · '}
                  {formatNumber(audit?.pagination.total ?? 0, i18n.language)} {t('common.results')}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAuditPage((page) => Math.max(1, page - 1))}
                    disabled={auditPage <= 1}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    {t('admin.dashboard.prev')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAuditPage((page) => page + 1)}
                    disabled={!audit?.pagination.hasMore}
                  >
                    {t('admin.dashboard.next')}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">{t('admin.dashboard.gapsTitle')}</CardTitle>
          <CardDescription>{t('admin.dashboard.gapsSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
          {[
            {
              title: t('admin.dashboard.gapDeploymentTitle'),
              body: t('admin.dashboard.gapDeploymentBody'),
              tone: 'warning' as const,
            },
            {
              title: t('admin.dashboard.gapDependenciesTitle'),
              body: t('admin.dashboard.gapDependenciesBody'),
              tone: 'danger' as const,
            },
            {
              title: t('admin.dashboard.gapRiskTitle'),
              body: t('admin.dashboard.gapRiskBody'),
              tone: 'secondary' as const,
            },
            {
              title: t('admin.dashboard.gapLighthouseTitle'),
              body: t('admin.dashboard.gapLighthouseBody'),
              tone: 'outline' as const,
            },
          ].map((gap) => (
            <div key={gap.title} className="rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-4">
              <Badge variant={gap.tone}>{gap.title}</Badge>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{gap.body}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
