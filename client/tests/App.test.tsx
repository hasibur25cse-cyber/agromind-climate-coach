import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: null,
    isLoading: false,
    isAuthenticated: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function renderApp() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe('landing page shell', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('renders the Bangla hero and honesty messaging by default', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'আজকের ঝুঁকি জানুন, আজই সঠিক পদক্ষেপ নিন।',
    );
    expect(screen.getByText(/অনুমান নয় — শুধু উৎসসহ বাস্তব তথ্য/)).toBeInTheDocument();
    expect(screen.getAllByText(/নমুনা কাঠামো — কোনো বাস্তব ফলাফল নয়/).length).toBeGreaterThan(0);
  });

  it('switches the landing page to English and back to Bangla', async () => {
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: /ভাষা/ }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        "See today's risk. Take the right step today.",
      );
    });
    expect(document.documentElement.lang).toBe('en');

    await user.click(screen.getByRole('button', { name: /Language/ }));
    await waitFor(() => expect(document.documentElement.lang).toBe('bn'));
  });
});
