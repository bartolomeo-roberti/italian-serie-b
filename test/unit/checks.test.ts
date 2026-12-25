// Unit tests for the spec checks, proving each one can fail on bad fixtures: a club whose id disagrees with its
// name, a club outside Italy or with a bad area, a source of another type, a wikipedia source with a bad URL, and a
// person whose mainClub or career club is missing, or a row holding both club and clubName.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkClubId, checkClubCountryArea, checkMainClubAreas, checkManifestAreas } from '../checks/clubs.ts'
import {
  checkCareerFigures,
  checkMainClubInRange,
  checkPerson,
  checkRatings,
  checkStatureCounts,
} from '../checks/players.ts'
import { checkSourceEntry } from '../checks/sources.ts'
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
