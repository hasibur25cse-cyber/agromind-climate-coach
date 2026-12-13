import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FarmLedgerCard } from '@/pages/app/FarmLedgerCard';
import { changeAppLanguage } from '@/i18n';
import type { FarmLedger } from '@/api/types';

const mockState = vi.hoisted(() => ({
  current: null as unknown,
  calls: [] as Array<[string, boolean]>,
  added: [] as unknown[],
  deleted: [] as string[],
}));

vi.mock('@/api/hooks', () => ({
  useFarmLedger: (farmId: string, enabled: boolean) => {
    mockState.calls.push([farmId, enabled]);
    return mockState.current;
  },
  useAddLedgerEntry: () => ({
    mutateAsync: async (input: unknown) => {
      mockState.added.push(input);
      return input;
    },
    isPending: false,
  }),
  useDeleteLedgerEntry: () => ({
    mutate: (entryId: string) => {
      mockState.deleted.push(entryId);
    },
    isPending: false,
  }),
}));

const ledgerData: FarmLedger = {
  entries: [
    {
      id: 'entry-1',
      farm: 'farm-1',
      type: 'income',
      category: 'sale',
      amountTk: 45000,
      date: '2026-12-01T00:00:00.000Z',
      note: 'Paddy sale',
      createdBy: 'owner-1',
    },
    {
      id: 'entry-2',
      farm: 'farm-1',
      type: 'expense',
      category: 'fertilizer',
      amountTk: 6500,
      date: '2026-11-15T00:00:00.000Z',
      createdBy: 'owner-1',
    },
  ],
  summary: {
    totalExpense: 6500,
    totalIncome: 45000,
    net: 38500,
    expenseByCategory: { fertilizer: 6500 },
    incomeByCategory: { sale: 45000 },
    entryCount: 2,
  },
};

function queryState(data: FarmLedger | undefined, extra: Record<string, unknown> = {}) {
  return { data, isPending: false, error: null, refetch: vi.fn(), ...extra };
}

describe('FarmLedgerCard', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.calls = [];
    mockState.added = [];
    mockState.deleted = [];
    mockState.current = queryState(ledgerData);
  });

  it('is collapsed by default and does not fetch until expanded', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);

    expect(screen.getByText('Expense–income ledger')).toBeInTheDocument();
    expect(screen.queryByText('Total expense')).not.toBeInTheDocument();
    expect(mockState.calls).toContainEqual(['farm-1', false]);

    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));
    expect(mockState.calls).toContainEqual(['farm-1', true]);
    expect(screen.getByText('Total expense')).toBeInTheDocument();
  });

  it('shows summary totals, category bars and entries', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    expect(screen.getByText('Total income')).toBeInTheDocument();
    expect(screen.getByText(/Profit \/ loss \(Profit\)/)).toBeInTheDocument();
    expect(screen.getByText('Expenses by category')).toBeInTheDocument();
    expect(screen.getByText('Paddy sale')).toBeInTheDocument();
    // Fertilizer appears in both the category bar and the entry chip.
    expect(screen.getAllByText('Fertilizer').length).toBeGreaterThanOrEqual(2);
  });

  it('owner can add an expense entry through the form', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    await user.type(screen.getByLabelText('Amount (Tk)'), '2500');
    await user.type(screen.getByLabelText('Note (optional)'), 'Boro seed');
    await user.click(screen.getByRole('button', { name: 'Add entry' }));

    expect(mockState.added).toHaveLength(1);
    expect(mockState.added[0]).toMatchObject({
      type: 'expense',
      category: 'seed',
      amountTk: 2500,
      note: 'Boro seed',
    });
  });

  it('switching to income offers sale category and submits income', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    await user.click(screen.getByRole('button', { name: 'Income' }));
    await user.click(screen.getByLabelText('Category'));
    expect(screen.getByRole('option', { name: 'Crop sale' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount (Tk)'), '12000');
    await user.click(screen.getByRole('button', { name: 'Add entry' }));

    expect(mockState.added[0]).toMatchObject({ type: 'income', category: 'sale', amountTk: 12000 });
  });

  it('rejects a non-positive amount without submitting', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid amount');
    expect(mockState.added).toHaveLength(0);
  });

  it('read-only viewers get no form or delete buttons', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite={false} />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    expect(screen.getByText('Total expense')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add entry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete this entry' })).not.toBeInTheDocument();
  });

  it('owner can delete an entry', async () => {
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete this entry' });
    await user.click(deleteButtons[0]);
    expect(mockState.deleted).toEqual(['entry-1']);
  });

  it('empty ledger shows the honest empty state', async () => {
    mockState.current = queryState({
      entries: [],
      summary: {
        totalExpense: 0,
        totalIncome: 0,
        net: 0,
        expenseByCategory: {},
        incomeByCategory: {},
        entryCount: 0,
      },
    });
    const user = userEvent.setup();
    render(<FarmLedgerCard farmId="farm-1" canWrite />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    expect(screen.getByText(/No entries recorded yet/)).toBeInTheDocument();
  });

  it('offers every cost/income category and per-crop totals (issue 7)', async () => {
    const user = userEvent.setup();
    mockState.current = queryState({
      ...ledgerData,
      summary: {
        ...ledgerData.summary,
        byCrop: [
          { cropKey: 'Boro', totalExpense: 6500, totalIncome: 45000, net: 38500, entryCount: 2 },
        ],
      },
    });
    render(<FarmLedgerCard farmId="farm-1" canWrite crops={['Boro', 'Potato']} />);
    await user.click(screen.getByRole('button', { name: /Expense–income ledger/ }));

    await user.click(screen.getByLabelText('Category'));
    for (const label of [
      'Land preparation',
      'Ploughing',
      'Seed',
      'Fertilizer',
      'Pesticide',
      'Irrigation',
      'Labour',
      'Transport',
      'Land rent',
      'Other',
    ]) {
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText('Totals by crop')).toBeInTheDocument();
    expect(screen.getAllByText(/Boro/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Income' }));
    await user.click(screen.getByLabelText('Category'));
    for (const label of ['Crop sale', 'Straw sale', 'Other']) {
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    }

    await user.click(screen.getByLabelText('Crop (optional)'));
    await user.click(await screen.findByRole('option', { name: 'Potato' }));
    await user.type(screen.getByLabelText('Amount (Tk)'), '900');
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(mockState.added[0]).toMatchObject({ cropKey: 'Potato', amountTk: 900 });
  });
});
