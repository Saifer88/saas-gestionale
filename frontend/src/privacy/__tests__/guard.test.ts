/**
 * Guard: amounts must go through the privacy mechanism (`<MoneyText>` / `useAmountFormatter`).
 * Fails when a currency formatter is used outside the allowed modules, so a new screen cannot
 * quietly print a real amount while "Nascondi importi" is on.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
const SRC = join(process.cwd(), 'src')
interface SourceFile {
  path: string
  text: string
}
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}
function load(filter: (path: string) => boolean): SourceFile[] {
  return walk(SRC)
    .map((full) => relative(SRC, full).split(sep).join('/'))
    .filter(filter)
    .map((path) => ({ path, text: readFileSync(join(SRC, path), 'utf8') }))
}
const isTest = (path: string) => /(^|\/)__tests__\//.test(path) || /\.test\.tsx?$/.test(path)
const isCode = (path: string) => /\.tsx?$/.test(path) && !isTest(path) && !path.endsWith('.d.ts')
/** The only modules allowed to format a currency amount. */
const MONEY_MODULES = ['lib/money.ts', 'privacy/usePrivacy.ts', 'components/app/MoneyText.tsx']
/** Files that turn cents into the text of an input field (what the user types is not masked). */
const INPUT_MODULES = [
  'lib/money.ts',
  'features/agenda/domain/draft.ts',
  'features/packages/domain/draft.ts',
  'features/services/domain/draft.ts',
  'features/expenses/ExpenseEditor.tsx',
  'features/services/ServiceEditor.tsx',
]
function offenders(pattern: RegExp, allowed: string[], files = load(isCode)): string[] {
  return files.filter((f) => !allowed.includes(f.path) && pattern.test(f.text)).map((f) => f.path)
}
function translationStrings(): { file: string; key: string; value: string }[] {
  const out: { file: string; key: string; value: string }[] = []
  for (const f of load((p) => p.startsWith('i18n/locales/') && p.endsWith('.json'))) {
    const file = f.path.split('/').pop() ?? f.path
    const visit = (node: unknown, trail: string[]) => {
      if (typeof node === 'string') out.push({ file, key: trail.join('.'), value: node })
      else if (node && typeof node === 'object')
        for (const [k, v] of Object.entries(node)) visit(v, [...trail, k])
    }
    visit(JSON.parse(f.text), [])
  }
  return out
}
describe('privacy guard', () => {
  it('formatCents is only used by MoneyText and the privacy formatter', () => {
    expect(offenders(/\bformatCents\b/, MONEY_MODULES)).toEqual([])
  })
  it('no other currency formatting (Intl currency, toLocaleString, euro literals)', () => {
    const files = load(isCode).filter((f) => !f.path.startsWith('mocks/'))
    expect(offenders(/style:\s*['"]currency['"]|\bcurrency:/, ['lib/money.ts'], files)).toEqual([])
    expect(offenders(/\.toLocaleString\(/, [], files)).toEqual([])
    // `clients/format.ts` formats file sizes (`style: 'unit'`), not money.
    expect(
      offenders(/Intl\.NumberFormat/, ['lib/money.ts', 'features/clients/format.ts'], files),
    ).toEqual([])
    // Euro sign in code (comments may mention it).
    const uncommented = files.map((f) => ({
      ...f,
      text: f.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$|\s\/\/.*$/gm, ''),
    }))
    expect(offenders(/€/, ['privacy/privacy.ts'], uncommented)).toEqual([])
  })
  it('editableMoney (cents as input text) stays in the form modules', () => {
    expect(offenders(/\beditableMoney\b/, INPUT_MODULES)).toEqual([])
  })
  it('translations only use the euro sign in "(€)" field labels or the mask', () => {
    const bad = translationStrings()
      .filter(
        ({ value }) => value.includes('€') && !value.endsWith('(€)') && !value.includes('•••• €'),
      )
      .map(({ file, key, value }) => `${file}:${key}: ${value}`)
    expect(bad).toEqual([])
  })
  it('translation keys that interpolate an amount are reviewed explicitly', () => {
    const found = translationStrings()
      .filter(({ value }) =>
        /\{\{\s*(price|amount|total|balance|cents|importo|prezzo)\s*\}\}/i.test(value),
      )
      .map(({ file, key }) => `${file}:${key}`)
      .sort()
    // Each of these receives an amount from `useAmountFormatter` (masked while hidden).
    // Adding a key here means its call site must format through the privacy hook.
    // Exception: `overview.json:unpaid.settle.message.*` is the text the user sends to a client
    // (WhatsApp), formatted by `useMessageAmountFormatter` and never rendered in the app.
    expect(found).toEqual([
      'clients.json:editor.rateOption',
      'overview.json:unpaid.settle.message.line',
      'overview.json:unpaid.settle.message.total',
      'packages.json:editor.confirmIncome.body',
      'packages.json:editor.confirmUnpaid.body',
      'packages.json:label.lessonSelection',
      'packages.json:row.purchase',
    ])
  })
})
