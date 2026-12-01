/** File size like Swift `ByteCountFormatter` (`.file`, decimal units). */
export function formatBytes(bytes: number, locale: string): string {
  const units = [
    { unit: 'byte', size: 1 },
    { unit: 'kilobyte', size: 1e3 },
    { unit: 'megabyte', size: 1e6 },
    { unit: 'gigabyte', size: 1e9 },
  ] as const
  const chosen = [...units].reverse().find((entry) => bytes >= entry.size) ?? units[0]
  const value = bytes / chosen.size
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: chosen.unit,
    unitDisplay: chosen.unit === 'byte' ? 'long' : 'short',
    maximumFractionDigits: chosen.unit === 'byte' || value >= 100 ? 0 : 1,
  }).format(value)
}
