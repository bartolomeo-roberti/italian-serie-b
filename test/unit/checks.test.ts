// Unit tests for the spec checks, proving each one can fail on bad fixtures: a club whose id disagrees with its
// name, a club outside Italy or with a bad area, a source of another type, a wikipedia source with a bad URL, and a
// person whose mainClub or career club is missing, or a row holding both club and clubName.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkClubId, checkClubCountryArea, checkMainClubAreas, checkManifestAreas } from '../checks/clubs.ts'
import { checkCoachFiles, checkCoachFormations, checkCoachProfile } from '../checks/coaches.ts'
import {
  checkCareerFigures,
  checkCareerRange,
  checkMainClubInRange,
  checkPerson,
  checkPlayerPositions,
  checkRatings,
  checkSkinTones,
  checkStatureCounts,
} from '../checks/players.ts'
import { checkSourceEntry } from '../checks/sources.ts'
import { CHECKS } from '../checks/index.ts'
import { SUBATTRIBUTES } from '../../scripts/lib/dna.ts'

test('CLB-001 rejects a club whose id disagrees with its name', () => {
  const club = { name: 'Right FC', founded: '1900', country: 'ITA' }
  const failures = checkClubId('wrong-1900', club)
  assert.ok(failures.length > 0, 'expected the id check to fail')
})

test('CLB-001 accepts the slug and year, and the slug alone when no year is known', () => {
  assert.deepEqual(checkClubId('right-fc-1900', { name: 'Right FC', founded: '1900' }), [])
  assert.deepEqual(checkClubId('right-fc', { name: 'Right FC' }), [])
})

test('CLB-002 rejects a club outside Italy or with an unknown area', () => {
  const foreign = { name: 'Away FC', country: 'FRA', area: 'north' }
  assert.ok(checkClubCountryArea(foreign).length > 0, 'expected the country check to fail')
  const badArea = { name: 'Home FC', country: 'ITA', area: 'west' }
  assert.ok(checkClubCountryArea(badArea).length > 0, 'expected the area check to fail')
  const good = { name: 'Home FC', country: 'ITA', area: 'centre' }
  assert.deepEqual(checkClubCountryArea(good), [])
})

test('GAM-001 accepts a person whose club has an area', () => {
  const clubs = new Map([['right-fc-1900', { area: 'north' }]])
  const people = new Map([['a-1990', { player: { mainClub: 'right-fc-1900' } }]])
  assert.deepEqual(checkMainClubAreas(people, clubs), [])
})

test('GAM-001 rejects a person naming a club that is not in clubs', () => {
  const clubs = new Map([['right-fc-1900', { area: 'north' }]])
  const people = new Map([['a-1990', { player: { mainClub: 'missing-club' } }]])
  const failures = checkMainClubAreas(people, clubs)
  assert.equal(failures.length, 1)
  assert.ok(failures[0].includes('people/a-1990.json'), failures[0])
  assert.ok(failures[0].includes('missing-club'), failures[0])
})

test('GAM-001 rejects a person whose club has no area', () => {
  const clubs = new Map([['right-fc-1900', {}]])
  const people = new Map([['a-1990', { player: { mainClub: 'right-fc-1900' } }]])
  assert.ok(checkMainClubAreas(people, clubs).length > 0, 'expected the area check to fail')
})

const manifestAreas = [
  { id: 'north', name: 'Northern League' },
  { id: 'centre', name: 'Central League' },
  { id: 'south-islands', name: 'Southern and Island League' },
]

test('MAN-001 accepts the three areas at 1.2', () => {
  assert.deepEqual(checkManifestAreas({ formatVersion: '1.2', areas: manifestAreas }), [])
})

test('MAN-001 rejects version 1.1', () => {
  assert.ok(checkManifestAreas({ formatVersion: '1.1', areas: manifestAreas }).length > 0)
})

test('MAN-001 rejects a missing areas list', () => {
  assert.ok(checkManifestAreas({ formatVersion: '1.2' }).length > 0)
})

test('MAN-001 rejects a wrong area name', () => {
  const areas = manifestAreas.map((area) => (area.id === 'centre' ? { ...area, name: 'Central' } : area))
  assert.ok(checkManifestAreas({ formatVersion: '1.2', areas }).length > 0)
})

test('MAN-001 rejects a fourth area', () => {
  const areas = [...manifestAreas, { id: 'west', name: 'Western League' }]
  assert.ok(checkManifestAreas({ formatVersion: '1.2', areas }).length > 0)
})

test('SEC-001 rejects a source of a type other than wikidata and wikipedia', () => {
  const failures = checkSourceEntry({ type: 'statistics-site', reference: 'https://stats.example/x' })
  assert.ok(failures.length > 0, 'expected the source type check to fail')
})

test('SEC-001 rejects a wikipedia source with a bad URL', () => {
  const failures = checkSourceEntry({ type: 'wikipedia', reference: 'http://example.org/wiki/Club' })
  assert.ok(failures.length > 0, 'expected the wikipedia URL check to fail')
  assert.ok(checkSourceEntry({ type: 'wikipedia', reference: 'not a url' }).length > 0)
})

test('SEC-001 accepts a Wikidata Q-number and a https en/it Wikipedia link', () => {
  assert.deepEqual(checkSourceEntry({ type: 'wikidata', reference: 'Q12345' }), [])
  assert.deepEqual(checkSourceEntry({ type: 'wikipedia', reference: 'https://en.wikipedia.org/wiki/Right_FC' }), [])
  assert.deepEqual(checkSourceEntry({ type: 'wikipedia', reference: 'https://it.wikipedia.org/wiki/Right_FC' }), [])
})

test('PLY-001 rejects a person whose mainClub is not a club file', () => {
  const clubIds = new Set(['right-fc-1900'])
  const person = { id: 'a-1990', mainClub: 'missing-club', career: [] }
  assert.ok(checkPerson(person, clubIds).length > 0, 'expected the mainClub check to fail')
  assert.deepEqual(checkPerson({ id: 'a-1990', mainClub: 'right-fc-1900', career: [] }, clubIds), [])
})

test('PLY-001 rejects a career row naming a missing club', () => {
  const clubIds = new Set(['right-fc-1900'])
  const person = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '1998/99', club: 'missing-club' }] }
  assert.ok(checkPerson(person, clubIds).length > 0, 'expected the career club check to fail')
})

test('PLY-001 rejects a career row with both club and clubName', () => {
  const clubIds = new Set(['right-fc-1900'])
  const person = {
    id: 'a-1990',
    mainClub: 'right-fc-1900',
    career: [{ season: '1998/99', club: 'right-fc-1900', clubName: 'Some Club' }],
  }
  assert.ok(checkPerson(person, clubIds).length > 0, 'expected the one-of check to fail')
  const valid = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '1998/99', clubName: 'Some Club' }] }
  assert.deepEqual(checkPerson(valid, clubIds), [])
})

test('CAR-001 rejects goals without apps', () => {
  const person = { id: 'a-1990', career: [{ season: '1998/99', clubName: 'Some Club', goals: 2 }] }
  assert.ok(checkCareerFigures(person).length > 0, 'expected goals without apps to fail')
})

test('CAR-001 rejects a negative apps value', () => {
  const person = { id: 'a-1990', career: [{ season: '1998/99', clubName: 'Some Club', apps: -1, goals: 0 }] }
  assert.ok(checkCareerFigures(person).length > 0, 'expected negative apps to fail')
})

test('CAR-001 rejects a career row with both club and clubName', () => {
  const person = {
    id: 'a-1990',
    career: [{ season: '1998/99', club: 'right-fc-1900', clubName: 'Some Club', apps: 1, goals: 0 }],
  }
  assert.ok(checkCareerFigures(person).length > 0, 'expected both club and clubName to fail')
})

test('CAR-001 accepts valid figures and a row with only apps', () => {
  assert.deepEqual(
    checkCareerFigures({ id: 'a-1990', career: [{ season: '1998/99', clubName: 'Some Club', apps: 3, goals: 1 }] }),
    [],
  )
  assert.deepEqual(checkCareerFigures({ id: 'a-1990', career: [{ season: '1998/99', clubName: 'Some Club', apps: 0 }] }), [])
})

test('CAR-002 accepts a main club with a row in range', () => {
  const research = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '1998/99', club: 'right-fc-1900' }] }
  assert.deepEqual(checkMainClubInRange(research), [])
  const published = {
    id: 'a-1990',
    player: { mainClub: 'right-fc-1900', career: [{ season: '1952-53', club: 'right-fc-1900' }] },
  }
  assert.deepEqual(checkMainClubInRange(published), [])
})

test('CAR-002 rejects a main club whose only rows are before 1948', () => {
  const person = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '1947/48', club: 'right-fc-1900' }] }
  const failures = checkMainClubInRange(person)
  assert.equal(failures.length, 1)
  assert.ok(failures[0].includes('right-fc-1900'), failures[0])
})

test('CAR-002 rejects a main club with no row', () => {
  const person = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '1998/99', club: 'other-club' }] }
  const failures = checkMainClubInRange(person)
  assert.equal(failures.length, 1)
  assert.ok(failures[0].includes('right-fc-1900'), failures[0])
})

test('CAR-002 reads a research season written 2014/15', () => {
  const person = { id: 'a-1990', mainClub: 'right-fc-1900', career: [{ season: '2014/15', club: 'right-fc-1900' }] }
  assert.deepEqual(checkMainClubInRange(person), [])
})

test('PLY-001 accepts a format person file with mainClub and career under player', () => {
  const clubIds = new Set(['right-fc-1900'])
  const person = {
    id: 'a-1990',
    player: { mainClub: 'right-fc-1900', career: [{ season: '1998/99', club: 'right-fc-1900' }] },
  }
  assert.deepEqual(checkPerson(person, clubIds), [])
  const bad = {
    id: 'a-1990',
    player: { mainClub: 'missing-club', career: [{ season: '1998/99', club: 'missing-club' }] },
  }
  assert.ok(checkPerson(bad, clubIds).length > 0, 'expected a nested missing club to fail')
})

function validRatings(): Record<string, number> {
  return Object.fromEntries(SUBATTRIBUTES.map((attr) => [attr, 137]))
}

test('RAT-001 accepts a person or pilot row whose stature and 60 attributes are MIDPOINTS', () => {
  const attributes = validRatings()
  assert.deepEqual(checkRatings({ player: { stature: 137, attributes } }), [])
  assert.deepEqual(checkRatings({ rows: [{ id: 'a-1990', stature: 137, attributes }] }), [])
})

test('RAT-001 rejects a value 100', () => {
  const attributes = validRatings()
  attributes.ballControl = 100
  assert.ok(checkRatings({ player: { stature: 137, attributes } }).length > 0, 'expected value 100 to fail')
  assert.ok(checkRatings({ rows: [{ id: 'a-1990', stature: 100, attributes: validRatings() }] }).length > 0)
})

test('RAT-001 rejects a missing attribute', () => {
  const attributes = validRatings()
  delete attributes.ballControl
  assert.ok(checkRatings({ player: { stature: 137, attributes } }).length > 0, 'expected a missing attribute to fail')
})

function staturePeople(counts: Record<string, number>, stature = 128) {
  const people: { player: { role: string; stature: number } }[] = []
  for (const [role, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) people.push({ player: { role, stature } })
  }
  return people
}

test('PLY-002 passes with no people and with the full target per role', () => {
  assert.deepEqual(checkStatureCounts([]), [])
  assert.deepEqual(
    checkStatureCounts(staturePeople({ goalkeeper: 204, defender: 528, midfielder: 535, forward: 387 })),
    [],
  )
})

test('PLY-002 rejects a set short of one role target and names the role and counts', () => {
  const failures = checkStatureCounts(staturePeople({ goalkeeper: 204, defender: 527, midfielder: 535, forward: 387 }))
  assert.equal(failures.length, 1)
  assert.ok(failures[0].includes('defender'), failures[0])
  assert.ok(failures[0].includes('527'), failures[0])
  assert.ok(failures[0].includes('528'), failures[0])

  const belowThreshold = staturePeople({ goalkeeper: 204, defender: 528, midfielder: 535, forward: 387 })
  belowThreshold[0].player.stature = 127
  const offGrid = checkStatureCounts(belowThreshold)
  assert.equal(offGrid.length, 1)
  assert.ok(offGrid[0].includes('goalkeeper'), offGrid[0])
})

function validCoachDoc(coach: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: { known: 'Coach' },
    born: '1940',
    nationality: 'ITA',
    coach: {
      stature: 137,
      spells: [
        { team: 'right-fc-1900', from: 1990, to: 1993 },
        { team: 'right-fc-1900', from: 2000, to: 2001 },
      ],
      ...coach,
    },
  }
}

test('COA-001 accepts a valid coach profile and a person without a coach profile', () => {
  const clubIds = new Set(['right-fc-1900'])
  assert.deepEqual(checkCoachProfile(validCoachDoc(), clubIds), [])
  assert.deepEqual(checkCoachProfile({ name: { known: 'Player' }, player: {} }, clubIds), [])
})

test('COA-001 reports an off-grid stature and a coach with no spells', () => {
  const clubIds = new Set(['right-fc-1900'])
  const offGrid = checkCoachProfile(validCoachDoc({ stature: 100 }), clubIds)
  assert.equal(offGrid.length, 1)
  assert.ok(offGrid[0].includes('stature'), offGrid[0])

  const noSpells = checkCoachProfile(validCoachDoc({ spells: [] }), clubIds)
  assert.equal(noSpells.length, 1)
  assert.ok(noSpells[0].includes('spells'), noSpells[0])
})

test('COA-001 reports a missing club, a reversed spell, a year outside 1948 to 2026 and a caretaker spell', () => {
  const clubIds = new Set(['right-fc-1900'])
  const missingClub = checkCoachProfile(
    validCoachDoc({ spells: [{ team: 'missing-club', from: 1990, to: 1991 }] }),
    clubIds,
  )
  assert.equal(missingClub.length, 1)
  assert.ok(missingClub[0].includes('missing-club'), missingClub[0])

  const reversed = checkCoachProfile(
    validCoachDoc({ spells: [{ team: 'right-fc-1900', from: 2001, to: 2000 }] }),
    clubIds,
  )
  assert.equal(reversed.length, 1)
  assert.ok(reversed[0].includes('2001') && reversed[0].includes('2000'), reversed[0])

  const early = checkCoachProfile(
    validCoachDoc({ spells: [{ team: 'right-fc-1900', from: 1947, to: 1948 }] }),
    clubIds,
  )
  assert.equal(early.length, 1)
  assert.ok(early[0].includes('1947') && early[0].includes('1948 to 2026'), early[0])

  const late = checkCoachProfile(
    validCoachDoc({ spells: [{ team: 'right-fc-1900', from: 2026, to: 2027 }] }),
    clubIds,
  )
  assert.equal(late.length, 1)
  assert.ok(late[0].includes('2027') && late[0].includes('1948 to 2026'), late[0])

  const caretaker = checkCoachProfile(
    validCoachDoc({ spells: [{ team: 'right-fc-1900', from: 1990, to: 1991, caretaker: true }] }),
    clubIds,
  )
  assert.equal(caretaker.length, 1)
  assert.ok(caretaker[0].includes('caretaker'), caretaker[0])
})

test('COA-002 reports a missing people file and a file without a coach profile', () => {
  const coaches = [{ id: 'a-1940' }, { id: 'b-1950' }, { id: 'c-1960' }]
  const people = new Map([
    ['a-1940', { coach: { stature: 137, spells: [] } }],
    ['b-1950', { name: { known: 'No Coach' } }],
  ])
  const failures = checkCoachFiles(coaches, people)
  assert.equal(failures.length, 2)
  assert.ok(!failures.some((problem) => problem.includes('a-1940')), failures.join('\n'))
  assert.ok(
    failures.some((problem) => problem.includes('people/b-1950.json') && problem.includes('no coach profile')),
    failures.join('\n'),
  )
  assert.ok(
    failures.some((problem) => problem.includes('people/c-1960.json') && problem.includes('missing')),
    failures.join('\n'),
  )
})

test('COA-003 accepts valid formations and a person without a coach profile', () => {
  assert.deepEqual(checkCoachFormations({ coach: {} }), [])
  assert.deepEqual(checkCoachFormations({ coach: { formation: '4-4-2' } }), [])
  assert.deepEqual(
    checkCoachFormations({ coach: { formation: '4-4-2', otherFormations: ['4-3-3', '3-5-2', '4-2-3-1', '3-4-3'] } }),
    [],
  )
  assert.deepEqual(checkCoachFormations({ name: { known: 'Player' }, player: {} }), [])
})

test('COA-003 rejects a repeat, an unknown formation and otherFormations without formation', () => {
  const repeated = checkCoachFormations({ coach: { formation: '4-4-2', otherFormations: ['4-4-2'] } })
  assert.ok(repeated.length > 0, 'expected a repeated formation to fail')

  const unknown = checkCoachFormations({ coach: { formation: '9-9-9' } })
  assert.ok(unknown.length > 0, 'expected an unknown formation to fail')

  const othersOnly = checkCoachFormations({ coach: { otherFormations: ['4-4-2'] } })
  assert.ok(othersOnly.length > 0, 'expected otherFormations without formation to fail')
})

test('PLY-003 accepts valid positions and a person without a player profile', () => {
  assert.deepEqual(checkPlayerPositions({ player: { role: 'forward', mainPosition: 'CFW' } }), [])
  assert.deepEqual(
    checkPlayerPositions({
      player: { role: 'defender', mainPosition: 'CDF', otherPositions: [{ position: 'RDF', level: 3 }] },
    }),
    [],
  )
  assert.deepEqual(checkPlayerPositions({ player: { role: 'goalkeeper', mainPosition: 'GK' } }), [])
  assert.deepEqual(checkPlayerPositions({ coach: { stature: 137 } }), [])
})

test('PLY-003 rejects a role not matching the main position line', () => {
  const failures = checkPlayerPositions({ player: { role: 'forward', mainPosition: 'CDF' } })
  assert.ok(failures.length > 0, 'expected the role line check to fail')
})

test('PLY-003 rejects an other position equal to the main, GK in otherPositions and a repeat', () => {
  const equalMain = checkPlayerPositions({
    player: { role: 'defender', mainPosition: 'CDF', otherPositions: [{ position: 'CDF', level: 2 }] },
  })
  assert.ok(equalMain.length > 0, 'expected the main position repeat to fail')

  const goalkeeper = checkPlayerPositions({
    player: { role: 'defender', mainPosition: 'CDF', otherPositions: [{ position: 'GK', level: 2 }] },
  })
  assert.ok(goalkeeper.length > 0, 'expected GK in otherPositions to fail')

  const repeated = checkPlayerPositions({
    player: {
      role: 'defender',
      mainPosition: 'CDF',
      otherPositions: [
        { position: 'RDF', level: 2 },
        { position: 'RDF', level: 3 },
      ],
    },
  })
  assert.ok(repeated.length > 0, 'expected a repeated other position to fail')
})

test('PLY-003 rejects a goalkeeper with otherPositions', () => {
  const failures = checkPlayerPositions({
    player: { role: 'goalkeeper', mainPosition: 'GK', otherPositions: [{ position: 'CDF', level: 2 }] },
  })
  assert.ok(failures.length > 0, 'expected a goalkeeper with otherPositions to fail')
})

test('PLY-003 rejects levels 0, 5 and 2.5', () => {
  for (const level of [0, 5, 2.5]) {
    const failures = checkPlayerPositions({
      player: { role: 'defender', mainPosition: 'CDF', otherPositions: [{ position: 'RDF', level }] },
    })
    assert.ok(failures.length > 0, `expected level ${level} to fail`)
  }
})

test('CAR-003 accepts seasons to 2026 and apps from 0 to 70, and a person without a player profile', () => {
  assert.deepEqual(
    checkCareerRange({
      player: {
        career: [
          { season: '2024/25', clubName: 'Some Club', apps: 0 },
          { season: '2025/26', clubName: 'Some Club', apps: 70 },
          { season: '2026/27', clubName: 'Some Club' },
          { season: '2023/24', clubName: 'Some Club' },
        ],
      },
    }),
    [],
  )
  assert.deepEqual(checkCareerRange({ coach: { stature: 137 } }), [])
})

test('CAR-003 rejects a season starting after 2026 and apps over 70', () => {
  const late = checkCareerRange({ player: { career: [{ season: '2027/28', clubName: 'Some Club', apps: 1 }] } })
  assert.ok(late.length > 0, 'expected a 2027/28 row to fail')

  const manyApps = checkCareerRange({ player: { career: [{ season: '2024/25', clubName: 'Some Club', apps: 71 }] } })
  assert.ok(manyApps.length > 0, 'expected apps 71 to fail')
})

test('PLY-004 accepts every one of the five tones and a person without a player profile', () => {
  for (const tone of ['very-light', 'light', 'medium', 'dark', 'very-dark']) {
    assert.deepEqual(checkSkinTones({ appearance: { skinTone: tone }, player: {} }), [], tone)
  }
  assert.deepEqual(checkSkinTones({ coach: { stature: 137 } }), [])
})

test('PLY-004 rejects a missing and an unknown skin tone', () => {
  assert.ok(checkSkinTones({ appearance: { height: 180 }, player: {} }).length > 0, 'expected missing tone to fail')
  assert.ok(checkSkinTones({ player: {} }).length > 0, 'expected missing appearance to fail')
  assert.ok(checkSkinTones({ appearance: { skinTone: 'pale' }, player: {} }).length > 0, 'expected unknown tone to fail')
})

test('the player checks skip a person who is a coach and never a player', () => {
  const coach = { name: { known: 'A Coach' }, born: '1950', nationality: 'ITA', coach: { stature: 137, spells: [{ team: 'x', from: 1990, to: 1991 }] } }
  const almanac = { manifest: {}, people: new Map([['a-coach-1950', coach]]), clubs: new Map() }
  for (const id of ['PLY-001', 'PLY-003', 'PLY-004', 'CAR-001', 'CAR-002', 'CAR-003', 'GAM-001']) {
    assert.deepEqual(CHECKS[id](almanac), [], id)
  }
})
