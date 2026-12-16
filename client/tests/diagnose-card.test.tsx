import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagnoseCard } from '@/pages/app/DiagnoseCard';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import type { DiagnoseResult } from '@/api/types';

const mockDiagnose = vi.hoisted(() => vi.fn());

vi.mock('@/api/endpoints', () => ({
  api: { assistant: { diagnose: mockDiagnose } },
}));

const successResult: DiagnoseResult = {
  possibleCauses: [
    {
      nameBn: 'ব্লাস্ট রোগ',
      nameEn: 'Blast',
      likelihood: 'high',
      signsBn: 'পাতায় চোখের মতো লম্বা দাগ।',
      signsEn: 'Spindle-shaped leaf spots.',
    },
  ],
  actionsBn: ['আক্রান্ত পাতা তুলে মাঠের বাইরে পুড়িয়ে ফেলুন।'],
  actionsEn: ['Remove infected leaves and destroy them away from the field.'],
  seeOfficer: true,
  unclear: false,
  unclearReasonBn: null,
  unclearReasonEn: null,
  cropKey: 'rice',
  constrainedToVerifiedList: true,
  disclaimer: { bn: 'আনুমানিক', en: 'Estimate' },
};

function renderCard() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <DiagnoseCard officerLink="/app/farms/farm-1" />
      </ToastProvider>
    </MemoryRouter>,
  );
}

async function uploadPhoto(container: HTMLElement) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['fake-image-bytes'], 'leaf.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  await screen.findByAltText('ছবি দিয়ে রোগ শনাক্তকরণ');
}

beforeEach(async () => {
  mockDiagnose.mockReset();
  await changeAppLanguage('bn');
});

describe('DiagnoseCard', () => {
  it('uploads a photo, shows ranked causes, actions, disclaimer and officer CTA', async () => {
    mockDiagnose.mockResolvedValue(successResult);
    const { container } = renderCard();

    await uploadPhoto(container);
    // Any photo can be analysed — no crop selection gate.
    expect(screen.queryByLabelText('ফসল (জানা থাকলে)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ছবি বিশ্লেষণ করুন' }));

    expect(await screen.findByText('ব্লাস্ট রোগ')).toBeTruthy();
    expect(screen.getByText('সম্ভাবনা বেশি')).toBeTruthy();
    expect(screen.getByText('আক্রান্ত পাতা তুলে মাঠের বাইরে পুড়িয়ে ফেলুন।')).toBeTruthy();
    expect(
      screen.getByText('এটি আনুমানিক — নিশ্চিত হতে কৃষি অফিসারকে দেখান।'),
    ).toBeTruthy();
    const cta = screen.getByRole('link', { name: 'অফিসারের সঙ্গে যোগাযোগ' });
    expect(cta.getAttribute('href')).toBe('/app/farms/farm-1');

    expect(mockDiagnose).toHaveBeenCalledWith(expect.objectContaining({ language: 'bn' }));
    expect(mockDiagnose.mock.calls[0][0].cropKey).toBeUndefined();
    expect(mockDiagnose.mock.calls[0][0].imageDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('shows the honest unclear state without causes', async () => {
    mockDiagnose.mockResolvedValue({
      ...successResult,
      possibleCauses: [],
      actionsBn: [],
      actionsEn: [],
      unclear: true,
      unclearReasonBn: 'ছবিটি ঝাপসা।',
      unclearReasonEn: 'The photo is blurry.',
    });
    const { container } = renderCard();

    await uploadPhoto(container);
    fireEvent.click(screen.getByRole('button', { name: 'ছবি বিশ্লেষণ করুন' }));

    expect(await screen.findByText('ছবি থেকে নিশ্চিত বোঝা যাচ্ছে না')).toBeTruthy();
    expect(screen.getByText('ছবিটি ঝাপসা।')).toBeTruthy();
    expect(screen.queryByText('সম্ভাব্য কারণ')).toBeNull();
  });

  it('rejects an oversize photo that cannot be downscaled, before any API call', async () => {
    const { container } = renderCard();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(input, { target: { files: [big] } });

    expect(
      await screen.findByText('ছবিটি ২ MB-এর বেশি। ছোট ছবি দিন।', {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(mockDiagnose).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'ছবি বিশ্লেষণ করুন' }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
  });
});
