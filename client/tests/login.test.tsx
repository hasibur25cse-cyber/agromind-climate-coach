import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/pages/login';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: null,
    isLoading: false,
    isAuthenticated: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function renderLogin() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe('login form', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('shows required-field validation before calling the API', async () => {
    const user = userEvent.setup();
    renderLogin();

    expect(screen.getByLabelText(/ইমেইল ঠিকানা/, { selector: 'input' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^পাসওয়ার্ড/, { selector: 'input' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'লগ ইন' }));

    const messages = await screen.findAllByText('এই তথ্যটি আবশ্যক।');
    expect(messages.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects an invalid email address', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText(/ইমেইল ঠিকানা/, { selector: 'input' }), 'not-an-email');
    await user.type(screen.getByLabelText(/^পাসওয়ার্ড/, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: 'লগ ইন' }));

    expect(await screen.findByText('সঠিক ইমেইল ঠিকানা দিন।')).toBeInTheDocument();
  });

  it('toggles password visibility accessibly', async () => {
    const user = userEvent.setup();
    renderLogin();

    const password = screen.getByLabelText(/^পাসওয়ার্ড/, { selector: 'input' });
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /পাসওয়ার্ড দেখুন|দেখান/ }));
    expect(password).toHaveAttribute('type', 'text');
  });
});
