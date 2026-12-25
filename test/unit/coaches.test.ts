// Unit tests for the pure coach helpers: spells from consecutive seasons at a club.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spellsOf } from '../../scripts/lib/coaches.ts'

test('spellsOf groups a run of three consecutive seasons', () => {
  assert.deepEqual(
    spellsOf([
      { club: 'a', season: '1990-91' },
      { club: 'a', season: '1991-92' },
      { club: 'a', season: '1992-93' },
    ]),
    [{ team: 'a', from: 1990, to: 1993 }],
  )
})

test('spellsOf splits a return after a gap into two spells', () => {
  assert.deepEqual(
    spellsOf([
      { club: 'a', season: '1990-91' },
      { club: 'a', season: '1992-93' },
    ]),
    [
      { team: 'a', from: 1990, to: 1991 },
      { team: 'a', from: 1992, to: 1993 },
    ],
  )
})

test('spellsOf keeps two clubs in the same season as two spells', () => {
  assert.deepEqual(
    spellsOf([
      { club: 'a', season: '1995-96' },
      { club: 'b', season: '1995-96' },
    ]),
    [
      { team: 'a', from: 1995, to: 1996 },
      { team: 'b', from: 1995, to: 1996 },
    ],
  )
})

test('spellsOf counts a season listed twice once', () => {
  assert.deepEqual(
    spellsOf([
      { club: 'a', season: '1995-96' },
      { club: 'a', season: '1995-96' },
    ]),
    [{ team: 'a', from: 1995, to: 1996 }],
  )
})

test('spellsOf sorts an unsorted input by from then team', () => {
  assert.deepEqual(
    spellsOf([
      { club: 'b', season: '2001-02' },
      { club: 'a', season: '2000-01' },
      { club: 'a', season: '2001-02' },
      { club: 'b', season: '1990-91' },
    ]),
    [
      { team: 'b', from: 1990, to: 1991 },
      { team: 'a', from: 2000, to: 2002 },
      { team: 'b', from: 2001, to: 2002 },
    ],
  )
})

test('spellsOf crosses the century boundary', () => {
  assert.deepEqual(spellsOf([{ club: 'a', season: '1999-00' }]), [{ team: 'a', from: 1999, to: 2000 }])
  assert.deepEqual(
    spellsOf([
      { club: 'a', season: '1999-00' },
      { club: 'a', season: '2000-01' },
    ]),
    [{ team: 'a', from: 1999, to: 2001 }],
  )
})
