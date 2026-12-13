import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OfficerContactCard } from '@/pages/app/OfficerContactCard';
import { OfficerInbox } from '@/pages/officer/OfficerInbox';
import { YieldEstimator } from '@/pages/app/YieldEstimator';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import { formatNumber, relativeTime } from '@/lib/utils';
import bn from '@/i18n/bn.json';

const state = vi.hoisted(() => ({
  contact: null as unknown,
  messages: null as unknown,
  threads: null as unknown,
  yieldQuery: null as unknown,
}));

vi.mock('@/api/hooks', () => ({
  useOfficerContact: () => state.contact,
  useFarmMessages: () => state.messages,
  useSendFarmMessage: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useOfficerThreads: () => state.threads,
  useCropYield: () => state.yieldQuery,
}));

const ok = (data: unknown) => ({ data, isPending: false, isError: false, refetch: vi.fn() });
const err = () => ({ data: undefined, isPending: false, isError: true, refetch: vi.fn() });

describe('audit track D fixes', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('bn');
    });
    state.contact = ok([]);
    state.messages = ok([]);
    state.threads = ok([]);
    state.yieldQuery = ok(null);
  });

  it('officer contact shows a retryable error instead of "no officer" on failure', () => {
    state.contact = err();
    render(
      <ToastProvider>
        <OfficerContactCard farmId="farm-1" />
      </ToastProvider>,
    );
    expect(screen.getByText(bn.errors.network)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: bn.common.retry })).toBeInTheDocument();
    expect(screen.queryByText(bn.officerContact.none)).not.toBeInTheDocument();
  });

  it('officer inbox shows a retryable error instead of the empty state on failure', () => {
    state.threads = err();
    render(
      <ToastProvider>
        <OfficerInbox />
      </ToastProvider>,
    );
    expect(screen.getByText(bn.errors.network)).toBeInTheDocument();
    expect(screen.queryByText(bn.officerContact.inboxEmpty)).not.toBeInTheDocument();
  });

  it('yield estimator shows a loading state and validates the land amount', () => {
    state.yieldQuery = { data: undefined, isPending: true, isError: false };
    const { rerender } = render(<YieldEstimator cropKey="potato" />);
    expect(screen.getByText(bn.common.loading)).toBeInTheDocument();

    state.yieldQuery = ok({
      cropKey: 'potato',
      available: true,
      sourceYear: '2024-25',
      bandPercent: 20,
      methodNote: 'test',
      variants: [{ variantKey: null, nameEn: 'Potato', nameBn: 'আলু', kgPerAcre: 9470 }],
      formNote: null,
      incomePrice: null,
    });
    rerender(<YieldEstimator cropKey="potato" />);
    const input = screen.getByLabelText(bn.yield.landAmount);
    fireEvent.change(input, { target: { value: '-5' } });
    expect(screen.getByRole('alert')).toHaveTextContent(bn.yield.amountInvalid);
    expect(screen.getByLabelText(bn.yield.unit)).toBeInTheDocument();
  });

  it('formatNumber hides non-finite values and relativeTime says just now', () => {
    expect(formatNumber(Number.POSITIVE_INFINITY, 'bn')).toBe('—');
    expect(formatNumber(Number.NaN, 'bn')).toBe('—');
    const t = (key: string) => (key === 'common.justNow' ? bn.common.justNow : key);
    expect(relativeTime(new Date(), 'bn', t)).toBe(bn.common.justNow);
  });
});
