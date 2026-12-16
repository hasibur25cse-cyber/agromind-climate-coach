import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider, useToast } from '@/providers/ToastProvider';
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

function ToastTrigger() {
  const { toast } = useToast();
  return (
    <button type="button" onClick={() => toast({ description: 'Saved' })}>
      fire
    </button>
  );
}

describe('frontend overlap / CSP regressions', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });

  it('CSP allows the YouTube embed used by community video posts', () => {
    const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../vercel.json'), 'utf8'));
    const csp = vercel.headers[0].headers.find(
      (h: { key: string }) => h.key === 'Content-Security-Policy',
    ).value as string;
    expect(csp).toContain('frame-src https://www.youtube.com');
    // Existing external connections the client really makes stay allowed.
    expect(csp).toContain('https://agromind-api-ngj2.onrender.com');
    expect(csp).toContain('https://api.open-meteo.com');
    expect(csp).toContain('https://nominatim.openstreetmap.org');
    expect(csp).toContain("img-src 'self' data: blob: https:");
  });

  it('toasts sit above the mobile tab bar instead of covering it', () => {
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'fire' }));
    const region = screen.getByText('Saved').closest('[aria-live]');
    expect(region?.className).toContain('bottom-[calc(5.75rem+env(safe-area-inset-bottom))]');
    expect(region?.className).toContain('lg:bottom-4');
  });

  it('mobile More menu is height-capped and scrollable', () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/app']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<p>page</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    const market = screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/app/market' && a.closest('nav')?.getAttribute('aria-label') === 'Mobile navigation');
    const list = market!.closest('ul');
    expect(list?.className).toContain('max-h-[55dvh]');
    expect(list?.className).toContain('overflow-y-auto');
    // Skip-link target is focusable.
    expect(document.getElementById('main-content')?.getAttribute('tabindex')).toBe('-1');
  });

  it('dialogs never exceed the viewport height', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Tall form</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('max-h-[calc(100dvh-2rem)]');
    expect(dialog.className).toContain('overflow-y-auto');
  });
});
