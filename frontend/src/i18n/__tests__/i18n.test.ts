import i18n, { intlLocaleOf, LANGUAGE_STORAGE_KEY } from '@/i18n'
import { resources } from '@/i18n/resources'

describe('i18n', () => {
  it('resolves keys of every namespace', () => {
    expect(i18n.t('common:appName')).toBe('Gestionale Paola')
    expect(i18n.t('auth:login.submit')).toBe('Accedi')
    expect(i18n.t('settings:title')).toBe('Impostazioni')
    expect(i18n.t('clients:title')).toBe('Clienti')
    expect(i18n.t('expenses:title')).toBe('Spese')
  })

  it('sets <html lang> to the active language', () => {
    expect(document.documentElement.lang).toBe('it')
  })

  it('persists the language and keeps <html lang> in sync on change', async () => {
    await i18n.changeLanguage('it')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('it')
    expect(document.documentElement.lang).toBe('it')
  })

  it('maps languages to Intl locales, falling back to Italian', () => {
    expect(intlLocaleOf('it')).toBe('it-IT')
    expect(intlLocaleOf('xx')).toBe('it-IT')
  })

  it('has no empty strings in the Italian resources', () => {
    const empty: string[] = []
    const walk = (value: unknown, path: string) => {
      if (typeof value === 'string') {
        if (!value.trim()) empty.push(path)
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`)
      }
    }
    walk(resources.it, 'it')
    expect(empty).toEqual([])
  })
})
