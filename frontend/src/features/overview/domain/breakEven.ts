/**
 * Colour of the month break-even flag: green early in the month, then (eased, so green lasts)
 * yellow and red towards its end. Hue in degrees, 140 = green … 0 = red.
 */
export function breakEvenHue(day: number, daysInMonth: number): number {
  const progress = daysInMonth > 1 ? Math.min(1, Math.max(0, (day - 1) / (daysInMonth - 1))) : 0
  return Math.round(140 * (1 - progress ** 2))
}

/** Days in the month of a `YYYY-MM-DD` or `YYYY-MM`. */
export function daysInMonthOf(day: string): number {
  return new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0).getDate()
}
