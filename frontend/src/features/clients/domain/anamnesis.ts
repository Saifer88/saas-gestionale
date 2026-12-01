/**
 * Versioned anamnesis stored as JSON inside `client.anamnesis`: port of Swift `Anamnesis` /
 * `AnamnesisHistory` (paola_gestionale/Sources/PaolaCore/Anamnesis.swift).
 *
 * Wire format written by the Swift app (`JSONEncoder` with `.sortedKeys`), reproduced byte for
 * byte by {@link serializeAnamnesis}:
 * `[{"attachments":[{"contentType":…,"data":"<base64>","fileName":…,"id":"<UUID>"}],"date":<n>,
 *   "id":"<UUID>","title":…,"values":{…}}]`
 * - `date`: seconds since 2001-01-01T00:00:00Z (Swift `Date` reference date), a JSON number;
 * - ids: upper-case UUID strings; `data`: base64; `/` escaped as `\/` (Swift default);
 * - keys sorted like Foundation (`numeric`, `caseInsensitive`, `forcedOrdering`).
 */

/** Seconds between 1970-01-01 and 2001-01-01. */
export const SWIFT_EPOCH_OFFSET = 978_307_200

/** Swift `Anamnesis.legacyNoteKey`: free text that predates the structured form. */
export const LEGACY_NOTE_KEY = '_legacyNote'

/** Swift attachment limit (`loadAttachment`). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
const MAX_ANAMNESIS_REQUEST_BYTES = 40 * 1024 * 1024

export type AnamnesisFieldKind = 'integer' | 'boolean' | 'shortText' | 'longText'

/** Stable keys in Swift `Field.allCases` order (labels in `clients.json` → `anamnesis.fields`). */
export const ANAMNESIS_FIELD_KEYS = [
  'height',
  'reference',
  'currentWeight',
  'weightChanges',
  'sportsHistory',
  'activityStatus',
  'stressLevel',
  'smoking',
  'work',
  'sleepQuality',
  'sleepHours',
  'controlledDiet',
  'dietDetails',
  'eatingDisorders',
  'waterIntake',
  'boneJointIssues',
  'muscleIssues',
  'cardioRespiratoryIssues',
  'incidents',
  'exams',
  'pregnancies',
  'pregnancyComplications',
  'anxietyPanic',
  'chronicConditions',
  'longTermMedications',
  'substances',
  'motivation',
  'weeklyFrequency',
  'trainingLevel',
  'circumferences',
  'physique',
  'tests',
] as const

export type AnamnesisFieldKey = (typeof ANAMNESIS_FIELD_KEYS)[number]

const INTEGER_FIELDS: readonly AnamnesisFieldKey[] = [
  'height',
  'currentWeight',
  'waterIntake',
  'sleepHours',
  'stressLevel',
  'weeklyFrequency',
]
const BOOLEAN_FIELDS: readonly AnamnesisFieldKey[] = [
  'smoking',
  'controlledDiet',
  'eatingDisorders',
  'boneJointIssues',
  'muscleIssues',
  'cardioRespiratoryIssues',
  'anxietyPanic',
  'chronicConditions',
]
const SHORT_TEXT_FIELDS: readonly AnamnesisFieldKey[] = ['reference', 'activityStatus']

export function fieldKind(field: AnamnesisFieldKey): AnamnesisFieldKind {
  if (INTEGER_FIELDS.includes(field)) return 'integer'
  if (BOOLEAN_FIELDS.includes(field)) return 'boolean'
  if (SHORT_TEXT_FIELDS.includes(field)) return 'shortText'
  return 'longText'
}

export interface AnamnesisAttachment {
  /** Upper-case UUID. */
  id: string
  fileName: string
  /** Swift writes a UTI (`public.jpeg`); the web app writes the browser MIME type. */
  contentType: string
  /** Base64 of the file bytes. */
  data: string
}

export interface AnamnesisVersion {
  /** Upper-case UUID. */
  id: string
  /** Seconds since 2001-01-01Z (kept as read, so unchanged versions round-trip exactly). */
  date: number
  title: string
  values: Record<string, string>
  attachments: AnamnesisAttachment[]
}

// ---- dates and ids ----

export function swiftSecondsToDate(seconds: number): Date {
  return new Date((seconds + SWIFT_EPOCH_OFFSET) * 1000)
}

export function dateToSwiftSeconds(date: Date): number {
  return date.getTime() / 1000 - SWIFT_EPOCH_OFFSET
}

function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID().toUpperCase()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`.toUpperCase()
}

/**
 * Deterministic upper-case UUID (v4 layout) from a text. Legacy formats have no id: deriving it
 * from the content keeps it the same on every parse, so editing a legacy version replaces it
 * instead of adding a copy (Swift assigns a random id at every parse).
 */
function stableUuid(text: string): string {
  let h1 = 0x6a09e667
  let h2 = 0xbb67ae85
  let h3 = 0x3c6ef372
  let h4 = 0xa54ff53a
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1]
    .map((part) => (part >>> 0).toString(16).padStart(8, '0'))
    .join('')
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`.toUpperCase()
}

/** Swift `Anamnesis()`: new id, dated now, no values. */
export function newVersion(now: Date = new Date()): AnamnesisVersion {
  return { id: randomUuid(), date: dateToSwiftSeconds(now), title: '', values: {}, attachments: [] }
}

// ---- field access ----

export function getValue(version: AnamnesisVersion, field: string): string {
  return Object.hasOwn(version.values, field) ? (version.values[field] ?? '') : ''
}

/** Swift `set`: trims; an empty value removes the key. Booleans are `"true"` or absent. */
export function setValue(
  version: AnamnesisVersion,
  field: string,
  value: string,
): AnamnesisVersion {
  const trimmed = value.trim()
  const { [field]: _previous, ...rest } = version.values
  return { ...version, values: trimmed ? { ...rest, [field]: trimmed } : rest }
}

export function legacyNote(version: AnamnesisVersion): string {
  return getValue(version, LEGACY_NOTE_KEY)
}

const KNOWN_KEYS = new Set<string>([...ANAMNESIS_FIELD_KEYS, LEGACY_NOTE_KEY])

/** Keys saved in the past and no longer in the form: kept, shown read-only. */
export function inactiveEntries(version: AnamnesisVersion): { key: string; value: string }[] {
  return Object.entries(version.values)
    .filter(([entryKey, value]) => !KNOWN_KEYS.has(entryKey) && value !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([entryKey, value]) => ({ key: entryKey, value }))
}

// ---- history ----

function byDateDesc(versions: readonly AnamnesisVersion[]): AnamnesisVersion[] {
  return versions.slice().sort((a, b) => b.date - a.date)
}

/** Swift `upsert`: replace by id or append, then newest first. */
export function upsertVersion(
  versions: readonly AnamnesisVersion[],
  version: AnamnesisVersion,
): AnamnesisVersion[] {
  const index = versions.findIndex((existing) => existing.id === version.id)
  const next = versions.slice()
  if (index >= 0) next[index] = version
  else next.push(version)
  return byDateDesc(next)
}

export function removeVersion(
  versions: readonly AnamnesisVersion[],
  id: string,
): AnamnesisVersion[] {
  return versions.filter((version) => version.id !== id)
}

// ---- parsing ----

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asStringMap(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null
  const entries = Object.entries(value)
  if (!entries.every(([, v]) => typeof v === 'string')) return null
  return Object.fromEntries(entries) as Record<string, string>
}

function asAttachment(value: unknown): AnamnesisAttachment | null {
  if (!isRecord(value)) return null
  const { id, fileName, contentType, data } = value
  if (typeof id !== 'string' || !UUID_RE.test(id)) return null
  if (typeof fileName !== 'string' || typeof contentType !== 'string') return null
  if (typeof data !== 'string' || !BASE64_RE.test(data)) return null
  return { id: id.toUpperCase(), fileName, contentType, data }
}

/** Decodes one Swift `Payload`; `null` when it does not match (the whole array is rejected). */
function asVersion(value: unknown): AnamnesisVersion | null {
  if (!isRecord(value)) return null
  const { id, date, title, values, attachments } = value
  if (typeof id !== 'string' || !UUID_RE.test(id)) return null
  if (typeof date !== 'number' || !Number.isFinite(date)) return null
  if (typeof title !== 'string') return null
  const map = asStringMap(values)
  if (!map) return null
  let files: AnamnesisAttachment[] = []
  if (attachments !== undefined && attachments !== null) {
    if (!Array.isArray(attachments)) return null
    const parsed = attachments.map(asAttachment)
    if (parsed.some((item) => item === null)) return null
    files = parsed as AnamnesisAttachment[]
  }
  return { id: id.toUpperCase(), date, title, values: map, attachments: files }
}

/**
 * Swift `AnamnesisHistory.parse`, newest first. Three formats, no data lost:
 * array of versions; a single `{string: string}` object (one version); any other text
 * (one version with the legacy note).
 */
export function parseAnamnesis(raw: string, now: Date = new Date()): AnamnesisVersion[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  let json: unknown
  let isJson = true
  try {
    json = JSON.parse(trimmed)
  } catch {
    isJson = false
  }
  if (isJson && Array.isArray(json)) {
    const versions = json.map(asVersion)
    if (versions.every((version): version is AnamnesisVersion => version !== null)) {
      return byDateDesc(versions)
    }
  }
  if (isJson) {
    const map = asStringMap(json)
    if (map) return [{ ...newVersion(now), id: stableUuid(trimmed), values: map }]
  }
  return [{ ...newVersion(now), id: stableUuid(trimmed), values: { [LEGACY_NOTE_KEY]: trimmed } }]
}

// ---- serialisation ----

const COLLATOR_CHUNK = /(\d+)/

/** Foundation `sortedKeys` order: case-insensitive, digit runs compared numerically, then forced. */
export function compareSwiftKeys(a: string, b: string): number {
  const left = a.toLowerCase().split(COLLATOR_CHUNK)
  const right = b.toLowerCase().split(COLLATOR_CHUNK)
  const length = Math.min(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? ''
    const r = right[i] ?? ''
    if (l === r) continue
    if (i % 2 === 1) {
      const diff = Number(l) - Number(r)
      if (diff !== 0) return diff
      return l.length - r.length
    }
    return l < r ? -1 : 1
  }
  if (left.length !== right.length) return left.length - right.length
  return a < b ? -1 : a > b ? 1 : 0
}

function encodeString(value: string): string {
  // JSON.stringify escapes like Swift except `/`, which Swift writes as `\/`.
  return JSON.stringify(value).replaceAll('/', '\\/')
}

function encode(value: unknown, escapeSlash = true): string {
  const string = escapeSlash ? encodeString : JSON.stringify
  if (typeof value === 'string') return string(value)
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0'
  if (Array.isArray(value)) return `[${value.map((item) => encode(item, escapeSlash)).join(',')}]`
  if (isRecord(value)) {
    const keys = Object.keys(value).sort(compareSwiftKeys)
    return `{${keys.map((k) => `${string(k)}:${encode(value[k], escapeSlash)}`).join(',')}}`
  }
  return 'null'
}

/** Swift `serialized()`: drops versions with no values and no attachments; `""` when empty. */
export function serializeAnamnesis(
  versions: readonly AnamnesisVersion[],
  storedFiles?: ReadonlySet<string>,
): string {
  const nonEmpty = versions.filter(
    (version) => Object.keys(version.values).length > 0 || version.attachments.length > 0,
  )
  if (nonEmpty.length === 0) return ''
  const payload = nonEmpty.map((version) => ({
    attachments: version.attachments.map((file) => ({
      contentType: file.contentType,
      ...(storedFiles?.has(`${version.id}/${file.id}`) ? {} : { data: file.data }),
      fileName: file.fileName,
      id: file.id,
    })),
    date: version.date,
    id: version.id,
    title: version.title,
    values: version.values,
  }))
  return encode(payload, !storedFiles)
}

export function anamnesisDraft(
  revision: number,
  original: readonly AnamnesisVersion[],
  versions: readonly AnamnesisVersion[],
) {
  const storedFiles = new Set(
    original.flatMap((version) => version.attachments.map((file) => `${version.id}/${file.id}`)),
  )
  return { revision, anamnesis: serializeAnamnesis(versions, storedFiles) }
}

export function exceedsAnamnesisRequestLimit(draft: ReturnType<typeof anamnesisDraft>): boolean {
  const json = JSON.stringify(draft)
  return (
    json.length > MAX_ANAMNESIS_REQUEST_BYTES ||
    new TextEncoder().encode(json).byteLength > MAX_ANAMNESIS_REQUEST_BYTES
  )
}

export class AnamnesisRequestTooLargeError extends Error {}

// ---- attachments ----

export class AttachmentTooLargeError extends Error {
  readonly fileName: string
  constructor(fileName: string) {
    super('fileTooLarge')
    this.name = 'AttachmentTooLargeError'
    this.fileName = fileName
  }
}

/** Decoded size of a base64 string, in bytes. */
export function base64ByteLength(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((data.length * 3) / 4) - padding)
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.onerror = () => {
      reject(reader.error ?? new Error('read failed'))
    }
    reader.readAsDataURL(file)
  })
}

/** Reads a picked file into an attachment; rejects with {@link AttachmentTooLargeError} > 25 MB. */
export async function fileToAttachment(file: File): Promise<AnamnesisAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError(file.name)
  const dataUrl = await readAsDataUrl(file)
  const data = dataUrl.slice(dataUrl.indexOf(',') + 1)
  if (base64ByteLength(data) > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError(file.name)
  return {
    id: randomUuid(),
    fileName: file.name,
    contentType: file.type || 'application/octet-stream',
    data,
  }
}

/** The attachment bytes as a Blob (UTIs from Swift become `application/octet-stream`). */
export function attachmentBlob(attachment: AnamnesisAttachment): Blob {
  const binary = atob(attachment.data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const type = attachment.contentType.includes('/')
    ? attachment.contentType
    : 'application/octet-stream'
  return new Blob([bytes], { type })
}
