export const apiUrl = (import.meta.env.VITE_API_URL || 'https://hiring-dev.internal.kloudspot.com').replace(/\/$/, '')

export interface Session {
  token: string
  email: string
  mode?: 'demo'
}

export const demoSession: Session = { mode: 'demo', token: '', email: 'demo@example.com' }

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function invalidResponse(): never {
  throw new ApiError('The service returned an unexpected response. Try again.', 502)
}

export function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalidResponse()
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : invalidResponse()
}

export async function request(path: string, options: {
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

export async function login(email: string, password: string, signal?: AbortSignal): Promise<Session> {
  const normalizedEmail = email.trim()
  const { token } = record(await request('auth/login', { body: { email: normalizedEmail, password }, signal }))
  if (typeof token !== 'string' || !token) return invalidResponse()
  return { token, email: normalizedEmail }
}
