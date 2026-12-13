import { Navigate, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Hourglass } from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { EmptyState } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import type { UserRole } from '@/api/types';
import { AuthLoading } from './RequireAuth';

export function RequireRole({ roles }: { roles: UserRole[] }) {
  const { user, isLoading, refresh } = useAuth();
  const { t } = useTranslation();

  if (isLoading) return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/403" replace />;

  // A pending officer passes the role check but every officer API call is
  // 403 OFFICER_NOT_APPROVED. Show the real state instead of a dashboard
  // full of generic errors (issue 27). useMe polls while pending, so this
  // screen swaps to the dashboard by itself once an admin approves.
  if (user.role === 'officer' && !user.officerApproved) {
    return (
      <EmptyState
        icon={Hourglass}
        title={t('officer.pendingTitle')}
        description={t('officer.pendingBody')}
        action={
          <Button type="button" onClick={() => void refresh()}>
            {t('officer.pendingRefresh')}
          </Button>
        }
      />
    );
  }

  return <Outlet />;
}
