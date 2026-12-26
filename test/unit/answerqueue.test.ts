// Unit tests for the answer queue: resume, retries, failures, appended rows, limit, concurrency and usage totals.
import test from 'node:test'
import assert from 'node:assert/strict'
import { answerQueue } from '../../scripts/lib/answerqueue.ts'
import type { AnswerDeps, AnswerRow } from '../../scripts/lib/answerqueue.ts'
import type { QueueLine } from '../../scripts/lib/coachqueue.ts'

const lineOf = (key: string): QueueLine => ({
  key,
  search: `search ${key}`,
  judge: `judge ${key}`,
})

const okSonar = (text = 'evidence') => ({
  text,
  sources: ['https://source.test/a'],
  usage: { prompt_tokens: 1, completion_tokens: 2 },
})

const okJudge = (formations = ['4-4-2']) => ({
  text: JSON.stringify({ formations }),
  usage: { prompt_tokens: 3, completion_tokens: 4 },
})

test('answerQueue skips done keys and appends the parsed answer row', async () => {
  const rows: AnswerRow[] = []
  const deps: AnswerDeps = {
    sonar: async () => okSonar(),
    judge: async () => okJudge(),
    append: (row) => rows.push(row),
    log: () => {},
    sleep: async () => {},
  }
  const result = await answerQueue([lineOf('a'), lineOf('b')], new Set(['a']), deps, { concurrency: 2 })
  assert.equal(result.skipped, 1)
  assert.equal(result.failed, 0)
  assert.equal(result.sonarCalls, 1)
  assert.ok(result.done.has('a') && result.done.has('b'))
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], {
    key: 'b',
    answer: { formations: ['4-4-2'] },
    sources: ['https://source.test/a'],
    sonarText: 'evidence',
  })
})

test('answerQueue retries each call once after 1500 ms and sums usage over retries', async () => {
  let sonarCalls = 0
  let judgeCalls = 0
  const sleeps: number[] = []
  const rows: AnswerRow[] = []
  const deps: AnswerDeps = {
    sonar: async () => {
      sonarCalls++
      return sonarCalls === 1 ? null : { ...okSonar(), usage: { prompt_tokens: 5, completion_tokens: 6 } }
    },
    judge: async (prompt) => {
      judgeCalls++
      assert.ok(prompt.includes('Evidence:\nevidence'))
      return judgeCalls === 1 ? null : { ...okJudge(), usage: { prompt_tokens: 7, completion_tokens: 8 } }
    },
    append: (row) => rows.push(row),
    log: () => {},
    sleep: async (ms) => {
      sleeps.push(ms)
    },
  }
  const result = await answerQueue([lineOf('a')], new Set(), deps, { concurrency: 1 })
  assert.deepEqual(sleeps, [1500, 1500])
  assert.equal(result.sonarCalls, 2)
  assert.equal(result.sonarUsage.prompt_tokens, 5)
  assert.equal(result.sonarUsage.completion_tokens, 6)
  assert.equal(result.judgeUsage.prompt_tokens, 7)
  assert.equal(result.judgeUsage.completion_tokens, 8)
  assert.equal(result.failed, 0)
  assert.equal(rows.length, 1)
})

test('answerQueue counts a non-JSON judge text and exhausted retries as failures without logging prompts', async () => {
  const logs: string[] = []
  const rows: AnswerRow[] = []
  const deps: AnswerDeps = {
    sonar: async (prompt) => (prompt.includes('search no-sonar') ? null : okSonar()),
    judge: async (prompt) =>
      prompt.includes('judge bad-json')
        ? { text: 'not json at all', usage: { prompt_tokens: 1, completion_tokens: 1 } }
        : null,
    append: (row) => rows.push(row),
    log: (line) => logs.push(line),
    sleep: async () => {},
  }
  const result = await answerQueue(
    [lineOf('bad-json'), lineOf('no-judge'), lineOf('no-sonar')],
    new Set(),
    deps,
    { concurrency: 1 },
  )
  assert.equal(result.failed, 3)
  assert.equal(result.done.size, 0)
  assert.equal(rows.length, 0)
  assert.equal(logs.length, 3)
  assert.ok(logs.every((line) => line.startsWith('FAILED ')))
  assert.ok(logs.every((line) => !line.includes('search bad-json') && !line.includes('judge bad-json')))
  assert.ok(logs.every((line) => !line.includes('Evidence:')))
  assert.ok(logs.some((line) => line.includes('bad-json')))
})

test('answerQueue honours the limit and keeps concurrency at or below the option', async () => {
  const lines = ['a', 'b', 'c', 'd', 'e', 'f'].map(lineOf)
  let active = 0
  let maxActive = 0
  const rows: AnswerRow[] = []
  const deps: AnswerDeps = {
    sonar: async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      return okSonar()
    },
    judge: async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      return okJudge()
    },
    append: (row) => rows.push(row),
    log: () => {},
    sleep: async () => {},
  }
  const result = await answerQueue(lines, new Set(), deps, { concurrency: 2, limit: 3 })
  assert.equal(rows.length, 3)
  assert.equal(result.done.size, 3)
  assert.equal(result.skipped, 0)
  assert.ok(maxActive <= 2, `max active was ${maxActive}`)
  assert.ok(!result.done.has('d') && !result.done.has('e') && !result.done.has('f'))

  const none = await answerQueue(lines, new Set(), deps, { concurrency: 2, limit: 0 })
  assert.equal(none.done.size, 0)
  assert.equal(rows.length, 3)
})

test('answerQueue totals usage and sonar calls over several lines including retries', async () => {
  let sonarCalls = 0
  const deps: AnswerDeps = {
    sonar: async () => {
      sonarCalls++
      if (sonarCalls === 1) return null
      return {
        text: 'e',
        sources: [],
        usage: sonarCalls === 2 ? { prompt_tokens: 1, completion_tokens: 2 } : { prompt_tokens: 5, completion_tokens: 6 },
      }
    },
    judge: async () => ({
      text: '{"formations":["4-4-2"]}',
      usage: sonarCalls === 2 ? { prompt_tokens: 3, completion_tokens: 4 } : { prompt_tokens: 7, completion_tokens: 8 },
    }),
    append: () => {},
    log: () => {},
    sleep: async () => {},
  }
  const result = await answerQueue([lineOf('a'), lineOf('b')], new Set(), deps, { concurrency: 1 })
  assert.equal(result.sonarCalls, 3)
  assert.equal(result.done.size, 2)
  assert.deepEqual(result.sonarUsage, { prompt_tokens: 6, completion_tokens: 8 })
  assert.deepEqual(result.judgeUsage, { prompt_tokens: 10, completion_tokens: 12 })
})
