// Unit tests for the DNA codes: letter mapping, surname extraction, candidate tiers, unique assignment, determinism,
// kept codes, the legend's preference, and the reader of research/dna-codes.json.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  assignCodes,
  candidatesOf,
  lettersOf,
  readDnaCodeFile,
  surnameOf,
  type DnaPerson,
} from '../../scripts/lib/dnacode.ts'

const OFFENSIVE = [
  'KKK',
  'GAY',
  'FAG',
  'CUL',
  'SEX',
  'ANO',
  'FIG',
  'NIG',
  'NAZ',
  'ASS',
  'TIT',
  'CAZ',
  'CUM',
  'PIS',
  'VAG',
]

const isSubsequence = (code: string, letters: string): boolean => {
  let at = 0
  for (const letter of letters) {
    if (letter === code[at]) at++
    if (at === code.length) return true
  }
  return at === code.length
}

const sortedEntries = (map: Map<string, string>): [string, string][] =>
  [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

test('lettersOf keeps only A-Z, removes accents and maps the letters outside A-Z', () => {
  assert.equal(lettersOf('Adaílton Martins Bolzan'), 'ADAILTONMARTINSBOLZAN')
  assert.equal(lettersOf('Øyvind Łukasz Đorđe'), 'OYVINDLUKASZDORDE')
  assert.equal(lettersOf('ßÆæıŒœÞþð'), 'SSAEAEIOEOETHTHD')
  assert.equal(lettersOf('Jean-François O’Neil'), 'JEANFRANCOISONEIL')
  assert.equal(lettersOf(''), '')
})

test('surnameOf takes family when present, else the last word with the particles before it', () => {
  assert.equal(surnameOf({ known: 'Franco Scoglio' }), 'Scoglio')
  assert.equal(surnameOf({ known: 'Paolo Di Canio' }), 'Di Canio')
  assert.equal(surnameOf({ known: 'Marco della Valle' }), 'della Valle')
  assert.equal(surnameOf({ known: 'Alessandro Del Piero' }), 'Del Piero')
  assert.equal(surnameOf({ known: 'Juan de la Cruz' }), 'de la Cruz')
  assert.equal(surnameOf({ known: 'Ignazio Abate', family: 'Abate' }), 'Abate')
  assert.equal(surnameOf({ known: 'Something Else', family: 'Di Lorenzo' }), 'Di Lorenzo')
})

test('candidatesOf is sorted by cost then code, with the first three surname letters at cost 0', () => {
  const candidates = candidatesOf({ known: 'Franco Scoglio' })
  assert.equal(candidates[0].code, 'SCO')
  assert.equal(candidates[0].cost, 0)
  assert.ok(candidates.some((candidate) => candidate.code === 'FSC'), 'expected the first-name initial code FSC')
  assert.ok(candidates.length <= 90)
  for (let i = 1; i < candidates.length; i++) {
    const before = candidates[i - 1]
    const after = candidates[i]
    assert.ok(
      before.cost < after.cost || (before.cost === after.cost && before.code < after.code),
      `${before.code} ${before.cost} must come before ${after.code} ${after.cost}`,
    )
  }
  for (const candidate of candidates) {
    assert.match(candidate.code, /^[A-Z]{3}$/)
    assert.ok(!(candidate.code[0] === candidate.code[1] && candidate.code[1] === candidate.code[2]))
    assert.ok(!OFFENSIVE.includes(candidate.code), `${candidate.code} must not be offensive`)
  }
})

test('candidatesOf never gives a triple letter or an offensive word', () => {
  for (const name of ['Kkk Kkk', 'Aaa Aaa', 'Ass Ass', 'Gay Gay', 'Sex Sex']) {
    for (const candidate of candidatesOf({ known: name })) {
      assert.ok(!(candidate.code[0] === candidate.code[1] && candidate.code[1] === candidate.code[2]), candidate.code)
      assert.ok(!OFFENSIVE.includes(candidate.code), candidate.code)
    }
  }
})

test('candidatesOf prefers the legend code only when it reads as the name', () => {
  const reads = candidatesOf({ known: 'Franco Scoglio' }, 'FSC')
  assert.equal(reads[0].code, 'FSC')
  assert.equal(reads[0].cost, -0.5)

  const surname = candidatesOf({ known: 'Franco Scoglio' }, 'SCO')
  assert.equal(surname[0].code, 'SCO')
  assert.equal(surname[0].cost, -0.5)

  const outside = candidatesOf({ known: 'Franco Scoglio' }, 'XYZ')
  assert.equal(outside[0].code, 'SCO')
  assert.ok(!outside.some((candidate) => candidate.code === 'XYZ'))

  const unsafe = candidatesOf({ known: 'Franco Scoglio' }, 'KKK')
  assert.ok(!unsafe.some((candidate) => candidate.code === 'KKK'))
})

test('candidatesOf reads accented names through lettersOf', () => {
  const candidates = candidatesOf({ known: 'Adrián Šimić' })
  assert.equal(candidates[0].code, 'SIM')
})

test('assignCodes gives Franco Scoglio alone SCO', () => {
  const codes = assignCodes([{ id: 'scoglio', name: { known: 'Franco Scoglio' }, weight: 1 }])
  assert.equal(codes.get('scoglio'), 'SCO')
})

test('assignCodes gives two Scoglio different codes made of their letters', () => {
  const people: DnaPerson[] = [
    { id: 'scoglio-a', name: { known: 'Franco Scoglio' }, weight: 1 },
    { id: 'scoglio-b', name: { known: 'Franco Scoglio' }, weight: 1 },
  ]
  const codes = assignCodes(people)
  const a = codes.get('scoglio-a')!
  const b = codes.get('scoglio-b')!
  assert.notEqual(a, b)
  for (const code of [a, b]) {
    assert.match(code, /^[A-Z]{3}$/)
    assert.ok(isSubsequence(code, 'FRANCOSCOGLIO'), `${code} must be made of the letters of the name`)
  }
})

test('assignCodes is unique, in form, without triple or offensive codes on many collisions', () => {
  const surnames = ['Scoglio', 'Rossi', 'Bianchi', 'Šimić', 'Østergaard', 'Ass', 'Kkk']
  const people: DnaPerson[] = []
  for (let i = 0; i < 140; i++) {
    const surname = surnames[i % surnames.length]
    people.push({
      id: `person-${String(i).padStart(3, '0')}`,
      name: { known: `Mario ${surname}` },
      weight: 1 + (i % 7) * 0.5,
    })
  }
  const codes = assignCodes(people)
  assert.equal(codes.size, people.length)
  const seen = new Set<string>()
  for (const person of people) {
    const code = codes.get(person.id)
    assert.ok(code, `missing code for ${person.id}`)
    assert.match(code, /^[A-Z]{3}$/)
    assert.ok(!(code[0] === code[1] && code[1] === code[2]), `triple code ${code}`)
    assert.ok(!OFFENSIVE.includes(code), `offensive code ${code}`)
    assert.ok(!seen.has(code), `repeated code ${code}`)
    seen.add(code)
  }
})

test('assignCodes is deterministic when the input is shuffled', () => {
  const people: DnaPerson[] = []
  for (let i = 0; i < 40; i++) {
    people.push({
      id: `p-${String(i).padStart(2, '0')}`,
      name: { known: `Franco ${i % 3 === 0 ? 'Scoglio' : i % 3 === 1 ? 'Rossi' : 'Bianchi'}` },
      legendCode: i % 5 === 0 ? 'FSC' : undefined,
      weight: 1 + (i % 4) * 0.75,
    })
  }
  const first = assignCodes(people)
  const shuffled = [...people].reverse()
  const second = assignCodes(shuffled)
  assert.deepEqual(sortedEntries(first), sortedEntries(second))
})

test('assignCodes keeps the kept codes unchanged and reserves them', () => {
  const people: DnaPerson[] = [
    { id: 'a', name: { known: 'Franco Scoglio' }, weight: 3 },
    { id: 'b', name: { known: 'Mario Rossi' }, weight: 2 },
    { id: 'c', name: { known: 'Luigi Bianchi' }, weight: 1 },
  ]
  const codes = assignCodes(people, new Map([['a', 'ZZZ']]))
  assert.equal(codes.get('a'), 'ZZZ')
  assert.notEqual(codes.get('b'), 'ZZZ')
  assert.notEqual(codes.get('c'), 'ZZZ')
  assert.equal(new Set(codes.values()).size, 3)
})

test('readDnaCodeFile returns an empty Map when the file is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnacode-'))
  try {
    assert.deepEqual(readDnaCodeFile(path.join(dir, 'dna-codes.json')), new Map())
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readDnaCodeFile reads a valid file by id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnacode-'))
  try {
    const file = path.join(dir, 'dna-codes.json')
    fs.writeFileSync(file, JSON.stringify({ 'a-1990': 'SCO', 'b-1991': 'ROS' }))
    assert.deepEqual(
      readDnaCodeFile(file),
      new Map([
        ['a-1990', 'SCO'],
        ['b-1991', 'ROS'],
      ]),
    )
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readDnaCodeFile throws naming the id for a wrong form and naming the code for a repeat', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnacode-'))
  try {
    const file = path.join(dir, 'dna-codes.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))

    for (const bad of ['abc', 'AB', 'ABCD', 123, null]) {
      write({ 'player-x': bad })
      assert.throws(
        () => readDnaCodeFile(file),
        (error: unknown) => {
          assert.ok(error instanceof Error)
          assert.match(error.message, /player-x/)
          assert.match(error.message, /three capital letters/)
          return true
        },
      )
    }

    write({ 'player-x': 'SCO', 'player-y': 'SCO' })
    assert.throws(
      () => readDnaCodeFile(file),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /SCO/)
        assert.match(error.message, /player-x/)
        assert.match(error.message, /player-y/)
        return true
      },
    )

    write([])
    assert.throws(() => readDnaCodeFile(file), /not a JSON object/)
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})
