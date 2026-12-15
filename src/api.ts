import { IANAZone } from 'luxon'
import { io } from 'socket.io-client'
import { demoDashboard, demoEntries, demoSites, subscribeDemo } from './demo'
import { getPreviousRange, getTimeRange, type TimeRange } from './time'

const apiUrl = (import.meta.env.VITE_API_URL || 'https://hiring-dev.internal.kloudspot.com').replace(/\/$/, '')

export interface Session {
  token: string
  email: string
  mode?: 'demo'
}

export const demoSession: Session = { mode: 'demo', token: '', email: 'demo@example.com' }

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

export interface DashboardData {
  liveOccupancy: number | null
  footfall: number | null
  averageDwellMinutes: number | null
  occupancy: OccupancyPoint[]
  previousOccupancy: OccupancyPoint[]
  demographics: DemographicPoint[]
  unavailable?: ('occupancy' | 'demographics' | 'footfall' | 'dwell')[]
  comparison: {
    occupancy: number | null
    occupancyBaseline: number | null
    footfall: number | null
    dwell: number | null
  }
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

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalidResponse(): never {
  throw new ApiError('The service returned an unexpected response. Try again.', 502)
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalidResponse()
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : invalidResponse()
}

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

async function request(path: string, options: {
  session?: Session
  body?: object
  signal?: AbortSignal
}): Promise<unknown> {
  const { session, body, signal } = options
  const timeout = AbortSignal.timeout(15_000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  let response: Response
  try {
    response = await fetch(`${apiUrl}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: requestSignal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) throw new ApiError('The service took too long to respond. Try again.', 0)
    throw new ApiError('The service could not be reached. Check your connection and try again.', 0)
  }

  if (!response.ok) {
    const message = response.status === 401
      ? (session ? 'Your session has expired. Sign in again.' : 'The email or password is incorrect.')
      : response.status === 403
        ? 'You do not have access to this information.'
        : response.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The service could not complete the request. Try again.'
    throw new ApiError(message, response.status)
  }

  try {
    return await response.json()
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) throw new ApiError('The service took too long to respond. Try again.', 0)
    return invalidResponse()
  }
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
  async login(email: string, password: string, signal?: AbortSignal): Promise<Session> {
    const normalizedEmail = email.trim()
    const { token } = record(await request('auth/login', { body: { email: normalizedEmail, password }, signal }))
    if (typeof token !== 'string' || !token) return invalidResponse()
    return { token, email: normalizedEmail }
  },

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

  async dashboard(session: Session, site: Site, range: TimeRange, signal?: AbortSignal): Promise<DashboardData> {
    if (session.mode === 'demo') return demoDashboard(site, range)
    const today = getTimeRange('today', site.timezone)
    const yesterday = getPreviousRange(today, site.timezone)
    const results = await Promise.allSettled([
      analytics('occupancy', session, site, range, signal).then((data) => occupancyPoints(data.buckets)),
      analytics('demographics', session, site, range, signal).then((data) => demographicPoints(data.buckets)),
      analytics('footfall', session, site, today, signal).then((data) => metric(data.footfall)),
      analytics('dwell', session, site, today, signal).then(dwellMinutes),
      analytics('occupancy', session, site, yesterday, signal).then((data) => occupancyPoints(data.buckets)),
      analytics('footfall', session, site, yesterday, signal).then((data) => metric(data.footfall)),
      analytics('dwell', session, site, yesterday, signal).then(dwellMinutes),
    ])
    signal?.throwIfAborted()
    for (const result of results) {
      if (result.status === 'rejected' && result.reason instanceof ApiError && result.reason.status === 401) {
        throw result.reason
      }
    }

    const [occupancy, demographics, footfall, dwell, priorOccupancy, priorFootfall, priorDwell] = results
    const unavailable: NonNullable<DashboardData['unavailable']> = []
    if (occupancy.status === 'rejected') unavailable.push('occupancy')
    if (demographics.status === 'rejected') unavailable.push('demographics')
    if (footfall.status === 'rejected') unavailable.push('footfall')
    if (dwell.status === 'rejected') unavailable.push('dwell')
    if (unavailable.length === 4 && occupancy.status === 'rejected') throw occupancy.reason

    const todayFootfall = footfall.status === 'fulfilled' ? footfall.value : null
    const averageDwellMinutes = dwell.status === 'fulfilled' ? dwell.value : null
    const previousOccupancy = priorOccupancy.status === 'fulfilled' ? priorOccupancy.value : []
    const priorHour = previousOccupancy.at(-1)
    return {
      liveOccupancy: null,
      footfall: todayFootfall,
      averageDwellMinutes,
      occupancy: occupancy.status === 'fulfilled' ? occupancy.value : [],
      previousOccupancy,
      demographics: demographics.status === 'fulfilled' ? demographics.value : [],
      unavailable,
      comparison: {
        occupancy: null,
        occupancyBaseline: priorHour && priorHour.timestamp <= yesterday.toUtc && yesterday.toUtc - priorHour.timestamp < 3_600_000
          ? priorHour.occupancy
          : null,
        footfall: percentChange(todayFootfall, priorFootfall.status === 'fulfilled' ? priorFootfall.value : null),
        dwell: percentChange(averageDwellMinutes, priorDwell.status === 'fulfilled' ? priorDwell.value : null),
      },
    }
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
