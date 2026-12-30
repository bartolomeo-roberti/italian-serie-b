// Unit tests for the position fix helpers: lines, validation, file round trip, copying from legends, queue lines,
// applying judged answers and the summary counts.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  OUTFIELD,
  POSITIONS,
  applyAnswers,
  buildLine,
  copyFix,
  fixFromAnswer,
  lineOf,
  readPositionFile,
  refreshFix,
  summarise,
  validateFix,
  writePositionFile,
  type PositionFile,
  type PositionFix,
} from '../../scripts/lib/positionfix.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

const forbidden = ['transfer', 'markt'].join('')

const currentOf = (role = 'midfielder', mainPosition = 'CMF'): Doc => ({
  player: { role, mainPosition },
})

test('lineOf maps all 16 positions to their line and OUTFIELD leaves out GK', () => {
  assert.equal(POSITIONS.length, 16)
  assert.equal(OUTFIELD.length, 15)
  assert.ok(!OUTFIELD.includes('GK'))
  for (const position of OUTFIELD) assert.ok(POSITIONS.includes(position), position)
  const expected: Record<string, string> = {
    GK: 'goalkeeper',
    LDF: 'defender',
    CDF: 'defender',
    RDF: 'defender',
    LDM: 'midfielder',
    CDM: 'midfielder',
    RDM: 'midfielder',
    LMF: 'midfielder',
    CMF: 'midfielder',
    RMF: 'midfielder',
    LAM: 'midfielder',
    CAM: 'midfielder',
    RAM: 'midfielder',
    LFW: 'forward',
    CFW: 'forward',
    RFW: 'forward',
  }
  for (const position of POSITIONS) assert.equal(lineOf(position), expected[position], position)
})

test('validateFix accepts a good fix and throws naming the id for each broken rule', () => {
  const good: PositionFix = {
    mainPosition: 'CDF',
    role: 'defender',
    otherPositions: [
      { position: 'RDF', level: 3 },
      { position: 'CDM', level: 2 },
    ],
    methods: ['legends'],
  }
  assert.doesNotThrow(() => validateFix('ok-1990', good))
  assert.doesNotThrow(() => validateFix('ok-1990', { mainPosition: 'CDF', role: 'defender', methods: ['review'] }))

  const bad: unknown[] = [
    'not an object',
    { mainPosition: 'GK', role: 'goalkeeper', methods: ['legends'] },
    { mainPosition: 'LIB', role: 'defender', methods: ['legends'] },
    { mainPosition: 'CDF', role: 'midfielder', methods: ['legends'] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'XYZ', level: 2 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'LIB', level: 2 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'GK', level: 2 }] },
    {
      mainPosition: 'CDF',
      role: 'defender',
      methods: ['legends'],
      otherPositions: [
        { position: 'RDF', level: 2 },
        { position: 'RDF', level: 3 },
      ],
    },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'CDF', level: 2 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'RDF', level: 0 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'RDF', level: 5 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'RDF', level: 1.5 }] },
    { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: [{ position: 'RDF', level: '3' }] },
  ]
  for (const fix of bad) {
    assert.throws(
      () => validateFix('bad-1990', fix),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /^position fix bad-1990: /)
        return true
      },
      JSON.stringify(fix),
    )
  }
})

test('readPositionFile and writePositionFile round trip with sorted ids and a trailing newline', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'positionfix-'))
  try {
    const file = path.join(dir, 'position-fixes.json')
    assert.deepEqual(readPositionFile(file), {})

    const data: PositionFile = {
      'zidane-1972': {
        mainPosition: 'CAM',
        role: 'midfielder',
        otherPositions: [{ position: 'CMF', level: 3 }],
        methods: ['review'],
      },
      'abate-1986': {
        mainPosition: 'RDF',
        role: 'defender',
        methods: ['legends'],
        copiedFrom: 'legend-abate',
      },
    }
    writePositionFile(file, data)
    const text = fs.readFileSync(file, 'utf8')
    assert.ok(text.endsWith('\n'))
    assert.equal(
      text,
      `${JSON.stringify({ 'abate-1986': data['abate-1986'], 'zidane-1972': data['zidane-1972'] }, null, 2)}\n`,
    )
    assert.deepEqual(readPositionFile(file), data)

    const before = fs.readFileSync(file, 'utf8')
    assert.throws(
      () =>
        writePositionFile(file, {
          'bad-1990': { mainPosition: 'GK', role: 'goalkeeper', methods: ['legends'] },
        }),
      /position fix bad-1990: /,
    )
    assert.equal(fs.readFileSync(file, 'utf8'), before)
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readPositionFile throws naming the id for malformed files and entries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'positionfix-'))
  try {
    const file = path.join(dir, 'position-fixes.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))

    write([])
    assert.throws(
      () => readPositionFile(file),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /JSON object/)
        return true
      },
    )
    for (const entry of [
      { mainPosition: 'GK', role: 'goalkeeper', methods: ['legends'] },
      { mainPosition: 'CDF', role: 'forward', methods: ['legends'] },
      { mainPosition: 'CDF', role: 'defender', methods: 'legends' },
      { mainPosition: 'CDF', role: 'defender', methods: ['legends'], otherPositions: 'RDF' },
      'not an object',
    ]) {
      write({ 'player-x': entry })
      assert.throws(
        () => readPositionFile(file),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.match(error.message, /player-x/)
          return true
        },
        JSON.stringify(entry),
      )
    }
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('copyFix copies the legend main, role and others, and returns null for a goalkeeper or invalid main', () => {
  const legend: Doc = {
    player: {
      role: 'defender',
      mainPosition: 'CDF',
      otherPositions: [
        { position: 'RDF', level: 3 },
        { position: 'CDM', level: 2 },
      ],
    },
  }
  const current = currentOf('forward', 'LFW')
  const beforeLegend = structuredClone(legend)
  const beforeCurrent = structuredClone(current)

  assert.deepEqual(copyFix(legend, current), {
    mainPosition: 'CDF',
    role: 'defender',
    otherPositions: [
      { position: 'RDF', level: 3 },
      { position: 'CDM', level: 2 },
    ],
    methods: ['legends'],
  })
  assert.deepEqual(legend, beforeLegend)
  assert.deepEqual(current, beforeCurrent)

  const noOthers = copyFix({ player: { role: 'midfielder', mainPosition: 'CMF' } }, current)
  assert.deepEqual(noOthers, { mainPosition: 'CMF', role: 'midfielder', methods: ['legends'] })
  assert.ok(noOthers && !('otherPositions' in noOthers))

  assert.equal(copyFix({ player: { role: 'goalkeeper', mainPosition: 'GK' } }, current), null)
  assert.equal(copyFix(legend, currentOf('goalkeeper', 'GK')), null)
  assert.equal(copyFix({ player: { role: 'defender', mainPosition: 'GK' } }, current), null)
  assert.equal(copyFix(legend, currentOf('defender', 'GK')), null)
  assert.equal(copyFix({ player: { role: 'defender', mainPosition: 'LIB' } }, current), null)
  assert.equal(copyFix({ player: { role: 'defender', mainPosition: 'GK' } }, currentOf('defender', 'CDF')), null)
})

test('refreshFix refreshes a legends-only entry when the copy changed and returns null otherwise', () => {
  const legend: Doc = {
    player: {
      role: 'defender',
      mainPosition: 'CDF',
      otherPositions: [
        { position: 'RDF', level: 3 },
        { position: 'CDM', level: 2 },
      ],
    },
  }
  const current = currentOf('forward', 'LFW')
  const base: PositionFix = {
    mainPosition: 'CDF',
    role: 'defender',
    otherPositions: [
      { position: 'RDF', level: 3 },
      { position: 'CDM', level: 2 },
    ],
    methods: ['legends'],
    copiedFrom: 'old',
  }

  const changedMain = refreshFix({ ...base, mainPosition: 'RDF' }, legend, current, 'legend-1')
  assert.deepEqual(changedMain, {
    mainPosition: 'CDF',
    role: 'defender',
    otherPositions: [
      { position: 'RDF', level: 3 },
      { position: 'CDM', level: 2 },
    ],
    methods: ['legends'],
    copiedFrom: 'legend-1',
  })

  const changedLevel = refreshFix(
    { ...base, otherPositions: [{ position: 'RDF', level: 4 }, { position: 'CDM', level: 2 }] },
    legend,
    current,
    'legend-1',
  )
  assert.deepEqual(changedLevel?.otherPositions, [
    { position: 'RDF', level: 3 },
    { position: 'CDM', level: 2 },
  ])
  assert.equal(changedLevel?.copiedFrom, 'legend-1')

  const reordered = refreshFix(
    {
      ...base,
      otherPositions: [
        { position: 'CDM', level: 2 },
        { position: 'RDF', level: 3 },
      ],
    },
    legend,
    current,
    'legend-1',
  )
  assert.equal(reordered, null)

  assert.equal(refreshFix({ ...base, methods: ['review'] }, legend, current, 'legend-1'), null)
  assert.equal(refreshFix({ ...base, methods: ['legends', 'review'] }, legend, current, 'legend-1'), null)

  const keeperLegend: Doc = { player: { role: 'goalkeeper', mainPosition: 'GK' } }
  assert.equal(refreshFix(base, keeperLegend, current, 'legend-1'), null)
})

test('buildLine keys the player and fills name, year, nationality, peak, club and stored main in both texts', () => {
  const person: Doc = {
    id: 'rossi-1990',
    name: { known: 'Mario Rossi' },
    born: '1990-05-01',
    nationality: 'ITA',
    player: { role: 'forward', mainPosition: 'RFW', primeYear: 2018 },
  }
  const line = buildLine(person, 'Genoa')
  assert.equal(line.key, 'pos:rossi-1990')
  for (const text of [line.search, line.judge]) {
    assert.ok(text.includes('Mario Rossi'))
    assert.ok(text.includes('born 1990'))
    assert.ok(text.includes('nationality code ITA'))
    assert.ok(text.includes('peak around 2018'))
    assert.ok(text.includes('main club Genoa'))
    assert.ok(!text.toLowerCase().includes(forbidden))
  }
  assert.ok(line.judge.includes('Stored now: main RFW'))
  assert.ok(line.search.includes('Cite sources (Wikipedia'))
})

test('fixFromAnswer changes the main only on high confidence with level 4 and follows the new line for the role', () => {
  const changed = fixFromAnswer(
    { main: 'CAM', confidence: 'high', levels: { CAM: 4, CMF: 3 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.deepEqual(changed, {
    mainPosition: 'CAM',
    role: 'midfielder',
    otherPositions: [{ position: 'CMF', level: 3 }],
    methods: ['review'],
  })

  const newLine = fixFromAnswer(
    { main: 'RFW', confidence: 'high', levels: { RFW: 4 } },
    currentOf('defender', 'CDF'),
  )
  assert.deepEqual(newLine, { mainPosition: 'RFW', role: 'forward', methods: ['review'] })

  const medium = fixFromAnswer(
    { main: 'CAM', confidence: 'medium', levels: { CAM: 4 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.equal(medium?.mainPosition, 'CMF')
  assert.equal(medium?.role, 'midfielder')
  assert.deepEqual(medium?.otherPositions, [{ position: 'CAM', level: 3 }])

  const notFour = fixFromAnswer(
    { main: 'CAM', confidence: 'high', levels: { CAM: 3 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.equal(notFour?.mainPosition, 'CMF')
  assert.equal(notFour?.role, 'midfielder')

  const sameMain = fixFromAnswer(
    { main: 'CMF', confidence: 'high', levels: { CMF: 4 } },
    currentOf('forward', 'CMF'),
  )
  assert.deepEqual(sameMain, { mainPosition: 'CMF', role: 'midfielder', methods: ['review'] })

  const coherent = fixFromAnswer(
    { main: 'CMF', confidence: 'high', levels: { CMF: 4 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.equal(coherent, null)
})

test('fixFromAnswer keeps the old main at level 3 only when judged 2 or more, caps at 3, orders and caps at 5', () => {
  const kept = fixFromAnswer(
    { main: 'CAM', confidence: 'high', levels: { CAM: 4, CMF: 2 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.deepEqual(kept?.otherPositions, [{ position: 'CMF', level: 3 }])

  for (const judged of [0, 1]) {
    const dropped = fixFromAnswer(
      { main: 'CAM', confidence: 'high', levels: { CAM: 4, CMF: judged } },
      currentOf('midfielder', 'CMF'),
    )
    assert.deepEqual(dropped, { mainPosition: 'CAM', role: 'midfielder', methods: ['review'] })
    assert.ok(dropped && !('otherPositions' in dropped))
  }

  const capped = fixFromAnswer(
    { main: 'CAM', confidence: 'high', levels: { CAM: 4, RDF: 4, LFW: 4 } },
    currentOf('midfielder', 'CMF'),
  )
  assert.deepEqual(capped?.otherPositions, [
    { position: 'RDF', level: 3 },
    { position: 'LFW', level: 3 },
  ])

  const ordered = fixFromAnswer(
    {
      main: 'CDF',
      confidence: 'medium',
      levels: { LDF: 2, CDF: 3, RDF: 2, CDM: 3, LDM: 2, CMF: 4, RMF: 2 },
    },
    currentOf('midfielder', 'CMF'),
  )
  assert.equal(ordered?.mainPosition, 'CMF')
  assert.deepEqual(ordered?.otherPositions, [
    { position: 'CDF', level: 3 },
    { position: 'CDM', level: 3 },
    { position: 'LDF', level: 2 },
    { position: 'RDF', level: 2 },
    { position: 'LDM', level: 2 },
  ])
})

test('fixFromAnswer returns null when nothing changes, for a goalkeeper and for malformed answers', () => {
  const current = currentOf('midfielder', 'CMF')
  assert.equal(
    fixFromAnswer({ main: 'CMF', confidence: 'high', levels: { CMF: 4, RDF: 1 } }, current),
    null,
  )
  assert.equal(fixFromAnswer({ main: 'CAM', confidence: 'high', levels: { CAM: 4 } }, currentOf('goalkeeper', 'GK')), null)
  assert.equal(fixFromAnswer({ main: 'CAM', confidence: 'high', levels: { CAM: 4 } }, currentOf('defender', 'GK')), null)

  const malformed: unknown[] = [
    null,
    'CAM',
    [],
    {},
    { main: 3, confidence: 'high', levels: {} },
    { main: 'CAM', confidence: 'maybe', levels: {} },
    { main: 'CAM', confidence: 'high', levels: 'CMF' },
    { main: 'CAM', confidence: 'high', levels: [] },
    { main: 'CAM', confidence: 'high' },
  ]
  for (const answer of malformed) {
    assert.equal(fixFromAnswer(answer, current), null, JSON.stringify(answer))
  }
})

test('applyAnswers ignores other prefixes and unknown ids, keeps existing entries and does not mutate inputs', () => {
  const persons: Record<string, Doc> = {
    a: currentOf('midfielder', 'CMF'),
    b: currentOf('forward', 'CFW'),
    existing: currentOf('defender', 'CDF'),
  }
  const existing: PositionFile = {
    existing: { mainPosition: 'CDF', role: 'defender', methods: ['legends'], copiedFrom: 'old' },
  }
  const answers = [
    { key: 'pos:a', answer: { main: 'CAM', confidence: 'high', levels: { CAM: 4 } } },
    { key: 'career:a', answer: { main: 'CAM', confidence: 'high', levels: { CAM: 4 } } },
    { key: 'pos:ghost', answer: { main: 'CAM', confidence: 'high', levels: { CAM: 4 } } },
    { key: 'pos:existing', answer: { main: 'RFW', confidence: 'high', levels: { RFW: 4 } } },
    { key: 'pos:b', answer: { main: 'CFW', confidence: 'high', levels: { CFW: 4 } } },
  ]
  const beforePersons = structuredClone(persons)
  const beforeExisting = structuredClone(existing)
  const beforeAnswers = structuredClone(answers)

  const result = applyAnswers(answers, persons, existing)
  assert.deepEqual(result.a, { mainPosition: 'CAM', role: 'midfielder', methods: ['review'] })
  assert.equal(result.ghost, undefined)
  assert.deepEqual(result.existing, existing.existing)
  assert.equal(result.b, undefined)
  assert.deepEqual(persons, beforePersons)
  assert.deepEqual(existing, beforeExisting)
  assert.deepEqual(answers, beforeAnswers)
})

test('summarise counts entries, methods, changed main positions and entries with other positions', () => {
  const file: PositionFile = {
    a: { mainPosition: 'CDF', role: 'defender', methods: ['legends'], copiedFrom: 'legend-a' },
    b: {
      mainPosition: 'RFW',
      role: 'forward',
      otherPositions: [{ position: 'CFW', level: 3 }],
      methods: ['review'],
    },
    c: { mainPosition: 'CAM', role: 'midfielder', otherPositions: [], methods: ['legends', 'review'] },
    extra: { mainPosition: 'CMF', role: 'midfielder', methods: ['review', 'review'] },
  }
  const people: Record<string, Doc> = {
    a: currentOf('defender', 'RDF'),
    b: currentOf('forward', 'RFW'),
    c: currentOf('midfielder', 'CMF'),
  }
  assert.deepEqual(summarise(file, people), {
    entries: 4,
    byMethod: { legends: 2, review: 3 },
    mainChanged: 2,
    withOthers: 1,
  })
})
