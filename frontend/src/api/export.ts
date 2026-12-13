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

export type ShareResult = 'shared' | 'cancelled' | 'unsupported'

/**
 * Opens the system share sheet with the file, so it can be sent to an installed app
 * (e.g. Gemini, ChatGPT). `unsupported` when the browser cannot share files (most desktops).
 */
export async function shareBlob(blob: Blob, fileName: string): Promise<ShareResult> {
  const file = new File([blob], fileName, { type: blob.type })
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
    return 'unsupported'
  }
  try {
    await navigator.share({ files: [file], title: fileName })
    return 'shared'
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === 'AbortError') return 'cancelled'
    throw failure
  }
}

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
