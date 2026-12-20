import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssistantPage from '@/pages/app/assistant';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import { clearOfflineCache, isOfflineError, loadOfflineEntry, saveOfflineEntry } from '@/lib/offlineCache';
import { ApiError } from '@/lib/api';

const mockAsk = vi.hoisted(() => vi.fn());
const mockFarms = vi.hoisted(() => vi.fn());

vi.mock('@/api/endpoints', () => ({
  api: {
    advisor: { ask: mockAsk },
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

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AssistantPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  mockAsk.mockReset();
  mockFarms.mockReturnValue({ data: { data: [] }, isPending: false, error: null, refetch: vi.fn() });
  await changeAppLanguage('bn');
});

describe('assistant chat without a farm (audit fix)', () => {
  it('still lets the farmer ask any question, up to 4000 chars', async () => {
    mockAsk.mockResolvedValue({ answer: 'উত্তর', sources: [] });
    renderPage();
    const input = screen.getByLabelText(/প্রশ্ন|জানতে/) as HTMLInputElement;
    expect(input.maxLength).toBe(4000);
    const longQuestion = `ধান ${'খুব '.repeat(200)}কখন কাটব?`;
    fireEvent.change(input, { target: { value: longQuestion } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(mockAsk).toHaveBeenCalled());
    expect(mockAsk.mock.calls[0][0].question.length).toBeGreaterThan(500);
    expect(mockAsk.mock.calls[0][0].farmId).toBeUndefined();
    await screen.findByText('উত্তর');
  });

  it('shows an inline failure and restores the question for retry', async () => {
    mockAsk.mockRejectedValue(new ApiError('down', 0, 'NETWORK_ERROR'));
    renderPage();
    const input = screen.getByLabelText(/প্রশ্ন|জানতে/) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'আলুতে সার কখন দেব?' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText(/আবার পাঠান/);
    expect(input.value).toBe('আলুতে সার কখন দেব?');
  });
});

describe('offline cache identity/timeout rules (audit fix)', () => {
  it('clearOfflineCache removes only AgroMind entries', () => {
    localStorage.clear();
    saveOfflineEntry('farms:1:all', { data: [] });
    localStorage.setItem('other-app', 'keep');
    clearOfflineCache();
    expect(loadOfflineEntry('farms:1:all')).toBeNull();
    expect(localStorage.getItem('other-app')).toBe('keep');
  });

  it('a timeout is not treated as offline (no silent stale data)', () => {
    expect(isOfflineError(new ApiError('t', 0, 'TIMEOUT'))).toBe(false);
    expect(isOfflineError(new ApiError('n', 0, 'NETWORK_ERROR'))).toBe(true);
  });
});
