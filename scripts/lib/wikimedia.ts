// The shared HTTP client for Wikimedia and Wikidata requests. It follows Wikimedia's etiquette for automated clients
// (THREAT-PACE): at least 2 s between requests, Retry-After honoured on 429 and 503, transient errors retried with
// backoff, and a generic User-Agent that carries no personal data. All scripts use the default `wikimedia` client so
// the pause holds across them.
import { sleep } from './almanac.ts'

export const USER_AGENT = 'serie-b-almanac-research/1.0 (football almanac research)'
export const MIN_PAUSE_MS = 2000
const TIMEOUT_MS = 30000
const MAX_ATTEMPTS = 6
const BACKOFF_MS = 30000
const NETWORK_RETRY_MS = 10000

export interface Net {
  fetch: typeof fetch
  sleep: (ms: number) => Promise<void>
  now: () => number
}

export interface Client {
  getJson(url: string): Promise<any>
  postJson(url: string, params: Record<string, string>): Promise<any>
}

export function createClient(net: Partial<Net> = {}): Client {
  const doFetch = net.fetch ?? globalThis.fetch
  const doSleep = net.sleep ?? sleep
  const now = net.now ?? Date.now
  let lastStart: number | null = null

  async function pace(): Promise<void> {
    if (lastStart !== null) {
      const wait = MIN_PAUSE_MS - (now() - lastStart)
      if (wait > 0) await doSleep(wait)
    }
    lastStart = now()
  }

  function retryDelay(res: Response, attempt: number): number {
    const raw = res.headers.get('retry-after')
    const seconds = raw === null || raw.trim() === '' ? NaN : Number(raw)
    if (Number.isFinite(seconds)) return Math.max(seconds * 1000, MIN_PAUSE_MS)
    return BACKOFF_MS * attempt
  }

  async function request(url: string, init: RequestInit): Promise<any> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await pace()
      let res: Response
      try {
        res = await doFetch(url, {
          ...init,
          headers: { 'User-Agent': USER_AGENT, ...(init.headers as Record<string, string> | undefined) },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch {
        if (attempt === MAX_ATTEMPTS) throw new Error(`request to ${url} failed after ${MAX_ATTEMPTS} attempts: network error`)
        await doSleep(NETWORK_RETRY_MS)
        continue
      }
      if (res.ok) return res.json()
      if (res.status === 429 || res.status === 503) {
        if (attempt === MAX_ATTEMPTS) throw new Error(`request to ${url} failed after ${MAX_ATTEMPTS} attempts: last status ${res.status}`)
        await doSleep(retryDelay(res, attempt))
        continue
      }
      throw new Error(`request to ${url} failed with status ${res.status}`)
    }
    throw new Error(`request to ${url} failed after ${MAX_ATTEMPTS} attempts`)
  }

  return {
    getJson: (url: string) => request(url, {}),
    postJson: (url: string, params: Record<string, string>) =>
      request(url, {
        method: 'POST',
        body: new URLSearchParams(params),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }),
  }
}

/** The one client every script shares, so the 2 s pause holds across scripts in a run. */
export const wikimedia: Client = createClient({ fetch: globalThis.fetch, sleep, now: Date.now })
