// Unit tests for the pure person document builder of scripts/write-people.ts: a legend copies only name and appearance
// from the sibling file, a non-legend takes height only when valid, sources come from q, and a missing mainClub fails.
import test from 'node:test'
import assert from 'node:assert/strict'
import { coachOnlyDoc, coachProfile, personDoc, siblingIdOf } from '../../scripts/write-people.ts'
import { starsOf, type Doc } from '../../scripts/lib/almanac.ts'
import { GK_CORE, gkKeepingForStature } from '../../scripts/lib/anchors.ts'
import { CHARACTERISTICS } from '../../scripts/lib/coachstyles.ts'
import type { PositionFix } from '../../scripts/lib/positionfix.ts'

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

test('personDoc levels a goalkeeper on the current keeping rule without touching the other groups', () => {
  const goalkeeping = Object.fromEntries(
    [...GK_CORE, 'parrying', 'distribution', 'sweeping', 'penaltySaving'].map((a) => [a, 99]),
  )
  const rating = ratingOf({ mainPosition: 'GK', stature: 156, attributes: { ...ratingOf().attributes, goalkeeping } })
  const doc = personDoc(personOf({ role: 'goalkeeper' }), rating, null, new Set(['milan-1899']))
  const out = doc.player.attributes
  const mean = GK_CORE.reduce((sum, a) => sum + starsOf(out.goalkeeping[a]), 0) / GK_CORE.length
  assert.ok(Math.abs(mean - gkKeepingForStature(4.5)) <= 0.25, `mean ${mean} should be near ${gkKeepingForStature(4.5)}`)
  for (const group of ['technical', 'physical', 'mental', 'tactical', 'intangibles']) {
    assert.deepEqual(out[group], rating.attributes[group])
  }
})

test('personDoc leaves a goalkeeper already inside his stature band unchanged', () => {
  const goalkeeping = Object.fromEntries(
    [...GK_CORE, 'parrying', 'distribution', 'sweeping', 'penaltySaving'].map((a) => [a, 194]),
  )
  for (const a of GK_CORE.slice(0, 2)) goalkeeping[a] = 213
  const rating = ratingOf({ mainPosition: 'GK', stature: 156, attributes: { ...ratingOf().attributes, goalkeeping } })
  const doc = personDoc(personOf({ role: 'goalkeeper' }), rating, null, new Set(['milan-1899']))
  assert.deepEqual(doc.player.attributes.goalkeeping, goalkeeping)
})

test('personDoc keeps a defender\'s goalkeeping values', () => {
  const goalkeeping = Object.fromEntries(
    [...GK_CORE, 'parrying', 'distribution', 'sweeping', 'penaltySaving'].map((a) => [a, 7]),
  )
  const rating = ratingOf({ attributes: { ...ratingOf().attributes, goalkeeping } })
  const doc = personDoc(personOf(), rating, null, new Set(['milan-1899']))
  assert.deepEqual(doc.player.attributes.goalkeeping, goalkeeping)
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

function coachOf(overrides: Doc = {}): Doc {
  return {
    id: 'abate-1986',
    q: 'Q213007',
    itwiki: 'Ignazio Abate',
    name: { known: 'Ignazio Abate' },
    born: 1986,
    nationality: 'ITA',
    player: true,
    seasons: [],
    spells: [
      { team: 'milan-1899', from: 2011, to: 2013 },
      { team: 'piacenza-1919', from: 2015, to: 2016 },
    ],
    ...overrides,
  }
}

function coachRatingOf(overrides: Doc = {}): Doc {
  return {
    id: 'abate-1986',
    model: 'fake-model',
    at: '2026-01-01T00:00:00.000Z',
    statureScore: 3.5,
    stature: 118,
    ...overrides,
  }
}

test('coachProfile copies the stature and each spell as team, from and to in the order given', () => {
  const coach = coachOf({
    spells: [
      { team: 'piacenza-1919', from: 2015, to: 2016, caretaker: true },
      { team: 'milan-1899', from: 2011, to: 2013 },
    ],
  })
  const profile = coachProfile(coach, coachRatingOf(), new Set(['milan-1899', 'piacenza-1919']))
  assert.deepEqual(profile, {
    stature: 118,
    spells: [
      { team: 'piacenza-1919', from: 2015, to: 2016 },
      { team: 'milan-1899', from: 2011, to: 2013 },
    ],
  })
})

test('coachProfile throws a descriptive error for a missing club, a reversed spell or no spells', () => {
  const clubIds = new Set(['milan-1899'])
  assert.throws(
    () => coachProfile(coachOf({ spells: [{ team: 'missing-club', from: 2000, to: 2001 }] }), coachRatingOf(), clubIds),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /abate-1986/)
      assert.match(error.message, /missing-club/)
      assert.match(error.message, /club file/)
      return true
    },
  )
  assert.throws(
    () => coachProfile(coachOf({ spells: [{ team: 'milan-1899', from: 2001, to: 2000 }] }), coachRatingOf(), clubIds),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /abate-1986/)
      assert.match(error.message, /2001/)
      assert.match(error.message, /2000/)
      return true
    },
  )
  for (const spells of [[], undefined]) {
    assert.throws(
      () => coachProfile(coachOf({ spells }), coachRatingOf(), clubIds),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /abate-1986/)
        assert.match(error.message, /spells/)
        return true
      },
    )
  }
})

test('coachOnlyDoc builds a person document with the coach profile, no player, and died only when present', () => {
  const spells = [{ team: 'milan-1899', from: 2011, to: 2013 }]
  const withDied = coachOnlyDoc(
    coachOf({ player: false, name: { known: 'Adelmo Capelli', full: 'Adelmo Capelli' }, born: 1937, died: 1999, spells }),
    coachRatingOf({ stature: 80 }),
    new Set(['milan-1899']),
  )
  assert.deepEqual(withDied, {
    name: { known: 'Adelmo Capelli', full: 'Adelmo Capelli' },
    born: '1937',
    died: '1999',
    nationality: 'ITA',
    coach: { stature: 80, spells },
    sources: [{ type: 'wikidata', reference: 'Q213007' }],
  })
  assert.ok(!('player' in withDied))

  const withoutDied = coachOnlyDoc(
    coachOf({ player: false, name: { known: 'Adelmo Capelli' }, born: 1937, spells }),
    coachRatingOf({ stature: 80 }),
    new Set(['milan-1899']),
  )
  assert.deepEqual(withoutDied, {
    name: { known: 'Adelmo Capelli' },
    born: '1937',
    nationality: 'ITA',
    coach: { stature: 80, spells },
    sources: [{ type: 'wikidata', reference: 'Q213007' }],
  })
  assert.ok(!('died' in withoutDied))
})

test('personDoc adds the coach profile after player only when given', () => {
  const coach = coachProfile(coachOf(), coachRatingOf(), new Set(['milan-1899', 'piacenza-1919']))
  const withCoach = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']), coach)
  assert.deepEqual(withCoach.coach, coach)
  const keys = Object.keys(withCoach)
  assert.equal(keys.indexOf('coach'), keys.indexOf('player') + 1)

  const withoutCoach = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']))
  assert.ok(!('coach' in withoutCoach))
})

test('coachProfile and coachOnlyDoc write the formations in order with the first as formation', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const spells = [
    { team: 'milan-1899', from: 2011, to: 2013 },
    { team: 'piacenza-1919', from: 2015, to: 2016 },
  ]
  const formations = ['4-3-3', '3-5-2', '4-4-2']
  assert.deepEqual(coachProfile(coachOf(), coachRatingOf(), clubIds, formations), {
    stature: 118,
    formation: '4-3-3',
    otherFormations: ['3-5-2', '4-4-2'],
    spells,
  })
  const doc = coachOnlyDoc(coachOf({ player: false }), coachRatingOf(), clubIds, formations)
  assert.deepEqual(doc.coach, {
    stature: 118,
    formation: '4-3-3',
    otherFormations: ['3-5-2', '4-4-2'],
    spells,
  })
})

test('one formation gives formation and no otherFormations', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const profile = coachProfile(coachOf(), coachRatingOf(), clubIds, ['4-2-3-1'])
  assert.deepEqual(profile, {
    stature: 118,
    formation: '4-2-3-1',
    spells: [
      { team: 'milan-1899', from: 2011, to: 2013 },
      { team: 'piacenza-1919', from: 2015, to: 2016 },
    ],
  })
  assert.ok(!('otherFormations' in profile))
  const doc = coachOnlyDoc(coachOf({ player: false }), coachRatingOf(), clubIds, ['4-2-3-1'])
  assert.equal(doc.coach.formation, '4-2-3-1')
  assert.ok(!('otherFormations' in doc.coach))
})

test('coachProfile and coachOnlyDoc throw for an off-list or repeated formation', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  for (const formations of [['9-9-9'], ['4-4-2', '4-4-2']]) {
    for (const build of [
      () => coachProfile(coachOf(), coachRatingOf(), clubIds, formations),
      () => coachOnlyDoc(coachOf({ player: false }), coachRatingOf(), clubIds, formations),
    ]) {
      assert.throws(build, (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /abate-1986/)
        assert.match(error.message, /formations/)
        return true
      })
    }
  }
})

test('no formations leaves coachProfile and coachOnlyDoc exactly as before', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const spells = [
    { team: 'milan-1899', from: 2011, to: 2013 },
    { team: 'piacenza-1919', from: 2015, to: 2016 },
  ]
  const expected = { stature: 118, spells }
  for (const formations of [undefined, []]) {
    const profile = coachProfile(coachOf(), coachRatingOf(), clubIds, formations)
    assert.deepEqual(profile, expected)
    assert.ok(!('formation' in profile))
    assert.ok(!('otherFormations' in profile))
    const doc = coachOnlyDoc(coachOf({ player: false }), coachRatingOf(), clubIds, formations)
    assert.deepEqual(doc.coach, expected)
    assert.ok(!('formation' in doc.coach))
    assert.ok(!('otherFormations' in doc.coach))
  }
})

function characteristicsOf(overrides: Doc = {}): Doc {
  return {
    motivating: 1,
    developing: -1,
    reading: 2,
    discipline: 0,
    mentality: 4,
    passingStyle: 2,
    lineHeight: 3,
    pressing: 5,
    width: 1,
    tempo: 3,
    ...overrides,
  }
}

test('coachProfile and coachOnlyDoc write characteristics in format order after formations and before spells', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const spells = [
    { team: 'milan-1899', from: 2011, to: 2013 },
    { team: 'piacenza-1919', from: 2015, to: 2016 },
  ]
  const characteristics = characteristicsOf()
  const expected = {
    tempo: 3,
    width: 1,
    pressing: 5,
    lineHeight: 3,
    passingStyle: 2,
    mentality: 4,
    discipline: 0,
    reading: 2,
    developing: -1,
    motivating: 1,
  }
  const profile = coachProfile(coachOf(), coachRatingOf(), clubIds, ['4-3-3', '3-5-2'], characteristics)
  assert.deepEqual(Object.keys(profile), ['stature', 'formation', 'otherFormations', 'characteristics', 'spells'])
  assert.deepEqual(Object.keys(profile.characteristics), [...CHARACTERISTICS])
  assert.deepEqual(profile.characteristics, expected)
  assert.deepEqual(profile.spells, spells)

  const noFormation = coachProfile(coachOf(), coachRatingOf(), clubIds, undefined, characteristics)
  assert.deepEqual(Object.keys(noFormation), ['stature', 'characteristics', 'spells'])
  assert.deepEqual(noFormation.characteristics, expected)

  const doc = coachOnlyDoc(coachOf({ player: false }), coachRatingOf(), clubIds, ['4-3-3'], 'ABC', characteristics)
  assert.deepEqual(Object.keys(doc.coach), ['stature', 'formation', 'characteristics', 'spells'])
  assert.deepEqual(doc.coach.characteristics, expected)
  assert.equal(doc.extensions.footballReborn.dnaCode, 'ABC')
})

test('coachProfile and coachOnlyDoc throw for missing, unknown or out-of-range characteristics', () => {
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const missing = characteristicsOf()
  delete missing.motivating
  const cases: unknown[] = [
    'not an object',
    characteristicsOf({ tempo: 6 }),
    characteristicsOf({ reading: -3 }),
    characteristicsOf({ width: 2.5 }),
    characteristicsOf({ unknown: 1 }),
    missing,
  ]
  for (const characteristics of cases) {
    for (const build of [
      () => coachProfile(coachOf(), coachRatingOf(), clubIds, ['4-3-3'], characteristics as Doc),
      () =>
        coachOnlyDoc(
          coachOf({ player: false }),
          coachRatingOf(),
          clubIds,
          ['4-3-3'],
          undefined,
          characteristics as Doc,
        ),
    ]) {
      assert.throws(build, (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /abate-1986/)
        assert.match(error.message, /characteristics/)
        return true
      })
    }
  }
})

test('personDoc applies a position fix over the rating main, role and other positions', () => {
  const fix: PositionFix = {
    mainPosition: 'CDM',
    role: 'midfielder',
    otherPositions: [
      { position: 'CMF', level: 3 },
      { position: 'CDF', level: 2 },
    ],
    methods: ['review'],
  }
  const doc = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']), undefined, fix)
  assert.equal(doc.player.mainPosition, 'CDM')
  assert.equal(doc.player.role, 'midfielder')
  assert.deepEqual(doc.player.otherPositions, [
    { position: 'CMF', level: 3 },
    { position: 'CDF', level: 2 },
  ])
  // levelledAttributes still receives the person's original role
  assert.deepEqual(doc.player.attributes, ratingOf().attributes)
})

test('personDoc omits otherPositions when the fix has none and leaves the doc as before without a fix', () => {
  for (const otherPositions of [undefined, []]) {
    const fix: PositionFix = { mainPosition: 'CDM', role: 'midfielder', methods: ['review'] }
    if (otherPositions) fix.otherPositions = otherPositions
    const doc = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']), undefined, fix)
    assert.equal(doc.player.mainPosition, 'CDM')
    assert.equal(doc.player.role, 'midfielder')
    assert.ok(!('otherPositions' in doc.player))
  }
  const plain = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']))
  assert.equal(plain.player.mainPosition, ratingOf().mainPosition)
  assert.equal(plain.player.role, 'defender')
  assert.ok(!('otherPositions' in plain.player))
  const withNull = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']), undefined, null)
  assert.deepEqual(withNull, plain)
})

test('personDoc throws for a position fix on a goalkeeper person or a goalkeeper main', () => {
  const fix: PositionFix = { mainPosition: 'CDM', role: 'midfielder', methods: ['review'] }
  const clubIds = new Set(['milan-1899'])
  const cases: Doc[][] = [
    [personOf({ role: 'goalkeeper' }), ratingOf({ mainPosition: 'CDF' })],
    [personOf(), ratingOf({ mainPosition: 'GK' })],
    [personOf({ role: 'goalkeeper' }), ratingOf({ mainPosition: 'GK' })],
  ]
  for (const [person, rating] of cases) {
    assert.throws(
      () => personDoc(person, rating, null, clubIds, undefined, fix),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.equal(error.message, 'person abate-1986: position fix on a goalkeeper')
        return true
      },
    )
  }
})

test('personDoc sets the role to the line of the rated main position when there is no position fix', () => {
  const person = { id: 'ada-1990', name: { known: 'Ada' }, role: 'forward', mainClub: 'club-a', career: [] }
  const rating = { mainPosition: 'CAM', foot: 'right', stature: 80, primeYear: 2015, attributes: {} }
  const doc = personDoc(person, rating, null)
  assert.equal(doc.player.mainPosition, 'CAM')
  assert.equal(doc.player.role, 'midfielder')
})

test('personDoc adds a skin tone to an appearance with height, keeping the height', () => {
  const doc = personDoc(personOf({ height: 180 }), ratingOf(), null, new Set(['milan-1899']), undefined, undefined, {
    tone: 'dark',
    from: 'photo',
  })
  assert.deepEqual(doc.appearance, { height: 180, skinTone: 'dark' })
})

test('personDoc creates an appearance when a skin tone is set and there is no height', () => {
  const doc = personDoc(personOf({ height: undefined }), ratingOf(), null, new Set(['milan-1899']), undefined, undefined, {
    tone: 'medium',
    from: 'model',
  })
  assert.deepEqual(doc.appearance, { skinTone: 'medium' })
})

test('personDoc keeps the skin tone copied from the sibling legend unless the entry is the owner\'s', () => {
  const person = personOf({ legend: true })
  const copied = personDoc(person, ratingOf(), siblingLegend, new Set(['milan-1899']), undefined, undefined, {
    tone: 'dark',
    from: 'photo',
  })
  assert.deepEqual(copied.appearance, siblingLegend.appearance)
  assert.equal(copied.appearance.skinTone, 'light')

  const overridden = personDoc(person, ratingOf(), siblingLegend, new Set(['milan-1899']), undefined, undefined, {
    tone: 'dark',
    from: 'owner',
  })
  assert.deepEqual(overridden.appearance, { ...siblingLegend.appearance, skinTone: 'dark' })
})

test('personDoc adds extensions.footballReborn.dnaCode only when the id has one', () => {
  const doc = personDoc(personOf(), ratingOf(), null, new Set(['milan-1899']), undefined, undefined, undefined, 'ABC')
  assert.deepEqual(doc.extensions, { footballReborn: { dnaCode: 'ABC' } })

  for (const dnaCode of [undefined, null, '']) {
    const plain = personDoc(
      personOf(),
      ratingOf(),
      null,
      new Set(['milan-1899']),
      undefined,
      undefined,
      undefined,
      dnaCode,
    )
    assert.ok(!('extensions' in plain), `dnaCode ${String(dnaCode)} must leave extensions out`)
  }
})

test('coachOnlyDoc adds extensions.footballReborn.dnaCode only when the id has one', () => {
  const coach = coachOf({ player: false, name: { known: 'Adelmo Capelli' }, born: 1937 })
  const clubIds = new Set(['milan-1899', 'piacenza-1919'])
  const doc = coachOnlyDoc(coach, coachRatingOf({ stature: 80 }), clubIds, undefined, 'CAP')
  assert.deepEqual(doc.extensions, { footballReborn: { dnaCode: 'CAP' } })

  for (const dnaCode of [undefined, null, '']) {
    const plain = coachOnlyDoc(coach, coachRatingOf({ stature: 80 }), clubIds, undefined, dnaCode)
    assert.ok(!('extensions' in plain), `dnaCode ${String(dnaCode)} must leave extensions out`)
  }
})
