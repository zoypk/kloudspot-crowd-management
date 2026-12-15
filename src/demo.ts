import { DateTime } from 'luxon'
import type { DashboardData, EntriesData, LiveStatus, LiveUpdate, Site, VisitorRecord } from './api'
import { getPreviousRange, getTimeRange, type TimeRange } from './time'

export const demoSites: Site[] = [
  { siteId: 'harbor-center', name: 'Harbor Convention Center', timezone: 'America/Los_Angeles', city: 'San Francisco', country: 'USA' },
  { siteId: 'union-station', name: 'Union Station', timezone: 'America/Chicago', city: 'Chicago', country: 'USA' },
]

const minute = 60_000
const hour = 60 * minute
const women = ['Amara', 'Nadia', 'Sophia', 'Maya', 'Elena', 'Zara', 'Mei', 'Priya', 'Isabel', 'Camila', 'Iris', 'Sana']
const men = ['Julian', 'Omar', 'Ethan', 'Noah', 'Lucas', 'Leo', 'Ishan', 'Mateo', 'Darius', 'Karim', 'Jin', 'Eli']
const familyNames = ['Patel', 'Chen', 'Bennett', 'Park', 'Silva', 'Khan', 'Moreau', 'Hayes', 'Reyes', 'Nguyen', 'Hassan', 'Reed']
const zones = ['Main entrance', 'North hall', 'Exhibition wing', 'East concourse']

function sample(value: number): number {
  const fraction = Math.sin(value * 12.9898) * 43758.5453
  return fraction - Math.floor(fraction)
}

function activity(timestamp: number, site: Site) {
  const local = DateTime.fromMillis(timestamp, { zone: site.timezone })
  const siteFactor = site.siteId === demoSites[0].siteId ? 1 : 0.69
  const minuteOfDay = local.hour * 60 + local.minute
  const midday = Math.exp(-(((minuteOfDay - 760) / 230) ** 2))
  const evening = Math.exp(-(((minuteOfDay - 1050) / 160) ** 2))
  const seed = Math.floor(timestamp / hour)
  const variation = 0.85 + sample(seed) * 0.3
  return Math.round((8 + midday * 151 + evening * 104) * variation * siteFactor)
}

function* visits(site: Site, range: TimeRange, now: number): Generator<VisitorRecord> {
  const start = DateTime.fromMillis(range.fromUtc, { zone: site.timezone }).startOf('hour').toMillis()
  const end = DateTime.fromMillis(range.toUtc, { zone: site.timezone }).startOf('hour').toMillis()
  for (let bucket = end; bucket >= start; bucket -= hour) {
    const arrivals = activity(bucket, site)
    const spacing = hour / arrivals
    for (let slot = arrivals - 1; slot >= 0; slot -= 1) {
      const entryTime = bucket + Math.floor((slot + 0.5) * spacing)
      if (entryTime < range.fromUtc || entryTime > Math.min(range.toUtc, now)) continue
      const seed = Math.floor(entryTime / 1000)
      const dwellMinutes = 15 + Math.floor(sample(seed + 7) * 86)
      const expectedExit = entryTime + dwellMinutes * minute
      const inside = expectedExit > now
      const isFemale = sample(seed) < 0.52
      const firstNames = isFemale ? women : men
      const first = firstNames[Math.floor(sample(seed + 11) * firstNames.length)]
      const last = familyNames[Math.floor(sample(seed + 13) * familyNames.length)]
      yield {
        id: `${site.siteId}-${entryTime}`,
        name: `${first} ${last}`,
        gender: isFemale ? 'Female' : 'Male',
        entryTime,
        exitTime: inside ? null : expectedExit,
        dwellMinutes: inside ? null : dwellMinutes,
      }
    }
  }
}

function summary(site: Site, range: TimeRange) {
  let footfall = 0
  let completed = 0
  let totalDwell = 0
  for (const visit of visits(site, range, range.toUtc)) {
    footfall += 1
    if (visit.dwellMinutes !== null) {
      completed += 1
      totalDwell += visit.dwellMinutes
    }
  }
  return { footfall, averageDwellMinutes: completed > 0 ? totalDwell / completed : null }
}

function change(current: number | null, previous: number | null) {
  return current === null || !previous ? null : (current - previous) / previous * 100
}

export function demoDashboard(site: Site, range: TimeRange): DashboardData {
  const now = Date.now()
  const today = getTimeRange('today', site.timezone, now)
  const yesterday = getPreviousRange(today, site.timezone)
  const current = summary(site, today)
  const previous = summary(site, yesterday)
  const occupancy: DashboardData['occupancy'] = []
  const demographics: DashboardData['demographics'] = []
  for (let timestamp = range.fromUtc; timestamp <= range.toUtc; timestamp += hour) {
    const arrivals = activity(timestamp, site)
    occupancy.push({ timestamp, occupancy: Math.round(arrivals * 1.35) })
    const male = Math.round(arrivals * (0.4 + sample(timestamp / hour) * 0.14))
    demographics.push({ timestamp, male, female: arrivals - male, unknown: 0 })
  }
  const liveOccupancy = Math.round(activity(now, site) * 1.35)
  const occupancyBaseline = Math.round(activity(yesterday.toUtc, site) * 1.35)
  return {
    liveOccupancy,
    ...current,
    occupancy,
    demographics,
    comparison: {
      occupancy: change(liveOccupancy, occupancyBaseline),
      occupancyBaseline,
      footfall: change(current.footfall, previous.footfall),
      dwell: change(current.averageDwellMinutes, previous.averageDwellMinutes),
    },
  }
}

export function demoEntries(site: Site, range: TimeRange, page: number, pageSize: number): EntriesData {
  const rows: VisitorRecord[] = []
  const first = (page - 1) * pageSize
  let total = 0
  for (const visit of visits(site, range, Date.now())) {
    if (total >= first && rows.length < pageSize) rows.push(visit)
    total += 1
  }
  return { rows, total }
}

export function subscribeDemo(site: Site, onUpdate: (update: LiveUpdate) => void, onStatus?: (status: LiveStatus) => void) {
  onStatus?.('connected')
  let tick = 0
  const timer = window.setInterval(() => {
    const timestamp = Date.now()
    const action = tick % 3 === 2 ? 'exit' : 'entry'
    const occupancy = Math.round(activity(timestamp, site) * 1.35) + (tick % 7) - 3
    onUpdate({ type: 'occupancy', occupancy, timestamp })
    onUpdate({ type: 'alert', id: `${site.siteId}-${timestamp}`, action, timestamp, zone: zones[tick % zones.length], site: site.name, severity: tick % 5 === 4 ? 'medium' : 'low' })
    tick += 1
  }, 7000)
  return () => window.clearInterval(timer)
}
