// Unit tests for copying and applying coach formations without mutating the inputs, and for the summary counts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FORMATIONS } from '../../scripts/lib/coachforms.ts'
import { applyAnswers, copyEntries, summarise } from '../../scripts/lib/coachapply.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'
import type { FormationFile } from '../../scripts/lib/coachforms.ts'

function coachOf(id: string, overrides: Doc = {}): Doc {
  return {
    id,
    q: `Q-${id}`,
    name: { known: `Coach ${id}` },
    born: 1950,
    nationality: 'ITA',
    spells: [
      { team: 'piacenza', from: 2000, to: 2005 },
      { team: 'genoa', from: 2010, to: 2011 },
    ],
    ...overrides,
  }
}

test('copyEntries matches by Wikidata item, skips missing formations, keeps existing entries and copies every formation without the cap', () => {
  const coaches = [
    coachOf('a'),
    coachOf('b'),
    coachOf('c'),
    coachOf('d', { q: undefined }),
    coachOf('e'),
  ]
  const legends = [
    {
      id: 'legend-a',
      doc: {
        sources: [{ type: 'wikidata', reference: 'Q-a' }],
        coach: { formation: '4-4-2', otherFormations: ['4-3-3', 'bad', '4-4-2'] },
      },
    },
    {
      id: 'legend-b',
      doc: { sources: [{ type: 'wikidata', reference: 'Q-b' }], coach: { otherFormations: ['4-3-3'] } },
    },
    {
      id: 'legend-c',
      doc: { sources: [{ type: 'wikidata', reference: 'Q-c' }], coach: { formation: '9-9-9' } },
    },
    {
      id: 'legend-d',
      doc: { sources: [{ type: 'wikidata', reference: 'Q-d' }], coach: { formation: '4-3-3' } },
    },
    {
      id: 'legend-e',
      doc: {
        sources: [{ type: 'wikidata', reference: 'Q-e' }],
        coach: { formation: '4-4-2', otherFormations: FORMATIONS },
      },
    },
  ]
  const existing: FormationFile = {
    a: { formations: ['3-5-2'], methods: ['interview'], copiedFrom: 'old' },
  }
  const beforeCoaches = structuredClone(coaches)
  const beforeLegends = structuredClone(legends)
  const beforeExisting = structuredClone(existing)

  const result = copyEntries(coaches, legends, existing)
  assert.deepEqual(result.a, existing.a)
  assert.deepEqual(result.b, undefined)
  assert.deepEqual(result.c, undefined)
  assert.deepEqual(result.d, undefined)
  assert.deepEqual(result.e, {
    formations: ['4-4-2', ...FORMATIONS.filter((value) => value !== '4-4-2')],
    methods: ['legends'],
    copiedFrom: 'legend-e',
  })
  assert.equal(result.e.formations.length, FORMATIONS.length)

  assert.deepEqual(coaches, beforeCoaches)
  assert.deepEqual(legends, beforeLegends)
  assert.deepEqual(existing, beforeExisting)

  const plain = copyEntries([coachOf('a')], [legends[0]], {})
  assert.deepEqual(plain.a, { formations: ['4-4-2', '4-3-3'], methods: ['legends'], copiedFrom: 'legend-a' })
})

test('applyAnswers merges a career answer and updates methods only when the list grew', () => {
  const coaches = [coachOf('a'), coachOf('b')]
  const existing: FormationFile = { a: { formations: ['4-4-2'], methods: ['legends'], copiedFrom: 'legend-a' } }
  const answers = [
    { key: 'career:a', answer: { formations: ['4-4-2', '4-3-3', 'bad'] } },
    { key: 'career:b', answer: { formations: ['3-5-2'] } },
  ]
  const result = applyAnswers('career', answers, coaches, existing)
  assert.deepEqual(result.a, {
    formations: ['4-4-2', '4-3-3'],
    methods: ['legends', 'career'],
    copiedFrom: 'legend-a',
  })
  assert.deepEqual(result.b, { formations: ['3-5-2'], methods: ['career'] })

  const unchanged = applyAnswers(
    'career',
    [{ key: 'career:a', answer: { formations: ['4-4-2'] } }],
    coaches,
    existing,
  )
  assert.deepEqual(unchanged.a, existing.a)

  const nothing = applyAnswers('career', [{ key: 'career:b', answer: { formations: [] } }], coaches, existing)
  assert.equal(nothing.b, undefined)
})

test('applyAnswers ranks spell answers by their years and ignores other stages and unknown ids', () => {
  const coaches = [coachOf('a')]
  const existing: FormationFile = {}
  const answers = [
    { key: 'lineups:a:0', answer: { formations: ['4-4-2'] } },
    { key: 'lineups:a:1', answer: { formations: ['4-3-3', '4-4-2'] } },
    { key: 'team:a:0', answer: { formations: ['3-5-2'] } },
    { key: 'lineups:ghost:0', answer: { formations: ['3-5-2'] } },
    { key: 'lineups:a:9', answer: { formations: ['3-5-2'] } },
    { key: 'career:a', answer: { formations: ['3-5-2'] } },
  ]
  const beforeAnswers = structuredClone(answers)
  const result = applyAnswers('lineups', answers, coaches, existing)
  // 4-4-2: 5 + 1/2 = 5.5; 4-3-3: 1/2 = 0.5
  assert.deepEqual(result.a, { formations: ['4-4-2', '4-3-3'], methods: ['lineups'] })
  assert.deepEqual(answers, beforeAnswers)
  assert.deepEqual(existing, {})

  const zeroYears = applyAnswers(
    'team',
    [{ key: 'team:a:0', answer: { formations: ['3-5-2'] } }],
    [coachOf('a', { spells: [{ team: 'piacenza', from: 2000, to: 2000 }] })],
    existing,
  )
  assert.deepEqual(zeroYears.a, { formations: ['3-5-2'], methods: ['team'] })
})

test('summarise counts every coach by formation count and entries by method', () => {
  const coaches = [coachOf('a'), coachOf('b'), coachOf('c'), coachOf('d')]
  const file: FormationFile = {
    a: { formations: ['4-4-2', '4-3-3'], methods: ['legends', 'career'] },
    b: { formations: [], methods: [] },
    c: { formations: ['3-5-2'], methods: ['lineups'] },
    extra: { formations: ['4-4-2'], methods: ['team', 'team'] },
  }
  const summary = summarise(coaches, file)
  assert.deepEqual(summary.byCount, { '0': 2, '1': 1, '2': 1, '3': 0, '4': 0, '5': 0 })
  assert.deepEqual(summary.byMethod, { legends: 1, career: 1, lineups: 1, team: 1 })
})
