import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/pages/login';
import HelpPage from '@/pages/app/help';
import SettingsPage from '@/pages/app/settings';
import { TermsPage, PrivacyPage } from '@/pages/legal';
import { AppShell } from '@/components/layout/AppShell';
import { PublicFooter } from '@/components/layout/PublicLayout';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

/**
 * Overnight missing-items batches 1–2, client side:
 * 1. login password-reset request form, 2. settings profile edit,
 * 3. help "my reports" list, 4. AppShell unread-message badge,
 * 5. Terms/Privacy pages + footer links. (6. PWA prompt below.)
 */

const state = vi.hoisted(() => ({
  user: null as null | Record<string, unknown>,
  requestPasswordReset: vi.fn(),
  updateProfile: vi.fn(),
  supportMine: vi.fn(),
  supportReport: vi.fn(),
  unreadMessageCount: vi.fn(),
  districts: vi.fn(),
  notificationsList: vi.fn(),
}));

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: state.user,
    isLoading: false,
    isAuthenticated: Boolean(state.user),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    auth: { requestPasswordReset: state.requestPasswordReset },
    me: {
      updateProfile: state.updateProfile,
      exportData: vi.fn(),
      deleteAccount: vi.fn(),
    },
    support: { mine: state.supportMine, report: state.supportReport },
    farms: { unreadMessageCount: state.unreadMessageCount },
    geo: { districts: state.districts },
    notifications: {
      list: state.notificationsList,
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    },
  },
}));

const farmer = {
  id: 'u1',
  name: 'Test Farmer',
  email: 'farmer@example.com',
  role: 'farmer',
  language: 'bn',
  phone: '01712345678',
  district: 'Bogura',
  consent: { dataProcessing: true, acceptedAt: '2026-01-01T00:00:00.000Z' },
  createdAt: '2026-01-01T00:00:00.000Z',
};

function wrap(node: React.ReactNode, path = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await changeAppLanguage('en');
  state.user = null;
  state.requestPasswordReset.mockReset().mockResolvedValue({ message: 'ok' });
  state.updateProfile.mockReset();
  state.supportMine.mockReset().mockResolvedValue([]);
  state.supportReport.mockReset().mockResolvedValue({});
  state.unreadMessageCount.mockReset().mockResolvedValue(0);
  state.districts.mockReset().mockResolvedValue({
    districts: [
      { district: 'Bogura', districtBn: 'বগুড়া', upazilas: [] },
      { district: 'Dhaka', districtBn: 'ঢাকা', upazilas: [] },
    ],
  });
  state.notificationsList.mockReset().mockResolvedValue({ items: [], unreadCount: 0 });
  window.localStorage.clear();
});

describe('1. login password-reset request form', () => {
  it('expands from forgot-password, prefills email, submits and shows the generic confirmation', async () => {
    const user = userEvent.setup();
    wrap(<LoginPage />, '/login');

    await user.type(screen.getByLabelText(/Email address/, { selector: 'input' }), 'farmer@example.com');
    await user.click(screen.getByRole('button', { name: 'Forgot your password?' }));

    const resetEmail = screen.getByLabelText(/^Email address$/, { selector: '#reset-email' });
    expect(resetEmail).toHaveValue('farmer@example.com');
    await user.type(screen.getByLabelText(/Contact phone/), '01712345678');
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() =>
      expect(state.requestPasswordReset).toHaveBeenCalledWith({
        email: 'farmer@example.com',
        phone: '01712345678',
      }),
    );
    expect(await screen.findByText(/Request received/)).toBeInTheDocument();
  });
});

describe('2. settings profile edit form', () => {
  it('saves name/phone/district through PATCH /api/me and keeps email read-only', async () => {
    state.user = { ...farmer };
    state.updateProfile.mockResolvedValue({ ...farmer, name: 'New Name' });
    const user = userEvent.setup();
    wrap(<SettingsPage />, '/app/settings');

    expect(screen.getByText(/Email cannot be changed/)).toBeInTheDocument();
    const nameInput = screen.getByLabelText(/^Name$/, { selector: '#profile-name' });
    await user.clear(nameInput);
    await user.type(nameInput, 'New Name');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() =>
      expect(state.updateProfile).toHaveBeenCalledWith({
        name: 'New Name',
        phone: '01712345678',
        district: 'Bogura',
      }),
    );
  });
});

describe('3. help my-reports list', () => {
  it('lists own reports with status and admin reply', async () => {
    state.user = { ...farmer };
    state.supportMine.mockResolvedValue([
      {
        id: 'r1',
        user: 'u1',
        category: 'app',
        message: 'App crashes on open',
        status: 'resolved',
        adminNote: 'Fixed in the latest update',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
      {
        id: 'r2',
        user: 'u1',
        category: 'weather',
        message: 'Rain info looks wrong',
        status: 'open',
        createdAt: '2026-12-03T00:00:00.000Z',
        updatedAt: '2026-12-03T00:00:00.000Z',
      },
    ]);
    wrap(<HelpPage />, '/app/help');

    expect(await screen.findByText('My reports')).toBeInTheDocument();
    expect(await screen.findByText('App crashes on open')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText(/Fixed in the latest update/)).toBeInTheDocument();
    expect(screen.getByText('Rain info looks wrong')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });
});

describe('4. AppShell unread-message badge', () => {
  it('shows the unread count on the farmer dashboard nav item', async () => {
    state.user = { ...farmer };
    state.unreadMessageCount.mockResolvedValue(3);
    wrap(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<p>page</p>} />
        </Route>
      </Routes>,
      '/app',
    );
    const badges = await screen.findAllByLabelText('3 unread messages');
    expect(badges.length).toBeGreaterThanOrEqual(1);
    expect(badges[0]).toHaveTextContent('3');
  });

  it('shows no badge when the count is zero', async () => {
    state.user = { ...farmer };
    state.unreadMessageCount.mockResolvedValue(0);
    wrap(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<p>page</p>} />
        </Route>
      </Routes>,
      '/app',
    );
    await waitFor(() => expect(state.unreadMessageCount).toHaveBeenCalled());
    expect(screen.queryByLabelText(/unread messages/)).not.toBeInTheDocument();
  });
});

describe('5. Terms and Privacy pages', () => {
  it('renders terms sections and links to privacy', () => {
    wrap(<TermsPage />, '/terms');
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeInTheDocument();
    expect(screen.getByText(/Advice is guidance, not a guarantee/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  });

  it('renders privacy sections honestly (export/delete, no email reset)', () => {
    wrap(<PrivacyPage />, '/privacy');
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText(/AgroMind does not send email/)).toBeInTheDocument();
    expect(screen.getByText(/download all of your data/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute('href', '/terms');
  });

  it('footer links to /terms and /privacy', () => {
    wrap(<PublicFooter />);
    expect(screen.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute('href', '/terms');
    const privacyLinks = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href') === '/privacy');
    expect(privacyLinks).toHaveLength(1);
  });
});

import { act } from '@testing-library/react';
import { InstallPrompt, INSTALL_DISMISSED_KEY } from '@/components/common/InstallPrompt';

describe('6. PWA install prompt', () => {
  function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: ReturnType<typeof vi.fn>;
      userChoice: Promise<{ outcome: string }>;
    };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome });
    act(() => {
      window.dispatchEvent(event);
    });
    return event;
  }

  it('captures beforeinstallprompt, shows the banner, and installs on click', async () => {
    const user = userEvent.setup();
    wrap(<InstallPrompt />);
    expect(screen.queryByText('Install AgroMind')).not.toBeInTheDocument();

    const event = fireBeforeInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);
    expect(await screen.findByText('Install AgroMind')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(event.prompt).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByText('Install AgroMind')).not.toBeInTheDocument(),
    );
  });

  it('dismiss is remembered in localStorage and the banner stays hidden next time', async () => {
    const user = userEvent.setup();
    const first = wrap(<InstallPrompt />);
    fireBeforeInstallPrompt();
    expect(await screen.findByText('Install AgroMind')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Not now' })[0]);
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1');
    first.unmount();

    wrap(<InstallPrompt />);
    fireBeforeInstallPrompt();
    expect(screen.queryByText('Install AgroMind')).not.toBeInTheDocument();
  });

  it('declining the native prompt also remembers the dismissal', async () => {
    const user = userEvent.setup();
    wrap(<InstallPrompt />);
    fireBeforeInstallPrompt('dismissed');
    expect(await screen.findByText('Install AgroMind')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1'),
    );
  });
});
