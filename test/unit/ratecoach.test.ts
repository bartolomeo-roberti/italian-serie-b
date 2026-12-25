// Unit tests for the coach rating pipeline: the evidence line's totals and runs, the 900-character cut, the answer
// checks on the 1–7 half-step grid, and rateCoaches with a stub model, resume and the rejects file.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ratingOf, readJsonl } from '../../scripts/lib/almanac.ts'
import { checkCoachAnswer, coachRatings, evidenceOfCoach } from '../../scripts/lib/rating-coach.ts'
import { rateCoaches } from '../../scripts/rate-coach.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

const noPrice = (async () => new Response('{}', { status: 404 })) as typeof fetch
const noSleep = async () => {}

const clubs: Record<string, { name: string }> = {
  piacenza: { name: 'Piacenza' },
  genoa: { name: 'Genoa' },
}
const clubName = (id: string) => clubs[id]

function coachOf(id: string, overrides: Doc = {}): Doc {
  return {
    id,
    q: `Q-${id}`,
    itwiki: `Coach ${id}`,
    name: { known: `Coach ${id}` },
    born: 1941,
    nationality: 'ITA',
    player: false,
    seasons: [{ club: 'piacenza', season: '1991-92', position: 5, shared: false }],
    spells: [{ team: 'piacenza', from: 1991, to: 1992 }],
    ...overrides,
  }
}

function tempOut(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'serie-b-ratecoach-'))
}

test('evidenceOfCoach prints totals and one run per consecutive spell', () => {
  const coach = coachOf('moro', {
    seasons: [
      { club: 'piacenza', season: '1991-92', position: 5, shared: false },
      { club: 'piacenza', season: '1992-93', position: 1, result: 'promoted', shared: false },
      { club: 'genoa', season: '1998-99', position: 12, shared: true },
    ],
    spells: [
      { team: 'piacenza', from: 1991, to: 1993 },
      { team: 'genoa', from: 1998, to: 1999 },
    ],
  })
  assert.equal(
    evidenceOfCoach(coach, clubName),
    'Serie B head coach: 3 seasons (1 shared) at 2 clubs, 1 promotion, best finish 1st · Piacenza 1991-93: 5th, 1st promoted · Genoa 1998-99: 12th*',
  )
})

test('evidenceOfCoach cuts a long line at 900 characters with an ellipsis', () => {
  const seasons = Array.from({ length: 120 }, (_, i) => ({
    club: `club-${i}`,
    season: '2000-01',
    position: 10,
    shared: false,
  }))
  const line = evidenceOfCoach(coachOf('long', { seasons }), () => undefined)
  assert.ok(line.length <= 900, `line length was ${line.length}`)
  assert.ok(line.endsWith('…'))
  assert.ok(line.startsWith('Serie B head coach: 120 seasons'))
})

test('checkCoachAnswer accepts 3.5, snaps 3.4 to 3.5 and refuses off-grid values', () => {
  const ok = { statureScore: 3.5 }
  assert.deepEqual(checkCoachAnswer(ok, coachOf('ok')), [])
  assert.equal(ok.statureScore, 3.5)

  const snapped = { statureScore: 3.4 }
  assert.deepEqual(checkCoachAnswer(snapped, coachOf('snap')), [])
  assert.equal(snapped.statureScore, 3.5)
  assert.equal(coachRatings(snapped).stature, ratingOf(3.5))

  for (const bad of [0.5, 7.5, '4']) {
    const why = checkCoachAnswer({ statureScore: bad }, coachOf('bad'))
    assert.ok(why.length > 0, `statureScore ${JSON.stringify(bad)} must be refused`)
  }
  assert.ok(checkCoachAnswer(null as any, coachOf('bad')).length > 0)
})

test('rateCoaches writes ratings to a temp dir and skips an id already rated', async () => {
  const outDir = tempOut()
  try {
    const already = coachOf('already-rated')
    const fresh = coachOf('fresh-coach', { name: { known: 'Fresh Coach' } })
    fs.writeFileSync(
      path.join(outDir, 'coach-ratings.jsonl'),
      `${JSON.stringify({ id: already.id, model: 'old-model', at: '2020-01-01T00:00:00.000Z', statureScore: 4, stature: 137 })}\n`,
    )
    const prompts: string[] = []
    const summary = await rateCoaches({
      all: true,
      coaches: [already, fresh],
      outDir,
      model: 'fake-model',
      ask: async (prompt) => {
        prompts.push(prompt)
        return {
          answer: [{ id: fresh.id, knownAs: 'Fresh Coach', statureScore: 3.5 }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }
      },
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName,
      batchSize: 5,
    })
    assert.equal(prompts.length, 1)
    assert.ok(!prompts[0].includes(already.id), 'the already rated id must not be sent to the model')
    assert.ok(prompts[0].includes(fresh.id))
    const ratings = readJsonl(path.join(outDir, 'coach-ratings.jsonl'))
    assert.equal(ratings.length, 2)
    assert.equal(ratings.find((row) => row.id === already.id).model, 'old-model')
    const freshRow = ratings.find((row) => row.id === fresh.id)
    assert.equal(freshRow.model, 'fake-model')
    assert.equal(freshRow.statureScore, 3.5)
    assert.equal(freshRow.stature, ratingOf(3.5))
    assert.equal(typeof freshRow.at, 'string')
    assert.equal(summary.rows.length, 2)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('rateCoaches sends a refused answer to the rejects file', async () => {
  const outDir = tempOut()
  try {
    const bad = coachOf('bad-coach')
    await rateCoaches({
      all: true,
      coaches: [bad],
      outDir,
      model: 'fake-model',
      ask: async () => ({
        answer: [{ id: bad.id, knownAs: 'Coach bad-coach', statureScore: 7.5 }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      fetchImpl: noPrice,
      sleepFn: noSleep,
      clubName,
      batchSize: 5,
    })
    assert.deepEqual(readJsonl(path.join(outDir, 'coach-ratings.jsonl')), [])
    const rejects = readJsonl(path.join(outDir, 'coach-rejects.jsonl'))
    assert.ok(rejects.length >= 1)
    assert.equal(rejects[0].id, bad.id)
    assert.ok(Array.isArray(rejects[0].why) && rejects[0].why.length > 0)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})
