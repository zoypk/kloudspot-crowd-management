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

export interface Site {
  siteId: string
  name: string
  timezone: string
  city?: string
  country?: string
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
  demographics: DemographicPoint[]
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
}

export interface EntriesData {
  rows: VisitorRecord[]
  total: number
}

export type LiveStatus = 'connecting' | 'connected' | 'disconnected'

export type LiveUpdate =
  | { type: 'occupancy'; occupancy: number; timestamp: number }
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

async function request(path: string, options: {
  session?: Session
  body?: object
  signal?: AbortSignal
}): Promise<unknown> {
  const { session, body, signal } = options
  let response: Response
  try {
    response = await fetch(`${apiUrl}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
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
      return { siteId, name, timezone, city: text(site.city), country: text(site.country) }
    })
  },

  async dashboard(session: Session, site: Site, range: TimeRange, signal?: AbortSignal): Promise<DashboardData> {
    if (session.mode === 'demo') return demoDashboard(site, range)
    const today = getTimeRange('today', site.timezone)
    const yesterday = getPreviousRange(today, site.timezone)
    const [occupancy, demographics, footfall, dwell, priorOccupancy, priorFootfall, priorDwell] = await Promise.all([
      analytics('occupancy', session, site, range, signal),
      analytics('demographics', session, site, range, signal),
      analytics('footfall', session, site, today, signal),
      analytics('dwell', session, site, today, signal),
      analytics('occupancy', session, site, yesterday, signal),
      analytics('footfall', session, site, yesterday, signal),
      analytics('dwell', session, site, yesterday, signal),
    ])
    const averageDwellMinutes = dwellMinutes(dwell)
    return {
      liveOccupancy: null,
      footfall: metric(footfall.footfall),
      averageDwellMinutes,
      occupancy: occupancyPoints(occupancy.buckets),
      demographics: demographicPoints(demographics.buckets),
      comparison: {
        occupancy: null,
        occupancyBaseline: occupancyPoints(priorOccupancy.buckets).at(-1)?.occupancy ?? null,
        footfall: percentChange(metric(footfall.footfall), metric(priorFootfall.footfall)),
        dwell: percentChange(averageDwellMinutes, dwellMinutes(priorDwell)),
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
      onUpdate({ type: 'occupancy', occupancy: event.siteOccupancy, timestamp: event.ts })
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
