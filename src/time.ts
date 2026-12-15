import { DateTime } from 'luxon'

export const VENUE_ZONE = 'Asia/Dubai'

export type RangePreset = 'today' | 'yesterday' | 'last7' | 'last30'

export interface TimeRange {
  fromUtc: number
  toUtc: number
}

export function getTimeRange(preset: RangePreset, zone = VENUE_ZONE, now = Date.now()): TimeRange {
  const localNow = DateTime.fromMillis(now, { zone })
  const today = localNow.startOf('day')

  if (preset === 'yesterday') {
    const yesterday = today.minus({ days: 1 })
    return { fromUtc: yesterday.toMillis(), toUtc: yesterday.endOf('day').toMillis() }
  }

  const additionalDays = { today: 0, last7: 6, last30: 29 }
  return {
    fromUtc: today.minus({ days: additionalDays[preset] }).toMillis(),
    toUtc: Math.max(today.toMillis() + 1, now),
  }
}

export function getPreviousRange(range: TimeRange, zone = VENUE_ZONE): TimeRange {
  const start = DateTime.fromMillis(range.fromUtc, { zone })
  const end = DateTime.fromMillis(range.toUtc, { zone })
  const days = Math.round(end.startOf('day').diff(start.startOf('day'), 'days').days) + 1
  return { fromUtc: start.minus({ days }).toMillis(), toUtc: end.minus({ days }).toMillis() }
}

export function formatDateTime(timestamp: number, zone = VENUE_ZONE): string {
  return DateTime.fromMillis(timestamp, { zone, locale: 'en-US' }).toLocaleString({
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatTime(timestamp: number, zone = VENUE_ZONE): string {
  return DateTime.fromMillis(timestamp, { zone, locale: 'en-US' }).toLocaleString(DateTime.TIME_SIMPLE)
}

export function nextLocalDay(timestamp: number, zone: string): number {
  return DateTime.fromMillis(timestamp, { zone }).plus({ days: 1 }).toMillis()
}
