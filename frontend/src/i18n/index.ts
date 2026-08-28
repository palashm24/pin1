/**
 * i18n — 13-language support with device auto-detect + manual override.
 * Auto-detect: expo-localization device locale on first launch.
 * Override: saved via setAppLanguage() (SecureStore native / localStorage web).
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import en from './locales/en.json';
import fr from './locales/fr.json';
import de from './locales/de.json';
import es from './locales/es.json';
import pt from './locales/pt.json';
import it from './locales/it.json';
import hi from './locales/hi.json';
import ar from './locales/ar.json';
import ru from './locales/ru.json';
import ja from './locales/ja.json';
import ko from './locales/ko.json';
import zhHans from './locales/zhHans.json';
import zhHant from './locales/zhHant.json';

export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'fr', name: 'French', native: 'Français' },
  { code: 'de', name: 'German', native: 'Deutsch' },
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'pt', name: 'Portuguese', native: 'Português' },
  { code: 'it', name: 'Italian', native: 'Italiano' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'ar', name: 'Arabic', native: 'العربية' },
  { code: 'ru', name: 'Russian', native: 'Русский' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'zhHans', name: 'Chinese · Mandarin', native: '简体中文' },
  { code: 'zhHant', name: 'Chinese · Cantonese', native: '繁體中文' },
];

const SUPPORTED = LANGUAGES.map((l) => l.code);
const LANG_KEY = 'pin1_lang_v1';

function detectDeviceLang(): string {
  try {
    const loc = getLocales()[0];
    const lc = loc?.languageCode || 'en';
    if (lc === 'zh') {
      const trad = loc?.scriptCode === 'Hant' || ['HK', 'TW', 'MO'].includes(loc?.regionCode || '');
      return trad ? 'zhHant' : 'zhHans';
    }
    return SUPPORTED.includes(lc) ? lc : 'en';
  } catch {
    return 'en';
  }
}

async function readSavedLang(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return globalThis?.localStorage?.getItem(LANG_KEY) ?? null; } catch { return null; }
  }
  try { return await SecureStore.getItemAsync(LANG_KEY); } catch { return null; }
}

export async function setAppLanguage(code: string) {
  await i18n.changeLanguage(code);
  if (Platform.OS === 'web') {
    try { globalThis?.localStorage?.setItem(LANG_KEY, code); } catch {}
  } else {
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch {}
  }
}

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fr: { translation: fr },
    de: { translation: de },
    es: { translation: es },
    pt: { translation: pt },
    it: { translation: it },
    hi: { translation: hi },
    ar: { translation: ar },
    ru: { translation: ru },
    ja: { translation: ja },
    ko: { translation: ko },
    zhHans: { translation: zhHans },
    zhHant: { translation: zhHant },
  },
  lng: detectDeviceLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

// Apply the user's manual override (if any) as soon as storage responds.
readSavedLang().then((saved) => {
  if (saved && SUPPORTED.includes(saved) && saved !== i18n.language) {
    i18n.changeLanguage(saved).catch(() => {});
  }
});

export default i18n;
