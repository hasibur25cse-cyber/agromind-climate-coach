import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MarketplacePage from '@/pages/app/marketplace';
import { changeAppLanguage } from '@/i18n';
import type { MarketplaceListing } from '@/api/types';

const mockState = vi.hoisted(() => ({
  listings: [] as MarketplaceListing[],
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    geo: {
      districts: vi.fn(async () => ({
        source: 'test',
        retrievedAt: '2026-12-13T00:00:00.000Z',
        districts: [
          {
            division: 'Rajshahi',
            district: 'Bogura',
            districtBn: 'বগুড়া',
            coordinates: { latitude: 24.85, longitude: 89.37 },
            upazilas: [],
          },
          {
            division: 'Khulna',
            district: 'Khulna',
            districtBn: 'খুলনা',
            coordinates: { latitude: 22.82, longitude: 89.55 },
            upazilas: [],
          },
        ],
      })),
    },
    marketplace: {
      listings: vi.fn(async (options?: { type?: string }) =>
        options?.type
          ? mockState.listings.filter((listing) => listing.type === options.type)
          : mockState.listings,
      ),
      createListing: vi.fn(),
      updateListing: vi.fn(),
      deleteListing: vi.fn(),
      moderateListing: vi.fn(),
      createRequest: vi.fn(),
      requests: vi.fn(async () => []),
      updateRequest: vi.fn(),
    },
  },
}));

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'buyer-1', name: 'Buyer', role: 'farmer', district: 'Bogura', phone: null },
  }),
}));

vi.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/lib/useEventStream', () => ({
  useEventStream: () => ({ supported: false, connected: false, lastEvent: null }),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MarketplacePage />
    </QueryClientProvider>,
  );
}

describe('MarketplacePage', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.listings = [];
  });

  it('shows the honesty note and an honest empty state when nothing is listed', async () => {
    renderPage();
    expect(await screen.findByText(/No dealer has registered yet/)).toBeInTheDocument();
    expect(screen.getByText(/Prices are user-entered, not verified/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /For sale/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Equipment rental/ })).toBeInTheDocument();
  });

  it('renders a dealer listing with user-entered product prices and an order request button', async () => {
    mockState.listings = [
      {
        id: 'listing-1',
        type: 'dealer',
        owner: { id: 'owner-1', name: 'Rahim', role: 'farmer', district: 'Bogura' },
        title: 'Rahim Traders',
        district: 'Bogura',
        phone: '01712345678',
        products: [{ name: 'Urea 50kg', priceTk: 1350, unit: 'bag' }],
        status: 'approved',
        media: null,
        createdAt: '2026-12-13T00:00:00.000Z',
        updatedAt: '2026-12-13T00:00:00.000Z',
      },
    ];
    renderPage();
    expect(await screen.findByText('Rahim Traders')).toBeInTheDocument();
    expect(screen.getByText('Urea 50kg')).toBeInTheDocument();
    expect(screen.getByText(/dealer-entered prices/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send order request/ })).toBeInTheDocument();
  });

  it('district searchable dropdown filters listings; type filter switches type (issue 18)', async () => {
    const user = userEvent.setup();
    mockState.listings = [
      {
        id: 'listing-1',
        type: 'dealer',
        owner: { id: 'owner-1', name: 'Rahim', role: 'farmer', district: 'Bogura' },
        title: 'Rahim Traders',
        district: 'Bogura',
        phone: '01712345678',
        products: [{ name: 'Urea 50kg', priceTk: 1350, unit: 'bag' }],
        status: 'approved',
        media: null,
        createdAt: '2026-12-13T00:00:00.000Z',
        updatedAt: '2026-12-13T00:00:00.000Z',
      },
    ];
    renderPage();
    expect(await screen.findByText('Rahim Traders')).toBeInTheDocument();

    const districtInput = screen.getByLabelText('District');
    await user.click(districtInput);
    await user.type(districtInput, 'khu');
    await user.click(await screen.findByRole('option', { name: 'Khulna' }));
    expect(await screen.findByText(/No listings for this district and type/)).toBeInTheDocument();
    expect(screen.queryByText('Rahim Traders')).not.toBeInTheDocument();

    await user.click(districtInput);
    await user.click(await screen.findByRole('option', { name: 'All districts' }));
    expect(await screen.findByText('Rahim Traders')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Type'), 'sale');
    expect(await screen.findByText(/No crop is listed for sale yet/)).toBeInTheDocument();
  });
});
