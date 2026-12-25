// Unit tests for the pure career helpers: the format's season label across a century, Serie B rows plus P54 club
// spells with the roster table winning and duplicate spells kept, mainClub by seasons then appearances then first
// season, and the role from roster letters with Wikidata as fallback.
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCareer, mainClubOf, roleOf, seasonLabel } from '../../scripts/lib/career.ts'

test('seasonLabel writes a two-year season and crosses a century', () => {
  assert.equal(seasonLabel(1998), '1998/99')
  assert.equal(seasonLabel(1999), '1999/00')
  assert.equal(seasonLabel(2000), '2000/01')
  assert.equal(seasonLabel(2025), '2025/26')
})

test('buildCareer keeps Serie B rows, expands spells, skips covered seasons and keeps duplicate spells', () => {
  const rows = buildCareer({
    serieB: [{ season: '1993/94', club: 'brescia', apps: 30, goals: 9 }],
    spells: [
      { teamQid: 'Q1', label: 'Club A', startYear: 1992, endYear: 1995 },
      { teamQid: 'Q2', label: 'Club B', startYear: 1993, endYear: 1994 },
      { teamQid: 'Q3', label: 'Club C', startYear: 1990, endYear: null },
      { teamQid: 'Q4', label: 'Club D', startYear: 1991, endYear: 1991 },
      { teamQid: 'Q5', label: 'No Start', startYear: null, endYear: 2000 },
      { teamQid: 'Q1', label: 'Club A', startYear: 1994, endYear: 1995 },
    ],
    clubOfTeam: (qid) => ({ Q1: 'club-a', Q2: 'club-b' } as Record<string, string>)[qid],
  })
  assert.deepEqual(rows, [
    { season: '1990/91', clubName: 'Club C' },
    { season: '1991/92', clubName: 'Club D' },
    { season: '1992/93', club: 'club-a' },
    { season: '1993/94', club: 'brescia', apps: 30, goals: 9 },
    { season: '1994/95', club: 'club-a' },
    { season: '1994/95', club: 'club-a' },
  ])
  for (const row of rows.filter((r) => r.season !== '1993/94')) {
    assert.equal(row.apps, undefined)
    assert.equal(row.goals, undefined)
    assert.equal(row.conceded, undefined)
  }
})

test('buildCareer expands a spell across the century and keeps a one-year spell as one season', () => {
  const rows = buildCareer({
    serieB: [],
    spells: [
      { teamQid: 'Q1', label: 'Club A', startYear: 1999, endYear: 2001 },
      { teamQid: 'Q2', label: 'Club B', startYear: 2005, endYear: 2005 },
    ],
    clubOfTeam: () => undefined,
  })
  assert.deepEqual(rows, [
    { season: '1999/00', clubName: 'Club A' },
    { season: '2000/01', clubName: 'Club A' },
    { season: '2005/06', clubName: 'Club B' },
  ])
})

test('buildCareer lets a Serie B season win over a spell at another club', () => {
  const rows = buildCareer({
    serieB: [{ season: '1993/94', club: 'brescia' }],
    spells: [{ teamQid: 'Q2', label: 'Club B', startYear: 1993, endYear: 1995 }],
    clubOfTeam: () => 'club-b',
  })
  assert.deepEqual(rows, [
    { season: '1993/94', club: 'brescia' },
    { season: '1994/95', club: 'club-b' },
  ])
})

test('mainClubOf picks most Serie B seasons, then appearances, then the earlier first season', () => {
  assert.equal(
    mainClubOf([
      { season: '1995/96', club: 'a' },
      { season: '1996/97', club: 'a' },
      { season: '1997/98', club: 'a' },
      { season: '1995/96', club: 'b' },
      { season: '1996/97', club: 'b' },
    ]),
    'a',
  )
  assert.equal(
    mainClubOf([
      { season: '1995/96', club: 'a', apps: 10 },
      { season: '1996/97', club: 'a', apps: 5 },
      { season: '1995/96', club: 'b', apps: 20 },
      { season: '1996/97', club: 'b' },
    ]),
    'b',
  )
  assert.equal(
    mainClubOf([
      { season: '1990/91', club: 'a', apps: 10 },
      { season: '1995/96', club: 'a', apps: 10 },
      { season: '1991/92', club: 'b', apps: 10 },
      { season: '1992/93', club: 'b', apps: 10 },
    ]),
    'a',
  )
})

test('mainClubOf counts a season once when the same club has two rows in it', () => {
  assert.equal(
    mainClubOf([
      { season: '2000/01', club: 'a' },
      { season: '2000/01', club: 'a' },
      { season: '2001/02', club: 'a' },
      { season: '1999/00', club: 'b' },
      { season: '2000/01', club: 'b' },
      { season: '2001/02', club: 'b' },
    ]),
    'b',
  )
  assert.equal(mainClubOf([]), null)
})

test('roleOf takes the roster majority, breaks ties by first letter and falls back to Wikidata', () => {
  assert.deepEqual(roleOf({ roster: ['D', 'C', 'C', 'D'], wikidata: 'MID' }), {
    role: 'defender',
    roleRoster: 'defender',
    roleWikidata: 'midfielder',
  })
  assert.deepEqual(roleOf({ roster: ['C', 'C', 'D'], wikidata: 'FWD' }), {
    role: 'midfielder',
    roleRoster: 'midfielder',
    roleWikidata: 'forward',
  })
  assert.deepEqual(roleOf({ roster: [], wikidata: 'GK' }), {
    role: 'goalkeeper',
    roleRoster: null,
    roleWikidata: 'goalkeeper',
  })
  assert.deepEqual(roleOf({ roster: ['ATT', 'A'], wikidata: null }), {
    role: 'forward',
    roleRoster: 'forward',
    roleWikidata: null,
  })
  assert.deepEqual(roleOf({ roster: [], wikidata: null }), { role: null, roleRoster: null, roleWikidata: null })
})

test('buildCareer ignores a spell dated before 1900 and keeps a normal spell', () => {
  const rows = buildCareer({
    serieB: [],
    spells: [
      { teamQid: 'Q1', label: 'Club A', startYear: 19, endYear: 19 },
      { teamQid: 'Q2', label: 'Club B', startYear: 2000, endYear: 2002 },
    ],
    clubOfTeam: () => undefined,
  })
  assert.deepEqual(rows, [
    { season: '2000/01', clubName: 'Club B' },
    { season: '2001/02', clubName: 'Club B' },
  ])
})

test('buildCareer drops goals and conceded that come without appearances', () => {
  const rows = buildCareer({
    serieB: [
      { season: '1988/89', club: 'reggina', goals: 4 },
      { season: '1989/90', club: 'reggina', conceded: 3 },
      { season: '1990/91', club: 'reggina', apps: 22, goals: 0 },
    ],
    spells: [],
    clubOfTeam: () => undefined,
  })
  assert.deepEqual(rows, [
    { season: '1988/89', club: 'reggina' },
    { season: '1989/90', club: 'reggina' },
    { season: '1990/91', club: 'reggina', apps: 22, goals: 0 },
  ])
})
