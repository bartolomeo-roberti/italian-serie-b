// Unit tests for the --all mode of scripts/rate-player.ts with an injected fake model and a temporary output folder:
// resume, one retry for failed calls and rejected answers, bounded concurrency, the cost line, and rate-failed.json.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ratePlayers } from '../../scripts/rate-player.ts'
import { readJsonl } from '../../scripts/lib/almanac.ts'
import { CATEGORY_GROUPS } from '../../scripts/lib/dna.ts'
import { POSITIONS_BY_ROLE } from '../../scripts/lib/rating.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

const noPrice = (async () => new Response('{}', { status: 404 })) as typeof fetch
const noSleep = async () => {}
const noClub = () => undefined

function personOf(id: string, overrides: Doc = {}): Doc {
  return {
    id,
    name: { known: `Player ${id}` },
    born: 1970,
    nationality: 'ITA',
    role: 'forward',
    mainClub: 'club-a',
    bSeasons: 1,
    career: [{ season: '1995/96', club: 'club-a', apps: 10, goals: 2 }],
    ...overrides,
  }
}

function goodAnswer(person: Doc, overrides: Doc = {}): Doc {
  const answer: Doc = {
    id: person.id,
    knownAs: person.name.known,
    primeYear: 1995,
    mainPosition: POSITIONS_BY_ROLE[person.role][0],
    foot: 'right',
    statureScore: 4,
  }
  for (const [category, attrs] of Object.entries(CATEGORY_GROUPS)) {
    attrs.forEach((attr, index) => {
      if (category === 'goalkeeping' && person.role !== 'goalkeeper') answer[attr] = 0.5
      else answer[attr] = index === 0 ? 5 : 4
    })
  }
  return { ...answer, ...overrides }
}

function tempOut(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'serie-b-rateall-'))
}

test('--all skips ids already in ratings.jsonl and rates the rest', async () => {
  const outDir = tempOut()
  try {
    const already = personOf('already-rated')
    const fresh = personOf('fresh-player')
    fs.writeFileSync(
      path.join(outDir, 'ratings.jsonl'),
      `${JSON.stringify({ id: already.id, model: 'old-model', stature: 137, attributes: {} })}\n`,
    )
    const prompts: string[] = []
    const summary = await ratePlayers({
      all: true,
      persons: [already, fresh],
      outDir,
      model: 'fake-model',
      ask: async (prompt) => {
        prompts.push(prompt)
        return { answer: [goodAnswer(fresh)], usage: { prompt_tokens: 10, completion_tokens: 5 } }
      },
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName: noClub,
      batchSize: 5,
    })
    assert.equal(prompts.length, 1)
    assert.ok(!prompts[0].includes(already.id), 'the already rated id must not be sent to the model')
    assert.ok(prompts[0].includes(fresh.id))
    const ratings = readJsonl(path.join(outDir, 'ratings.jsonl'))
    assert.equal(ratings.length, 2)
    assert.equal(ratings.find((row) => row.id === already.id).model, 'old-model')
    assert.ok(ratings.some((row) => row.id === fresh.id))
    assert.equal(summary.rows.length, 2)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('--all retries a batch whose call returns nothing once, then records it in rate-failed.json', async () => {
  const outDir = tempOut()
  try {
    const people = [personOf('a'), personOf('b')]
    let calls = 0
    await ratePlayers({
      all: true,
      persons: people,
      outDir,
      model: 'fake-model',
      ask: async () => {
        calls++
        return null
      },
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName: noClub,
      batchSize: 5,
    })
    assert.equal(calls, 2, 'one first pass and one retry pass')
    assert.deepEqual(readJsonl(path.join(outDir, 'rate-rejects.jsonl')), [])
    assert.deepEqual(readJsonl(path.join(outDir, 'ratings.jsonl')), [])
    const failed = JSON.parse(fs.readFileSync(path.join(outDir, 'rate-failed.json'), 'utf8')) as Doc[]
    assert.equal(failed.length, 2)
    assert.deepEqual(failed.map((entry) => entry.id).sort(), ['a', 'b'])
    for (const entry of failed) assert.ok(typeof entry.why === 'string' && entry.why.length > 0)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('--all retries a rejected answer once and accepts the second good answer', async () => {
  const outDir = tempOut()
  try {
    const person = personOf('retry-ok')
    let calls = 0
    await ratePlayers({
      all: true,
      persons: [person],
      outDir,
      model: 'fake-model',
      ask: async () => {
        calls++
        const answer = calls === 1 ? goodAnswer(person, { statureScore: 9.3 }) : goodAnswer(person)
        return { answer: [answer], usage: { prompt_tokens: 10, completion_tokens: 5 } }
      },
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName: noClub,
      batchSize: 5,
    })
    assert.equal(calls, 2)
    const ratings = readJsonl(path.join(outDir, 'ratings.jsonl'))
    assert.equal(ratings.length, 1)
    assert.equal(ratings[0].id, person.id)
    const rejects = readJsonl(path.join(outDir, 'rate-rejects.jsonl'))
    assert.equal(rejects.length, 1)
    assert.equal(rejects[0].id, person.id)
    const failed = JSON.parse(fs.readFileSync(path.join(outDir, 'rate-failed.json'), 'utf8')) as Doc[]
    assert.deepEqual(failed, [])
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('--all keeps at most N batches in flight at once', async () => {
  const outDir = tempOut()
  try {
    const people = Array.from({ length: 8 }, (_, index) => personOf(`p${index}`))
    let inFlight = 0
    let maxInFlight = 0
    await ratePlayers({
      all: true,
      persons: people,
      outDir,
      model: 'fake-model',
      ask: async () => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise((resolve) => setTimeout(resolve, 10))
        inFlight--
        return {
          answer: people.map((person) => goodAnswer(person)),
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        }
      },
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName: noClub,
      batchSize: 1,
      concurrency: 3,
    })
    assert.ok(maxInFlight <= 3, `max in flight was ${maxInFlight}, expected at most 3`)
    assert.equal(maxInFlight, 3)
    assert.equal(readJsonl(path.join(outDir, 'ratings.jsonl')).length, 8)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('--all prints the cost line every progress interval', async () => {
  const outDir = tempOut()
  const originalLog = console.log
  const logs: string[] = []
  try {
    const people = Array.from({ length: 4 }, (_, index) => personOf(`cost${index}`))
    const pricedFetch = (async (url: any) => {
      if (!String(url).endsWith('/models')) return new Response('{}', { status: 404 })
      return new Response(
        JSON.stringify({
          data: [{ id: 'fake-model', pricing: { prompt: '0.001', completion: '0.002' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    }
    await ratePlayers({
      all: true,
      persons: people,
      outDir,
      model: 'fake-model',
      ask: async () => ({
        answer: people.map((person) => goodAnswer(person)),
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      fetchImpl: pricedFetch,
      sleepFn: noSleep,
      clubName: noClub,
      batchSize: 5,
      progressEvery: 2,
    })
    const progress = logs.filter((line) => line.startsWith('rated '))
    assert.equal(progress.length, 2)
    assert.ok(
      progress.some((line) =>
        line.includes('rated 2 of 4 · prompt 10 tokens · completion 5 tokens · $0.0200 at list price'),
      ),
      progress.join('\n'),
    )
    assert.ok(progress.some((line) => line.includes('rated 4 of 4')))
  } finally {
    console.log = originalLog
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})
