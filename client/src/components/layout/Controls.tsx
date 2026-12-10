import { useTranslation } from 'react-i18next';
import { Globe2, Moon, Sun } from 'lucide-react';
import { changeAppLanguage } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/utils';
import type { SupportedLanguage } from '@/api/types';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { i18n, t } = useTranslation();
  const { toast } = useToast();
  const current: SupportedLanguage = i18n.language === 'en' ? 'en' : 'bn';
  const next: SupportedLanguage = current === 'bn' ? 'en' : 'bn';

  return (
    <button
      type="button"
      onClick={async () => {
        await changeAppLanguage(next);
        toast({
          description: t('toast.languageChanged', {
            language: next === 'bn' ? 'বাংলা' : 'English',
          }),
          variant: 'success',
          duration: 2500,
        });
      }}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-card/70 px-0 text-xs font-semibold text-foreground transition hover:border-primary/30 hover:bg-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:justify-start sm:px-3',
        className,
      )}
      aria-label={`${t('common.language')}: ${current === 'bn' ? 'বাংলা' : 'English'}`}
      title={`${t('common.language')}: ${current === 'bn' ? 'বাংলা' : 'English'}`}
    >
      <Globe2 className="h-4 w-4 text-accent" aria-hidden="true" />
      <span className="hidden sm:inline" aria-hidden="true">
        {current === 'bn' ? 'বাংলা' : 'EN'}
      </span>
    </button>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card/70 text-foreground transition hover:border-primary/30 hover:bg-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      aria-label={t('common.theme')}
      title={isDark ? t('common.light') : t('common.dark')}
      aria-pressed={isDark}
    >
      {isDark ? (
        <Sun className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
      ) : (
        <Moon className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
      )}
    </button>
  );
}
