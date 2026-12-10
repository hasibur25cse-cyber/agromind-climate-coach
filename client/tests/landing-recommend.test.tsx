import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecommendCard } from '@/components/landing/RecommendCard';
import { changeAppLanguage } from '@/i18n';

const mockCropRecommendations = vi.fn();

vi.mock('@/api/hooks', () => ({
  useDistricts: () => ({
    data: {
      districts: [
        { district: 'Dhaka', districtBn: 'ঢাকা', upazilas: [] },
        { district: 'Khulna', districtBn: 'খুলনা', upazilas: [] },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    geo: {
      cropRecommendations: (...args: unknown[]) => mockCropRecommendations(...args),
    },
  },
}));

function renderCard() {
  return render(
    <MemoryRouter>
      <RecommendCard />
    </MemoryRouter>,
  );
}

describe('landing recommendation card', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('shows real API results with Bangla crop names', async () => {
    mockCropRecommendations.mockResolvedValue({
      matched: true,
      district: 'Dhaka',
      season: 'rabi',
      crops: [
        { crop: 'Boro', transplant: 'Dec to Jan', harvest: 'April to May' },
        { crop: 'Wheat', transplant: 'Nov', harvest: 'March' },
      ],
    });
    const user = userEvent.setup();
    renderCard();

    await user.selectOptions(screen.getByLabelText('জেলা'), 'Dhaka');
    await user.selectOptions(screen.getByLabelText('মৌসুম'), 'rabi');
    await user.click(screen.getByRole('button', { name: 'সুপারিশ দেখুন' }));

    expect(mockCropRecommendations).toHaveBeenCalledWith('Dhaka', 'rabi');
    expect(await screen.findByText('সুপারিশকৃত ফসল')).toBeInTheDocument();
    expect(screen.getByText('বোরো ধান')).toBeInTheDocument();
    expect(screen.getByText('গম')).toBeInTheDocument();
    expect(screen.getByText(/SPAS-Dataset-BD/)).toBeInTheDocument();
  });

  it('asks for a district before calling the API', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByRole('button', { name: 'সুপারিশ দেখুন' }));

    expect(await screen.findByText('আগে জেলা বেছে নিন।')).toBeInTheDocument();
    expect(mockCropRecommendations).not.toHaveBeenCalled();
  });

  it('shows a friendly error with a login link when the API fails', async () => {
    mockCropRecommendations.mockRejectedValue(new Error('network'));
    const user = userEvent.setup();
    renderCard();

    await user.selectOptions(screen.getByLabelText('জেলা'), 'Khulna');
    await user.click(screen.getByRole('button', { name: 'সুপারিশ দেখুন' }));

    expect(await screen.findByText(/এখন তথ্য আনা যাচ্ছে না/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'লগ ইন করুন' })).toHaveAttribute('href', '/login');
  });
});
