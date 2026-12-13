import { useTranslation } from 'react-i18next';
import { KeyRound, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LogoMark } from '@/components/common/Logo';
import { ChangePasswordForm } from './ChangePasswordForm';
import { useAuth } from '@/providers/AuthProvider';

/**
 * Blocking screen shown after login when the account carries
 * `mustChangePassword` (an admin issued a temporary password). The app
 * stays unreachable until a new password is set; logging out is the only
 * other way out. Rendered by AppRoutes in place of every route.
 */
export function ForcedPasswordChange() {
  const { t } = useTranslation();
  const { logout } = useAuth();

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-5 flex justify-center">
          <LogoMark className="h-12 w-12" />
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('password.forcedTitle')}
            </CardTitle>
            <CardDescription>{t('password.forcedBody')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm forced />
            <div className="mt-5 border-t border-border pt-4">
              <Button variant="outline" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {t('settings.logoutButton')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
