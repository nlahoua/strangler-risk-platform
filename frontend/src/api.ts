import { useCallback, useEffect, useState } from 'react'

/**
 * Access to the mock REST API (proxy /api → Spring Boot backend).
 * - get<T>(path)       promise-based fetch, throws ApiError.
 * - useApi<T>(path)    React hook with { data, error, loading, ms, url, updatedAt, reload }.
 * - qs(params)         query string from an object.
 */

/** Error of an API call. status 0 = no response (network, timeout). */
export class ApiError extends Error {
  /** HTTP status; 0 = no response. */
  readonly status: number
  /** German error message of the backend from {"error": "..."} (validation 400, unknown entity 404). */
  readonly serverMessage?: string

  constructor(status: number, message: string, serverMessage?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.serverMessage = serverMessage
  }

  /** true if the backend (or the endpoint) is unreachable - as opposed to a business rejection. */
  get unreachable(): boolean {
    return this.serverMessage === undefined
  }
}

const TIMEOUT_MS = 15000

/** Fetches path and returns the JSON. Throws ApiError (with serverMessage for business 400/404 responses). */
export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { signal, headers: { Accept: 'application/json' } })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ApiError(0, 'Keine Antwort vom Backend')
  }
  if (!res.ok) {
    let serverMessage: string | undefined
    try {
      const body: unknown = await res.json()
      // Business errors arrive as {"error": "<German message>"}; Spring's default errors (with "path") do not.
      if (body && typeof body === 'object' && 'error' in body && !('path' in body)) {
        const msg = (body as { error: unknown }).error
        if (typeof msg === 'string' && msg.trim()) serverMessage = msg
      }
    } catch {
      /* no JSON (e.g. 502 from Nginx) */
    }
    throw new ApiError(res.status, `HTTP ${res.status}`, serverMessage)
  }
  try {
    return (await res.json()) as T
  } catch {
    throw new ApiError(res.status, 'Antwort ist kein gültiges JSON')
  }
}

/** Builds a query string: qs({ score: 92, name: 'Muster GmbH' }) → "score=92&name=Muster%20GmbH". */
export function qs(params: Record<string, string | number | boolean>): string {
  return Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')
}

/** State of a useApi call. */
export interface ApiResult<T> {
  /** Last successful response (kept while reloading and on an error). */
  data: T | undefined
  /** Error of the last call, or null. */
  error: ApiError | null
  /** true while a request is running. */
  loading: boolean
  /** Measured response time of the last completed call in milliseconds (browser view). */
  ms: number | null
  /** Path of the last completed call (including the query string). */
  url: string | null
  /** Time (Date.now()) of the last completed call, success or error. */
  updatedAt: number | null
  /** Fetches the same path again. */
  reload: () => void
}

/** Options for useApi. */
export interface ApiOptions {
  /** Fetch again refreshMs after each response - only while the tab is visible. */
  refreshMs?: number
}

type State<T> = Omit<ApiResult<T>, 'reload'>
const IDLE = { data: undefined, error: null, loading: false, ms: null, url: null, updatedAt: null }

/**
 * Loads path (null = idle) and measures the response time. Stale responses are discarded (AbortController),
 * requests are aborted after 15 s. When the path changes, the old data stays visible until new data arrives.
 */
export function useApi<T>(path: string | null, options: ApiOptions = {}): ApiResult<T> {
  const { refreshMs } = options
  const [state, setState] = useState<State<T>>(IDLE)
  const [nonce, setNonce] = useState(0)
  const reload = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    if (path === null) {
      setState(IDLE)
      return
    }
    const ctrl = new AbortController()
    let timedOut = false
    const timer = window.setTimeout(() => { timedOut = true; ctrl.abort() }, TIMEOUT_MS)
    const t0 = performance.now()
    setState((s) => ({ ...s, loading: true }))
    get<T>(path, ctrl.signal).then(
      (data) => setState({ data, error: null, loading: false, ms: performance.now() - t0, url: path, updatedAt: Date.now() }),
      (e: unknown) => {
        if (ctrl.signal.aborted && !timedOut) return // discarded: new path or component unmounted
        const error = e instanceof ApiError ? e : new ApiError(0, timedOut ? 'Zeitüberschreitung' : 'Keine Antwort vom Backend')
        setState((s) => ({ ...s, error, loading: false, ms: performance.now() - t0, url: path, updatedAt: Date.now() }))
      },
    ).finally(() => window.clearTimeout(timer))
    return () => { window.clearTimeout(timer); ctrl.abort() }
  }, [path, nonce])

  // Polling: reload refreshMs after every response while the tab is visible.
  const { loading, updatedAt } = state
  useEffect(() => {
    if (!refreshMs || path === null || loading || updatedAt === null) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') reload()
      else document.addEventListener('visibilitychange', onVisible)
    }, refreshMs)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshMs, path, loading, updatedAt, reload])

  return { ...state, reload }
}
