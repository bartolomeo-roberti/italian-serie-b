// Unit tests for the coach characteristics helpers: parsing judge files, merging judge values, the seeded estimate,
// reading research/coach-styles.json, and building the styles file with its priorities and refusals.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  CHARACTERISTICS,
  METHODS,
  SLIDERS,
  TRAITS,
  estimate,
  isCharacteristic,
  mergeValue,
  parseJudge,
  readStyleFile,
  type Characteristic,
  type EstimateFacts,
  type JudgeFile,
  type StyleMethod,
} from '../../scripts/lib/coachstyles.ts'
import { buildStyles, checkStyles, coachFacts, siblingValues } from '../../scripts/coach-styles.ts'

const VALUES = '1 2 3 4 5 1 - - 0 2'

test('CHARACTERISTICS lists the six sliders then the four traits', () => {
  assert.deepEqual([...SLIDERS], ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'])
  assert.deepEqual([...TRAITS], ['discipline', 'reading', 'developing', 'motivating'])
  assert.deepEqual([...CHARACTERISTICS], [...SLIDERS, ...TRAITS])
  assert.equal(CHARACTERISTICS.length, 10)
  for (const value of [1, 2, 3, 4, 5]) assert.equal(isCharacteristic('tempo', value), true)
  for (const value of [0, 6, 2.5, '3', undefined, null]) assert.equal(isCharacteristic('tempo', value), false)
  for (const value of [-2, -1, 0, 1, 2]) assert.equal(isCharacteristic('reading', value), true)
  for (const value of [-3, 3, 0.5, '0', undefined]) assert.equal(isCharacteristic('reading', value), false)
  assert.equal(isCharacteristic('unknown', 3), false)
})

test('parseJudge reads levels, missing values and blank lines', () => {
  const parsed = parseJudge(`\n\nfirst-1|K|${VALUES}\nsecond-2|U|- - - - - - -2 -1 0 1\n`)
  assert.equal(parsed.size, 2)
  assert.deepEqual(parsed.get('first-1'), {
    level: 'K',
    values: {
      tempo: 1,
      width: 2,
      pressing: 3,
      lineHeight: 4,
      passingStyle: 5,
      mentality: 1,
      developing: 0,
      motivating: 2,
    },
  })
  assert.deepEqual(parsed.get('second-2'), {
    level: 'U',
    values: { discipline: -2, reading: -1, developing: 0, motivating: 1 },
  })
})

test('parseJudge throws naming the line for a bad line, level, count, value or repeated id', () => {
  const cases: [string, RegExp][] = [
    [`first|K|${VALUES}\nbad line`, /line 2/],
    [`first|K|${VALUES}\nsecond|X|${VALUES}`, /line 2/],
    [`first|K|${VALUES}\nsecond|P|1 2 3`, /line 2/],
    [`first|K|${VALUES}\nsecond|P|6 2 3 4 5 1 0 0 0 0`, /line 2/],
    [`first|K|${VALUES}\nsecond|P|1 2 3 4 5 1 0 0 0 3`, /line 2/],
    [`first|K|${VALUES}\nsecond|P|1 2.5 3 4 5 1 0 0 0 0`, /line 2/],
    [`first|K|${VALUES}\nsecond|P|1 2 3 4 5 1 x 0 0 0`, /line 2/],
    [`first|K|${VALUES}\nfirst|P|${VALUES}`, /line 2/],
  ]
  for (const [text, pattern] of cases) {
    assert.throws(() => parseJudge(text), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, pattern)
      return true
    })
  }
})

test('mergeValue keeps one value, refuses a gap of two or more, and settles a gap of one', () => {
  assert.equal(mergeValue(undefined, undefined, 'K', 'P', 3), undefined)
  assert.equal(mergeValue(3, undefined, 'U', 'K', 3), 3)
  assert.equal(mergeValue(undefined, 2, 'K', 'U', 3), 2)
  assert.equal(mergeValue(4, 4, 'U', 'K', 3), 4)
  assert.equal(mergeValue(1, 3, 'K', 'K', 3), 'disagree')
  assert.equal(mergeValue(-2, 1, 'K', 'K', 0), 'disagree')
  assert.equal(mergeValue(2, 3, 'K', 'U', 3), 2)
  assert.equal(mergeValue(2, 3, 'U', 'K', 3), 3)
  assert.equal(mergeValue(2, 3, 'P', 'U', 3), 2)
  assert.equal(mergeValue(2, 3, 'U', 'P', 3), 3)
  assert.equal(mergeValue(2, 3, 'P', 'P', 3), 3)
  assert.equal(mergeValue(3, 4, 'K', 'K', 3), 3)
  assert.equal(mergeValue(-1, 0, 'U', 'U', 0), 0)
  assert.equal(mergeValue(-2, -1, 'P', 'P', 0), -1)
  assert.equal(mergeValue(0, 1, 'K', 'K', 0), 0)
})

function factsOf(overrides: Partial<EstimateFacts> = {}): EstimateFacts {
  return { midYear: 2000, born: 1960, stars: 4, promotions: 0, relegations: 0, formations: [], ...overrides }
}

test('estimate is stable, integer, in range and never returns -0', () => {
  let zeroFound = false
  for (let i = 0; i < 300; i++) {
    const id = `coach-${i}`
    const facts = factsOf({ midYear: 1970 + (i % 50), stars: 1 + (i % 12) / 2, promotions: i % 3, relegations: i % 2 })
    for (const kind of CHARACTERISTICS) {
      const first = estimate(id, kind, facts)
      const second = estimate(id, kind, facts)
      assert.equal(first, second)
      assert.ok(Number.isInteger(first))
      assert.equal(Object.is(first, -0), false, `${id} ${kind} returned -0`)
      const range = (SLIDERS as readonly string[]).includes(kind) ? [1, 5] : [-2, 2]
      assert.ok(first >= range[0] && first <= range[1], `${id} ${kind} ${first} is out of range`)
      if (first === 0 && (TRAITS as readonly string[]).includes(kind)) zeroFound = true
    }
  }
  assert.ok(zeroFound, 'expected at least one trait estimate to be 0')
})

test('estimate moves with the first formation', () => {
  let moved = false
  for (let i = 0; i < 200 && !moved; i++) {
    const id = `formation-${i}`
    const plain = estimate(id, 'width', factsOf())
    const attacking = estimate(id, 'width', factsOf({ formations: ['4-3-3'] }))
    if (plain !== attacking) moved = true
  }
  assert.ok(moved, 'expected a formation to move at least one estimate')
})

test('siblingValues matches on the wikidata source and keeps only valid values', () => {
  const coaches = [
    { id: 'c-1', q: 'Q1' },
    { id: 'c-2', q: 'Q2' },
    { id: 'c-3', q: 'Q3' },
  ]
  const legends = [
    { sources: [{ type: 'wikidata', reference: 'Q1' }], coach: { characteristics: { tempo: 5, width: 9 } } },
    { sources: [{ type: 'wikidata', reference: 'Q2' }] },
  ]
  const values = siblingValues(coaches, legends)
  assert.deepEqual(values.get('c-1'), { tempo: 5 })
  assert.equal(values.has('c-2'), false)
  assert.equal(values.has('c-3'), false)
})

test('coachFacts reads the mean spell year, stars, results and formations', () => {
  const coach = {
    id: 'c-1',
    born: 1950,
    spells: [
      { from: 1990, to: 1992 },
      { from: 1995, to: 1996 },
    ],
    seasons: [{ result: 'promoted' }, { result: 'relegated' }, { result: 'promoted' }],
  }
  const facts = coachFacts(coach, { coach: { stature: 137 } }, ['4-3-3'])
  assert.deepEqual(facts, {
    midYear: 1993,
    born: 1950,
    stars: 4,
    promotions: 2,
    relegations: 1,
    formations: ['4-3-3'],
  })
})

function judge(id: string, level: 'K' | 'P' | 'U', values: Record<string, number> = {}): JudgeFile {
  return new Map([[id, { level, values }]])
}

function fullValues(): Record<Characteristic, number> {
  return {
    tempo: 3,
    width: 3,
    pressing: 3,
    lineHeight: 3,
    passingStyle: 3,
    mentality: 3,
    discipline: 0,
    reading: 0,
    developing: 0,
    motivating: 0,
  }
}

function fullMethods(): Record<Characteristic, StyleMethod> {
  return Object.fromEntries(CHARACTERISTICS.map((kind) => [kind, 'judged'])) as Record<Characteristic, StyleMethod>
}

test('buildStyles takes sibling then fix then merged judges then the estimate', () => {
  const coaches = [{ id: 'c-1' }, { id: 'c-2' }]
  const judgeA: JudgeFile = new Map([
    ['c-1', { level: 'K', values: { pressing: 3 } }],
    ['c-2', { level: 'U', values: {} }],
  ])
  const judgeB: JudgeFile = new Map([
    ['c-1', { level: 'U', values: { pressing: 2 } }],
    ['c-2', { level: 'U', values: {} }],
  ])
  const facts = new Map([
    ['c-1', factsOf()],
    ['c-2', factsOf()],
  ])
  const result = buildStyles({
    coaches,
    judgeA,
    judgeB,
    fixes: { 'c-1': { width: 4 } },
    siblings: new Map([['c-1', { tempo: 5 }]]),
    facts,
  })
  assert.deepEqual(Object.keys(result.file), ['c-1', 'c-2'])
  const one = result.file['c-1']
  assert.equal(one.values.tempo, 5)
  assert.equal(one.methods.tempo, 'legends')
  assert.equal(one.values.width, 4)
  assert.equal(one.methods.width, 'read')
  assert.equal(one.values.pressing, 3)
  assert.equal(one.methods.pressing, 'judged')
  assert.equal(one.methods.lineHeight, 'estimated')
  assert.equal(one.values.lineHeight, estimate('c-1', 'lineHeight', facts.get('c-1')!))
  for (const kind of CHARACTERISTICS) {
    assert.equal(result.file['c-2'].methods[kind], 'estimated')
  }
  assert.deepEqual(result.allEstimated, ['c-2'])
  assert.deepEqual(result.counts, { legends: 1, judged: 1, read: 1, estimated: 17 })
  assert.equal(result.distribution.tempo[5], 1)
  assert.equal(result.distribution.tempo[3], 1)
})

test('buildStyles refuses an unsettled disagreement unless the sibling settles it', () => {
  const coaches = [{ id: 'c-1' }]
  const judgeA = judge('c-1', 'K', { tempo: 5 })
  const judgeB = judge('c-1', 'U', { tempo: 1 })
  const facts = new Map([['c-1', factsOf()]])
  assert.throws(
    () => buildStyles({ coaches, judgeA, judgeB, facts }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /c-1/)
      assert.match(error.message, /tempo/)
      assert.match(error.message, /disagree/)
      return true
    },
  )
  const settled = buildStyles({
    coaches,
    judgeA,
    judgeB,
    siblings: new Map([['c-1', { tempo: 3 }]]),
    facts,
  })
  assert.equal(settled.file['c-1'].values.tempo, 3)
  assert.equal(settled.file['c-1'].methods.tempo, 'legends')
})

test('buildStyles refuses a fix on a value the sibling holds', () => {
  const coaches = [{ id: 'c-1' }]
  assert.throws(
    () =>
      buildStyles({
        coaches,
        judgeA: judge('c-1', 'U'),
        judgeB: judge('c-1', 'U'),
        fixes: { 'c-1': { tempo: 4 } },
        siblings: new Map([['c-1', { tempo: 3 }]]),
        facts: new Map([['c-1', factsOf()]]),
      }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /c-1/)
      assert.match(error.message, /tempo/)
      assert.match(error.message, /sibling/)
      return true
    },
  )
})

test('buildStyles refuses a coach missing from a judge file', () => {
  const coaches = [{ id: 'c-1' }]
  assert.throws(
    () =>
      buildStyles({
        coaches,
        judgeA: new Map(),
        judgeB: judge('c-1', 'U'),
        facts: new Map([['c-1', factsOf()]]),
      }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /c-1/)
      assert.match(error.message, /judge a/)
      return true
    },
  )
})

test('checkStyles counts each judge against the sibling and lists only unsettled disagreements', () => {
  const coaches = [{ id: 'c-1' }, { id: 'c-2' }]
  const judgeA: JudgeFile = new Map([
    ['c-1', { level: 'K', values: { tempo: 4, width: 1 } }],
    ['c-2', { level: 'U', values: { tempo: 5, width: 5 } }],
  ])
  const judgeB: JudgeFile = new Map([
    ['c-1', { level: 'P', values: { tempo: 4, width: 1 } }],
    ['c-2', { level: 'U', values: { tempo: 1, width: 2 } }],
  ])
  const siblings = new Map([['c-1', { tempo: 4, width: 2 }]])
  const result = checkStyles({ coaches, judgeA, judgeB, siblings })
  const tempoA = result.agreements.a.find((row) => row.kind === 'tempo')!
  assert.deepEqual(tempoA, { kind: 'tempo', compared: 1, equal: 1, withinOne: 1 })
  const widthA = result.agreements.a.find((row) => row.kind === 'width')!
  assert.deepEqual(widthA, { kind: 'width', compared: 1, equal: 0, withinOne: 1 })
  assert.deepEqual(result.disagreements, [{ id: 'c-2', kind: 'tempo', a: 5, b: 1 }, { id: 'c-2', kind: 'width', a: 5, b: 2 }])
  const withFix = checkStyles({ coaches, judgeA, judgeB, siblings, fixes: { 'c-2': { width: 3 } } })
  assert.deepEqual(withFix.disagreements, [{ id: 'c-2', kind: 'tempo', a: 5, b: 1 }])
})

test('readStyleFile reads a valid file and treats a missing one as empty', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coachstyles-'))
  try {
    const file = path.join(dir, 'coach-styles.json')
    assert.deepEqual(readStyleFile(file), {})
    const values = fullValues()
    const methods = fullMethods()
    fs.writeFileSync(file, JSON.stringify({ 'coach-x': { values, methods } }))
    assert.deepEqual(readStyleFile(file), { 'coach-x': { values, methods } })
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readStyleFile throws naming the id for malformed files and entries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coachstyles-'))
  try {
    const file = path.join(dir, 'coach-styles.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))
    const valid = () => ({ values: fullValues(), methods: fullMethods() })

    write([])
    assert.throws(() => readStyleFile(file), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /JSON object/)
      return true
    })

    const badEntries: unknown[] = [
      'not an object',
      { values: [], methods: fullMethods() },
      { values: fullValues(), methods: [] },
      { values: { ...fullValues(), tempo: 6 }, methods: fullMethods() },
      { values: { ...fullValues(), width: 2.5 }, methods: fullMethods() },
      { values: { ...fullValues(), extra: 3 }, methods: fullMethods() },
      { values: fullValues(), methods: { ...fullMethods(), tempo: 'guess' } },
    ]
    const missingValue = valid()
    delete (missingValue.values as Record<string, number>).reading
    badEntries.push(missingValue)
    const missingMethod = valid()
    delete (missingMethod.methods as Record<string, string>).reading
    badEntries.push(missingMethod)
    const extraMethod = valid()
    Object.assign(extraMethod.methods, { extra: 'judged' })
    badEntries.push(extraMethod)

    for (const entry of badEntries) {
      write({ 'coach-x': entry })
      assert.throws(() => readStyleFile(file), (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /coach-x/)
        return true
      })
    }
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('METHODS lists the four styles methods', () => {
  assert.deepEqual([...METHODS], ['legends', 'judged', 'read', 'estimated'])
})
