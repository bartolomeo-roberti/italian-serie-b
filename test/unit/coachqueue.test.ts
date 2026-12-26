// Unit tests for the coach formation queue lines: season labels, keys, prompt texts and filtering.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FORMATIONS } from '../../scripts/lib/coachforms.ts'
import { buildQueue, careerLine, seasonsText, spellLine } from '../../scripts/lib/coachqueue.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'
import type { FormationFile } from '../../scripts/lib/coachforms.ts'

const forbidden = ['transfer', 'markt'].join('')

function coachOf(id: string, overrides: Doc = {}): Doc {
  return {
    id,
    q: `Q-${id}`,
    name: { known: `Coach ${id}` },
    born: 1950,
    nationality: 'ITA',
    spells: [
      { team: 'piacenza', from: 1952, to: 1953 },
      { team: 'genoa', from: 1952, to: 1955 },
    ],
    ...overrides,
  }
}

const clubName = (id: string) => ({ piacenza: 'Piacenza', genoa: 'Genoa' })[id]

test('seasonsText names one season or a range of seasons from exclusive end years', () => {
  assert.equal(seasonsText(1952, 1953), '1952-53')
  assert.equal(seasonsText(1952, 1955), '1952-53 to 1954-55')
  assert.equal(seasonsText(1999, 2000), '1999-00')
  assert.equal(seasonsText(1899, 1902), '1899-00 to 1901-02')
})

test('careerLine and spellLine build their keys and include names, clubs, seasons and every formation', () => {
  const coach = coachOf('rossi')
  const career = careerLine(coach, [
    { club: 'Piacenza', from: 1952, to: 1953 },
    { club: 'Genoa', from: 1952, to: 1955 },
  ])
  assert.equal(career.key, 'career:rossi')
  assert.ok(career.search.includes('Coach rossi'))
  assert.ok(career.search.includes('born 1950, nationality code ITA'))
  assert.ok(career.search.includes('Piacenza (1952-53); Genoa (1952-53 to 1954-55)'))
  assert.ok(career.judge.includes('Coach rossi'))
  for (const formation of FORMATIONS) assert.ok(career.judge.includes(formation), formation)

  for (const stage of ['lineups', 'team'] as const) {
    const line = spellLine(stage, coach, 1, 'Genoa', 1952, 1955)
    assert.equal(line.key, `${stage}:rossi:1`)
    assert.ok(line.search.includes('Genoa'))
    assert.ok(line.search.includes('1952-53 to 1954-55'))
    assert.ok(line.judge.includes('Genoa'))
    assert.ok(line.judge.includes('1952-53 to 1954-55'))
    if (stage === 'lineups') {
      assert.ok(line.search.includes('Coach rossi'))
      assert.ok(line.judge.includes('Coach rossi'))
    }
    for (const formation of FORMATIONS) assert.ok(line.judge.includes(formation), formation)
  }
})

test('no queue text names the forbidden site in any case', () => {
  const coach = coachOf('rossi')
  const lines = [
    careerLine(coach, [{ club: 'Piacenza', from: 1952, to: 1955 }]),
    spellLine('lineups', coach, 0, 'Piacenza', 1952, 1953),
    spellLine('team', coach, 0, 'Piacenza', 1952, 1953),
  ]
  for (const line of lines) {
    assert.ok(!line.search.toLowerCase().includes(forbidden))
    assert.ok(!line.judge.toLowerCase().includes(forbidden))
  }
})

test('buildQueue filters by formation count and only, and keeps the spell index', () => {
  const coaches = [coachOf('two'), coachOf('one'), coachOf('none')]
  const entries: FormationFile = {
    two: { formations: ['4-4-2', '4-3-3'], methods: ['legends'] },
    one: { formations: ['4-4-2'], methods: ['legends'] },
  }
  const career = buildQueue('career', coaches, entries, clubName)
  assert.deepEqual(career.map((line) => line.key), ['career:one', 'career:none'])
  assert.ok(career[0].search.includes('Piacenza (1952-53); Genoa (1952-53 to 1954-55)'))

  const lineups = buildQueue('lineups', coaches, entries, clubName)
  assert.deepEqual(lineups.map((line) => line.key), ['lineups:one:0', 'lineups:one:1', 'lineups:none:0', 'lineups:none:1'])
  assert.ok(lineups[0].search.includes('Piacenza'))
  assert.ok(lineups[1].search.includes('Genoa'))
  assert.ok(lineups[1].search.includes('1952-53 to 1954-55'))

  const team = buildQueue('team', coaches, entries, clubName, new Set(['none']))
  assert.deepEqual(team.map((line) => line.key), ['team:none:0', 'team:none:1'])

  const listed = buildQueue('career', coaches, entries, clubName, ['two', 'none'])
  assert.deepEqual(listed.map((line) => line.key), ['career:none'])
})
