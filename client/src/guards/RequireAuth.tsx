import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/providers/AuthProvider';
import { LogoMark } from '@/components/common/Logo';
import { Skeleton } from '@/components/ui/skeleton';
import { useTranslation } from 'react-i18next';

export function AuthLoading() {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-screen place-items-center bg-background" role="status" aria-live="polite">
      <span className="sr-only">{t('common.loading')}</span>
      <div className="flex w-40 flex-col items-center gap-5">
        <LogoMark className="h-12 w-12 animate-pulse-soft" />
        <div className="w-full space-y-2">
          <Skeleton className="h-2.5 w-full" />
          <Skeleton className="h-2.5 w-2/3" />
        </div>
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoading />;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
