// Conformance adapter: reads specs/INDEX.tsv and every area TSV, checks the spec layout and registry consistency,
// then runs each row's registered check over the almanac on disk and reports each spec id as a test.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readAlmanac, type Doc } from '../../scripts/lib/almanac.ts'
import { readSpreadTarget } from '../../scripts/lib/spread.ts'
import { CHECKS } from '../checks/index.ts'

const MAX_ROWS = 40
const INDEX = path.join(ROOT, 'specs', 'INDEX.tsv')

interface IndexEntry {
  path: string
  scope: string
  rows: number
}

interface SpecRow {
  id: string
  when: string
  expect: string
  file: string
  dec?: string
  area: string
}

function readTsv(file: string): string[][] {
  return fs
    .readFileSync(file, 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => line.split('\t'))
}

function readIndex(): IndexEntry[] {
  const [header, ...rows] = readTsv(INDEX)
  assert.deepEqual(header, ['path', 'scope', 'rows'], 'specs/INDEX.tsv header must be path, scope, rows')
  return rows.map((cols, i) => {
    assert.ok(cols.length === 3, `specs/INDEX.tsv row ${i + 2} must have 3 columns`)
    const count = Number(cols[2])
    assert.ok(Number.isInteger(count) && count >= 0, `specs/INDEX.tsv row ${i + 2} rows is not a count`)
    return { path: cols[0], scope: cols[1], rows: count }
  })
}

function readArea(file: string): SpecRow[] {
  const [header, ...rows] = readTsv(file)
  assert.deepEqual(header.slice(0, 4), ['id', 'when', 'expect', 'file'], `${path.relative(ROOT, file)} header must be id, when, expect, file`)
  return rows.map((cols, i) => {
    assert.ok(cols.length === 4 || cols.length === 5, `${path.relative(ROOT, file)} row ${i + 2} must have 4 or 5 columns`)
    return {
      id: cols[0],
      when: cols[1],
      expect: cols[2],
      file: cols[3],
      ...(cols[4] !== undefined ? { dec: cols[4] } : {}),
      area: path.relative(ROOT, file),
    }
  })
}

const index = readIndex()
const areaRows = new Map<string, SpecRow[]>()
for (const entry of index) {
  const full = path.resolve(ROOT, entry.path)
  areaRows.set(entry.path, fs.existsSync(full) ? readArea(full) : [])
}
const allRows = index.flatMap((entry) => areaRows.get(entry.path) ?? [])
const researchPeopleFile = path.join(ROOT, 'research', 'persons.json')
const researchPeople = fs.existsSync(researchPeopleFile)
  ? (JSON.parse(fs.readFileSync(researchPeopleFile, 'utf8')) as Doc[])
  : []
const researchPilotRatingsFile = path.join(ROOT, 'research', 'pilot-ratings.json')
const researchPilotRatings = fs.existsSync(researchPilotRatingsFile)
  ? (JSON.parse(fs.readFileSync(researchPilotRatingsFile, 'utf8')) as Doc)
  : undefined
const researchCoachesFile = path.join(ROOT, 'research', 'coaches.json')
const researchCoaches = fs.existsSync(researchCoachesFile)
  ? (JSON.parse(fs.readFileSync(researchCoachesFile, 'utf8')) as Doc[])
  : undefined
const researchSpreadTargetFile = path.join(ROOT, 'research', 'spread-target.json')
const researchSpreadTarget = fs.existsSync(researchSpreadTargetFile)
  ? readSpreadTarget(researchSpreadTargetFile)
  : undefined
const peopleDir = path.join(ROOT, 'people')
const people = new Map<string, Doc>()
if (fs.existsSync(peopleDir)) {
  for (const file of fs.readdirSync(peopleDir).filter((name) => name.endsWith('.json')).sort()) {
    people.set(file.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(peopleDir, file), 'utf8')) as Doc)
  }
}
const almanac = { ...readAlmanac(ROOT), people, researchPeople, researchPilotRatings, researchCoaches, researchSpreadTarget }

test('every area file named by specs/INDEX.tsv exists', () => {
  for (const entry of index) {
    assert.ok(fs.existsSync(path.resolve(ROOT, entry.path)), `missing area file ${entry.path}`)
  }
})

test('every area file has the row count specs/INDEX.tsv gives', () => {
  for (const entry of index) {
    const rows = areaRows.get(entry.path) ?? []
    assert.equal(rows.length, entry.rows, `${entry.path} has ${rows.length} rows, index says ${entry.rows}`)
  }
})

test('spec ids are globally unique', () => {
  const seen = new Map<string, string>()
  for (const row of allRows) {
    assert.ok(!seen.has(row.id), `duplicate spec id ${row.id} in ${seen.get(row.id)} and ${row.area}`)
    seen.set(row.id, row.area)
  }
})

test('every spec row has a registered check', () => {
  for (const row of allRows) {
    assert.ok(Object.hasOwn(CHECKS, row.id), `${row.area} row ${row.id} has no registered check`)
  }
})

test('every registered check has a spec row', () => {
  const ids = new Set(allRows.map((row) => row.id))
  for (const id of Object.keys(CHECKS)) {
    assert.ok(ids.has(id), `registered check ${id} has no spec row`)
  }
})

test('no area file holds more than 40 rows', () => {
  for (const entry of index) {
    const rows = areaRows.get(entry.path) ?? []
    assert.ok(rows.length <= MAX_ROWS, `${entry.path} holds ${rows.length} rows, at most ${MAX_ROWS}`)
  }
})

for (const row of allRows) {
  test(row.id, () => {
    const runner = CHECKS[row.id]
    assert.ok(runner, `${row.id} has no registered check`)
    const failures = runner(almanac)
    assert.deepEqual(failures, [], `${row.id} failed:\n${failures.join('\n')}`)
  })
}
