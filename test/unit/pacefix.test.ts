// Unit tests for the pace fix helpers: reading and validating the fixes file and applying the speed corrections
// to player documents without touching anything else.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { applyPace, readPaceFile, validatePace, type PaceFile } from '../../scripts/lib/pacefix.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

function docOf(overrides: Doc = {}): Doc {
  return {
    name: { known: 'Mario Rossi' },
    born: '1990',
    nationality: 'ITA',
    player: {
      role: 'forward',
      mainPosition: 'CFW',
      foot: 'right',
      stature: 137,
      primeYear: 2018,
      mainClub: 'club-a',
      attributes: {
        technical: { ballControl: 137, passing: 118 },
        physical: { pace: 137, acceleration: 137, elevation: 118, stamina: 137 },
        mental: { composure: 118 },
        tactical: { positioning: 118 },
        goalkeeping: { reflexes: 7 },
        intangibles: { consistency: 118 },
      },
      career: [{ season: '2015/16', club: 'club-a', apps: 20, goals: 5 }],
    },
    ...overrides,
  }
}

test('readPaceFile returns an empty file when the file is missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pacefix-'))
  try {
    assert.deepEqual(readPaceFile(path.join(dir, 'pace-fixes.json')), {})
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readPaceFile reads a good file and rejects each malformed entry naming the id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pacefix-'))
  try {
    const file = path.join(dir, 'pace-fixes.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))

    const good: PaceFile = {
      'rossi-1990': { pace: 250, acceleration: 232, elevation: 7, why: 'watch: burst over ten metres' },
      'bianchi-1985': { pace: 194, why: 'match report' },
    }
    write(good)
    assert.deepEqual(readPaceFile(file), good)

    const bad: unknown[] = [
      { pace: 251, why: 'off the grid' },
      { acceleration: 100, why: 'off the grid' },
      { elevation: 0, why: 'off the grid' },
      { pace: '250', why: 'not a number' },
      { pace: 250, why: 'unknown key', speed: 250 },
      { why: 'no value' },
      { pace: 250 },
      { pace: 250, why: '' },
      { pace: 250, why: '   ' },
      'not an object',
    ]
    for (const entry of bad) {
      write({ 'player-x': entry })
      assert.throws(
        () => readPaceFile(file),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.match(error.message, /^pace fix player-x: /)
          return true
        },
        JSON.stringify(entry),
      )
    }
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('validatePace accepts each grid value and each subset of the three attributes', () => {
  for (const value of [7, 23, 42, 61, 80, 99, 118, 137, 156, 175, 194, 213, 232, 250]) {
    assert.doesNotThrow(() => validatePace('ok-1990', { pace: value, why: 'grid' }))
  }
  assert.doesNotThrow(() => validatePace('ok-1990', { acceleration: 250, why: 'grid' }))
  assert.doesNotThrow(() => validatePace('ok-1990', { elevation: 99, why: 'grid' }))
  assert.doesNotThrow(() => validatePace('ok-1990', { pace: 250, acceleration: 232, elevation: 7, why: 'all' }))
})

test('applyPace changes only the named physical values and leaves stature and everything else equal', () => {
  const original = docOf()
  const docs = new Map<string, Doc>([['rossi-1990', original]])
  const before = structuredClone(original)
  const fixes: PaceFile = {
    'rossi-1990': { pace: 250, acceleration: 61, why: 'watch: burst over ten metres' },
  }

  const result = applyPace(docs, fixes)
  assert.equal(result.changed, 1)
  assert.deepEqual(result.unknown, [])
  const out = result.docs.get('rossi-1990')!
  assert.equal(out.player.attributes.physical.pace, 250)
  assert.equal(out.player.attributes.physical.acceleration, 61)
  assert.equal(out.player.attributes.physical.elevation, before.player.attributes.physical.elevation)
  assert.equal(out.player.attributes.physical.stamina, before.player.attributes.physical.stamina)
  assert.equal(out.player.stature, before.player.stature)
  assert.deepEqual(out.player.attributes.technical, before.player.attributes.technical)
  assert.deepEqual(out.player.attributes.mental, before.player.attributes.mental)
  assert.deepEqual(out.player.attributes.tactical, before.player.attributes.tactical)
  assert.deepEqual(out.player.attributes.goalkeeping, before.player.attributes.goalkeeping)
  assert.deepEqual(out.player.attributes.intangibles, before.player.attributes.intangibles)
  assert.deepEqual(out.player.career, before.player.career)
  assert.deepEqual(out.name, before.name)

  const after = structuredClone(out)
  delete after.player.attributes.physical.pace
  delete after.player.attributes.physical.acceleration
  delete before.player.attributes.physical.pace
  delete before.player.attributes.physical.acceleration
  assert.deepEqual(after, before)

  assert.deepEqual(original, docOf())
  assert.notEqual(out, original)
})

test('applyPace leaves untouched documents shared and reports unknown ids', () => {
  const kept = docOf({ name: { known: 'Untouched' } })
  const noPlayer: Doc = { name: { known: 'Coach Only' }, coach: { stature: 118, spells: [] } }
  const docs = new Map<string, Doc>([
    ['kept-1990', kept],
    ['coach-1960', noPlayer],
  ])
  const beforeKept = structuredClone(kept)
  const beforeCoach = structuredClone(noPlayer)
  const fixes: PaceFile = {
    'ghost-2000': { pace: 250, why: 'missing' },
    'coach-1960': { pace: 250, why: 'no player' },
  }

  const result = applyPace(docs, fixes)
  assert.equal(result.changed, 0)
  assert.deepEqual(result.unknown, ['ghost-2000', 'coach-1960'])
  assert.equal(result.docs.get('kept-1990'), kept)
  assert.equal(result.docs.get('coach-1960'), noPlayer)
  assert.deepEqual(kept, beforeKept)
  assert.deepEqual(noPlayer, beforeCoach)
})

test('applyPace is idempotent: a second application changes nothing', () => {
  const docs = new Map<string, Doc>([['rossi-1990', docOf()]])
  const fixes: PaceFile = {
    'rossi-1990': { pace: 250, acceleration: 250, elevation: 250, why: 'watch' },
  }

  const first = applyPace(docs, fixes)
  assert.equal(first.changed, 1)
  const second = applyPace(first.docs, fixes)
  assert.equal(second.changed, 0)
  assert.deepEqual(second.docs, first.docs)
  assert.deepEqual(second.unknown, [])
  assert.equal(second.docs.get('rossi-1990'), first.docs.get('rossi-1990'))
})
