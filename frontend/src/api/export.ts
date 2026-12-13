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
