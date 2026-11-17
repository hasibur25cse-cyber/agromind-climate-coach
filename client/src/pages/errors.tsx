import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Compass, Home, LayoutDashboard, RefreshCw, ShieldX, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useAuth } from '@/providers/AuthProvider';

function ErrorPage({
  icon: Icon,
  code,
  title,
  description,
  children,
}: {
  icon: typeof Compass;
  code: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center py-16 text-center">
      <div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Icon className="h-8 w-8" aria-hidden="true" />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.24em] text-accent">{code}</p>
      <h1 className="mt-2 text-3xl">{title}</h1>
      <p className="mt-3 max-w-md leading-8 text-muted-foreground">{description}</p>
      <div className="mt-7 flex flex-col gap-2 sm:flex-row">{children}</div>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  usePageTitle(t('errors.notFoundTitle'));
  return (
    <ErrorPage
      icon={Compass}
      code="404"
      title={t('errors.notFoundTitle')}
      description={t('errors.notFoundBody')}
    >
      <Button asChild>
        <Link to="/">
          <Home className="h-4 w-4" aria-hidden="true" />
          {t('errors.backHome')}
        </Link>
      </Button>
      {isAuthenticated ? (
        <Button asChild variant="outline">
          <Link to="/app">
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            {t('errors.backDashboard')}
          </Link>
        </Button>
      ) : null}
    </ErrorPage>
  );
}

export function ForbiddenPage() {
  const { t } = useTranslation();
  usePageTitle(t('errors.forbiddenTitle'));
  return (
    <ErrorPage
      icon={ShieldX}
      code="403"
      title={t('errors.forbiddenTitle')}
      description={t('errors.forbiddenBody')}
    >
      <Button asChild>
        <Link to="/app">
          <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          {t('errors.backDashboard')}
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/">{t('errors.backHome')}</Link>
      </Button>
    </ErrorPage>
  );
}

export function OfflinePage() {
  const { t } = useTranslation();
  usePageTitle(t('errors.offlineTitle'));
  return (
    <ErrorPage
      icon={WifiOff}
      code="OFFLINE"
      title={t('errors.offlineTitle')}
      description={t('errors.offlineBody')}
    >
      <Button onClick={() => window.location.reload()}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        {t('errors.offlineRetry')}
      </Button>
      <Button asChild variant="outline">
        <Link to="/">{t('errors.backHome')}</Link>
      </Button>
    </ErrorPage>
  );
}
