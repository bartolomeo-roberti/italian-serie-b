// Unit tests for the OpenRouter client: the public list price with no Authorization header, the cost from usage,
// ask returning the response usage, and an error path that never prints the key or the request headers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ask, askSonar, costOf, listPrice } from '../../scripts/lib/openrouter.ts'

test('listPrice reads the public model list with no Authorization header and converts to dollars per million', async () => {
  const calls: { url: string; init: any }[] = []
  const fetchImpl = async (url: any, init: any) => {
    calls.push({ url: String(url), init })
    return new Response(
      JSON.stringify({
        data: [{ id: 'deepseek/deepseek-chat', pricing: { prompt: '0.000001', completion: '0.000002' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }
  const price = await listPrice('deepseek/deepseek-chat', fetchImpl as typeof fetch)
  assert.deepEqual(price, { inPerM: 1, outPerM: 2 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/models')
  const headers = new Headers(calls[0].init?.headers)
  assert.equal(headers.get('authorization'), null)
})

test('listPrice returns null when the model is absent or the list is unavailable', async () => {
  const missing = async () =>
    new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  assert.equal(await listPrice('missing/model', missing as typeof fetch), null)
  const down = async () => new Response('nope', { status: 503 })
  assert.equal(await listPrice('deepseek/deepseek-chat', down as typeof fetch), null)
})

test('costOf prices prompt and completion tokens in dollars per million', () => {
  assert.equal(costOf({ prompt_tokens: 1000, completion_tokens: 500 }, { inPerM: 2, outPerM: 4 }), 0.004)
  assert.equal(costOf({ prompt_tokens: 0, completion_tokens: 0 }, { inPerM: 2, outPerM: 4 }), 0)
})

test('ask over an injected fetch returns text and usage, with zeros when usage is absent', async () => {
  const previous = process.env.OPENROUTER_API_KEY
  try {
    process.env.OPENROUTER_API_KEY = 'dummy-key-for-redaction-test'
    let seen: any
    const withUsage = async (_url: any, init: any) => {
      seen = init
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 5 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    const result = await ask('hi', {}, withUsage as typeof fetch)
    assert.deepEqual(result, { text: '{"ok":true}', usage: { prompt_tokens: 12, completion_tokens: 5 } })
    assert.equal(seen.method, 'POST')
    assert.equal(seen.headers.Authorization, 'Bearer dummy-key-for-redaction-test')

    const noUsage = async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    const bare = await ask('hi', {}, noUsage as typeof fetch)
    assert.deepEqual(bare, { text: 'ok', usage: { prompt_tokens: 0, completion_tokens: 0 } })
  } finally {
    if (previous === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previous
  }
})

test('an ask error path never prints the key or the request headers', async () => {
  const previous = process.env.OPENROUTER_API_KEY
  const originalError = console.error
  const logs: string[] = []
  try {
    process.env.OPENROUTER_API_KEY = 'dummy-key-for-redaction-test'
    console.error = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    }
    const failing = async () => new Response('unauthorized', { status: 401 })
    assert.equal(await ask('hi', {}, failing as typeof fetch), null)
    const throwing = async () => {
      throw new Error(`Authorization: Bearer ${process.env.OPENROUTER_API_KEY}`)
    }
    assert.equal(await ask('hi', {}, throwing as typeof fetch), null)
    const output = logs.join('\n')
    assert.ok(!output.includes('dummy-key-for-redaction-test'), output)
    assert.ok(!output.includes('Authorization'), output)
    assert.ok(!output.includes('Bearer'), output)
  } finally {
    console.error = originalError
    if (previous === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previous
  }
})

test('ask asks for a budget that covers the model reasoning and reports an answer cut at max_tokens', async () => {
  const previous = process.env.OPENROUTER_API_KEY
  const originalError = console.error
  const lines: string[] = []
  try {
    process.env.OPENROUTER_API_KEY = 'dummy-key-for-budget-test'
    console.error = (...parts: unknown[]) => {
      lines.push(parts.join(' '))
    }
    let sent: any
    const cut = async (_url: any, init: any) => {
      sent = JSON.parse(init.body)
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '' }, finish_reason: 'length' }],
          usage: { prompt_tokens: 3, completion_tokens: 4000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    await ask('hi', {}, cut as typeof fetch)
    assert.ok(sent.max_tokens >= 24000, `max_tokens ${sent.max_tokens} is below what a batch of five needs`)
    assert.ok(lines.some((line) => line.includes('cut at max_tokens')), lines.join('|'))
    assert.ok(!lines.join('|').includes('dummy-key-for-budget-test'))
  } finally {
    console.error = originalError
    if (previous === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previous
  }
})

test('askSonar returns text, deduplicated sources from annotations and citations, and usage', async () => {
  const previousKey = process.env.OPENROUTER_API_KEY
  const previousModel = process.env.SONAR_MODEL
  try {
    process.env.OPENROUTER_API_KEY = 'dummy-key-for-sonar-test'
    delete process.env.SONAR_MODEL
    let sent: any
    const respond = async (_url: any, init: any) => {
      sent = JSON.parse(init.body)
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'The team played 4-4-2.',
                annotations: [
                  { url_citation: { url: 'https://source.test/a' } },
                  { url_citation: { url: 'https://source.test/b' } },
                  { url_citation: { url: 'https://source.test/a' } },
                ],
              },
            },
          ],
          citations: ['https://source.test/b', { url: 'https://source.test/c' }, 'https://source.test/a'],
          usage: { prompt_tokens: 20, completion_tokens: 8 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    const result = await askSonar('hi', {}, respond as typeof fetch)
    assert.deepEqual(result, {
      text: 'The team played 4-4-2.',
      sources: ['https://source.test/a', 'https://source.test/b', 'https://source.test/c'],
      usage: { prompt_tokens: 20, completion_tokens: 8 },
    })
    assert.equal(sent.model, 'perplexity/sonar-pro')
    assert.equal(sent.temperature, 0.1)
    assert.equal(sent.max_tokens, 1500)

    process.env.SONAR_MODEL = 'perplexity/sonar'
    await askSonar('hi', {}, respond as typeof fetch)
    assert.equal(sent.model, 'perplexity/sonar')

    await askSonar('hi', { model: 'perplexity/sonar-reasoning', maxTokens: 900 }, respond as typeof fetch)
    assert.equal(sent.model, 'perplexity/sonar-reasoning')
    assert.equal(sent.max_tokens, 900)
  } finally {
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previousKey
    if (previousModel === undefined) delete process.env.SONAR_MODEL
    else process.env.SONAR_MODEL = previousModel
  }
})

test('askSonar returns null on a non-ok status or empty text and never prints the key', async () => {
  const previousKey = process.env.OPENROUTER_API_KEY
  const originalError = console.error
  const logs: string[] = []
  try {
    process.env.OPENROUTER_API_KEY = 'dummy-key-for-sonar-redaction'
    console.error = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    }
    const failing = async () => new Response('unauthorized', { status: 401 })
    assert.equal(await askSonar('hi', {}, failing as typeof fetch), null)

    const empty = async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '   ' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    assert.equal(await askSonar('hi', {}, empty as typeof fetch), null)

    const throwing = async () => {
      throw new Error(`Authorization: Bearer ${process.env.OPENROUTER_API_KEY}`)
    }
    assert.equal(await askSonar('hi', {}, throwing as typeof fetch), null)
    const output = logs.join('\n')
    assert.ok(!output.includes('dummy-key-for-sonar-redaction'), output)
    assert.ok(!output.includes('Authorization'), output)
    assert.ok(!output.includes('Bearer'), output)
  } finally {
    console.error = originalError
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previousKey
  }
})
