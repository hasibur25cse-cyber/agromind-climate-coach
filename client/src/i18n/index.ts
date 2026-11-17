import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import bn from './bn.json';
import en from './en.json';
import type { SupportedLanguage } from '@/api/types';

export const LANG_STORAGE_KEY = 'agromind-language';
export const SUPPORTED_LANGUAGES: SupportedLanguage[] = ['bn', 'en'];

export function getStoredLanguage(): SupportedLanguage {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'bn' || stored === 'en') return stored;
  } catch {
    // Storage can be unavailable in private mode.
  }
  return 'bn';
}

export function applyDocumentLanguage(language: string): void {
  document.documentElement.lang = language === 'en' ? 'en' : 'bn';
}

void i18n.use(initReactI18next).init({
  resources: {
    bn: { translation: bn },
    en: { translation: en },
  },
  lng: getStoredLanguage(),
  fallbackLng: 'bn',
  supportedLngs: ['bn', 'en'],
  interpolation: { escapeValue: false },
  returnNull: false,
});

applyDocumentLanguage(i18n.language);

i18n.on('languageChanged', (language) => {
  applyDocumentLanguage(language);
  try {
    localStorage.setItem(LANG_STORAGE_KEY, language === 'en' ? 'en' : 'bn');
  } catch {
    // Ignore storage failures.
  }
});

export function changeAppLanguage(language: SupportedLanguage): Promise<unknown> {
  return i18n.changeLanguage(language);
}

export default i18n;
