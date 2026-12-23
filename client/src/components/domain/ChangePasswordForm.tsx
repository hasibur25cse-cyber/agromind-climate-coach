import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label, FieldError, FieldHint, RequiredMark } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { api } from '@/api/endpoints';
import { queryKeys } from '@/api/hooks';
import type { User } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/errors';

interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

function PasswordField({
  id,
  label,
  autoComplete,
  error,
  hint,
  registration,
}: {
  id: string;
  label: string;
  autoComplete: string;
  error?: string;
  hint?: string;
  registration: UseFormRegisterReturn;
}) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <div>
      <Label htmlFor={id}>
        {label}
        <RequiredMark />
      </Label>
      <div className="relative mt-1.5">
        <Input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          className="pe-11"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          {...registration}
        />
        <button
          type="button"
          onClick={() => setShow((value) => !value)}
          className="absolute end-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
          aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
        >
          {show ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : hint ? (
        <FieldHint>{hint}</FieldHint>
      ) : null}
    </div>
  );
}

/**
 * Shared change-password form: the Settings card and the forced-change
 * screen (after an admin reset, where the temporary password is the
 * "current" one) both use it, so validation can never drift apart.
 * New-password rules match registration (at least 8 characters).
 */
export function ChangePasswordForm({
  forced = false,
  onSuccess,
}: {
  forced?: boolean;
  onSuccess?: () => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [succeeded, setSucceeded] = useState(false);

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, t('validation.required')),
          newPassword: z
            .string()
            .min(1, t('validation.required'))
            .min(8, t('validation.passwordMin')),
          confirmPassword: z.string().min(1, t('validation.required')),
        })
        .superRefine((values, ctx) => {
          if (values.newPassword && values.newPassword === values.currentPassword) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['newPassword'],
              message: t('password.sameAsCurrent'),
            });
          }
          if (values.confirmPassword && values.confirmPassword !== values.newPassword) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['confirmPassword'],
              message: t('password.mismatch'),
            });
          }
        }),
    [t],
  );

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSucceeded(false);
    try {
      const result = await api.auth.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      // Clear the forced-change flag locally even if the server does not
      // echo the user, so the blocking screen lifts immediately.
      queryClient.setQueryData<User | null>(queryKeys.me, (current) =>
        current ? { ...current, ...(result?.user ?? {}), mustChangePassword: false } : current,
      );
      form.reset();
      setSucceeded(true);
      toast({ description: t('password.success'), variant: 'success' });
      onSuccess?.();
    } catch (error) {
      const message =
        error instanceof ApiError &&
        (error.code === 'WRONG_CURRENT_PASSWORD' || error.status === 401)
          ? t('password.currentWrong')
          : getApiErrorMessage(error, t);
      form.setError('root.server', { message });
    }
  });

  const rootError = form.formState.errors.root?.server?.message;
  const errors = form.formState.errors;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {rootError ? (
        <Alert variant="danger" title={t('common.error')}>
          {rootError}
        </Alert>
      ) : null}
      {succeeded && !forced ? (
        <Alert variant="success">{t('password.success')}</Alert>
      ) : null}

      <PasswordField
        id="current-password"
        label={forced ? t('password.temporaryLabel') : t('password.currentLabel')}
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        registration={form.register('currentPassword')}
      />
      <PasswordField
        id="new-password"
        label={t('password.newLabel')}
        autoComplete="new-password"
        error={errors.newPassword?.message}
        hint={t('auth.passwordHint')}
        registration={form.register('newPassword')}
      />
      <PasswordField
        id="confirm-password"
        label={t('password.confirmLabel')}
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        registration={form.register('confirmPassword')}
      />

      <Button
        type="submit"
        loading={form.formState.isSubmitting}
        loadingLabel={t('common.saving')}
        disabled={form.formState.isSubmitting}
      >
        {!form.formState.isSubmitting ? <KeyRound className="h-4 w-4" aria-hidden="true" /> : null}
        {t('password.submit')}
      </Button>
    </form>
  );
}
