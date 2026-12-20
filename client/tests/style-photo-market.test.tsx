import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssistantPage from '@/pages/app/assistant';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';

const mockFarms = vi.hoisted(() => vi.fn());

vi.mock('@/api/endpoints', () => ({
  api: {
    advisor: { ask: vi.fn() },
    assistant: { diagnose: vi.fn(), ocrFertilizer: vi.fn() },
    geo: { cropRecommendations: vi.fn() },
    farms: { fertilizerDosage: vi.fn(), risk: vi.fn() },
  },
}));
vi.mock('@/api/hooks', () => ({ useFarms: mockFarms }));
vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'test-user' } }),
  useOptionalAuth: () => ({ user: { id: 'test-user' } }),
}));

beforeEach(async () => {
  mockFarms.mockReturnValue({ data: { data: [] }, isPending: false, error: null, refetch: vi.fn() });
  await changeAppLanguage('bn');
});

describe('assistant photo tools (style #2)', () => {
  it('toggles between disease and fertilizer cards, keeping both mounted', () => {
    const { container } = render(
      <MemoryRouter>
        <ToastProvider>
          <AssistantPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'ছবি দিয়ে জানুন' })).toBeVisible();
    const diseaseButton = screen.getByRole('button', { name: /রোগ\/পোকা/ });
    const fertilizerButton = screen.getByRole('button', { name: /সারের বস্তা/ });

    // Disease is the default; the fertilizer card is mounted but hidden.
    expect(diseaseButton.getAttribute('aria-pressed')).toBe('true');
    expect(fertilizerButton.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('ছবি দিয়ে রোগ শনাক্তকরণ')).toBeVisible();
    expect(screen.getByText('সারের বস্তার লেবেল পড়ুন')).not.toBeVisible();
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(2);

    fireEvent.click(fertilizerButton);
    expect(fertilizerButton.getAttribute('aria-pressed')).toBe('true');
    expect(diseaseButton.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('সারের বস্তার লেবেল পড়ুন')).toBeVisible();
    // Still mounted (state/results survive switching back).
    expect(screen.getByText('ছবি দিয়ে রোগ শনাক্তকরণ')).not.toBeVisible();
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(2);

    fireEvent.click(diseaseButton);
    expect(screen.getByText('ছবি দিয়ে রোগ শনাক্তকরণ')).toBeVisible();
    expect(screen.getByText('সারের বস্তার লেবেল পড়ুন')).not.toBeVisible();
  });
});

describe('market naming clarity (style #3)', () => {
  it('bn labels distinguish prices from buy/sell/rent listings', () => {
    expect(bn.nav.market).toBe('বাজারদর');
    expect(bn.market.tab.title).toBe('বাজারদর');
    expect(bn.market.tab.subtitle).toContain('DAM/TCB');
    expect(bn.nav.marketplace).toBe('বাজার সংযোগ');
    expect(bn.marketplace.title).toBe('বাজার সংযোগ');
    expect(bn.marketplace.subtitle).toContain('ডিলার');
    expect(bn.nav.market).not.toBe(bn.nav.marketplace);
  });

  it('en labels distinguish prices from buy/sell/rent listings', () => {
    expect(en.nav.market).toBe('Market Prices');
    expect(en.market.tab.title).toBe('Market Prices');
    expect(en.market.tab.subtitle).toContain('DAM/TCB');
    expect(en.nav.marketplace).toBe('Buy, Sell & Rent');
    expect(en.marketplace.title).toBe('Buy, Sell & Rent');
    expect(en.marketplace.subtitle).toContain('Dealer');
    expect(en.nav.market).not.toBe(en.nav.marketplace);
  });
});
