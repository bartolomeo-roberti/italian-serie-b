// Unit tests for the pure person document builder of scripts/write-people.ts: a legend copies only name and appearance
// from the sibling file, a non-legend takes height only when valid, sources come from q, and a missing mainClub fails.
import test from 'node:test'
import assert from 'node:assert/strict'
import { personDoc, siblingIdOf } from '../../scripts/write-people.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

function ratingOf(overrides: Doc = {}): Doc {
  return {
    id: 'abate-1986',
    model: 'fake-model',
    at: '2026-01-01T00:00:00.000Z',
    primeYear: 2012,
    mainPosition: 'RDF',
    foot: 'right',
    stature: 137,
    attributes: {
      technical: { ballControl: 137 },
      physical: { pace: 137 },
      mental: { composure: 137 },
      tactical: { positioning: 137 },
      goalkeeping: { reflexes: 7 },
      intangibles: { consistency: 137 },
    },
    ...overrides,
  }
}

function personOf(overrides: Doc = {}): Doc {
  return {
    id: 'abate-1986',
    q: 'Q213007',
    name: { known: 'Ignazio Abate' },
    born: 1986,
    nationality: 'ITA',
    role: 'defender',
    height: 180,
    mainClub: 'milan-1899',
    bSeasons: 2,
    career: [{ season: '2005/06', club: 'piacenza-1919', apps: 13, goals: 0 }],
    ...overrides,
  }
}

const siblingLegend: Doc = {
  name: { known: 'Abate', given: 'Ignazio', family: 'Abate', full: 'Ignazio Abate' },
  born: '1986',
  nationality: 'ITA',
  appearance: { height: 175, build: 'athletic', hairStyle: 'crop', hairColour: 'brown', skinTone: 'light' },
  player: {
    role: 'defender',
    mainPosition: 'RDF',
    foot: 'right',
    stature: 194,
    primeYear: 2012,
    mainClub: 'milan-1899',
    attributes: { technical: { ballControl: 250 } },
    career: [{ season: '1990/91', club: 'other-club' }],
    honours: [{ team: 'milan-1899', competition: 'Serie A', season: '2010/11' }],
  },
  categories: { technical: 194 },
}

test('personDoc copies name and appearance from a legend sibling but never its ratings or career', () => {
  const person = personOf({ legend: true, height: 180 })
  const rating = ratingOf()
  const doc = personDoc(person, rating, siblingLegend, new Set(['milan-1899', 'piacenza-1919']))

  assert.deepEqual(doc.name, siblingLegend.name)
  assert.deepEqual(doc.appearance, siblingLegend.appearance)
  assert.equal(doc.player.stature, rating.stature)
  assert.notEqual(doc.player.stature, siblingLegend.player.stature)
  assert.deepEqual(doc.player.attributes, rating.attributes)
  assert.deepEqual(doc.player.career, person.career)
  assert.equal(doc.player.career[0].club, 'piacenza-1919')
  assert.ok(!('categories' in doc), 'the document must have no categories key')
  assert.ok(!('categories' in doc.player), 'the player must have no categories key')
  assert.ok(!('honours' in doc.player), 'the player must not copy the sibling honours')
  assert.equal(doc.born, '1986')
  assert.equal(typeof doc.born, 'string')
  assert.equal(doc.nationality, 'ITA')
  assert.equal(doc.player.role, 'defender')
  assert.equal(doc.player.mainClub, 'milan-1899')
  assert.equal(doc.player.mainPosition, rating.mainPosition)
  assert.equal(doc.player.foot, rating.foot)
  assert.equal(doc.player.primeYear, rating.primeYear)
  assert.deepEqual(doc.sources, [{ type: 'wikidata', reference: 'Q213007' }])
})

test('personDoc takes height only for a non-legend with an integer between 140 and 215', () => {
  const rating = ratingOf()
  const valid = personDoc(personOf({ height: 180 }), rating, null, new Set(['milan-1899']))
  assert.deepEqual(valid.appearance, { height: 180 })
  assert.ok(!('categories' in valid))

  for (const height of [140, 215]) {
    const doc = personDoc(personOf({ height }), rating, null, new Set(['milan-1899']))
    assert.deepEqual(doc.appearance, { height })
  }
  for (const height of [139, 216, '180', 180.5, undefined]) {
    const doc = personDoc(personOf({ height }), rating, null, new Set(['milan-1899']))
    assert.ok(!('appearance' in doc), `height ${String(height)} must not produce an appearance`)
  }
})

test('personDoc omits sources when q is not a string', () => {
  const doc = personDoc(personOf({ q: undefined }), ratingOf(), null, new Set(['milan-1899']))
  assert.ok(!('sources' in doc))
  const numeric = personDoc(personOf({ q: 123 }), ratingOf(), null, new Set(['milan-1899']))
  assert.ok(!('sources' in numeric))
})

test('siblingIdOf reads the sibling legend file by legendOf when set, else by id', () => {
  assert.equal(siblingIdOf(personOf({ id: 'abate-1986', legendOf: 'abate-1985' })), 'abate-1985')
  assert.equal(siblingIdOf(personOf({ id: 'abate-1986' })), 'abate-1986')
  assert.equal(siblingIdOf(personOf({ id: 'abate-1986', legendOf: 123 })), 'abate-1986')
})

test('personDoc throws a descriptive error for an unknown mainClub', () => {
  assert.throws(
    () => personDoc(personOf({ mainClub: 'missing-club' }), ratingOf(), null, new Set(['milan-1899'])),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /mainClub/)
      assert.match(error.message, /missing-club/)
      assert.match(error.message, /club file/)
      return true
    },
  )
})
