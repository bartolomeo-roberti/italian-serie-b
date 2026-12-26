// Unit tests for the career review helpers: chunked queue lines with club names and texts, fixes from judged
// answers with validation, and inputs left untouched.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CHUNK, buildLines, fixesFromAnswers } from '../../scripts/lib/careerreview.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

const forbidden = ['transfer', 'markt'].join('')

const makePerson = (career: Doc[], id = 'ada-1990'): Doc => ({
  id,
  name: { known: id === 'ada-1990' ? 'Ada Lovelace' : 'Bob Brown' },
  born: id === 'ada-1990' ? 1990 : 1991,
  nationality: id === 'ada-1990' ? 'ITA' : 'FRA',
  career,
})

test('buildLines chunks the rows without apps by 40 and keeps the original row indexes', () => {
  assert.equal(CHUNK, 40)
  const career: Doc[] = Array.from({ length: 42 }, () => ({ season: '2000/01', club: 'club-a' }))
  const lines = buildLines(makePerson(career), () => 'Club A')
  assert.equal(lines.length, 2)
  assert.deepEqual(
    lines.map((line) => line.key),
    ['career:ada-1990:0', 'career:ada-1990:1'],
  )
  assert.ok(lines[0].search.includes('0: 2000/01 Club A'))
  assert.ok(lines[0].search.includes('39: 2000/01 Club A'))
  assert.ok(!lines[0].search.includes('40: 2000/01 Club A'))
  assert.ok(lines[1].search.includes('40: 2000/01 Club A'))
  assert.ok(lines[1].search.includes('41: 2000/01 Club A'))
  assert.ok(!lines[1].search.includes('42: 2000/01 Club A'))
  assert.ok(lines[1].judge.includes('40: 2000/01 Club A\n41: 2000/01 Club A'))
})

test('buildLines indexes rows by their place in the career, not by their place among the empty rows', () => {
  const career: Doc[] = [
    { season: '2001/02', club: 'club-a' },
    { season: '2002/03', club: 'club-a', apps: 10, goals: 2 },
    { season: '2003/04', club: 'club-a' },
  ]
  const [line] = buildLines(makePerson(career), () => 'Club A')
  assert.equal(line.key, 'career:ada-1990:0')
  assert.ok(line.search.includes('\n0: 2001/02 Club A'))
  assert.ok(line.search.includes('\n2: 2003/04 Club A'))
  assert.ok(!line.search.includes('\n1: '))
})

test('buildLines names club rows from the club lookup, falls back to the id, and uses clubName rows', () => {
  const career: Doc[] = [
    { season: '2001/02', club: 'club-a' },
    { season: '2002/03', club: 'missing-club' },
    { season: '2003/04', clubName: 'Named FC' },
    { season: '2004/05', club: 'club-a', apps: 12, goals: 1 },
  ]
  const lines = buildLines(makePerson(career), (id) => (id === 'club-a' ? 'Club A' : undefined))
  assert.equal(lines.length, 1)
  const [line] = lines
  assert.ok(line.search.includes('0: 2001/02 Club A'))
  assert.ok(line.search.includes('1: 2002/03 missing-club'))
  assert.ok(line.search.includes('2: 2003/04 Named FC'))
  assert.ok(!line.search.includes('3: '))
})

test('buildLines returns no lines when every row has apps or the career is empty', () => {
  const filled: Doc[] = [{ season: '2001/02', club: 'club-a', apps: 12, goals: 1 }]
  assert.deepEqual(buildLines(makePerson(filled), () => 'Club A'), [])
  assert.deepEqual(buildLines(makePerson([]), () => 'Club A'), [])
})

test('buildLines texts name the player and rows and avoid the forbidden site name', () => {
  const career: Doc[] = [
    { season: '1999/00', club: 'club-a' },
    { season: '2000/01', clubName: 'Other FC' },
  ]
  const [line] = buildLines(makePerson(career), () => 'Club A')
  const who = 'Ada Lovelace (born 1990, ITA)'
  for (const text of [line.search, line.judge]) {
    assert.ok(text.includes(who))
    assert.ok(text.includes('0: 1999/00 Club A'))
    assert.ok(text.includes('1: 2000/01 Other FC'))
    assert.ok(!text.toLowerCase().includes(forbidden))
  }
  assert.ok(line.search.includes('Wikipedia'))
  assert.ok(line.search.startsWith('Season-by-season career statistics of the footballer '))
  assert.ok(line.judge.includes('Reply only JSON: {"rows":{"<row number>":{"apps":n or null,"goals":n or null}}}.'))
})

test('fixesFromAnswers accepts good rows, valid goals including zero, and the 70-app boundary', () => {
  const ada = makePerson([
    { season: '2001/02', club: 'club-a' },
    { season: '2002/03', club: 'club-a', apps: 10, goals: 2 },
    { season: '2003/04', clubName: 'Named FC' },
    { season: '2004/05', club: 'club-a' },
  ])
  const bob = makePerson([{ season: '2000/01', club: 'club-b' }], 'bob-1991')
  const persons: Record<string, Doc> = { 'ada-1990': ada, 'bob-1991': bob }
  const answers = [
    {
      key: 'career:ada-1990:0',
      answer: {
        rows: {
          '0': { apps: 25, goals: 7 },
          '1': { apps: 20, goals: 2 },
          '2': { apps: 30, goals: 0 },
          '3': { apps: 70, goals: 10 },
        },
      },
    },
    { key: 'career:bob-1991:3', answer: { rows: { '0': { apps: 12, goals: 3 } } } },
  ]
  assert.deepEqual(fixesFromAnswers(answers, persons), [
    { id: 'ada-1990', row: 0, season: '2001/02', apps: 25, goals: 7 },
    { id: 'ada-1990', row: 2, season: '2003/04', apps: 30, goals: 0 },
    { id: 'ada-1990', row: 3, season: '2004/05', apps: 70, goals: 10 },
    { id: 'bob-1991', row: 0, season: '2000/01', apps: 12, goals: 3 },
  ])
})

test('fixesFromAnswers rejects bad apps and drops goals outside 0 to apps', () => {
  const career: Doc[] = Array.from({ length: 8 }, (_, index) => ({ season: `200${index}/01`, club: 'club-a' }))
  const persons: Record<string, Doc> = { 'ada-1990': makePerson(career) }
  const answers = [
    {
      key: 'career:ada-1990:0',
      answer: {
        rows: {
          '0': { apps: 0, goals: 0 },
          '1': { apps: 71, goals: 2 },
          '2': { apps: 12.5, goals: 1 },
          '3': { apps: '12', goals: 1 },
          '4': { apps: null, goals: 1 },
          '5': { apps: 10, goals: 11 },
          '6': { apps: 10, goals: 1.5 },
          '7': { apps: 10, goals: -1 },
        },
      },
    },
  ]
  const fixes = fixesFromAnswers(answers, persons)
  assert.deepEqual(fixes, [
    { id: 'ada-1990', row: 5, season: '2005/01', apps: 10 },
    { id: 'ada-1990', row: 6, season: '2006/01', apps: 10 },
    { id: 'ada-1990', row: 7, season: '2007/01', apps: 10 },
  ])
  for (const fix of fixes) assert.ok(!('goals' in fix))
})

test('fixesFromAnswers ignores null, malformed answers, bad keys, out-of-range rows and unknown ids', () => {
  const persons: Record<string, Doc> = {
    'ada-1990': makePerson([
      { season: '2001/02', club: 'club-a' },
      { season: '2002/03', club: 'club-a' },
    ]),
  }
  const answers = [
    { key: 'career:ada-1990:0', answer: null },
    { key: 'career:ada-1990:0' },
    { key: 'career:ada-1990:0', answer: 'nope' },
    { key: 'career:ada-1990:0', answer: { rows: null } },
    { key: 'career:ada-1990:0', answer: { rows: [] } },
    { key: 'career:ada-1990:0', answer: { rows: { '0': null } } },
    { key: 'career:ada-1990:0', answer: { rows: { '0': { apps: null, goals: 1 } } } },
    { key: 'career:ada-1990:0', answer: { rows: { '2': { apps: 10 } } } },
    { key: 'career:ada-1990:0', answer: { rows: { '-1': { apps: 10 } } } },
    { key: 'career:ada-1990:0', answer: { rows: { '1.5': { apps: 10 } } } },
    { key: 'career:ada-1990:0', answer: { rows: { '01': { apps: 10 } } } },
    { key: 'career:ada-1990:0', answer: { rows: { x: { apps: 10 } } } },
    { key: 'career:unknown:0', answer: { rows: { '0': { apps: 10 } } } },
    { key: 'pos:ada-1990', answer: { rows: { '0': { apps: 10 } } } },
    { key: 'other:ada-1990:0', answer: { rows: { '0': { apps: 10 } } } },
    { key: 'career:ada-1990', answer: { rows: { '0': { apps: 10 } } } },
    { key: 'career:ada-1990:0:extra', answer: { rows: { '0': { apps: 10 } } } },
  ]
  assert.deepEqual(fixesFromAnswers(answers, persons), [])
})

test('buildLines and fixesFromAnswers do not mutate their inputs', () => {
  const career: Doc[] = [
    { season: '2001/02', club: 'club-a' },
    { season: '2002/03', club: 'club-a', apps: 10, goals: 2 },
    { season: '2003/04', clubName: 'Named FC' },
  ]
  const person = makePerson(career)
  const persons: Record<string, Doc> = { 'ada-1990': person }
  const answers = [
    { key: 'career:ada-1990:0', answer: { rows: { '0': { apps: 25, goals: 7 }, '2': { apps: 30, goals: 0 } } } },
  ]
  const personBefore = structuredClone(person)
  const personsBefore = structuredClone(persons)
  const answersBefore = structuredClone(answers)
  const lines = buildLines(person, () => 'Club A')
  assert.equal(lines.length, 1)
  const fixes = fixesFromAnswers(answers, persons)
  assert.equal(fixes.length, 2)
  assert.deepEqual(person, personBefore)
  assert.deepEqual(persons, personsBefore)
  assert.deepEqual(answers, answersBefore)
})

test('fixesFromAnswers ignores a row of a season that starts after 2025, which is still being played', () => {
  const persons = { 'ada-1990': makePerson([{ season: '2025/26', clubName: 'A' }, { season: '2026/27', clubName: 'B' }]) }
  const answers = [{ key: 'career:ada-1990:0', answer: { rows: { '0': { apps: 20, goals: 1 }, '1': { apps: 9, goals: 0 } } } }]
  assert.deepEqual(fixesFromAnswers(answers, persons), [{ id: 'ada-1990', row: 0, season: '2025/26', apps: 20, goals: 1 }])
})
