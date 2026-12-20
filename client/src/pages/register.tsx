import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Sprout, UserRoundCheck, Users } from 'lucide-react';
import { AuthShell } from '@/components/layout/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/input';
import { Label, FieldError, FieldHint, RequiredMark } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert } from '@/components/ui/alert';
import { useAuth } from '@/providers/AuthProvider';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { useDistricts } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { applyServerFieldErrors, getApiErrorMessage } from '@/lib/errors';
import { changeAppLanguage } from '@/i18n';
import { cn } from '@/lib/utils';
import type { SupportedLanguage, UserRole } from '@/api/types';

const registerFormSchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  role: z.enum(['farmer', 'officer']),
  language: z.enum(['bn', 'en']),
  phone: z.string(),
  district: z.string(),
  consent: z.boolean(),
});

type RegisterFormValues = z.infer<typeof registerFormSchema>;

export default function RegisterPage() {
  const { t } = useTranslation();
  const { register: registerUser, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const districtsQuery = useDistricts();
  usePageTitle(t('nav.register'));

  const schema = useMemo(
    () =>
      z
        .object({
          name: z
            .string()
            .trim()
            .min(1, t('validation.required'))
            .min(2, t('validation.nameMin'))
            .max(100, t('validation.maxLength', { max: 100 })),
          email: z.string().min(1, t('validation.required')).email(t('validation.email')),
          password: z
            .string()
            .min(1, t('validation.required'))
            .min(8, t('validation.passwordMin')),
          role: z.enum(['farmer', 'officer'] as [UserRole, UserRole]),
          language: z.enum(['bn', 'en'] as [SupportedLanguage, SupportedLanguage]),
          phone: z
            .string()
            .trim()
            .refine((value) => value === '' || /^01[3-9]\d{8}$/.test(value), t('validation.phone')),
          district: z.string().trim().max(60, t('validation.maxLength', { max: 60 })),
          consent: z.boolean().refine((value) => value === true, t('auth.consentRequired')),
        })
        .strict()
        .superRefine((values, ctx) => {
          // An officer without a district has no area and farmers can
          // never reach them (fixes #21/#24).
          if (values.role === 'officer' && !values.district.trim()) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['district'],
              message: t('auth.districtRequiredOfficer'),
            });
          }
        }),
    [t],
  );

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      role: 'farmer',
      language: 'bn',
      phone: '',
      district: '',
      consent: false,
    },
    mode: 'onTouched',
  });

  const role = form.watch('role');

  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'officer' ? '/officer' : '/app'} replace />;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const payload = await registerUser({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
        language: values.language,
        ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
        ...(values.district.trim() ? { district: values.district.trim() } : {}),
        consent: { dataProcessing: true },
      });
      if (values.language !== 'bn' && values.language !== 'en') {
        await changeAppLanguage('bn');
      } else {
        await changeAppLanguage(values.language);
      }
      toast({ description: t('auth.registerSuccess'), variant: 'success' });
      navigate(
        payload.user.role === 'admin' ? '/admin' : payload.user.role === 'officer' ? '/officer' : '/app',
        { replace: true },
      );
    } catch (error) {
      // Field-level server validation (details[]) under the exact
      // input, plus the root message as a summary.
      applyServerFieldErrors(
        error,
        (field, message) =>
          form.setError(field as keyof RegisterFormValues, { message }),
        ['name', 'email', 'password', 'phone', 'district', 'role'],
      );
      form.setError('root.server', { message: getApiErrorMessage(error, t) });
    }
  });

  const rootError = form.formState.errors.root?.server?.message;

  return (
    <AuthShell
      title={t('auth.registerTitle')}
      subtitle={t('auth.registerSubtitle')}
      footer={
        <>
          {t('auth.hasAccount')}{' '}
          <Link to="/login" className="font-semibold text-primary underline underline-offset-4">
            {t('nav.login')}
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

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">
            {t('auth.roleLabel')}
            <RequiredMark />
          </legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[
              { value: 'farmer' as const, label: t('auth.roleFarmer'), desc: t('auth.roleFarmerDesc'), icon: Sprout },
              { value: 'officer' as const, label: t('auth.roleOfficer'), desc: t('auth.roleOfficerDesc'), icon: Users },
            ].map((option) => {
              const Icon = option.icon;
              const selected = role === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 transition',
                    selected
                      ? 'border-primary bg-primary-soft/70 shadow-xs'
                      : 'border-border bg-card hover:border-primary/30',
                  )}
                >
                  <input type="radio" value={option.value} className="sr-only" {...form.register('role')} />
                  <span
                    className={cn(
                      'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg',
                      selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{option.label}</span>
                    <span className="mt-0.5 block text-2xs leading-5 text-muted-foreground">{option.desc}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {form.formState.errors.role ? <FieldError>{form.formState.errors.role.message}</FieldError> : null}
        </fieldset>

        <div>
          <Label htmlFor="name">
            {t('auth.nameLabel')}
            <RequiredMark />
          </Label>
          <Input
            id="name"
            autoComplete="name"
            placeholder={t('auth.namePlaceholder')}
            className="mt-1.5"
            aria-invalid={Boolean(form.formState.errors.name)}
            {...form.register('name')}
          />
          {form.formState.errors.name ? <FieldError>{form.formState.errors.name.message}</FieldError> : null}
        </div>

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
            {...form.register('email')}
          />
          {form.formState.errors.email ? <FieldError>{form.formState.errors.email.message}</FieldError> : null}
        </div>

        <div>
          <Label htmlFor="password">
            {t('auth.passwordLabel')}
            <RequiredMark />
          </Label>
          <div className="relative mt-1.5">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.passwordPlaceholder')}
              className="pe-11"
              aria-invalid={Boolean(form.formState.errors.password)}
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
            <FieldError>{form.formState.errors.password.message}</FieldError>
          ) : (
            <FieldHint>{t('auth.passwordHint')}</FieldHint>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="phone">
              {t('auth.phoneLabel')} <span className="font-normal text-muted-foreground">({t('common.optional')})</span>
            </Label>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={t('auth.phonePlaceholder')}
              className="mt-1.5"
              aria-invalid={Boolean(form.formState.errors.phone)}
              {...form.register('phone')}
            />
            {form.formState.errors.phone ? <FieldError>{form.formState.errors.phone.message}</FieldError> : null}
          </div>
          <div>
            <Label htmlFor="district">
              {t('auth.districtLabel')}{' '}
              {role === 'officer' ? (
                <RequiredMark />
              ) : (
                <span className="font-normal text-muted-foreground">({t('common.optional')})</span>
              )}
            </Label>
            <DistrictSelect
              id="district"
              name="district"
              disabled={districtsQuery.isPending}
              className="mt-1.5"
              placeholder={t('auth.districtPlaceholder')}
              ariaInvalid={Boolean(form.formState.errors.district)}
              value={form.watch('district')}
              onChange={(district) =>
                form.setValue('district', district, { shouldValidate: true, shouldTouch: true })
              }
              onBlur={() => void form.trigger('district')}
            />
            {form.formState.errors.district ? (
              <FieldError>{form.formState.errors.district.message}</FieldError>
            ) : districtsQuery.isPending ? (
              <FieldHint>{t('common.loading')}</FieldHint>
            ) : districtsQuery.isError ? (
              <FieldError>{t('errors.network')}</FieldError>
            ) : null}
          </div>
        </div>

        <div>
          <Label htmlFor="language">{t('auth.languageLabel')}</Label>
          <Select id="language" className="mt-1.5" {...form.register('language')}>
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </Select>
        </div>

        <div className="rounded-xl border border-border bg-muted/40 p-4">
          <h2 className="text-sm font-semibold">{t('auth.consentTitle')}</h2>
          <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t('auth.consentText')}</p>
          <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
            {t('legal.registerNote')}{' '}
            <Link
              to="/terms"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary underline underline-offset-4"
            >
              {t('legal.termsTitle')}
            </Link>{' '}
            {t('legal.and')}{' '}
            <Link
              to="/privacy"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary underline underline-offset-4"
            >
              {t('legal.privacyTitle')}
            </Link>
            .
          </p>
          <Checkbox
            className="mt-3"
            label={t('auth.consentCheckbox')}
            aria-invalid={Boolean(form.formState.errors.consent)}
            {...form.register('consent')}
          />
          {form.formState.errors.consent ? (
            <FieldError>{form.formState.errors.consent.message}</FieldError>
          ) : null}
        </div>

        {role === 'officer' ? (
          <Alert variant="info" title={t('auth.roleOfficer')}>
            {t('auth.officerApprovalNote')}
          </Alert>
        ) : null}

        <Button
          type="submit"
          className="w-full"
          size="lg"
          loading={form.formState.isSubmitting}
          loadingLabel={t('common.loading')}
        >
          {!form.formState.isSubmitting ? <UserRoundCheck className="h-4 w-4" aria-hidden="true" /> : null}
          {t('auth.registerButton')}
        </Button>
      </form>
    </AuthShell>
  );
}
