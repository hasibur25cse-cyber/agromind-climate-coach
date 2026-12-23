import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BellRing,
  CalendarDays,
  Download,
  Globe2,
  KeyRound,
  LogOut,
  Moon,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Alert } from '@/components/ui/alert';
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
import { PageHeader } from '@/components/common/States';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { queryKeys } from '@/api/hooks';
import { ChangePasswordForm } from '@/components/domain/ChangePasswordForm';
import { PushToggle } from './PushToggle';
import { LanguageSwitcher, ThemeToggle } from '@/components/layout/Controls';
import { api } from '@/api/endpoints';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { downloadJson, formatDate, formatDateTime } from '@/lib/utils';

/**
 * Profile edit form (name, phone, district). Email is shown read-only —
 * it is the login identity and the server rejects email changes.
 * District uses the searchable 64-district select; the server stores the
 * canonical name, so officer matching follows the change immediately.
 */
function ProfileEditForm() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [district, setDistrict] = useState(user?.district ?? '');
  const [error, setError] = useState<string | null>(null);

  // Keep the form in sync when the account loads/changes elsewhere.
  useEffect(() => {
    setName(user?.name ?? '');
    setPhone(user?.phone ?? '');
    setDistrict(user?.district ?? '');
  }, [user?.name, user?.phone, user?.district]);

  const saveMutation = useMutation({
    mutationFn: () =>
      api.me.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        district: district.trim(),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.me, updated);
      setError(null);
      toast({ description: t('settings.profileSaved'), variant: 'success' });
    },
    onError: () => setError(t('settings.profileSaveError')),
  });

  if (!user) return null;
  const dirty =
    name.trim() !== user.name ||
    phone.trim() !== (user.phone ?? '') ||
    district.trim() !== (user.district ?? '');

  return (
    <form
      className="mt-4 space-y-3 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!dirty || saveMutation.isPending) return;
        saveMutation.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">{t('settings.profileEditTitle')}</h3>
      <div>
        <Label htmlFor="profile-name">{t('common.name')}</Label>
        <Input
          id="profile-name"
          className="mt-1.5"
          autoComplete="name"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="profile-phone">{t('common.phone')}</Label>
        <Input
          id="profile-phone"
          className="mt-1.5"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          placeholder={t('auth.phonePlaceholder')}
          value={phone}
          maxLength={30}
          onChange={(event) => setPhone(event.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="profile-district">{t('common.district')}</Label>
        <DistrictSelect
          id="profile-district"
          className="mt-1.5"
          value={district}
          onChange={setDistrict}
          allowClear={user.role !== 'officer'}
          placeholder={t('auth.districtPlaceholder')}
        />
        <p className="mt-1.5 text-xs text-muted-foreground">{t('settings.profileDistrictHint')}</p>
      </div>
      <p className="text-xs text-muted-foreground">{t('settings.profileEmailLocked')}</p>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <Button
        type="submit"
        disabled={!dirty || name.trim().length < 2}
        loading={saveMutation.isPending}
        loadingLabel={t('common.saving')}
      >
        {t('settings.profileSave')}
      </Button>
    </form>
  );
}

const notificationKey = 'agromind-notifications';

interface NotificationPrefs {
  risk: boolean;
  advice: boolean;
  officer: boolean;
}

function loadPrefs(): NotificationPrefs {
  try {
    const raw = window.localStorage.getItem(notificationKey);
    if (!raw) return { risk: true, advice: true, officer: false };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      risk: parsed.risk !== false,
      advice: parsed.advice !== false,
      officer: parsed.officer === true,
    };
  } catch {
    return { risk: true, advice: true, officer: false };
  }
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<NotificationPrefs>(loadPrefs);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  usePageTitle(t('settings.title'));

  useEffect(() => {
    try {
      window.localStorage.setItem(notificationKey, JSON.stringify(prefs));
    } catch {
      /* storage may be unavailable */
    }
  }, [prefs]);

  const exportMutation = useMutation({
    mutationFn: api.me.exportData,
    onSuccess: (data) => {
      downloadJson(`agromind-data-${user?.id ?? 'export'}.json`, data);
      toast({ description: t('settings.exportSuccess'), variant: 'success' });
    },
    onError: () => setExportError(t('settings.exportError')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.me.deleteAccount(deletePassword),
    onSuccess: async () => {
      toast({ description: t('settings.deleteSuccess'), variant: 'success' });
      await logout();
      navigate('/', { replace: true });
    },
    onError: () => setConfirmError(t('settings.deleteError')),
  });

  const handleDelete = () => {
    if (!user) return;
    if (confirmText.trim() !== t('settings.deleteConfirmWord')) {
      setConfirmError(t('settings.deleteConfirmMismatch'));
      return;
    }
    setConfirmError(null);
    deleteMutation.mutate();
  };

  if (!user) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground" role="status">
        {t('common.loading')}
      </p>
    );
  }

  return (
    <>
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} icon={SettingsIcon} iconClassName="bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/30" />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="border-s-4 border-s-tab-advice">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('settings.profileTitle')}
            </CardTitle>
            <CardDescription>{t('settings.profileBody')}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              {[
                { label: t('common.name'), value: user.name },
                { label: t('common.email'), value: user.email },
                { label: t('common.phone'), value: user.phone ?? t('common.notAvailable') },
                { label: t('common.district'), value: user.district ?? t('common.notAvailable') },
                { label: t('common.role'), value: t(`roles.${user.role}`) },
              ].map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="min-w-0 break-words text-end font-semibold">{row.value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
                {t('settings.consentStatus')}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {user.consent?.dataProcessing ? t('settings.consentGiven') : t('common.notAvailable')}
                {user.consent?.acceptedAt
                  ? ` · ${t('settings.consentAccepted')}: ${formatDateTime(user.consent.acceptedAt, i18n.language)}`
                  : ''}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {t('settings.accountCreated')}: {formatDate(user.createdAt, i18n.language)}
              </p>
            </div>
            <ProfileEditForm />
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="border-s-4 border-s-tab-rotation">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe2 className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('settings.languageTitle')}
              </CardTitle>
              <CardDescription>{t('settings.languageBody')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-semibold">{t('common.language')}:</span>
                <Badge variant="secondary">{i18n.language === 'en' ? 'English' : 'বাংলা'}</Badge>
              </div>
              <LanguageSwitcher />
            </CardContent>
          </Card>

          <Card className="border-s-4 border-s-tab-backtest">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Moon className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('common.theme')}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {t('common.theme')}: {t('common.light')} / {t('common.dark')}
              </p>
              <ThemeToggle />
            </CardContent>
          </Card>

          <Card className="border-s-4 border-s-tab-fertilizer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                {t('password.title')}
              </CardTitle>
              <CardDescription>{t('password.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              <ChangePasswordForm />
            </CardContent>
          </Card>

          <Card className="border-s-4 border-s-warning">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="h-4 w-4 text-warning" aria-hidden="true" />
                {t('settings.notificationsTitle')}
              </CardTitle>
              <CardDescription>{t('settings.notificationsBody')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {(
                  [
                    { key: 'risk' as const, label: t('settings.notifyRisk') },
                    { key: 'advice' as const, label: t('settings.notifyAdvice') },
                    { key: 'officer' as const, label: t('settings.notifyOfficer') },
                  ]
                ).map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-4">
                    <Label htmlFor={`notify-${item.key}`} className="font-normal">
                      {item.label}
                    </Label>
                    <Switch
                      id={`notify-${item.key}`}
                      checked={prefs[item.key]}
                      onCheckedChange={(checked) => setPrefs((current) => ({ ...current, [item.key]: checked }))}
                    />
                  </div>
                ))}
              </div>
              <PushToggle />
              <Alert variant="info" title={t('settings.localOnly')}>
                {t('settings.notificationsPending')}
              </Alert>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="border-s-4 border-s-tab-impact">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('settings.dataTitle')}
            </CardTitle>
            <CardDescription>{t('settings.dataBody')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => exportMutation.mutate()} loading={exportMutation.isPending} loadingLabel={t('settings.exporting')}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('settings.exportButton')}
            </Button>
            {exportError ? (
              <Alert variant="danger" className="mt-3" title={t('errors.genericTitle')}>
                {exportError}
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card className="border-s-4 border-s-muted-foreground">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LogOut className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {t('settings.logoutTitle')}
            </CardTitle>
            <CardDescription>{t('settings.logoutBody')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t('settings.logoutButton')}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5 border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            {t('settings.dangerTitle')}
          </CardTitle>
          <CardDescription>{t('settings.dangerBody')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog
            open={deleteOpen}
            onOpenChange={(open) => {
              setDeleteOpen(open);
              if (!open) {
                setConfirmText(''); setDeletePassword('');
                setConfirmError(null);
              }
            }}
          >
            <DialogTrigger asChild>
              <Button variant="danger">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('settings.deleteButton')}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('settings.deleteDialogTitle')}</DialogTitle>
                <DialogDescription>{t('settings.deleteDialogBody')}</DialogDescription>
              </DialogHeader>
              <div>
                <Label htmlFor="delete-confirm">
                  {t('settings.deleteConfirmPlaceholder')}: <span className="font-mono font-bold">{t('settings.deleteConfirmWord')}</span>
                </Label>
                <Input
                  id="delete-confirm"
                  className="mt-1.5"
                  autoComplete="off"
                  value={confirmText}
                  onChange={(event) => setConfirmText(event.target.value)}
                  aria-invalid={Boolean(confirmError)}
                />
                <Label htmlFor="delete-password" className="mt-3 block">{t('settings.deletePassword')}</Label>
                <Input id="delete-password" type="password" className="mt-1.5" autoComplete="current-password" value={deletePassword} onChange={(e)=>setDeletePassword(e.target.value)} />
                {confirmError ? <FieldError>{confirmError}</FieldError> : null}
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">{t('common.cancel')}</Button>
                </DialogClose>
                <Button
                  variant="danger"
                  onClick={handleDelete}
                  loading={deleteMutation.isPending}
                  loadingLabel={t('common.saving')}
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('settings.deleteButton')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </>
  );
}
