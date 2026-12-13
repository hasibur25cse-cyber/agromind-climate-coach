import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth, AuthLoading } from '@/guards/RequireAuth';
import { RequireRole } from '@/guards/RequireRole';
import { useAuth } from '@/providers/AuthProvider';
import { ForcedPasswordChange } from '@/components/domain/ForcedPasswordChange';
import LandingPage from '@/pages/landing';


const AboutAiPage = lazy(() => import('@/pages/about-ai'));
const DocsPage = lazy(() => import('@/pages/docs'));
const LoginPage = lazy(() => import('@/pages/login'));
const RegisterPage = lazy(() => import('@/pages/register'));
const DashboardPage = lazy(() => import('@/pages/app/dashboard'));
const NewFarmPage = lazy(() => import('@/pages/app/farm-new'));
const FarmDetailPage = lazy(() => import('@/pages/app/farm-detail'));
const FarmReportPage = lazy(() => import('@/pages/app/farm-report'));
const CropDetailPage = lazy(() => import('@/pages/app/crop-detail'));
const SettingsPage = lazy(() => import('@/pages/app/settings'));
const HelpPage = lazy(() => import('@/pages/app/help'));
const AssistantPage = lazy(() => import('@/pages/app/assistant'));
const MarketPage = lazy(() => import('@/pages/app/market'));
const MarketplacePage = lazy(() => import('@/pages/app/marketplace'));
const CommunityPage = lazy(() => import('@/pages/app/community'));
const OfficerDashboardPage = lazy(() => import('@/pages/officer/dashboard'));
const AdminDashboardPage = lazy(() => import('@/pages/admin/dashboard'));
const AdminKnowledgePage = lazy(() => import('@/pages/admin/knowledge'));
const AdminUsersPage = lazy(() => import('@/pages/admin/users'));
const AdminOfficersPage = lazy(() => import('@/pages/admin/officers'));
const AdminFarmsPage = lazy(() => import('@/pages/admin/farms'));
const AdminFarmDetailPage = lazy(() => import('@/pages/admin/farm-detail'));
const AdminUserOverviewPage = lazy(() => import('@/pages/admin/user-overview'));
const AdminAdvicePage = lazy(() => import('@/pages/admin/advice'));
const AdminMessagesPage = lazy(() => import('@/pages/admin/messages'));
const AdminSupportPage = lazy(() => import('@/pages/admin/support'));
const AdminCommunityPage = lazy(() => import('@/pages/admin/community'));
const AdminMarketPage = lazy(() => import('@/pages/admin/market'));
const DesignPage = lazy(() => import('@/pages/design'));
const NotFoundPage = lazy(() => import('@/pages/errors').then((module) => ({ default: module.NotFoundPage })));
const ForbiddenPage = lazy(() => import('@/pages/errors').then((module) => ({ default: module.ForbiddenPage })));
const OfflinePage = lazy(() => import('@/pages/errors').then((module) => ({ default: module.OfflinePage })));

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const id = decodeURIComponent(hash.slice(1));
      const frame = requestAnimationFrame(() => {
        const element = document.getElementById(id);
        if (element) {
          element.scrollIntoView();
        } else {
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        }
      });
      return () => cancelAnimationFrame(frame);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

function OfflineBanner() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2.5 text-center text-xs font-semibold text-warning-foreground shadow-lg lg:bottom-0"
      role="status"
    >
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      {t('errors.offlineTitle')} — {t('errors.offlineBody')}
    </div>
  );
}

function AppRoutes() {
  const { isAuthenticated, user } = useAuth();
  const home = user?.role === 'admin' ? '/admin' : user?.role === 'officer' ? '/officer' : '/app';
  // Admin-issued temporary password: nothing else is reachable until the
  // user sets their own password (or logs out from that screen).
  if (user?.mustChangePassword) return <ForcedPasswordChange />;
  return (
    <Suspense fallback={<AuthLoading />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="about-ai" element={<AboutAiPage />} />
          <Route path="docs" element={<DocsPage />} />
          <Route path="403" element={<ForbiddenPage />} />
          <Route path="offline" element={<OfflinePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="login" element={isAuthenticated ? <Navigate to={home} replace /> : <LoginPage />} />
        <Route path="register" element={isAuthenticated ? <Navigate to={home} replace /> : <RegisterPage />} />
        <Route path="design" element={<DesignPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="app" element={<DashboardPage />} />
            <Route path="app/farms/new" element={<NewFarmPage />} />
            <Route path="app/farms/:farmId" element={<FarmDetailPage />} />
            <Route path="app/farms/:farmId/report" element={<FarmReportPage />} />
            <Route path="app/farms/:farmId/crops/:cropId" element={<CropDetailPage />} />
            <Route path="app/settings" element={<SettingsPage />} />
            <Route path="app/help" element={<HelpPage />} />
            <Route path="app/assistant" element={<AssistantPage />} />
            <Route path="app/market" element={<MarketPage />} />
            <Route path="app/marketplace" element={<MarketplacePage />} />
            <Route path="app/community" element={<CommunityPage />} />
            <Route element={<RequireRole roles={['officer', 'admin']} />}>
              <Route path="officer" element={<OfficerDashboardPage />} />
            </Route>
            <Route element={<RequireRole roles={['admin']} />}>
              <Route path="admin" element={<AdminDashboardPage />} />
              <Route path="admin/knowledge" element={<AdminKnowledgePage />} />
              <Route path="admin/users" element={<AdminUsersPage />} />
              <Route path="admin/officers" element={<AdminOfficersPage />} />
              <Route path="admin/farms" element={<AdminFarmsPage />} />
              <Route path="admin/farms/:farmId" element={<AdminFarmDetailPage />} />
              <Route path="admin/users/:userId/overview" element={<AdminUserOverviewPage />} />
              <Route path="admin/advice" element={<AdminAdvicePage />} />
              <Route path="admin/messages" element={<AdminMessagesPage />} />
              <Route path="admin/support" element={<AdminSupportPage />} />
              <Route path="admin/community" element={<AdminCommunityPage />} />
              <Route path="admin/market" element={<AdminMarketPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <AppRoutes />
      <OfflineBanner />
    </>
  );
}
