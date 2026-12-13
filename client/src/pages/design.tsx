import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Bell, Check, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { Label, FieldHint } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader, SectionHeading, EmptyState, ActivationState } from '@/components/common/States';
import { ConfidenceBadge, RiskBadge, RiskTypeIcon } from '@/components/common/RiskBadge';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';

function Swatch({ className, label, token }: { className: string; label: string; token: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className={`h-14 w-full rounded-lg ${className}`} aria-hidden="true" />
      <p className="mt-2 text-xs font-semibold">{label}</p>
      <code className="text-2xs text-muted-foreground">{token}</code>
    </div>
  );
}

export default function DesignPage() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [designDistrict, setDesignDistrict] = useState('');
  usePageTitle(t('design.title'));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={t('design.title')} description={t('design.subtitle')} />

      <section className="mb-10">
        <SectionHeading title={t('design.colorsTitle')} className="mb-4" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Swatch className="bg-primary" label={t('design.primaryText')} token="--primary" />
          <Swatch className="bg-accent" label={t('design.accentText')} token="--accent" />
          <Swatch className="bg-warning" label={t('design.warningText')} token="--warning" />
          <Swatch className="bg-destructive" label={t('design.dangerText')} token="--destructive" />
          <Swatch className="bg-background" label={t('design.surfaceText')} token="--background" />
        </div>
        <h3 className="mb-3 mt-6 text-sm font-semibold">{t('design.riskColors')}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <RiskBadge level="low" />
          <RiskBadge level="moderate" />
          <RiskBadge level="high" />
          <RiskBadge level="unknown" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-risk-low-soft px-3 py-1.5 text-xs font-semibold text-risk-low">
            <RiskTypeIcon type="heat" className="h-3.5 w-3.5" /> {t('design.riskLow')}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-risk-moderate-soft px-3 py-1.5 text-xs font-semibold text-risk-moderate">
            <RiskTypeIcon type="heavy_rain" className="h-3.5 w-3.5" /> {t('design.riskModerate')}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-risk-high-soft px-3 py-1.5 text-xs font-semibold text-risk-high">
            <RiskTypeIcon type="drought" className="h-3.5 w-3.5" /> {t('design.riskHigh')}
          </span>
        </div>
      </section>

      <section className="mb-10">
        <SectionHeading title={t('design.typeTitle')} className="mb-4" />
        <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
          <h2>{t('design.typeDisplay')}</h2>
          <h3 className="text-xl">H2 — 1.375rem</h3>
          <p className="max-w-2xl leading-8 text-muted-foreground">{t('design.typeBody')}</p>
          <p className="text-sm font-semibold">{t('design.primary')} · 600</p>
        </div>
      </section>

      <section className="mb-10">
        <SectionHeading title={t('design.buttonsTitle')} className="mb-4" />
        <div className="flex flex-wrap items-center gap-3">
          <Button>{t('design.primary')}</Button>
          <Button variant="secondary">{t('design.secondary')}</Button>
          <Button variant="outline">{t('design.outline')}</Button>
          <Button variant="ghost">{t('design.ghost')}</Button>
          <Button variant="danger">{t('design.danger')}</Button>
          <Button disabled>{t('design.disabled')}</Button>
          <Button>
            {t('common.next')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </section>

      <section className="mb-10 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('design.formTitle')}</CardTitle>
            <CardDescription>{t('design.typeBody')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="design-name">{t('common.name')}</Label>
              <Input id="design-name" className="mt-1.5" placeholder={t('auth.namePlaceholder')} />
              <FieldHint>{t('design.sampleTableNote')}</FieldHint>
            </div>
            <div>
              <Label htmlFor="design-district">{t('common.district')}</Label>
              <DistrictSelect
                id="design-district"
                className="mt-1.5"
                value={designDistrict}
                onChange={setDesignDistrict}
                placeholder={t('wizard.districtPlaceholder')}
              />
            </div>
            <div>
              <Label htmlFor="design-notes">{t('common.notes')}</Label>
              <Textarea id="design-notes" className="mt-1.5" rows={2} />
            </div>
            <Checkbox label={t('wizard.consentCheckbox')} />
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="design-switch">{t('design.toggle')}</Label>
              <Switch id="design-switch" defaultChecked />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('design.cardsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{t('design.sampleTableName')}</p>
                <RiskBadge level="moderate" />
              </div>
              <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t('design.sampleTableNote')}</p>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                <ConfidenceBadge level="high" />
                <span className="text-2xs text-muted-foreground">—</span>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">{t('design.badgesTitle')}</h3>
              <div className="flex flex-wrap gap-2">
                <Badge>{t('common.success')}</Badge>
                <Badge variant="secondary">{t('common.sample')}</Badge>
                <Badge variant="outline">{t('common.optional')}</Badge>
                <Badge variant="success">{t('verification.verified')}</Badge>
                <Badge variant="warning">{t('verification.needs_verification')}</Badge>
                <Badge variant="danger">{t('common.error')}</Badge>
              </div>
            </div>

            <div className="space-y-2">
              <Alert variant="default" title={t('common.sample')}>{t('design.sampleTableNote')}</Alert>
              <Alert variant="info" title={t('design.openDialog')}>{t('design.dialogBody')}</Alert>
              <Alert variant="success" title={t('common.success')}>{t('design.sampleTableNote')}</Alert>
              <Alert variant="warning" title={t('common.unknown')}>{t('design.sampleTableNote')}</Alert>
              <Alert variant="danger" title={t('common.error')}>{t('design.sampleTableNote')}</Alert>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="mb-10 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('design.tableTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('common.risk')}</TableHead>
                  <TableHead className="text-end">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[0, 1].map((row) => (
                  <TableRow key={row}>
                    <TableCell>{t('design.sampleTableName')}</TableCell>
                    <TableCell><RiskBadge level="unknown" /></TableCell>
                    <TableCell className="text-end text-xs text-muted-foreground">{t('design.sampleTableValue')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-2 text-2xs text-muted-foreground">{t('design.sampleTableNote')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('design.tabsTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="one">
              <TabsList>
                <TabsTrigger value="one">{t('design.tabsOne')}</TabsTrigger>
                <TabsTrigger value="two">{t('design.tabsTwo')}</TabsTrigger>
                <TabsTrigger value="three">{t('design.tabsThree')}</TabsTrigger>
              </TabsList>
              <TabsContent value="one" className="text-sm text-muted-foreground">{t('design.tabContent')}</TabsContent>
              <TabsContent value="two" className="text-sm text-muted-foreground">{t('design.tabContent')}</TabsContent>
              <TabsContent value="three" className="text-sm text-muted-foreground">{t('design.tabContent')}</TabsContent>
            </Tabs>

            <h3 className="mb-2 mt-6 text-sm font-semibold">{t('design.toastTitle')}</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast({ description: t('design.toastMessage'), variant: 'success' })}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              {t('design.showToast')}
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="mb-10 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('design.dialogsTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">{t('design.openDialog')}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('design.dialogTitle')}</DialogTitle>
                  <DialogDescription>{t('design.dialogBody')}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">{t('common.cancel')}</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {t('common.save')}
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('design.emptyTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Sparkles}
              title={t('design.emptyTitle')}
              description={t('design.sampleTableNote')}
            />
          </CardContent>
        </Card>
      </section>

      <section className="mb-10 grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t('design.skeletonTitle')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-24 w-full rounded-lg" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('common.comingSoon')}</CardTitle></CardHeader>
          <CardContent>
            <ActivationState compact />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('design.chartsTitle')}</CardTitle></CardHeader>
          <CardContent>
            <div className="rounded-lg border border-dashed border-border bg-muted/20 p-6 text-center">
              <div className="mx-auto flex h-20 items-end justify-center gap-2" aria-hidden="true">
                {[30, 55, 40, 72, 50, 62].map((height, index) => (
                  <span key={index} className="w-4 rounded-t bg-muted-foreground/25" style={{ height: `${height}%` }} />
                ))}
              </div>
              <p className="mt-3 text-2xs text-muted-foreground">{t('design.sampleChartNote')}</p>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
