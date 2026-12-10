import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Farm,
  FertilizerCompatibilityResult,
  FertilizerCropGuidance,
  FertilizerProduct,
  FertilizerProductsResponse,
} from '@/api/types';
import { changeAppLanguage } from '@/i18n';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';
import { FertilizerTab } from '@/pages/app/tabs/FertilizerTab';

const mockUseFertilizerProducts = vi.fn();
const mockCheck = vi.fn();
const mockToast = vi.fn();

vi.mock('@/api/hooks', () => ({
  useFertilizerProducts: (...args: unknown[]) => mockUseFertilizerProducts(...args),
  useCheckFertilizerCompatibility: () => ({ mutateAsync: mockCheck, isPending: false }),
  useCheckLcc: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useFertilizerDosage: () => ({
    data: undefined,
    isPending: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ toast: mockToast }),
}));

const farm: Farm = {
  id: 'farm-1',
  owner: 'user-1',
  name: 'Betel farm',
  location: { type: 'Point', coordinates: [90.4, 23.8] },
  district: 'Dhaka',
  upazila: 'Savar',
  crop: { name: 'পান', variety: null, plantingDate: null, stage: null },
  soilType: null,
  waterSource: null,
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const products: FertilizerProduct[] = [
  {
    id: 'urea',
    name: 'Urea',
    nameBn: 'ইউরিয়া',
    formula: 'CO(NH₂)₂',
    category: 'nitrogen',
    selectable: true,
  },
  {
    id: 'ssp',
    name: 'SSP (single superphosphate)',
    nameBn: 'এসএসপি',
    formula: 'Ca(H₂PO₄)₂ + CaSO₄',
    category: 'phosphorus',
    selectable: true,
  },
  {
    id: 'mop',
    name: 'MOP (muriate of potash)',
    nameBn: 'এমওপি (পটাশ)',
    formula: 'KCl',
    category: 'potassium',
    selectable: true,
  },
];

const bamisSource = {
  id: 'bamis-betel-leaf',
  title: 'পান (অর্থকরী ফসল) - কৃষি আবহাওয়া তথ্য সেবা',
  publisher: 'Bangladesh Agricultural Weather Information Service (BAMIS), DAE',
  url: 'https://www.bamis.gov.bd/crops/view/11',
  retrievedAt: '2026-11-11T00:00:00.000Z',
  status: 'verified' as const,
};

const cropGuidance: FertilizerCropGuidance[] = [
  {
    cropKey: 'betel',
    cropName: 'Betel leaf',
    cropNameBn: 'পান',
    status: 'caution',
    ruleId: 'betel-organic-manure-decomposed',
    titleEn: 'Use well-decomposed organic manure for betel leaf',
    titleBn: 'পান চাষে জৈব সার ভালোভাবে পচিয়ে ব্যবহার করুন',
    explanationEn:
      'Official betel-leaf guidance says organic manure must be composted well before use.',
    explanationBn:
      'পান চাষের সরকারি নির্দেশনায় জৈব সার ভালোভাবে পচিয়ে ব্যবহার করতে বলা হয়েছে।',
    quote: 'জৈব সার ভালোভাবে পচানো।',
    source: bamisSource,
  },
];

const productsResponse: FertilizerProductsResponse = {
  products,
  cropGuidance,
  disclaimer: { en: 'Support tool only.', bn: 'শুধু সহায়ক টুল।' },
  ruleVersion: '1.1.0',
};

const cfiSource = {
  id: 'cfi-bulk-blend-2013',
  title: 'Bulk Blend Manual',
  publisher: 'Fertilizer Canada (CFI)',
  url: 'https://fertilizercanada.ca/wp-content/uploads/2017/10/cfi_bulkblendmanual2013_en_v02.pdf',
  retrievedAt: '2026-11-10T00:00:00.000Z',
  status: 'verified' as const,
};

const incompatibleResult: FertilizerCompatibilityResult = {
  status: 'incompatible',
  pairs: [
    {
      productIds: ['urea', 'ssp'],
      productNames: ['Urea', 'SSP (single superphosphate)'],
      productNamesBn: ['ইউরিয়া', 'এসএসপি'],
      status: 'incompatible',
      ruleId: 'urea-superphosphate',
      titleEn: 'Do not bag urea with SSP or TSP',
      titleBn: 'ইউরিয়ার সাথে এসএসপি বা টিএসপি মিশিয়ে ব্যাগ করবেন না',
      explanationEn: 'Verified guidance says urea with superphosphate should not be bagged.',
      explanationBn: 'যাচাইকৃত নির্দেশনা অনুযায়ী ইউরিয়ার সাথে সুপারফসফেট একসাথে ব্যাগ করা যাবে না।',
      source: cfiSource,
    },
  ],
  applicationCautions: [],
  cropGuidance: [],
  unknownPairs: 0,
  sources: [cfiSource],
  disclaimer: { en: 'Support tool only.', bn: 'শুধু সহায়ক টুল।' },
  ruleVersion: '1.1.0',
  evaluatedAt: '2026-11-11T00:00:00.000Z',
  input: { productIds: ['urea', 'ssp'] },
};

const unknownResult: FertilizerCompatibilityResult = {
  status: 'unknown',
  pairs: [
    {
      productIds: ['urea', 'mop'],
      productNames: ['Urea', 'MOP (muriate of potash)'],
      productNamesBn: ['ইউরিয়া', 'এমওপি (পটাশ)'],
      status: 'unknown',
      explanationEn: 'No verified compatibility rule exists for this pair.',
      explanationBn: 'এই দুই সারের মিশ্রণের জন্য কোনো যাচাইকৃত সামঞ্জস্য বিধি নেই।',
    },
  ],
  applicationCautions: [],
  cropGuidance: [],
  unknownPairs: 1,
  sources: [],
  disclaimer: { en: 'Support tool only.', bn: 'শুধু সহায়ক টুল।' },
  ruleVersion: '1.1.0',
  evaluatedAt: '2026-11-11T00:00:00.000Z',
  input: { productIds: ['urea', 'mop'] },
};

function queryState(overrides: Record<string, unknown> = {}) {
  return {
    data: undefined,
    isPending: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FertilizerTab farm={farm} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Fertilizer tab', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseFertilizerProducts.mockReturnValue(queryState({ data: productsResponse }));
    mockCheck.mockResolvedValue(incompatibleResult);
  });

  it('shows the persistent safety banner and verified betel leaf guidance', () => {
    renderTab();

    expect(
      screen.getByText(
        /This is a support tool, not a fertilizer recommendation\. Never mix fertilizers/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Crop-specific guidance')).toBeInTheDocument();
    expect(screen.getByText('Leaf Colour Chart (LCC) nitrogen check')).toBeInTheDocument();
    expect(screen.getByText(/A physical LCC card is required/)).toBeInTheDocument();
    expect(
      screen.getByText('Use well-decomposed organic manure for betel leaf'),
    ).toBeInTheDocument();
    expect(screen.getByText('“জৈব সার ভালোভাবে পচানো।”')).toBeInTheDocument();
  });

  it('shows a verified incompatible pair with its real source', async () => {
    renderTab();

    fireEvent.click(screen.getByLabelText('Urea'));
    fireEvent.click(screen.getByLabelText('SSP (single superphosphate)'));
    fireEvent.click(screen.getByRole('button', { name: 'Check compatibility' }));

    expect(await screen.findByText('Do not bag urea with SSP or TSP')).toBeInTheDocument();
    expect(screen.getAllByText('Do not mix').length).toBeGreaterThan(0);
    const sourceLink = screen.getByRole('link', { name: 'Fertilizer Canada (CFI)' });
    expect(sourceLink).toHaveAttribute('href', cfiSource.url);
    expect(mockCheck).toHaveBeenCalledWith({
      productIds: ['urea', 'ssp'],
      customProductNames: [],
      fieldCondition: undefined,
      applicationMethod: undefined,
    });
  });

  it('shows the FRG guidance block collapsed by default and expands it on click', async () => {
    renderTab();

    const trigger = screen.getByRole('button', {
      name: /Fertilizer timing & spraying safety/,
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText(/Do not apply fertilizer at midday/)).toBeInTheDocument();
    expect(screen.getByText(/Never spray against the wind/)).toBeInTheDocument();
    expect(screen.getByText(/Dispose of empty pesticide containers safely/)).toBeInTheDocument();
  });

  it('shows the guidance block header in Bangla when the language is Bangla', async () => {
    await act(async () => {
      await changeAppLanguage('bn');
    });
    renderTab();

    expect(
      screen.getByRole('button', { name: /সার দেওয়ার সময় ও স্প্রের সতর্কতা/ }),
    ).toBeInTheDocument();
  });

  it('shows not verified instead of compatible for an unmatched pair', async () => {
    mockCheck.mockResolvedValue(unknownResult);
    renderTab();

    fireEvent.click(screen.getByLabelText('Urea'));
    fireEvent.click(screen.getByLabelText('MOP (muriate of potash)'));
    fireEvent.click(screen.getByRole('button', { name: 'Check compatibility' }));

    expect(await screen.findByText('Some pairs could not be verified')).toBeInTheDocument();
    expect(screen.getByText('No verified rule')).toBeInTheDocument();
    expect(screen.queryByText('Compatible')).not.toBeInTheDocument();
  });
});

describe('FRG guidance locale strings (point 10)', () => {
  const enGuidance = (en as { fertilizer: { guidance: Record<string, string> } }).fertilizer
    .guidance;
  const bnGuidance = (bn as { fertilizer: { guidance: Record<string, string> } }).fertilizer
    .guidance;

  it('has identical, non-empty guidance keys in Bangla and English', () => {
    expect(Object.keys(bnGuidance).sort()).toEqual(Object.keys(enGuidance).sort());
    for (const value of [...Object.values(enGuidance), ...Object.values(bnGuidance)]) {
      expect(typeof value).toBe('string');
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it('carries the key timing, precaution and spraying strings in both locales', () => {
    expect(enGuidance.timingNoMidday).toContain('midday');
    expect(bnGuidance.timingNoMidday).toContain('দুপুর');
    expect(enGuidance.timingRain).toContain('heavy rain');
    expect(bnGuidance.timingRain).toContain('বৃষ্টি');
    expect(enGuidance.precautionStorage).toContain('children');
    expect(bnGuidance.precautionStorage).toContain('শিশু');
    expect(enGuidance.sprayWind).toContain('against the wind');
    expect(bnGuidance.sprayWind).toContain('বাতাসের বিপরীতে');
    expect(enGuidance.sprayContainers).toContain('never reuse them for food or water');
    expect(bnGuidance.sprayContainers).toContain('কখনো খাবার বা পানির জন্য ব্যবহার করবেন না');
  });
});
