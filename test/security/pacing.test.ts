// Security test for THREAT-PACE: proves the shared Wikimedia client pauses at least 2 s between requests, honours
// Retry-After on 429 and 503, backs off 30000 * attempt without a numeric Retry-After, gives up after six attempts,
// and sends the generic User-Agent with no personal data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { USER_AGENT, MIN_PAUSE_MS, createClient } from '../../scripts/lib/wikimedia.ts'

type Responder = (url: string, init: any, call: number) => Response | Promise<Response>

function fakeNet(responder: Responder) {
  let time = 100_000
  const waits: number[] = []
  const calls: { url: string; at: number; init: any }[] = []
  const net = {
    now: () => time,
    sleep: async (ms: number) => {
      waits.push(ms)
      time += ms
    },
    fetch: async (url: any, init: any) => {
      const at = time
      calls.push({ url: String(url), at, init })
      return responder(String(url), init, calls.length)
    },
  }
  return { net, waits, calls }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

const header = (init: any, name: string): string | null => new Headers(init?.headers).get(name)

test('the User-Agent constant is the generic one from the conventions', () => {
  assert.equal(USER_AGENT, 'serie-b-almanac-research/1.0 (football almanac research)')
  assert.equal(MIN_PAUSE_MS, 2000)
})

test('two consecutive get calls are paced at least 2000 ms apart and send the User-Agent', async () => {
  const { net, calls } = fakeNet(() => json({ ok: true }))
  const client = createClient(net)

  assert.deepEqual(await client.getJson('https://example.test/one'), { ok: true })
  assert.deepEqual(await client.getJson('https://example.test/two'), { ok: true })

  assert.equal(calls.length, 2)
  assert.ok(calls[1].at - calls[0].at >= MIN_PAUSE_MS, `second call started only ${calls[1].at - calls[0].at} ms after the first`)
  for (const c of calls) assert.equal(header(c.init, 'user-agent'), USER_AGENT)
})

test('a 429 with Retry-After: 7 waits at least 7000 ms, then retries and returns the next 200 response', async () => {
  const { net, waits, calls } = fakeNet((_url, _init, call) =>
    call === 1 ? json({ error: 'slow down' }, 429, { 'Retry-After': '7' }) : json({ ok: true }),
  )
  const client = createClient(net)

  assert.deepEqual(await client.getJson('https://example.test/retry'), { ok: true })
  assert.equal(calls.length, 2)
  assert.ok(waits.reduce((a, b) => a + b, 0) >= 7000)
  assert.ok(calls[1].at - calls[0].at >= 7000, `retry started only ${calls[1].at - calls[0].at} ms later`)
})

test('a 503 is treated the same as a 429, and a numeric Retry-After is never less than MIN_PAUSE_MS', async () => {
  const { net, waits, calls } = fakeNet((_url, _init, call) =>
    call === 1 ? json({ error: 'unavailable' }, 503, { 'Retry-After': '1' }) : json({ ok: true }),
  )
  const client = createClient(net)

  assert.deepEqual(await client.getJson('https://example.test/unavailable'), { ok: true })
  assert.equal(calls.length, 2)
  assert.ok(waits.reduce((a, b) => a + b, 0) >= MIN_PAUSE_MS)
  assert.ok(calls[1].at - calls[0].at >= MIN_PAUSE_MS)
})

test('a non-numeric Retry-After waits 30000 * attempt ms', async () => {
  const { net, waits, calls } = fakeNet((_url, _init, call) =>
    call === 1 ? json({ error: 'slow down' }, 429, { 'Retry-After': 'soon' }) : json({ ok: true }),
  )
  const client = createClient(net)

  assert.deepEqual(await client.getJson('https://example.test/backoff'), { ok: true })
  assert.equal(calls.length, 2)
  assert.ok(waits.reduce((a, b) => a + b, 0) >= 30000)
  assert.ok(calls[1].at - calls[0].at >= 30000)
})

test('an absent Retry-After backs off 30000 * attempt and the call throws after six attempts naming the URL and last status', async () => {
  const url = 'https://example.test/always-down'
  const { net, waits, calls } = fakeNet(() => json({ error: 'unavailable' }, 503))
  const client = createClient(net)

  await assert.rejects(client.getJson(url), (err: unknown) => {
    assert.ok(err instanceof Error)
    assert.ok(err.message.includes(url), `message does not name the URL: ${err.message}`)
    assert.ok(err.message.includes('503'), `message does not name the last status: ${err.message}`)
    return true
  })

  assert.equal(calls.length, 6)
  assert.equal(waits.length, 5)
  waits.forEach((w, i) => assert.ok(w >= 30000 * (i + 1), `wait ${i + 1} was ${w} ms`))
})

test('a post sends form-encoded parameters with the same pacing and User-Agent', async () => {
  const { net, calls } = fakeNet(() => json({ ok: true }))
  const client = createClient(net)
  const params = { action: 'wbgetentities', ids: 'Q1', format: 'json' }

  assert.deepEqual(await client.postJson('https://example.test/post', params), { ok: true })
  assert.deepEqual(await client.getJson('https://example.test/after'), { ok: true })

  assert.equal(calls.length, 2)
  assert.equal(calls[0].init?.method, 'POST')
  assert.equal(header(calls[0].init, 'user-agent'), USER_AGENT)
  assert.match(header(calls[0].init, 'content-type') ?? '', /application\/x-www-form-urlencoded/)
  const body = calls[0].init?.body
  const parsed = new URLSearchParams(body instanceof URLSearchParams ? body : String(body))
  for (const [k, v] of Object.entries(params)) assert.equal(parsed.get(k), v)
  assert.equal(header(calls[1].init, 'user-agent'), USER_AGENT)
  assert.ok(calls[1].at - calls[0].at >= MIN_PAUSE_MS, 'post and the next get are not paced')
})
