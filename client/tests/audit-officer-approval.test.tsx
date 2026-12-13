import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireRole } from '@/guards/RequireRole';
import { applyOfficerApprovalToCache } from '@/api/hooks';
import { ERROR_CODE_MESSAGES } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import type { AdminUser, Paginated, User } from '@/api/types';

const authState: { user: User | null } = { user: null };

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: authState.user,
    isLoading: false,
    isAuthenticated: Boolean(authState.user),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function officerUser(officerApproved: boolean): User {
  return {
    id: 'officer-1',
    name: 'Md. Sumon',
    email: 'sumon@example.com',
    role: 'officer',
    language: 'bn',
    phone: '',
    district: 'Bogura',
    officerApproved,
    consent: { dataProcessing: true, acceptedAt: '2026-12-01T00:00:00.000Z' },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  } as User;
}

function renderOfficerRoute() {
  return render(
    <MemoryRouter initialEntries={['/officer']}>
      <Routes>
        <Route element={<RequireRole roles={['officer', 'admin']} />}>
          <Route path="/officer" element={<div>officer-dashboard</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('officer approval client behaviour (issue 27)', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('pending officer sees the awaiting-approval screen, not a broken dashboard', () => {
    authState.user = officerUser(false);
    renderOfficerRoute();
    expect(screen.getByText('অনুমোদনের অপেক্ষায়')).toBeInTheDocument();
    expect(screen.queryByText('officer-dashboard')).not.toBeInTheDocument();
  });

  it('approved officer reaches the dashboard', () => {
    authState.user = officerUser(true);
    renderOfficerRoute();
    expect(screen.getByText('officer-dashboard')).toBeInTheDocument();
  });

  it('applyOfficerApprovalToCache flips the cached admin list row immediately', () => {
    const queryClient = new QueryClient();
    const page: Paginated<AdminUser> = {
      success: true,
      data: [
        { id: 'officer-1', name: 'Md. Sumon', email: 'sumon.one@example.com', role: 'officer', officerApproved: false },
        { id: 'officer-2', name: 'Md. Sumon', email: 'sumon.two@example.com', role: 'officer', officerApproved: false },
      ] as AdminUser[],
      pagination: { total: 2, page: 1, limit: 20, totalPages: 1, hasMore: false },
    };
    queryClient.setQueryData(['admin', 'users', 1, 'officer'], page);

    applyOfficerApprovalToCache(queryClient, 'officer-2', true);

    const updated = queryClient.getQueryData<Paginated<AdminUser>>([
      'admin',
      'users',
      1,
      'officer',
    ]);
    // Same-name officers are independent rows: only the approved one flips.
    expect(updated?.data.find((row) => row.id === 'officer-1')?.officerApproved).toBe(false);
    expect(updated?.data.find((row) => row.id === 'officer-2')?.officerApproved).toBe(true);
  });

  it('officer approval error codes map to specific messages', () => {
    expect(ERROR_CODE_MESSAGES.OFFICER_NOT_APPROVED).toBe('errors.officerNotApproved');
    expect(ERROR_CODE_MESSAGES.DISTRICT_REQUIRED).toBe('errors.districtRequired');
  });
});
