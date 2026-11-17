import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { LanguageSwitcher } from '@/components/layout/Controls';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

describe('language switching', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('switches the document and control from Bangla to English and back', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ToastProvider>
          <LanguageSwitcher />
        </ToastProvider>
      </ThemeProvider>,
    );

    const button = screen.getByRole('button', { name: /ভাষা/ });
    expect(button).toHaveAccessibleName(/বাংলা/);
    expect(document.documentElement.lang).toBe('bn');

    await user.click(button);
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));
    const englishButton = screen.getByRole('button', { name: /Language/ });
    expect(englishButton).toHaveAccessibleName(/English/);
    expect(englishButton).toHaveTextContent('EN');

    await user.click(englishButton);
    await waitFor(() => expect(document.documentElement.lang).toBe('bn'));
  });
});
