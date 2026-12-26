// Unit tests for the career-row fixes: index-only fixes that never touch a row that already has apps or change
// season, club or clubName, and mainClub recomputation after a fix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyFixes, recomputeMainClub } from '../../scripts/lib/careerfix.ts'

test('applyFixes sets apps and goals only on named rows without apps and never changes the rest', () => {
  const persons = [
    {
      id: 'p1',
      mainClub: 'club-a',
      career: [
        { season: '1998/99', club: 'club-a' },
        { season: '1999/00', clubName: 'Other', apps: 5, goals: 1 },
      ],
    },
    { id: 'p2', career: [{ season: '2000/01', clubName: 'Third' }] },
  ]
  const fixes = [
    { id: 'p1', row: 0, season: '1998/99', apps: 12, goals: 3 },
    { id: 'p1', row: 1, season: '1999/00', apps: 99, goals: 99 },
    { id: 'p2', row: 0, season: '2000/01', apps: 7, goals: 0 },
  ]
  const out = applyFixes(persons, fixes)
  assert.equal(out.length, persons.length)
  assert.equal(out[0].career.length, persons[0].career.length)
  assert.deepEqual(out[0].career[0], { season: '1998/99', club: 'club-a', apps: 12, goals: 3 })
  assert.deepEqual(out[0].career[1], { season: '1999/00', clubName: 'Other', apps: 5, goals: 1 })
  assert.deepEqual(out[1].career[0], { season: '2000/01', clubName: 'Third', apps: 7, goals: 0 })
  assert.equal(out[0].career[0].season, '1998/99')
  assert.equal(out[0].career[0].club, 'club-a')
  assert.equal(persons[0].career[0].apps, undefined)
  assert.throws(() => applyFixes(persons, [{ id: 'p1', row: 0, season: '2001/02', apps: 1, goals: 0 }]))
  assert.throws(() => applyFixes(persons, [{ id: 'missing', row: 0, season: '1998/99', apps: 1, goals: 0 }]))
})

test('recomputeMainClub breaks a season tie by appearances and keeps a clear majority or a non-Serie-B mainClub', () => {
  const seasonsByClub = new Map<string, Set<string>>([
    ['club-a', new Set(['2010-11'])],
    ['club-b', new Set(['2011-12'])],
    ['club-c', new Set(['2009-10', '2010-11'])],
  ])
  const tied = {
    id: 'tied',
    mainClub: 'club-a',
    career: [
      { season: '2010/11', club: 'club-a' },
      { season: '2011/12', club: 'club-b', apps: 37, goals: 28 },
    ],
  }
  assert.equal(recomputeMainClub(tied, seasonsByClub), 'club-b')
  const majority = {
    id: 'majority',
    mainClub: 'club-c',
    career: [
      { season: '2009/10', club: 'club-c' },
      { season: '2010/11', club: 'club-c' },
      { season: '2011/12', club: 'club-b', apps: 37, goals: 28 },
    ],
  }
  assert.equal(recomputeMainClub(majority, seasonsByClub), 'club-c')
  const noSerieB = {
    id: 'no-serie-b',
    mainClub: 'club-a',
    career: [
      { season: '2010/11', clubName: 'Some Club' },
      { season: '2011/12', club: 'club-outside-serie-b' },
    ],
  }
  assert.equal(recomputeMainClub(noSerieB, seasonsByClub), 'club-a')
})
