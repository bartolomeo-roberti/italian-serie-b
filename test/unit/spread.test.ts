// Unit tests for the rating spread: respread moves statures, attributes and coach statures by rank, honours raw 250
// statures and champions of 232 or more, keeps input untouched and is deterministic; the readers parse the target and
// champions files and reject malformed ones. All fixtures are small and hand-made.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MIDPOINTS, type Doc } from '../../scripts/lib/almanac.ts'
import {
  gridIndex,
  GRID_STEPS,
  readChampions,
  readSpreadTarget,
  respread,
  type SpreadTarget,
} from '../../scripts/lib/spread.ts'

const zeros = (): number[] => new Array<number>(GRID_STEPS).fill(0)

const counts = (entries: Record<number, number> = {}): number[] => {
  const out = zeros()
  for (const [index, count] of Object.entries(entries)) out[Number(index)] = count
  return out
}

function targetOf(overrides: Partial<SpreadTarget> = {}): SpreadTarget {
  return {
    stature: { goalkeeper: zeros(), defender: zeros(), midfielder: zeros(), forward: zeros() },
    coachStature: zeros(),
    attributeSpread: { goalkeeper: 0, defender: 0, midfielder: 0, forward: 0 },
    offsets: {},
    ...overrides,
  }
}

function player(
  role: string,
  stature: number,
  attributes: Doc = { technical: { ballControl: MIDPOINTS[7] } },
  mainPosition = 'CDF',
): Doc {
  return {
    name: { known: 'Player' },
    player: {
      role,
      mainPosition,
      stature,
      attributes,
      career: [],
    },
  }
}

function coach(stature: number, spells: Doc[] = []): Doc {
  return { name: { known: 'Coach' }, coach: { stature, spells } }
}

test('respread keeps a player whose raw stature is 250', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 7: 1 }), midfielder: zeros(), forward: zeros() },
  })
  const docs = new Map([['a-1990', player('defender', MIDPOINTS[13])]])
  const moved = respread(docs, target)
  assert.equal(moved.get('a-1990')!.player.stature, MIDPOINTS[13])
})

test('a champion with 232 or more takes his attributes exactly and is never below his stature', () => {
  for (const championStature of [232, 250]) {
    const target = targetOf({
      stature: { goalkeeper: zeros(), defender: counts({ 7: 2 }), midfielder: zeros(), forward: zeros() },
    })
    const championAttributes = {
      technical: { ballControl: MIDPOINTS[11], dribbling: MIDPOINTS[12] },
      goalkeeping: { reflexes: MIDPOINTS[0] },
    }
    const docs = new Map([
      ['champ-1990', player('defender', MIDPOINTS[7])],
      ['other-1990', player('defender', MIDPOINTS[9])],
    ])
    const champions = new Map([['champ-1990', { stature: championStature, attributes: championAttributes }]])
    const moved = respread(docs, target, champions)
    const champion = moved.get('champ-1990')!.player
    assert.ok(champion.stature >= championStature, `${champion.stature} must not be below ${championStature}`)
    assert.equal(champion.stature, MIDPOINTS[gridIndex(championStature)])
    assert.deepEqual(champion.attributes, championAttributes)
    assert.equal(moved.get('other-1990')!.player.stature, MIDPOINTS[7])
  }
})

test('a champion below 232 is moved like the rest', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 8: 1 }), midfielder: zeros(), forward: zeros() },
    offsets: {
      'defender|8': { players: 100, attributes: { ballControl: { '0': 1 } } },
    },
  })
  const championAttributes = { technical: { ballControl: MIDPOINTS[12] } }
  const docs = new Map([
    ['champ-1990', player('defender', MIDPOINTS[9], { technical: { ballControl: MIDPOINTS[9] } })],
  ])
  const champions = new Map([['champ-1990', { stature: 213, attributes: championAttributes }]])
  const moved = respread(docs, target, champions)
  const result = moved.get('champ-1990')!.player
  assert.equal(result.stature, MIDPOINTS[8])
  assert.equal(result.attributes.technical.ballControl, MIDPOINTS[8])
  assert.notDeepEqual(result.attributes, championAttributes)
})

test('two non-champion players of a role never swap order in stature', () => {
  const target = targetOf({
    stature: {
      goalkeeper: zeros(),
      defender: counts({ 9: 1, 10: 1, 11: 1, 12: 1 }),
      midfielder: zeros(),
      forward: zeros(),
    },
  })
  const oldIndices = [5, 7, 9, 11]
  const docs = new Map(
    oldIndices.map((index, n) => [`p-${String(n).padStart(2, '0')}`, player('defender', MIDPOINTS[index])]),
  )
  const moved = respread(docs, target)
  const pairs = oldIndices.map((index, n) => {
    const id = `p-${String(n).padStart(2, '0')}`
    return { old: index, next: gridIndex(moved.get(id)!.player.stature) }
  })
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      assert.ok(pairs[i].old < pairs[j].old)
      assert.ok(pairs[i].next <= pairs[j].next, `${pairs[i].next} must not be after ${pairs[j].next}`)
    }
  }
  assert.deepEqual(
    pairs.map((pair) => pair.next),
    [9, 10, 11, 12],
  )
})

test('the stature shares equal the reference when nobody is a champion', () => {
  const reference = counts({ 7: 2, 9: 1, 10: 1 })
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: reference, midfielder: zeros(), forward: zeros() },
  })
  const docs = new Map([
    ['a-1990', player('defender', MIDPOINTS[5])],
    ['b-1990', player('defender', MIDPOINTS[7])],
    ['c-1990', player('defender', MIDPOINTS[9])],
    ['d-1990', player('defender', MIDPOINTS[11])],
  ])
  const moved = respread(docs, target)
  const actual = zeros()
  for (const doc of moved.values()) actual[gridIndex(doc.player.stature)]++
  assert.deepEqual(actual, reference)
  for (let index = 0; index < GRID_STEPS; index++) {
    assert.equal(actual[index] / 4, reference[index] / 4)
  }
})

test('respread gives the same result for shuffled input', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 8: 2, 10: 2 }), midfielder: zeros(), forward: zeros() },
    coachStature: counts({ 8: 1, 10: 1 }),
    offsets: {
      'CDF|8': { players: 100, attributes: { ballControl: { '-1': 1, '1': 1 } } },
    },
  })
  const entries: [string, Doc][] = [
    ['p-3', player('defender', MIDPOINTS[7], { technical: { ballControl: MIDPOINTS[7] } })],
    ['p-1', player('defender', MIDPOINTS[7], { technical: { ballControl: MIDPOINTS[9] } })],
    ['p-4', player('defender', MIDPOINTS[9], { technical: { ballControl: MIDPOINTS[7] } })],
    ['p-2', player('defender', MIDPOINTS[11], { technical: { ballControl: MIDPOINTS[9] } })],
    ['c-1', coach(MIDPOINTS[6])],
    ['c-2', coach(MIDPOINTS[9])],
  ]
  const first = respread(new Map(entries), target)
  const second = respread(new Map([...entries].reverse()), target)
  assert.deepEqual([...first.entries()], [...second.entries()])

  const arrayFirst = respread(
    entries.map(([id, doc]) => ({ id, doc })),
    target,
  )
  const arraySecond = respread(
    [...entries].reverse().map(([id, doc]) => ({ id, doc })),
    target,
  )
  assert.deepEqual(arrayFirst, arraySecond)
})

test('every moved value is on the grid', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 7: 1 }), midfielder: zeros(), forward: zeros() },
    coachStature: counts({ 8: 1 }),
    offsets: {
      'defender|7': {
        players: 100,
        attributes: { ballControl: { '0': 1 }, pace: { '1': 1 } },
      },
    },
  })
  const docs = new Map([
    ['p-1990', player('defender', MIDPOINTS[7], { technical: { ballControl: 140 }, physical: { pace: 180 } })],
    ['c-1950', coach(140)],
  ])
  const moved = respread(docs, target)
  const playerResult = moved.get('p-1990')!.player
  assert.ok(MIDPOINTS.includes(playerResult.stature))
  for (const attr of ['ballControl', 'pace']) {
    const value =
      attr === 'ballControl' ? playerResult.attributes.technical.ballControl : playerResult.attributes.physical.pace
    assert.ok(MIDPOINTS.includes(value), `${attr} ${value} must be on the grid`)
  }
  assert.ok(MIDPOINTS.includes(moved.get('c-1950')!.coach.stature))
})

test('the role reference is used when the main position has fewer than 40 players', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 7: 1 }), midfielder: zeros(), forward: zeros() },
    offsets: {
      'CDF|7': { players: 39, attributes: { ballControl: { '-3': 1 }, dribbling: { '-3': 1 } } },
      'defender|7': { players: 100, attributes: { ballControl: { '0': 1 }, dribbling: { '0': 1 } } },
    },
  })
  const docs = new Map([
    [
      'p-1990',
      player(
        'defender',
        MIDPOINTS[7],
        { technical: { ballControl: MIDPOINTS[7], dribbling: MIDPOINTS[7] } },
        'CDF',
      ),
    ],
  ])
  const moved = respread(docs, target)
  const result = moved.get('p-1990')!.player
  assert.equal(result.stature, MIDPOINTS[7])
  assert.equal(result.attributes.technical.ballControl, MIDPOINTS[7])
  assert.equal(result.attributes.technical.dribbling, MIDPOINTS[7])
})

test('an outfield player keeps his goalkeeping values', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 7: 1 }), midfielder: zeros(), forward: zeros() },
    offsets: {
      'defender|7': {
        players: 100,
        attributes: { ballControl: { '1': 1 }, reflexes: { '3': 1 }, handling: { '3': 1 } },
      },
    },
  })
  const goalkeeping = { reflexes: MIDPOINTS[0], handling: MIDPOINTS[1] }
  const docs = new Map([
    [
      'p-1990',
      player('defender', MIDPOINTS[7], {
        technical: { ballControl: MIDPOINTS[7] },
        goalkeeping: { ...goalkeeping },
      }),
    ],
  ])
  const moved = respread(docs, target)
  const result = moved.get('p-1990')!.player
  assert.equal(result.attributes.technical.ballControl, MIDPOINTS[8])
  assert.deepEqual(result.attributes.goalkeeping, goalkeeping)
})

test('respread does not mutate its input documents, target or champions', () => {
  const target = targetOf({
    stature: { goalkeeper: zeros(), defender: counts({ 8: 1 }), midfielder: zeros(), forward: zeros() },
    coachStature: counts({ 9: 1 }),
    offsets: { 'defender|8': { players: 100, attributes: { ballControl: { '1': 1 } } } },
  })
  const championAttributes = { technical: { ballControl: MIDPOINTS[12] } }
  const champions = new Map([['champ-1990', { stature: 232, attributes: championAttributes }]])
  const docs = new Map<string, Doc>([
    ['champ-1990', player('defender', MIDPOINTS[7], { technical: { ballControl: MIDPOINTS[7] } })],
    ['p-1990', player('defender', MIDPOINTS[7], { technical: { ballControl: MIDPOINTS[7] } })],
    ['c-1950', coach(MIDPOINTS[7])],
  ])
  const docsBefore = structuredClone([...docs.entries()])
  const targetBefore = structuredClone(target)
  const championsBefore = structuredClone([...champions.entries()])
  const moved = respread(docs, target, champions)
  assert.deepEqual([...docs.entries()], docsBefore)
  assert.deepEqual(target, targetBefore)
  assert.deepEqual([...champions.entries()], championsBefore)
  assert.notEqual(moved.get('champ-1990')!.player.attributes, championAttributes)
})

test('coaches move by rank', () => {
  const target = targetOf({ coachStature: counts({ 8: 1, 10: 1, 11: 1 }) })
  const docs = new Map([
    ['c-high', coach(MIDPOINTS[9])],
    ['c-low', coach(MIDPOINTS[5])],
    ['c-mid', coach(MIDPOINTS[7])],
  ])
  const moved = respread(docs, target)
  assert.equal(moved.get('c-low')!.coach.stature, MIDPOINTS[8])
  assert.equal(moved.get('c-mid')!.coach.stature, MIDPOINTS[10])
  assert.equal(moved.get('c-high')!.coach.stature, MIDPOINTS[11])
})

test('the readers parse small hand-made files and reject malformed ones', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spread-'))
  try {
    const targetFile = path.join(dir, 'spread-target.json')
    const validTarget = {
      attributeSpread: { goalkeeper: 0, defender: 0.5, midfielder: 0, forward: 0 },
      coachStature: counts({ 7: 1 }),
      offsets: { 'defender|7': { players: 100, attributes: { ballControl: { '0': 1 } } } },
      stature: {
        goalkeeper: zeros(),
        defender: counts({ 7: 1 }),
        midfielder: zeros(),
        forward: zeros(),
      },
    }
    fs.writeFileSync(targetFile, JSON.stringify(validTarget))
    const target = readSpreadTarget(targetFile)
    assert.deepEqual(target.stature.defender, counts({ 7: 1 }))
    assert.deepEqual(target.coachStature, counts({ 7: 1 }))
    assert.equal(target.attributeSpread.defender, 0.5)
    assert.deepEqual(target.offsets['defender|7'], { players: 100, attributes: { ballControl: { '0': 1 } } })

    for (const bad of ['{', '[]', '{}']) {
      fs.writeFileSync(targetFile, bad)
      assert.throws(
        () => readSpreadTarget(targetFile),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.ok(error.message.includes(targetFile), error.message)
          assert.match(error.message, /spread target file/)
          return true
        },
      )
    }
    fs.writeFileSync(
      targetFile,
      JSON.stringify({ ...validTarget, stature: { ...validTarget.stature, defender: [1] } }),
    )
    assert.throws(() => readSpreadTarget(targetFile), /stature\.defender/)

    const championsFile = path.join(dir, 'champions.json')
    const validChampions = {
      'a-1990': { stature: 232, attributes: { technical: { ballControl: MIDPOINTS[12] } } },
    }
    fs.writeFileSync(championsFile, JSON.stringify(validChampions))
    const champions = readChampions(championsFile)
    assert.equal(champions.get('a-1990')!.stature, 232)
    assert.deepEqual(champions.get('a-1990')!.attributes, validChampions['a-1990'].attributes)

    for (const bad of ['{', '[]']) {
      fs.writeFileSync(championsFile, bad)
      assert.throws(
        () => readChampions(championsFile),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.ok(error.message.includes(championsFile), error.message)
          assert.match(error.message, /champions file/)
          return true
        },
      )
    }
    fs.writeFileSync(championsFile, JSON.stringify({ 'a-1990': { stature: 232 } }))
    assert.throws(() => readChampions(championsFile), /attributes is not an object/)
    fs.writeFileSync(championsFile, JSON.stringify({ 'a-1990': { attributes: {} } }))
    assert.throws(() => readChampions(championsFile), /stature is not a number/)

    assert.throws(() => readSpreadTarget(path.join(dir, 'missing.json')), /spread target file/)
    assert.throws(() => readChampions(path.join(dir, 'missing.json')), /champions file/)
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})
