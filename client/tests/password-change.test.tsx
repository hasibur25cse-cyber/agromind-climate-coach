import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import SettingsPage from '@/pages/app/settings';
import AdminUsersPage from '@/pages/admin/users';
import LoginPage from '@/pages/login';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import { ApiError } from '@/lib/api';
import type { User } from '@/api/types';

const mocks = vi.hoisted(() => ({
  changePassword: vi.fn(),
  resetUserPassword: vi.fn(),
  adminUsers: vi.fn(),
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    auth: { changePassword: mocks.changePassword },
    admin: {
      users: mocks.adminUsers,
      resetUserPassword: mocks.resetUserPassword,
      approveOfficer: vi.fn(),
      revokeOfficer: vi.fn(),
      changeUserRole: vi.fn(),
    },
    me: { exportData: vi.fn(), deleteAccount: vi.fn(), updateProfile: vi.fn() },
    // Settings profile-edit district select loads the district list.
    geo: {
      districts: vi.fn().mockResolvedValue({
        districts: [{ district: 'Bogura', districtBn: 'বগুড়া', upazilas: [] }],
      }),
    },
    push: { test: vi.fn() },
  },
}));

const authState: { user: User | null } = { user: null };

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: authState.user,
    isLoading: false,
    isAuthenticated: Boolean(authState.user),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(async () => {
      authState.user = null;
    }),
    refresh: vi.fn(),
  }),
}));

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'farmer-1',
    name: 'রহিম উদ্দিন',
    email: 'rahim@example.com',
    role: 'farmer',
    language: 'bn',
    phone: null,
    district: 'Bogura',
    consent: { dataProcessing: true, acceptedAt: '2026-12-01T00:00:00.000Z' },
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function renderWithProviders(ui: React.ReactNode, queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})) {
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}

async function fillPasswordForm(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  current: string,
  next: string,
  confirm: string,
) {
  await user.type(container.querySelector('#current-password')!, current);
  await user.type(container.querySelector('#new-password')!, next);
  await user.type(container.querySelector('#confirm-password')!, confirm);
}

describe('password change (client)', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
    authState.user = makeUser();
    mocks.changePassword.mockReset();
    mocks.resetUserPassword.mockReset();
    mocks.adminUsers.mockReset();
  });

  it('settings card validates like registration, then changes the password', async () => {
    const user = userEvent.setup();
    mocks.changePassword.mockResolvedValue({});
    const { container } = renderWithProviders(<SettingsPage />);

    expect(screen.getByText('পাসওয়ার্ড বদলান', { selector: 'h3,div,span' })).toBeInTheDocument();

    // Too short + mismatched confirmation: no API call.
    await fillPasswordForm(user, container, 'old-password', 'short', 'different');
    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড বদলান/ }));
    expect(await screen.findByText('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।')).toBeInTheDocument();
    expect(screen.getByText('দুইবার লেখা নতুন পাসওয়ার্ড মিলছে না।')).toBeInTheDocument();
    expect(mocks.changePassword).not.toHaveBeenCalled();

    await user.clear(container.querySelector('#new-password')!);
    await user.clear(container.querySelector('#confirm-password')!);
    await user.type(container.querySelector('#new-password')!, 'new-password-1');
    await user.type(container.querySelector('#confirm-password')!, 'new-password-1');
    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড বদলান/ }));

    await waitFor(() =>
      expect(mocks.changePassword).toHaveBeenCalledWith({
        currentPassword: 'old-password',
        newPassword: 'new-password-1',
      }),
    );
    expect((await screen.findAllByText('পাসওয়ার্ড বদলানো হয়েছে।')).length).toBeGreaterThan(0);
  });

  it('settings card rejects reusing the current password and reports a wrong current password', async () => {
    const user = userEvent.setup();
    mocks.changePassword.mockRejectedValue(new ApiError('nope', 401, 'INVALID_CREDENTIALS'));
    const { container } = renderWithProviders(<SettingsPage />);

    await fillPasswordForm(user, container, 'same-password', 'same-password', 'same-password');
    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড বদলান/ }));
    expect(
      await screen.findByText('নতুন পাসওয়ার্ড বর্তমান পাসওয়ার্ডের থেকে আলাদা হতে হবে।'),
    ).toBeInTheDocument();
    expect(mocks.changePassword).not.toHaveBeenCalled();

    await user.clear(container.querySelector('#new-password')!);
    await user.clear(container.querySelector('#confirm-password')!);
    await user.type(container.querySelector('#new-password')!, 'another-password');
    await user.type(container.querySelector('#confirm-password')!, 'another-password');
    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড বদলান/ }));
    expect(await screen.findByText('বর্তমান পাসওয়ার্ডটি সঠিক নয়।')).toBeInTheDocument();
  });

  it('forced-change flow blocks the app until a new password is set', async () => {
    const user = userEvent.setup();
    authState.user = makeUser({ mustChangePassword: true });
    mocks.changePassword.mockResolvedValue({});
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['me'], authState.user);
    const { container } = renderWithProviders(<App />, queryClient);

    // Blocking screen, no app chrome.
    expect(screen.getByText('নতুন পাসওয়ার্ড বসান')).toBeInTheDocument();
    expect(screen.getByLabelText(/অস্থায়ী পাসওয়ার্ড/, { selector: 'input' })).toBeInTheDocument();

    await fillPasswordForm(user, container, 'temp-pass-123', 'my-own-password', 'my-own-password');
    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড বদলান/ }));

    await waitFor(() =>
      expect(mocks.changePassword).toHaveBeenCalledWith({
        currentPassword: 'temp-pass-123',
        newPassword: 'my-own-password',
      }),
    );
    // The flag is cleared in the cache so the gate lifts.
    await waitFor(() =>
      expect(queryClient.getQueryData<User>(['me'])?.mustChangePassword).toBe(false),
    );
  });

  it('admin reset shows the temporary password once, with copy and warning', async () => {
    const user = userEvent.setup();
    authState.user = makeUser({ id: 'admin-1', role: 'admin', name: 'অ্যাডমিন' });
    mocks.adminUsers.mockResolvedValue({
      success: true,
      data: [
        { ...makeUser({ id: 'admin-1', role: 'admin', name: 'অ্যাডমিন' }) },
        { ...makeUser() },
      ],
      pagination: { total: 2, page: 1, limit: 20, totalPages: 1, hasMore: false },
    });
    mocks.resetUserPassword.mockResolvedValue({ temporaryPassword: 'Tmp-4821-abcd' });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderWithProviders(<AdminUsersPage />);
    expect(await screen.findByText('রহিম উদ্দিন')).toBeInTheDocument();

    const resetButtons = screen.getAllByRole('button', { name: /পাসওয়ার্ড রিসেট/ });
    expect(resetButtons).toHaveLength(2);
    // An admin cannot reset their own password from here.
    expect(resetButtons[0]).toBeDisabled();
    expect(resetButtons[1]).toBeEnabled();

    await user.click(resetButtons[1]);
    expect(await screen.findByText('এই ব্যবহারকারীর পাসওয়ার্ড রিসেট করবেন?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /হ্যাঁ, রিসেট করুন/ }));

    expect(await screen.findByText('Tmp-4821-abcd')).toBeInTheDocument();
    expect(mocks.resetUserPassword).toHaveBeenCalledWith('farmer-1');
    expect(
      screen.getByText(/এই পাসওয়ার্ডটি আর দেখানো হবে না/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /কপি/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Tmp-4821-abcd'));

    // Footer close button (the dialog X carries the same sr-only label).
    const closeButtons = screen.getAllByRole('button', { name: 'বন্ধ করুন' });
    await user.click(closeButtons[closeButtons.length - 1]);
    await waitFor(() => expect(screen.queryByText('Tmp-4821-abcd')).not.toBeInTheDocument());
  });

  it('login forgot-password note explains the temporary-password route', async () => {
    const user = userEvent.setup();
    authState.user = null;
    renderWithProviders(<LoginPage />);

    await user.click(screen.getByRole('button', { name: 'পাসওয়ার্ড ভুলে গেছেন?' }));
    expect(
      await screen.findByText(/অস্থায়ী পাসওয়ার্ড দেবেন; সেটি দিয়ে লগ ইন করে নিজের নতুন পাসওয়ার্ড/),
    ).toBeInTheDocument();
  });
});
