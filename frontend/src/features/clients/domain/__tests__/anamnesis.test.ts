import i18n from '@/i18n'
import {
  ANAMNESIS_FIELD_KEYS,
  anamnesisDraft,
  attachmentBlob,
  AttachmentTooLargeError,
  base64ByteLength,
  compareSwiftKeys,
  dateToSwiftSeconds,
  exceedsAnamnesisRequestLimit,
  fieldKind,
  fileToAttachment,
  getValue,
  inactiveEntries,
  LEGACY_NOTE_KEY,
  legacyNote,
  MAX_ATTACHMENT_BYTES,
  newVersion,
  parseAnamnesis,
  removeVersion,
  serializeAnamnesis,
  setValue,
  swiftSecondsToDate,
  upsertVersion,
} from '../anamnesis'
import swiftFixture from './fixtures/swift-anamnesis.json?raw'

const NOW = new Date('2025-06-01T10:00:00Z')

it('allows a 25 MiB attachment, rejects oversized batches and omits retained bytes', () => {
  const version = newVersion(NOW)
  const large = {
    id: '241F326E-A43D-4484-93E6-58C369FD2857',
    fileName: 'referto.pdf',
    contentType: 'application/pdf',
    data: '/'.repeat(4 * Math.ceil(MAX_ATTACHMENT_BYTES / 3)),
  }
  const first = { ...version, attachments: [large] }
  const both = { ...first, attachments: [large, { ...large, id: version.id }] }
  expect(exceedsAnamnesisRequestLimit(anamnesisDraft(0, [], [first]))).toBe(false)
  expect(exceedsAnamnesisRequestLimit(anamnesisDraft(0, [], [both]))).toBe(true)
  expect(exceedsAnamnesisRequestLimit(anamnesisDraft(1, [first], [both]))).toBe(false)
  expect(anamnesisDraft(2, [both], [{ ...both, title: 'Nota corretta' }]).anamnesis).not.toContain(
    '"data"',
  )
})

describe('Anamnesis fields', () => {
  it('has the 32 Swift keys in order with their kinds and labels', () => {
    expect(ANAMNESIS_FIELD_KEYS).toHaveLength(32)
    expect(ANAMNESIS_FIELD_KEYS[0]).toBe('height')
    expect(ANAMNESIS_FIELD_KEYS[31]).toBe('tests')
    const byKind = (kind: string) => ANAMNESIS_FIELD_KEYS.filter((f) => fieldKind(f) === kind)
    expect(byKind('integer')).toEqual([
      'height',
      'currentWeight',
      'stressLevel',
      'sleepHours',
      'waterIntake',
      'weeklyFrequency',
    ])
    expect(byKind('boolean')).toEqual([
      'smoking',
      'controlledDiet',
      'eatingDisorders',
      'boneJointIssues',
      'muscleIssues',
      'cardioRespiratoryIssues',
      'anxietyPanic',
      'chronicConditions',
    ])
    expect(byKind('shortText')).toEqual(['reference', 'activityStatus'])
    expect(byKind('longText')).toHaveLength(16)
    const t = i18n.getFixedT('it', 'clients')
    for (const field of ANAMNESIS_FIELD_KEYS) {
      expect(t(`anamnesis.fields.${field}`)).not.toContain('anamnesis.fields')
    }
    expect(t('anamnesis.fields.smoking')).toBe('Fumi?')
  })
})

describe('AnamnesisHistory.parse / serialized', () => {
  it('round-trips the Swift encoder output byte for byte', () => {
    const versions = parseAnamnesis(swiftFixture)
    expect(versions).toHaveLength(2)
    expect(serializeAnamnesis(versions)).toBe(swiftFixture.trim())
  })

  it('decodes the Swift payload: dates, ids, attachments, legacy and inactive keys', () => {
    const [latest, older] = parseAnamnesis(swiftFixture)
    expect(latest?.id).toBe('9B2C1D4E-5F60-4A7B-8C9D-0E1F2A3B4C5D')
    expect(latest?.title).toBe('Controllo "post-gara"')
    expect(swiftSecondsToDate(latest?.date ?? 0).toISOString()).toBe('2025-05-19T09:40:12.250Z')
    expect(latest?.attachments[0]).toMatchObject({
      fileName: 'referto ecografia.png',
      contentType: 'public.png',
      data: 'iVBORw0KGgr//v0/v/8=',
    })
    expect(getValue(latest!, 'motivation')).toBe(
      'Tornare a correre senza dolore.\nObiettivo: 10 km',
    )
    expect(legacyNote(older!)).toBe('Nota libera importata')
    expect(inactiveEntries(older!)).toEqual([{ key: 'oldPosture', value: 'Iperlordosi lombare' }])
  })

  it('upper-cases ids and orders versions newest first', () => {
    const raw = JSON.stringify([
      { id: '0a1b2c3d-4e5f-4061-8273-94a5b6c7d8e9', date: 1, title: '', values: { a: 'x' } },
      { id: '1a1b2c3d-4e5f-4061-8273-94a5b6c7d8e9', date: 5, title: '', values: { a: 'y' } },
    ])
    const versions = parseAnamnesis(raw)
    expect(versions.map((v) => v.id)).toEqual([
      '1A1B2C3D-4E5F-4061-8273-94A5B6C7D8E9',
      '0A1B2C3D-4E5F-4061-8273-94A5B6C7D8E9',
    ])
    // Missing attachments decode as [] (Swift decodeIfPresent).
    expect(versions[0]?.attachments).toEqual([])
  })

  it('reads the previous single-object format as one version', () => {
    const versions = parseAnamnesis('{"height":"170","smoking":"true"}', NOW)
    expect(versions).toHaveLength(1)
    expect(versions[0]?.values).toEqual({ height: '170', smoking: 'true' })
    expect(versions[0]?.title).toBe('')
    expect(versions[0]?.id).toMatch(/^[0-9A-F-]{36}$/)
    expect(versions[0]?.date).toBe(dateToSwiftSeconds(NOW))
  })

  it('keeps free text as a legacy note', () => {
    const versions = parseAnamnesis('  Mal di schiena ricorrente.\nControllo ogni 6 mesi.  ', NOW)
    expect(versions).toHaveLength(1)
    expect(versions[0]?.values).toEqual({
      [LEGACY_NOTE_KEY]: 'Mal di schiena ricorrente.\nControllo ogni 6 mesi.',
    })
  })

  it('gives legacy versions a stable id, so editing one replaces it', () => {
    const raw = 'Nota libera'
    const first = parseAnamnesis(raw)[0]!
    expect(parseAnamnesis(raw)[0]?.id).toBe(first.id)
    expect(first.id).toMatch(
      /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/,
    )
    expect(parseAnamnesis('Altra nota')[0]?.id).not.toBe(first.id)
    const edited = setValue(first, 'height', '170')
    const saved = serializeAnamnesis(upsertVersion(parseAnamnesis(raw), edited))
    expect(parseAnamnesis(saved)).toHaveLength(1)
  })

  it('treats malformed JSON payloads as free text, never losing data', () => {
    const badArray = '[{"id":"not-a-uuid","date":1,"title":"","values":{}}]'
    expect(legacyNote(parseAnamnesis(badArray)[0]!)).toBe(badArray)
    const nonString = '{"height":170}'
    expect(legacyNote(parseAnamnesis(nonString)[0]!)).toBe(nonString)
  })

  it('handles empty input and drops empty versions on save', () => {
    expect(parseAnamnesis('   ')).toEqual([])
    expect(parseAnamnesis('[]')).toEqual([])
    expect(serializeAnamnesis([])).toBe('')
    expect(serializeAnamnesis([newVersion(NOW)])).toBe('')
  })

  it('writes new versions in the Swift format', () => {
    let version = newVersion(new Date('2025-01-01T00:00:00Z'))
    version = setValue(version, 'height', ' 170 ')
    version = setValue(version, 'smoking', 'true')
    version = { ...version, title: 'Prima visita' }
    const json = serializeAnamnesis([version])
    expect(json).toBe(
      `[{"attachments":[],"date":757382400,"id":"${version.id}","title":"Prima visita","values":{"height":"170","smoking":"true"}}]`,
    )
    expect(version.id).toBe(version.id.toUpperCase())
  })
})

describe('Anamnesis editing helpers', () => {
  it('set trims and removes empty values', () => {
    let version = setValue(newVersion(NOW), 'work', '  Impiegata  ')
    expect(version.values).toEqual({ work: 'Impiegata' })
    version = setValue(version, 'work', '   ')
    expect(version.values).toEqual({})
  })

  it('upsert replaces by id or appends, keeping newest first; remove deletes by id', () => {
    const a = { ...newVersion(NOW), date: 10 }
    const b = { ...newVersion(NOW), date: 20 }
    let versions = upsertVersion([a], b)
    expect(versions.map((v) => v.id)).toEqual([b.id, a.id])
    versions = upsertVersion(versions, { ...a, date: 30 })
    expect(versions.map((v) => v.id)).toEqual([a.id, b.id])
    expect(removeVersion(versions, a.id).map((v) => v.id)).toEqual([b.id])
  })

  it('sorts keys like Foundation sortedKeys', () => {
    const keys = ['b', 'a10', '_legacyNote', 'A2', 'a9', 'sleepQuality', 'sleepHours']
    expect(keys.sort(compareSwiftKeys)).toEqual([
      '_legacyNote',
      'A2',
      'a9',
      'a10',
      'b',
      'sleepHours',
      'sleepQuality',
    ])
  })
})

describe('attachments', () => {
  it('rejects files over 25 MB with the Swift message', async () => {
    const file = new File(['x'], 'grande.pdf', { type: 'application/pdf' })
    Object.defineProperty(file, 'size', { value: MAX_ATTACHMENT_BYTES + 1 })
    await expect(fileToAttachment(file)).rejects.toBeInstanceOf(AttachmentTooLargeError)
    expect(i18n.getFixedT('it', 'clients')('anamnesis.fileTooLarge')).toBe(
      'Il file supera il limite di 25 MB.',
    )
  })

  it('reads a file as base64 and decodes it back', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe])
    const attachment = await fileToAttachment(new File([bytes], 'a.png', { type: 'image/png' }))
    expect(attachment).toMatchObject({ fileName: 'a.png', contentType: 'image/png' })
    expect(attachment.data).toBe('iVBOR//+')
    expect(base64ByteLength(attachment.data)).toBe(6)
    const blob = attachmentBlob(attachment)
    expect(blob.size).toBe(6)
    expect(blob.type).toBe('image/png')
    expect(attachmentBlob({ ...attachment, contentType: 'public.png' }).type).toBe(
      'application/octet-stream',
    )
  })
})
