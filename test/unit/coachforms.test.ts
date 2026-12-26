// Unit tests for the formation helpers of scripts/lib/coachforms.ts: parsing a judge's answer, merging, ranking by
// years and reading and writing research/coach-formations.json.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  FORMATIONS,
  MAX_FORMATIONS,
  isFormation,
  mergeFormations,
  parseFormations,
  rankByYears,
  readFormationFile,
  writeFormationFile,
} from '../../scripts/lib/coachforms.ts'

test('FORMATIONS lists the 25 formations in order and isFormation accepts only those', () => {
  assert.equal(FORMATIONS.length, 25)
  assert.equal(new Set(FORMATIONS).size, 25)
  assert.equal(MAX_FORMATIONS, 5)
  for (const value of FORMATIONS) assert.equal(isFormation(value), true)
  for (const value of ['9-9-9', '', 442, null, undefined, {}]) assert.equal(isFormation(value), false)
})

test('parseFormations keeps valid formations once in order and ignores off-list and malformed answers', () => {
  assert.deepEqual(
    parseFormations({ formations: ['4-4-2', '9-9-9', '4-4-2', 3, '3-5-2', '4-3-3'] }),
    ['4-4-2', '3-5-2', '4-3-3'],
  )
  for (const answer of [null, '4-4-2', [], {}, { formations: '4-4-2' }, { formations: null }]) {
    assert.deepEqual(parseFormations(answer), [])
  }
})

test('mergeFormations keeps current first, adds found without repeats, drops invalid and respects the cap', () => {
  assert.deepEqual(
    mergeFormations(
      ['4-3-3', '4-3-3', '9-9-9', '4-4-2'],
      ['4-4-2', '3-5-2', 'bad', '4-3-3', '5-3-2'],
    ),
    ['4-3-3', '4-4-2', '3-5-2', '5-3-2'],
  )
  assert.deepEqual(mergeFormations(['4-4-2'], ['4-3-3', '3-5-2'], 2), ['4-4-2', '4-3-3'])
  assert.deepEqual(mergeFormations(['4-4-2', '4-3-3'], [], 1), ['4-4-2'])
  assert.deepEqual(mergeFormations(['4-4-2'], ['4-3-3'], 0), [])
  const many = mergeFormations([], FORMATIONS)
  assert.equal(many.length, MAX_FORMATIONS)
  assert.deepEqual(many, FORMATIONS.slice(0, MAX_FORMATIONS))
})

test('rankByYears sums years/(1 + position), orders by score, breaks ties by first appearance and drops invalid', () => {
  const answers = [
    { years: 10, formations: ['4-4-2', '3-5-2'] },
    { years: 5, formations: ['3-5-2', '4-3-3', '9-9-9'] },
  ]
  // 4-4-2: 10; 3-5-2: 5 + 5 = 10 (tie, 4-4-2 appeared first); 4-3-3: 5 / 2 = 2.5
  assert.deepEqual(rankByYears(answers), ['4-4-2', '3-5-2', '4-3-3'])
  assert.deepEqual(rankByYears([]), [])
})

test('readFormationFile and writeFormationFile round trip with sorted ids and a trailing newline', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coachforms-'))
  try {
    const file = path.join(dir, 'coach-formations.json')
    assert.deepEqual(readFormationFile(file), {})

    const data = {
      'zidane-1972': { formations: ['4-3-3', '4-2-3-1'], methods: ['interview'] },
      'abate-1986': { formations: ['4-4-2'], methods: ['copied'], copiedFrom: 'zidane-1972' },
    }
    writeFormationFile(file, data)
    const text = fs.readFileSync(file, 'utf8')
    assert.ok(text.endsWith('\n'))
    assert.equal(text, `${JSON.stringify({ 'abate-1986': data['abate-1986'], 'zidane-1972': data['zidane-1972'] }, null, 2)}\n`)
    assert.deepEqual(readFormationFile(file), data)
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readFormationFile throws naming the id for malformed files and entries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coachforms-'))
  try {
    const file = path.join(dir, 'coach-formations.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))

    write([])
    assert.throws(() => readFormationFile(file), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /JSON object/)
      return true
    })

    for (const entry of [
      { formations: ['9-9-9'], methods: ['interview'] },
      { formations: ['4-4-2', '4-4-2'], methods: ['interview'] },
      { formations: '4-4-2', methods: ['interview'] },
      { formations: ['4-4-2'], methods: ['interview', 7] },
      { formations: ['4-4-2'], methods: 'interview' },
      'not an object',
    ]) {
      write({ 'coach-x': entry })
      assert.throws(() => readFormationFile(file), (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /coach-x/)
        return true
      })
    }
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})
