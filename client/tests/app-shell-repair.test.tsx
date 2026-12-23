import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { PublicFooter } from '@/components/layout/PublicLayout';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Test Farmer', role: 'farmer' },
    isLoading: false,
    isAuthenticated: true,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function renderShell(path: string) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<p>page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe('app shell repair regressions', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });
  afterEach(() => {
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  });

  it('mobile tab bar always includes Settings for a farmer', () => {
    renderShell('/app');
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    const links = Array.from(mobileNav.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(links).toContain('/app/settings');
    expect(links).toHaveLength(4);
  });

  it('titles farm, crop and report detail routes honestly (not Dashboard)', () => {
    const { unmount } = renderShell('/app/farms/f1');
    // Header title is a <p>, not an <h1>: each page owns the single H1.
    expect(screen.getByText('Farm details')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    unmount();
    const second = renderShell('/app/farms/f1/crops/c1');
    expect(screen.getByText('My Crops')).toBeTruthy();
    second.unmount();
    renderShell('/app/farms/f1/report');
    expect(screen.getByText('Farm report')).toBeTruthy();
  });

  it('shows exactly one offline banner inside the shell', () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    renderShell('/app');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('You are offline.');
  });

  it('footer has a single privacy link', () => {
    render(
      <MemoryRouter>
        <PublicFooter />
      </MemoryRouter>,
    );
    const privacy = screen
      .getAllByRole('link')
      .filter((a) => (a.getAttribute('href') ?? '').includes('privacy'));
    expect(privacy).toHaveLength(1);
  });
});
