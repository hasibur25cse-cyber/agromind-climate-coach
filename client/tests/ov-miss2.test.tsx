import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { OnboardingChecklist, assistantVisitedKey } from '@/pages/app/OnboardingChecklist';
import { changeAppLanguage } from '@/i18n';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';
import type { Farm } from '@/api/types';

function farm(crops: Farm['crops']): Farm {
  return {
    id: 'farm1',
    owner: 'u1',
    name: 'খামার',
    location: { type: 'Point', coordinates: [89, 24] },
    district: 'Bogura',
    upazila: 'Sadar',
    crop: { name: 'ধান' },
    crops,
    soilType: null,
    waterSource: null,
    notes: null,
    assignedOfficer: null,
    createdAt: '',
    updatedAt: '',
  } as Farm;
}

function renderChecklist(props: Parameters<typeof OnboardingChecklist>[0]) {
  return render(
    <MemoryRouter>
      <OnboardingChecklist {...props} />
    </MemoryRouter>,
  );
}

describe('onboarding checklist', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await changeAppLanguage('bn');
  });

  it('shows remaining steps derived from real data', () => {
    renderChecklist({ userId: 'u1', farms: [farm([])], hasAdvice: false });
    expect(screen.getByText('শুরু করার ধাপ')).toBeInTheDocument();
    expect(screen.getByText('খামার যোগ করুন')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ফসল যোগ করুন/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /প্রথম পরামর্শ/ })).toBeInTheDocument();
  });

  it('auto-hides when farm + crop + advice are all done', () => {
    const { container } = renderChecklist({
      userId: 'u1',
      farms: [farm([{ id: 'c1', name: 'ধান' } as never])],
      hasAdvice: true,
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('assistant visit flag completes the advice step; dismiss persists per user', async () => {
    window.localStorage.setItem(assistantVisitedKey('u1'), '1');
    const user = userEvent.setup();
    const { container, unmount } = renderChecklist({
      userId: 'u1',
      farms: [farm([])],
      hasAdvice: false,
    });
    expect(screen.queryByRole('link', { name: /প্রথম পরামর্শ/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /লুকিয়ে রাখুন/ }));
    expect(container).toBeEmptyDOMElement();
    unmount();
    const again = renderChecklist({ userId: 'u1', farms: [], hasAdvice: false });
    expect(again.container).toBeEmptyDOMElement();
    // A different user still sees it.
    const other = renderChecklist({ userId: 'u2', farms: [], hasAdvice: false });
    expect(other.container).not.toBeEmptyDOMElement();
  });
});

describe('extras i18n parity', () => {
  it('bn and en extras keys match exactly', () => {
    const bnKeys = Object.keys((bn as { extras: object }).extras).sort();
    const enKeys = Object.keys((en as { extras: object }).extras).sort();
    expect(bnKeys).toEqual(enKeys);
    expect(bnKeys.length).toBeGreaterThan(40);
  });
});
