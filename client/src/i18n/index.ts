import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import bn from './bn.json';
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

// Bangla is the default and ships in the main bundle. English (~160 KB of
// JSON) is a separate lazy chunk, loaded only when the user actually
// switches to English (or had English stored) — Bangla-first farmers on
// slow connections no longer download it on first paint.
let englishLoad: Promise<void> | null = null;

export function loadEnglishBundle(): Promise<void> {
  if (i18n.hasResourceBundle('en', 'translation')) return Promise.resolve();
  englishLoad ??= import('./en.json')
    .then((module) => {
      i18n.addResourceBundle('en', 'translation', module.default, true, true);
    })
    .catch((error: unknown) => {
      // Allow a later switch attempt to retry the chunk download.
      englishLoad = null;
      throw error;
    });
  return englishLoad;
}

const storedLanguage = getStoredLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    bn: { translation: bn },
  },
  // Start in Bangla even for stored-English users; the English bundle is
  // fetched immediately below and the language flips as soon as it lands
  // (a brief Bangla first paint instead of blocking on the chunk).
  lng: 'bn',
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

export async function changeAppLanguage(language: SupportedLanguage): Promise<unknown> {
  if (language === 'en') {
    try {
      await loadEnglishBundle();
    } catch {
      // Chunk failed (offline?): stay in Bangla rather than switching to
      // a language with no strings loaded.
      return i18n.language;
    }
  }
  return i18n.changeLanguage(language);
}

if (storedLanguage === 'en') {
  void changeAppLanguage('en');
}

export default i18n;
