import admin from './locales/it/admin.json'
import agenda from './locales/it/agenda.json'
import auth from './locales/it/auth.json'
import clients from './locales/it/clients.json'
import common from './locales/it/common.json'
import courses from './locales/it/courses.json'
import expenses from './locales/it/expenses.json'
import overview from './locales/it/overview.json'
import packages from './locales/it/packages.json'
import services from './locales/it/services.json'
import settings from './locales/it/settings.json'

/** Namespaces of the app. Add a language by adding `locales/<lng>/*.json` with the same keys. */
export const namespaces = [
  'common',
  'auth',
  'clients',
  'expenses',
  'services',
  'settings',
  'agenda',
  'packages',
  'courses',
  'overview',
  'admin',
] as const

export const resources = {
  it: { common, auth, clients, expenses, services, settings, agenda, packages, courses, overview, admin },
} as const

export type AppLanguage = keyof typeof resources

export const supportedLanguages = Object.keys(resources) as AppLanguage[]

export const defaultLanguage: AppLanguage = 'it'

/** Intl/BCP-47 locale used by the formatting helpers for each app language. */
export const intlLocales: Record<AppLanguage, string> = {
  it: 'it-IT',
}
