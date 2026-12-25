// Unit tests for scripts/rerate-changed.ts: which persons count as changed between two builds of persons.json and
// the move of their old rating lines into the superseded file.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { applyMove, changedIds } from '../../scripts/rerate-changed.ts'
import type { Doc } from '../../scripts/lib/almanac.ts'

type Lookup = (id: string) => { name: string; seasons: ReadonlySet<string> } | undefined

function lookupOf(clubs: Record<string, { name?: string; seasons?: string[] }>): Lookup {
  return (id) => {
    const club = clubs[id]
    if (!club) return undefined
    return { name: club.name ?? id, seasons: new Set(club.seasons ?? []) }
  }
}

function personOf(id: string, overrides: Doc = {}): Doc {
  return {
    id,
    name: { known: `Player ${id}` },
    born: 1970,
    nationality: 'ITA',
    role: 'forward',
    bSeasons: 1,
    career: [{ season: '1995/96', club: 'club-a', apps: 10, goals: 2 }],
    ...overrides,
  }
}

const clubs = lookupOf({ 'club-a': { name: 'Club A', seasons: ['1995-96'] } })

test('an unchanged person is not returned', () => {
  const before = [personOf('p1')]
  const after = [personOf('p1')]
  assert.deepEqual(changedIds(before, after, clubs, clubs), [])
})

test('a person with one more career row is returned', () => {
  const before = [personOf('p1')]
  const after = [
    personOf('p1', {
      career: [
        { season: '1995/96', club: 'club-a', apps: 10, goals: 2 },
        { season: '1996/97', club: 'club-a', apps: 20, goals: 3 },
      ],
    }),
  ]
  assert.deepEqual(changedIds(before, after, clubs, clubs), ['p1'])
})

test('a person whose club gained a season in the after lookup is returned', () => {
  const before = [personOf('p1')]
  const after = [personOf('p1')]
  const beforeLookup = lookupOf({ 'club-a': { name: 'Club A', seasons: [] } })
  assert.deepEqual(changedIds(before, after, beforeLookup, clubs), ['p1'])
})

test('a person only in after is not returned', () => {
  const before = [personOf('p1')]
  const after = [personOf('p1'), personOf('p2')]
  assert.deepEqual(changedIds(before, after, clubs, clubs), [])
})

test('applyMove moves matching rating lines to the superseded file and leaves the rest in order', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serie-b-rerate-'))
  try {
    const ratingsFile = path.join(dir, 'ratings.jsonl')
    const supersededFile = path.join(dir, 'ratings-superseded.jsonl')
    const lineA = JSON.stringify({ id: 'a', model: 'm', stature: 100 })
    const lineB = JSON.stringify({ id: 'b', model: 'm', stature: 120 })
    const lineC = JSON.stringify({ id: 'c', model: 'm', stature: 140 })
    fs.writeFileSync(ratingsFile, `${lineA}\n${lineB}\n${lineC}\n`)

    assert.equal(applyMove(['b'], ratingsFile, supersededFile), 1)
    assert.equal(fs.readFileSync(ratingsFile, 'utf8'), `${lineA}\n${lineC}\n`)
    assert.equal(fs.readFileSync(supersededFile, 'utf8'), `${lineB}\n`)

    assert.equal(applyMove(['b'], ratingsFile, supersededFile), 0)
    assert.equal(fs.readFileSync(ratingsFile, 'utf8'), `${lineA}\n${lineC}\n`)
    assert.equal(fs.readFileSync(supersededFile, 'utf8'), `${lineB}\n`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
