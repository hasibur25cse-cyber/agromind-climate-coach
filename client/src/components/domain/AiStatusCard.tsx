import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Cpu, Database, HardDrive, Network, Workflow } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/common/States';
import { useAiStatus } from '@/api/hooks';
import type { AiStatus } from '@/api/types';
import { cn, formatDateTime } from '@/lib/utils';

/**
 * Visible AI system status (Track 8). Shows only what
 * GET /api/system/ai-status reports from real runtime detection; gated
 * subsystems are labelled with the env var that would enable them, and
 * planned MCP tools are never presented as live while MCP is disabled.
 */
export function AiStatusCard({
  showHeader = true,
  className,
}: {
  showHeader?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const statusQuery = useAiStatus();
  const status = statusQuery.data;

  const body = statusQuery.error ? (
    <ErrorState error={statusQuery.error} onRetry={() => statusQuery.refetch()} compact />
  ) : statusQuery.isPending || !status ? (
    <div className="grid gap-3 sm:grid-cols-2" role="status" aria-busy="true">
      <span className="sr-only">{t('common.loading')}</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
      ))}
    </div>
  ) : (
    <AiStatusBody status={status} language={i18n.language} />
  );

  if (!showHeader) {
    return <div className={className}>{body}</div>;
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-base">{t('aiStatus.title')}</CardTitle>
        <CardDescription>{t('aiStatus.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">{body}</CardContent>
    </Card>
  );
}

function StatusTile({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon: typeof Cpu;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border/70 bg-gradient-to-br from-muted/30 to-card p-3.5',
        className,
      )}
    >
      <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        {label}
      </p>
      <div className="mt-1.5 text-sm">{children}</div>
    </div>
  );
}

function AiStatusBody({ status, language }: { status: AiStatus; language: string }) {
  const { t } = useTranslation();

  const engineLabel =
    status.advisorEngine === 'legacy'
      ? t('aiStatus.engineLegacy')
      : (status.agents.find((agent) => agent.id === status.advisorEngine)?.label ??
        status.advisorEngine);

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <StatusTile icon={Cpu} label={t('aiStatus.llm')}>
          <p className="font-semibold">
            {status.llmProvider} · {status.llmModel}
          </p>
          <Badge variant={status.llmConfigured ? 'success' : 'warning'} className="mt-1.5">
            {status.llmConfigured ? t('aiStatus.configured') : t('aiStatus.notConfigured')}
          </Badge>
        </StatusTile>

        <StatusTile icon={Workflow} label={t('aiStatus.advisorEngine')}>
          <p className="font-semibold">{engineLabel}</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">ADVISOR_ENGINE</p>
        </StatusTile>

        <StatusTile icon={Network} label={t('aiStatus.mcp')} className="sm:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={status.mcp.enabled ? 'success' : 'secondary'}>
              {status.mcp.enabled ? t('aiStatus.enabled') : t('aiStatus.notEnabled')}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">
              {status.mcp.httpPath} · {status.mcp.transports.join(' · ')}
            </span>
          </div>
          {!status.mcp.enabled ? (
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {t('aiStatus.mcpPlannedNote')}
            </p>
          ) : null}
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('aiStatus.mcpTools')}>
            {status.mcp.tools.map((tool) => (
              <li key={tool}>
                <Badge variant="outline" className="font-mono text-2xs">
                  {tool}
                </Badge>
              </li>
            ))}
          </ul>
        </StatusTile>

        <StatusTile icon={Bot} label={t('aiStatus.agents')} className="sm:col-span-2">
          <ul className="space-y-2">
            {status.agents.map((agent) => (
              <li key={agent.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{agent.label}</span>
                {agent.active ? <Badge variant="success">{t('aiStatus.active')}</Badge> : null}
                <Badge variant={agent.available ? 'outline' : 'secondary'}>
                  {agent.available ? t('aiStatus.available') : t('aiStatus.notAvailable')}
                </Badge>
                <span className="text-2xs text-muted-foreground">
                  {agent.available
                    ? t(`aiStatus.source.${agent.source}`)
                    : t('aiStatus.agentGateNote', { envVar: agent.envVar })}
                </span>
              </li>
            ))}
          </ul>
        </StatusTile>

        <StatusTile icon={Database} label={t('aiStatus.rag')}>
          <p className="leading-6">
            {status.ragMode === 'vector(pgvector)'
              ? t('aiStatus.ragVector')
              : t('aiStatus.ragKeyword')}
          </p>
        </StatusTile>

        <StatusTile icon={Database} label={t('aiStatus.cache')}>
          <p className="leading-6">
            {status.cacheMode === 'redis' ? t('aiStatus.cacheRedis') : t('aiStatus.cacheMemory')}
          </p>
        </StatusTile>

        <StatusTile icon={HardDrive} label={t('aiStatus.storage')}>
          <p className="leading-6">
            {status.objectStorage === 'b2'
              ? t('aiStatus.storageB2')
              : t('aiStatus.storageMongo')}
          </p>
        </StatusTile>

        <StatusTile icon={Cpu} label={t('aiStatus.localLlm')}>
          <p className="leading-6">
            {status.localLlm.ollamaConfigured
              ? t('aiStatus.ollamaConfigured')
              : t('aiStatus.ollamaNotConfigured')}
          </p>
          <p className="mt-0.5 font-mono text-2xs text-muted-foreground">
            {status.localLlm.benchmarkDoc}
          </p>
        </StatusTile>
      </div>

      <p className="mt-3 text-2xs text-muted-foreground">
        {t('aiStatus.version')} {status.version}
        {status.commit ? ` · ${status.commit.slice(0, 7)}` : ''} · {t('aiStatus.generatedAt')}:{' '}
        {formatDateTime(status.generatedAt, language)}
      </p>
    </div>
  );
}
