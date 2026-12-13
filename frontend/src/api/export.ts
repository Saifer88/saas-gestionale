import { apiResponse } from './http'

export type ExportCsvSection = 'clients' | 'lessons' | 'packages' | 'expenses'

export interface ExportOptions {
  /** ISO date (inclusive); empty = no lower bound. */
  from?: string
  /** ISO date (inclusive); empty = no upper bound. */
  to?: string
  /** Adds contact, fiscal and free-text client fields. Health data is never exported. */
  includePersonalData: boolean
}

/** Fetches the full JSON snapshot of the studio as a file. */
export async function fetchExportJson(options: ExportOptions): Promise<Blob> {
  const response = await apiResponse('/export', { query: { ...options } })
  return new Blob([await response.text()], { type: 'application/json' })
}

/** Fetches one section of the export as a CSV file. */
export async function fetchExportCsv(
  section: ExportCsvSection,
  options: ExportOptions,
): Promise<Blob> {
  const response = await apiResponse(`/export/${section}.csv`, {
    query: { ...options },
    accept: 'text/csv',
  })
  return new Blob([await response.text()], { type: 'text/csv;charset=utf-8' })
}

/**
 * `needs-gesture`: the browser refused because the tap that started the download expired
 * while the files were loading (iOS Safari); calling again from a new tap works.
 */
export type ShareResult = 'shared' | 'cancelled' | 'unsupported' | 'needs-gesture'

/**
 * Opens the system share sheet with the files, so they can be sent to an installed app
 * (e.g. Gemini, ChatGPT). Browsers only let a few MIME types through (text/csv, text/plain,
 * PDF, images…), so only CSV is shared. `unsupported` when the browser cannot share files.
 */
export async function shareFiles(
  files: readonly { blob: Blob; name: string }[],
): Promise<ShareResult> {
  const shareable = files.map(({ blob, name }) => new File([blob], name, { type: 'text/csv' }))
  if (
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    !navigator.canShare({ files: shareable })
  ) {
    return 'unsupported'
  }
  try {
    await navigator.share({ files: shareable })
    return 'shared'
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'AbortError') return 'cancelled'
    // Sharing is only allowed shortly after a tap.
    if (failure instanceof DOMException && failure.name === 'NotAllowedError') return 'needs-gesture'
    throw failure
  }
}

/** Every CSV section of the export, in a fixed order. */
export const EXPORT_CSV_SECTIONS: readonly ExportCsvSection[] = [
  'clients',
  'lessons',
  'packages',
  'expenses',
]

/** Hands a blob to the browser as a download. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}
