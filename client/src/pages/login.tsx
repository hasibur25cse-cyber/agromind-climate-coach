import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Eye, EyeOff, LogIn } from 'lucide-react';
import { AuthShell } from '@/components/layout/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label, FieldError, FieldHint, RequiredMark } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { api } from '@/api/endpoints';
import type { LoginInput } from '@/api/types';

interface LocationState {
  from?: string;
}

/** Only same-app absolute paths may be honoured as a post-login target. */
function safeFrom(state: LocationState | null): string | null {
  const from = state?.from;
  if (!from || !from.startsWith('/') || from.startsWith('//') || from.includes('\\')) return null;
  return from;
}

export default function LoginPage() {
  const { t } = useTranslation();
  const { login, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [showResetNote, setShowResetNote] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetPhone, setResetPhone] = useState('');
  const [resetState, setResetState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  usePageTitle(t('nav.login'));

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t('validation.required')).email(t('validation.email')),
        password: z.string().min(1, t('validation.required')),
      }),
    [t],
  );

  const form = useForm<LoginInput>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
    mode: 'onTouched',
  });

  const destination =
    user?.role === 'admin' ? '/admin' : user?.role === 'officer' ? '/officer' : '/app';

  useEffect(() => {
    form.clearErrors('root');
  }, [form]);

  if (user) {
    const state = location.state as LocationState | null;
    return <Navigate to={safeFrom(state) ?? destination} replace />;
  }

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const payload = await login(values);
      toast({ description: t('auth.loginSuccess'), variant: 'success' });
      const state = location.state as LocationState | null;
      const roleHome =
        payload.user.role === 'admin' ? '/admin' : payload.user.role === 'officer' ? '/officer' : '/app';
      navigate(safeFrom(state) ?? roleHome, { replace: true });
    } catch (error) {
      form.setError('root.server', { message: getApiErrorMessage(error, t) });
    }
  });

  const rootError = form.formState.errors.root?.server?.message;

  return (
    <AuthShell
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        <>
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-semibold text-primary underline underline-offset-4">
            {t('nav.register')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {rootError ? (
          <Alert variant="danger" title={t('common.error')}>
            {rootError}
          </Alert>
        ) : null}

        <div>
          <Label htmlFor="email">
            {t('auth.emailLabel')}
            <RequiredMark />
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder={t('auth.emailPlaceholder')}
            className="mt-1.5"
            aria-invalid={Boolean(form.formState.errors.email)}
            aria-describedby={form.formState.errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
          {form.formState.errors.email ? (
            <FieldError id="email-error">{form.formState.errors.email.message}</FieldError>
          ) : null}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="password">
              {t('auth.passwordLabel')}
              <RequiredMark />
            </Label>
            <button
              type="button"
              onClick={() => {
                setShowResetNote((value) => !value);
                // Prefill with whatever email is already typed above.
                setResetEmail((current) => current || form.getValues('email'));
              }}
              className="text-xs font-semibold text-accent hover:underline"
              aria-expanded={showResetNote}
            >
              {t('auth.forgotPassword')}
            </button>
          </div>
          <div className="relative mt-1.5">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder={t('auth.passwordPlaceholder')}
              className="pe-11"
              aria-invalid={Boolean(form.formState.errors.password)}
              aria-describedby={form.formState.errors.password ? 'password-error' : undefined}
              {...form.register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute end-1 top-1 grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
          {form.formState.errors.password ? (
            <FieldError id="password-error">{form.formState.errors.password.message}</FieldError>
          ) : null}
          {showResetNote ? (
            <div className="mt-2 space-y-3 rounded-lg border border-border bg-muted/50 p-3">
              <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('auth.forgotPasswordNote')}
              </p>
              {resetState === 'sent' ? (
                <Alert variant="success">{t('auth.resetRequestSent')}</Alert>
              ) : (
                <>
                  <div>
                    <Label htmlFor="reset-email">{t('auth.emailLabel')}</Label>
                    <Input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      placeholder={t('auth.emailPlaceholder')}
                      className="mt-1.5"
                      value={resetEmail}
                      onChange={(event) => setResetEmail(event.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="reset-phone">{t('auth.resetRequestPhoneLabel')}</Label>
                    <Input
                      id="reset-phone"
                      type="tel"
                      autoComplete="tel"
                      inputMode="tel"
                      placeholder={t('auth.resetRequestPhonePlaceholder')}
                      className="mt-1.5"
                      value={resetPhone}
                      onChange={(event) => setResetPhone(event.target.value)}
                    />
                  </div>
                  {resetState === 'error' ? (
                    <Alert variant="danger">{t('auth.resetRequestError')}</Alert>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={resetState === 'sending' || !resetEmail.trim()}
                    loading={resetState === 'sending'}
                    loadingLabel={t('common.loading')}
                    onClick={async () => {
                      setResetState('sending');
                      try {
                        await api.auth.requestPasswordReset({
                          email: resetEmail.trim(),
                          ...(resetPhone.trim() ? { phone: resetPhone.trim() } : {}),
                        });
                        setResetState('sent');
                      } catch {
                        setResetState('error');
                      }
                    }}
                  >
                    {t('auth.resetRequestSubmit')}
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </div>

        <Button type="submit" className="w-full" size="lg" loading={form.formState.isSubmitting} loadingLabel={t('common.loading')}>
          {!form.formState.isSubmitting ? <LogIn className="h-4 w-4" aria-hidden="true" /> : null}
          {t('auth.loginButton')}
        </Button>

        <FieldHint className="text-center">{t('auth.officerApprovalNote')}</FieldHint>
      </form>
    </AuthShell>
  );
}
