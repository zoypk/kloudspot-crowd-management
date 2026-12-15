import { IANAZone } from 'luxon'
import { io } from 'socket.io-client'
import { demoDashboardPanel, demoEntries, demoSites, subscribeDemo } from './demo'
import { getPreviousRange, getTimeRange, type TimeRange } from './time'

import { apiUrl, invalidResponse, isRecord, list, record, request, type Session } from "./apiClient"

export { ApiError, type Session } from "./apiClient"

export interface Zone {
  id: string
  name: string
}

export interface Site {
  siteId: string
  name: string
  timezone: string
  city?: string
  country?: string
  zones: Zone[]
}

export interface OccupancyPoint {
  timestamp: number
  occupancy: number
}

export interface DemographicPoint {
  timestamp: number
  male: number
  female: number
  unknown: number
}

export interface DashboardPanelData {
  occupancy: { points: OccupancyPoint[]; liveOccupancy: number | null }
  demographics: DemographicPoint[]
  footfall: number
  dwell: number | null
  priorOccupancy: { points: OccupancyPoint[]; baseline: number | null }
  priorFootfall: number
  priorDwell: number | null
}

export type DashboardPanel = keyof DashboardPanelData

export interface DashboardQuery {
  range: TimeRange
  today: TimeRange
  yesterday: TimeRange
}

export function getDashboardQuery(site: Site, range: TimeRange, now = Date.now()): DashboardQuery {
  const today = getTimeRange('today', site.timezone, now)
  return { range, today, yesterday: getPreviousRange(today, site.timezone) }
}

export type VisitorRecord = {
  id: string
  name: string
  gender: string
  entryTime: number
  exitTime: number | null
  dwellMinutes: number | null
  zoneName?: string
  severity?: string
}

export interface EntriesData {
  rows: VisitorRecord[]
  total: number
}

export type LiveStatus = 'connecting' | 'connected' | 'disconnected'

export type LiveUpdate =
  | { type: 'occupancy'; occupancy: number; timestamp: number; zone?: { id: string; occupancy: number } }
  | { type: 'alert'; id?: string; action: 'entry' | 'exit'; zone: string; site: string; severity: string; timestamp: number }

function isMetric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function metric(value: unknown): number {
  return isMetric(value) ? value : invalidResponse()
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function siteZones(value: unknown): Zone[] {
  const zones = new Map<string, Zone>()
  if (!Array.isArray(value)) return []
  for (const item of value) {
    if (!isRecord(item)) continue
    const id = text(item.zoneId).trim()
    const name = text(item.name).trim()
    if (id && name && !zones.has(id)) zones.set(id, { id, name })
  }
  return [...zones.values()]
}

function analytics(path: string, session: Session, site: Site, range: TimeRange, signal?: AbortSignal) {
  return request(`analytics/${path}`, { session, body: { siteId: site.siteId, ...range }, signal }).then(record)
}

function occupancyPoints(value: unknown): OccupancyPoint[] {
  return list(value).map((item) => {
    const { utc, avg } = record(item)
    return { timestamp: metric(utc), occupancy: metric(avg) }
  }).sort((first, second) => first.timestamp - second.timestamp)
}

function demographicPoints(value: unknown): DemographicPoint[] {
  return list(value).map((item) => {
    const { utc, male, female, unknown } = record(item)
    return { timestamp: metric(utc), male: metric(male), female: metric(female), unknown: unknown == null ? 0 : metric(unknown) }
  }).sort((first, second) => first.timestamp - second.timestamp)
}

function dwellMinutes(value: Record<string, unknown>) {
  return value.dwellRecords === 0 || value.avgDwellMinutes === null ? null : metric(value.avgDwellMinutes)
}

export function percentChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null
  return (current - previous) / previous * 100
}

export const api = {
  async sites(session: Session, signal?: AbortSignal): Promise<Site[]> {
    if (session.mode === 'demo') return demoSites
    return list(await request('sites', { session, signal })).map((item) => {
      const site = record(item)
      const siteId = text(site.siteId)
      const name = text(site.name)
      const timezone = text(site.timezone)
      if (!siteId || !name || !IANAZone.isValidZone(timezone)) return invalidResponse()
      return { siteId, name, timezone, city: text(site.city), country: text(site.country), zones: siteZones(site.zones) }
    })
  },

  async dashboardPanel<Panel extends DashboardPanel>(
    session: Session, site: Site, query: DashboardQuery, panel: Panel, signal?: AbortSignal,
  ): Promise<DashboardPanelData[Panel]> {
    signal?.throwIfAborted()
    if (session.mode === 'demo') return demoDashboardPanel(site, query, panel)

    const { range, today, yesterday } = query
    const load = (path: string, period: TimeRange) => analytics(path, session, site, period, signal)
    const loadOccupancy = (period: TimeRange) => load('occupancy', period).then(data => occupancyPoints(data.buckets))
    const loadFootfall = (period: TimeRange) => load('footfall', period).then(data => metric(data.footfall))
    const loadDwell = (period: TimeRange) => load('dwell', period).then(dwellMinutes)
    const panels: { [Key in DashboardPanel]: () => Promise<DashboardPanelData[Key]> } = {
      occupancy: async () => ({ points: await loadOccupancy(range), liveOccupancy: null }),
      demographics: () => load('demographics', range).then(data => demographicPoints(data.buckets)),
      footfall: () => loadFootfall(today),
      dwell: () => loadDwell(today),
      priorOccupancy: async () => {
        const points = await loadOccupancy(yesterday)
        const priorHour = points.at(-1)
        const baseline = priorHour && priorHour.timestamp <= yesterday.toUtc && yesterday.toUtc - priorHour.timestamp < 3_600_000
          ? priorHour.occupancy
          : null
        return { points, baseline }
      },
      priorFootfall: () => loadFootfall(yesterday),
      priorDwell: () => loadDwell(yesterday),
    }
    const data = await panels[panel]()
    signal?.throwIfAborted()
    return data
  },

  async entries(session: Session, site: Site, range: TimeRange, page: number, pageSize: number, signal?: AbortSignal): Promise<EntriesData> {
    if (session.mode === 'demo') return demoEntries(site, range, page, pageSize)
    const body = { siteId: site.siteId, ...range, pageNumber: page, pageSize }
    const { records, totalRecords } = record(await request('analytics/entry-exit', { session, body, signal }))
    return {
      total: metric(totalRecords),
      rows: list(records).map((item) => {
        const row = record(item)
        const entryTime = metric(row.entryUtc)
        const gender = text(row.gender)
        return {
          id: `${text(row.personId)}-${text(row.zoneId)}-${entryTime}`,
          name: text(row.personName) || 'Unknown visitor',
          gender: gender ? gender[0].toUpperCase() + gender.slice(1).toLowerCase() : 'Unknown',
          entryTime,
          exitTime: row.exitUtc == null ? null : metric(row.exitUtc),
          dwellMinutes: row.dwellMinutes == null ? null : metric(row.dwellMinutes),
          zoneName: text(row.zoneName).trim() || undefined,
          severity: text(row.severity).trim() || undefined,
        }
      }),
    }
  },

  subscribe(session: Session, site: Site, onUpdate: (update: LiveUpdate) => void, onStatus?: (status: LiveStatus) => void): () => void {
    if (session.mode === 'demo') return subscribeDemo(site, onUpdate, onStatus)
    const socket = io(new URL(apiUrl, window.location.href).origin, {
      auth: { token: session.token },
      query: { siteId: site.siteId },
      autoConnect: false,
    })

    socket.on('connect', () => onStatus?.('connected'))
    socket.on('connect_error', () => onStatus?.('disconnected'))
    socket.on('disconnect', () => onStatus?.('disconnected'))
    socket.io.on('reconnect_attempt', () => onStatus?.('connecting'))
    socket.on('live_occupancy', (event: unknown) => {
      if (!isRecord(event) || event.siteId !== site.siteId || !isMetric(event.ts) || !isMetric(event.siteOccupancy)) return
      const zoneId = text(event.zoneId).trim()
      const zone = zoneId && isMetric(event.zoneOccupancy) ? { id: zoneId, occupancy: event.zoneOccupancy } : undefined
      onUpdate({ type: 'occupancy', occupancy: event.siteOccupancy, timestamp: event.ts, zone })
    })
    socket.on('alert', (event: unknown) => {
      if (!isRecord(event) || event.siteId !== site.siteId || !isMetric(event.ts)) return
      const action = text(event.direction).replace(/^zone-/, '')
      if (action !== 'entry' && action !== 'exit') return
      onUpdate({
        type: 'alert',
        id: text(event.eventId) || undefined,
        action,
        zone: text(event.zoneName) || text(event.zoneId),
        site: text(event.siteName) || site.name,
        severity: text(event.severity),
        timestamp: event.ts,
      })
    })
    onStatus?.('connecting')
    socket.connect()
    return () => {
      socket.removeAllListeners()
      socket.io.removeAllListeners()
      socket.disconnect()
    }
  },
}
