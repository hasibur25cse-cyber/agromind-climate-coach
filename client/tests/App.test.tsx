import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { QueryProvider } from '@/providers/QueryProvider';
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

function renderApp() {
  return render(
    <QueryProvider>
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>
    </QueryProvider>,
  );
}

describe('landing page shell', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
    // The landing recommendation card loads the district list; stub the
    // public endpoint so the shell test stays offline and deterministic.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          source: 'test',
          retrievedAt: '2026-12-10T00:00:00.000Z',
          data: [{ district: 'Dhaka', districtBn: 'ঢাকা', upazilas: [] }],
        }),
      })),
    );
  });

  it('renders the Bangla hero and honesty messaging by default', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'বাংলাদেশের কৃষকের জন্য স্মার্ট ফসল পরামর্শ',
    );
    expect(screen.getByText(/অনুমান নয় — শুধু উৎসসহ বাস্তব তথ্য/)).toBeInTheDocument();
    expect(screen.getByText(/কোন তথ্যে ভরসা, আর কোথায় সীমা/)).toBeInTheDocument();
    expect(screen.getByText(/অনুমান না করা/)).toBeInTheDocument();
  });

  it('switches the landing page to English and back to Bangla', async () => {
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: /ভাষা/ }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        "Smart crop advice for Bangladesh's farmers",
      );
    });
    expect(document.documentElement.lang).toBe('en');

    await user.click(screen.getByRole('button', { name: /Language/ }));
    await waitFor(() => expect(document.documentElement.lang).toBe('bn'));
  });
});
