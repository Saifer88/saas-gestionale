import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import {
  defaultLanguage,
  intlLocales,
  namespaces,
  resources,
  supportedLanguages,
  type AppLanguage,
} from './resources'

export const LANGUAGE_STORAGE_KEY = 'gestionale.lang'

function isSupported(value: string | null | undefined): value is AppLanguage {
  return !!value && (supportedLanguages as string[]).includes(value)
}

function savedLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (isSupported(saved)) return saved
  } catch {
    // storage unavailable
  }
  return defaultLanguage
}

function syncDocument(lng: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = lng
}

void i18n.use(initReactI18next).init({
  resources,
  lng: savedLanguage(),
  fallbackLng: defaultLanguage,
  supportedLngs: supportedLanguages,
  ns: namespaces,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
  react: { useSuspense: false },
})

syncDocument(i18n.language)

i18n.on('languageChanged', (lng) => {
  syncDocument(lng)
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng)
  } catch {
    // storage unavailable
  }
})

/** Active app language (falls back to the default when unsupported). */
export function currentLanguage(): AppLanguage {
  return isSupported(i18n.language) ? i18n.language : defaultLanguage
}

/** Intl locale of a language, e.g. `it` → `it-IT`. */
export function intlLocaleOf(lng: string): string {
  return isSupported(lng) ? intlLocales[lng] : intlLocales[defaultLanguage]
}

/** Intl locale (`it-IT`) of the active language, re-rendering on language change. */
export function useLocale(): string {
  const { i18n: instance } = useTranslation()
  return intlLocaleOf(instance.resolvedLanguage ?? instance.language)
}

export async function changeLanguage(lng: AppLanguage): Promise<void> {
  await i18n.changeLanguage(lng)
}

export { supportedLanguages, type AppLanguage }
export default i18n
