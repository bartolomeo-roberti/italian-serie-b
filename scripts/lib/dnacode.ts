// The three-letter DNA codes of the almanac: made from a person's name, unique, and kept in research/dna-codes.json.
import fs from 'node:fs'

export interface DnaName {
  known?: string
  given?: string
  family?: string
  full?: string
}

export interface DnaPerson {
  id: string
  name: DnaName
  legendCode?: string | null
  weight: number
}

export interface DnaCandidate {
  code: string
  cost: number
}

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const LETTERS: Readonly<Record<string, string>> = {
  Ø: 'O',
  ø: 'O',
  Ł: 'L',
  ł: 'L',
  Đ: 'D',
  đ: 'D',
  Ð: 'D',
  ð: 'D',
  ß: 'SS',
  Æ: 'AE',
  æ: 'AE',
  ı: 'I',
  Œ: 'OE',
  œ: 'OE',
  Þ: 'TH',
  þ: 'TH',
  ħ: 'H',
  ŧ: 'T',
}

const PARTICLES = new Set([
  'di',
  'de',
  'del',
  'della',
  'dal',
  'da',
  'lo',
  'la',
  'li',
  'van',
  'von',
  'der',
  'den',
  'el',
  'le',
  'dos',
  'mac',
  'san',
  'dell',
  'degli',
  'dei',
])

// A short list of three-letter codes a person should not carry on his shirt.
const OFFENSIVE = new Set([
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
  'FUK',
  'FUC',
  'FCK',
  'FUX',
  'CUK',
  'COK',
  'COC',
  'DIK',
  'DCK',
  'SHT',
  'KYS',
  'JIZ',
  'WAP',
  'POR',
  'PRN',
])

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U'])

const isAllowed = (code: string): boolean =>
  /^[A-Z]{3}$/.test(code) && !(code[0] === code[1] && code[1] === code[2]) && !OFFENSIVE.has(code)

const isSubsequence = (code: string, letters: string): boolean => {
  let at = 0
  for (const letter of letters) {
    if (letter === code[at]) at++
    if (at === code.length) return true
  }
  return at === code.length
}

const vowelPenalty = (letters: string): number => {
  let count = 0
  for (const letter of letters) if (VOWELS.has(letter)) count++
  return 0.25 * count
}

/** A name as capital A-Z letters, accents removed and the letters outside A-Z mapped to a letter. */
export function lettersOf(name: string): string {
  if (typeof name !== 'string') return ''
  const plain = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ØøŁłĐđÐðßÆæıŒœÞþħŧ]/g, (letter) => LETTERS[letter] ?? '')
  return plain.toUpperCase().replace(/[^A-Z]/g, '')
}

/** A person's surname: name.family when present, else the last word of name.known with the particles before it. */
export function surnameOf(name: DnaName | string): string {
  if (typeof name === 'string') return surnameOf({ known: name })
  if (!isObject(name)) return ''
  const family = name.family
  if (typeof family === 'string' && family.trim() !== '') return family.trim()
  const known = typeof name.known === 'string' && name.known.trim() !== '' ? name.known : name.full
  if (typeof known !== 'string') return ''
  const words = known.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  let start = words.length - 1
  while (start > 0) {
    const word = words[start - 1].toLowerCase().replace(/[.'’]/g, '')
    if (!PARTICLES.has(word)) break
    start--
  }
  return words.slice(start).join(' ')
}

const knownWordsOf = (name: DnaName): string[] => {
  if (typeof name?.known !== 'string') return []
  return name.known.trim().split(/\s+/).filter(Boolean)
}

const givenInitialOf = (name: DnaName): string | undefined => {
  if (!isObject(name)) return undefined
  if (typeof name.given === 'string' && name.given.trim() !== '') {
    const letter = lettersOf(name.given)[0]
    if (letter) return letter
  }
  const words = knownWordsOf(name)
  if (words.length > 1) {
    const letter = lettersOf(words[0])[0]
    if (letter) return letter
  }
  return undefined
}

/** Every letter of the name, in reading order: full when present, else given and surname, else known. */
export function nameLettersOf(name: DnaName): string {
  if (!isObject(name)) return ''
  if (typeof name.full === 'string' && name.full.trim() !== '') return lettersOf(name.full)
  if (typeof name.given === 'string' && name.given.trim() !== '') {
    return lettersOf(`${name.given} ${surnameOf(name)}`)
  }
  return lettersOf(typeof name.known === 'string' ? name.known : name.full ?? '')
}

/** The candidate codes of a person, cheapest first, with the tiers of the DNA code rule. */
export function candidatesOf(name: DnaName, legendCode?: string | null): DnaCandidate[] {
  const surname = lettersOf(surnameOf(name))
  const given = givenInitialOf(name)
  const whole = nameLettersOf(name)
  const best = new Map<string, number>()

  const add = (code: string, cost: number): void => {
    if (!isAllowed(code)) return
    const before = best.get(code)
    if (before === undefined || cost < before) best.set(code, cost)
  }

  // Tier 0: the first three letters of the surname.
  if (surname.length >= 3) add(surname.slice(0, 3), 0)

  // Tier 1: the surname's initial and two later letters in order, consonants and earlier letters cheaper.
  if (surname.length >= 3) {
    for (let i = 1; i < surname.length - 1; i++) {
      for (let j = i + 1; j < surname.length; j++) {
        const code = surname[0] + surname[i] + surname[j]
        const cost =
          1 + 0.15 * (i - 1) + 0.18 * (j - 1) + vowelPenalty(surname[i] + surname[j])
        add(code, cost)
      }
    }
  }

  // Tier 2: the first name's initial with two surname letters in order.
  if (given && surname.length >= 2) {
    for (let i = 0; i < surname.length - 1; i++) {
      for (let j = i + 1; j < surname.length; j++) {
        const code = given + surname[i] + surname[j]
        const cost =
          3 + 0.12 * i + 0.15 * j + vowelPenalty(surname[i] + surname[j])
        add(code, cost)
      }
    }
  }

  // Tier 3: other letters of the surname in order.
  if (surname.length >= 3) {
    for (let i = 0; i < surname.length - 2; i++) {
      for (let j = i + 1; j < surname.length - 1; j++) {
        for (let k = j + 1; k < surname.length; k++) {
          const code = surname[i] + surname[j] + surname[k]
          const cost =
            6 + 0.15 * i + 0.2 * j + 0.25 * k + vowelPenalty(code)
          add(code, cost)
        }
      }
    }
  }

  // Tier 4: letters of the whole name in order.
  if (whole.length >= 3) {
    for (let i = 0; i < whole.length - 2; i++) {
      for (let j = i + 1; j < whole.length - 1; j++) {
        for (let k = j + 1; k < whole.length; k++) {
          const code = whole[i] + whole[j] + whole[k]
          const cost =
            9 + 0.15 * i + 0.2 * j + 0.25 * k + vowelPenalty(code)
          add(code, cost)
        }
      }
    }
  }

  // The All-Time Legends code is preferred only when it reads as the name.
  if (typeof legendCode === 'string' && /^[A-Z]{3}$/.test(legendCode) && isAllowed(legendCode)) {
    const before = best.get(legendCode)
    if ((before !== undefined && before < 6) || isSubsequence(legendCode, surname)) {
      best.set(legendCode, -0.5)
    }
  }

  return [...best.entries()]
    .map(([code, cost]) => ({ code, cost }))
    .sort((a, b) => a.cost - b.cost || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
    .slice(0, 90)
}

const FALLBACK_COST = 10
const EPSILON = 1e-9

/** The cost of a fallback code: the more of the name's letters it keeps, the cheaper it is. */
function fallbackCost(record: Record, code: string): number {
  const nameLetters = new Set(record.nameLetters)
  let kept = 0
  for (const letter of code) if (nameLetters.has(letter)) kept++
  return FALLBACK_COST + 1.5 * (3 - kept)
}

interface Record {
  id: string
  weight: number
  name: DnaName
  legendCode?: string | null
  fixed: boolean
  candidates: DnaCandidate[]
  costOf: Map<string, number>
  code: string
  cost: number
  ptr: number
  surnameLetters: string
  nameLetters: string
}

function freeCandidate(record: Record, ownerOf: ReadonlyMap<string, number>): DnaCandidate | null {
  let at = record.ptr
  while (at < record.candidates.length && ownerOf.has(record.candidates[at].code)) at++
  record.ptr = at
  return at < record.candidates.length ? record.candidates[at] : null
}

function fallbackCode(record: Record, ownerOf: ReadonlyMap<string, number>): string {
  const surname = record.surnameLetters
  const orderedNameLetters = [...new Set(`${surname}${record.nameLetters}`.split(''))]
  const free = (code: string): boolean => isAllowed(code) && !ownerOf.has(code)

  // Two letters of the surname in order starting with its initial plus any third letter.
  if (surname.length >= 2) {
    for (let i = 1; i < surname.length; i++) {
      const base = surname[0] + surname[i]
      for (const letter of orderedNameLetters) {
        const code = base + letter
        if (free(code)) return code
      }
      for (const letter of ALPHABET) {
        const code = base + letter
        if (free(code)) return code
      }
    }
  }

  // The initial plus two letters.
  const initial = surname[0] ?? record.nameLetters[0] ?? 'A'
  for (const first of orderedNameLetters) {
    for (const second of orderedNameLetters) {
      const code = initial + first + second
      if (free(code)) return code
    }
  }
  for (const first of ALPHABET) {
    for (const second of ALPHABET) {
      const code = initial + first + second
      if (free(code)) return code
    }
  }

  // Any other free code.
  for (const first of ALPHABET) {
    for (const second of ALPHABET) {
      for (const third of ALPHABET) {
        const code = first + second + third
        if (free(code)) return code
      }
    }
  }
  throw new Error(`no free DNA code for ${record.id}`)
}

type Move =
  | {
      kind: 'direct'
      i: number
      taken: DnaCandidate
      j: number
      alternative: DnaCandidate
      net: number
      key: string
    }
  | {
      kind: 'chain'
      i: number
      taken: DnaCandidate
      j: number
      jTaken: DnaCandidate
      k: number
      alternative: DnaCandidate
      net: number
      key: string
    }

const betterMove = (candidate: Move, best: Move | null): boolean => {
  if (!best) return true
  if (candidate.net > best.net + EPSILON) return true
  if (best.net > candidate.net + EPSILON) return false
  return candidate.key < best.key
}

/** Assigns every person a unique three-letter code, keeping the kept ones and improving weighted collisions. */
export function assignCodes(
  people: readonly DnaPerson[],
  kept: ReadonlyMap<string, string> = new Map(),
): Map<string, string> {
  const keptCodes = new Map<string, string>()
  for (const [id, code] of kept) {
    if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) {
      throw new Error(`kept DNA code for ${id}: ${JSON.stringify(code)} is not three capital letters`)
    }
    const other = keptCodes.get(code)
    if (other !== undefined) {
      throw new Error(`kept DNA code ${code} is held by both ${other} and ${id}`)
    }
    keptCodes.set(code, id)
  }

  const records: Record[] = people.map((person) => {
    const candidates = candidatesOf(person.name, person.legendCode)
    return {
      id: person.id,
      weight: typeof person.weight === 'number' && Number.isFinite(person.weight) ? person.weight : 1,
      name: person.name,
      legendCode: person.legendCode,
      fixed: kept.has(person.id),
      candidates,
      costOf: new Map(candidates.map((candidate) => [candidate.code, candidate.cost])),
      code: '',
      cost: FALLBACK_COST,
      ptr: 0,
      surnameLetters: lettersOf(surnameOf(person.name)),
      nameLetters: nameLettersOf(person.name),
    }
  })

  const indexById = new Map<string, number>()
  records.forEach((record, index) => {
    if (indexById.has(record.id)) throw new Error(`repeated person id ${record.id}`)
    indexById.set(record.id, index)
  })

  const ownerOf = new Map<string, number>()
  for (const [id, code] of kept) {
    const index = indexById.get(id)
    if (index === undefined) continue
    const record = records[index]
    record.fixed = true
    record.code = code
    record.cost = record.costOf.get(code) ?? FALLBACK_COST
    ownerOf.set(code, index)
  }

  const order = records
    .map((_, index) => index)
    .sort((a, b) => {
      const byWeight = records[b].weight - records[a].weight
      if (byWeight) return byWeight
      return records[a].id < records[b].id ? -1 : records[a].id > records[b].id ? 1 : 0
    })

  for (const index of order) {
    const record = records[index]
    if (record.fixed) continue
    let at = record.ptr
    while (at < record.candidates.length && ownerOf.has(record.candidates[at].code)) at++
    record.ptr = at
    if (at < record.candidates.length) {
      const candidate = record.candidates[at]
      record.code = candidate.code
      record.cost = candidate.cost
      ownerOf.set(candidate.code, index)
    } else {
      const code = fallbackCode(record, ownerOf)
      record.code = code
      record.cost = fallbackCost(record, code)
      ownerOf.set(code, index)
    }
  }

  for (let pass = 0; pass < 12; pass++) {
    for (const record of records) record.ptr = 0
    let changed = false
    for (const index of order) {
      const record = records[index]
      if (record.fixed) continue

      // A cheaper free candidate is always an improvement.
      const free = freeCandidate(record, ownerOf)
      if (free && free.cost < record.cost - EPSILON) {
        ownerOf.delete(record.code)
        record.code = free.code
        record.cost = free.cost
        ownerOf.set(free.code, index)
        changed = true
        continue
      }

      let best: Move | null = null
      for (const taken of record.candidates) {
        if (taken.cost >= record.cost - EPSILON) break
        const holderIndex = ownerOf.get(taken.code)
        if (holderIndex === undefined) continue
        const holder = records[holderIndex]
        if (holder.fixed || holderIndex === index) continue
        const gain = record.weight * (record.cost - taken.cost)

        // A direct move: the holder goes to his best free alternative.
        const alternative = freeCandidate(holder, ownerOf)
        if (alternative) {
          const loss = holder.weight * (alternative.cost - holder.cost)
          const net = gain - loss
          if (net > EPSILON) {
            const key = `direct|${taken.code}|${alternative.code}`
            const move: Move = {
              kind: 'direct',
              i: index,
              taken,
              j: holderIndex,
              alternative,
              net,
              key,
            }
            if (betterMove(move, best)) best = move
          }
        }
      }

      if (!best) {
        // A chain of two holders: the first holder takes a cheaper code from the second, who goes free.
        let checks = 0
        chain: for (const taken of record.candidates) {
          if (taken.cost >= record.cost - EPSILON) break
          const holderIndex = ownerOf.get(taken.code)
          if (holderIndex === undefined) continue
          const holder = records[holderIndex]
          if (holder.fixed || holderIndex === index) continue
          const gain = record.weight * (record.cost - taken.cost)
          for (const jTaken of holder.candidates) {
            if (jTaken.cost >= holder.cost - EPSILON) break
            if (++checks > 500) break chain
            const nextIndex = ownerOf.get(jTaken.code)
            if (nextIndex === undefined || nextIndex === index || nextIndex === holderIndex) continue
            const next = records[nextIndex]
            if (next.fixed) continue
            const gainJ = holder.weight * (holder.cost - jTaken.cost)
            const alternative = freeCandidate(next, ownerOf)
            if (!alternative) continue
            const loss = next.weight * (alternative.cost - next.cost)
            const net = gain + gainJ - loss
            if (net > EPSILON) {
              const key = `chain|${taken.code}|${jTaken.code}|${alternative.code}`
              best = {
                kind: 'chain',
                i: index,
                taken,
                j: holderIndex,
                jTaken,
                k: nextIndex,
                alternative,
                net,
                key,
              }
              break chain
            }
          }
        }
      }

      if (!best) continue
      if (best.kind === 'direct') {
        const holder = records[best.j]
        ownerOf.delete(record.code)
        ownerOf.delete(best.taken.code)
        record.code = best.taken.code
        record.cost = best.taken.cost
        ownerOf.set(record.code, best.i)
        holder.code = best.alternative.code
        holder.cost = best.alternative.cost
        ownerOf.set(holder.code, best.j)
      } else {
        const holder = records[best.j]
        const next = records[best.k]
        ownerOf.delete(record.code)
        ownerOf.delete(best.taken.code)
        ownerOf.delete(best.jTaken.code)
        record.code = best.taken.code
        record.cost = best.taken.cost
        ownerOf.set(record.code, best.i)
        holder.code = best.jTaken.code
        holder.cost = best.jTaken.cost
        ownerOf.set(holder.code, best.j)
        next.code = best.alternative.code
        next.cost = best.alternative.cost
        ownerOf.set(next.code, best.k)
      }
      changed = true
    }
    if (!changed) break
  }

  const out = new Map<string, string>()
  for (const record of [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    out.set(record.id, record.code)
  }
  return out
}

/** Reads research/dna-codes.json: an absent file is empty, a wrong form or a repeated code throws naming the id. */
export function readDnaCodeFile(file: string): Map<string, string> {
  const out = new Map<string, string>()
  if (!fs.existsSync(file)) return out
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`DNA codes file ${file}: not a JSON object`)
  const holders = new Map<string, string>()
  for (const [id, raw] of Object.entries(parsed)) {
    if (typeof raw !== 'string' || !/^[A-Z]{3}$/.test(raw)) {
      throw new Error(`DNA code ${id}: ${JSON.stringify(raw)} is not three capital letters`)
    }
    const other = holders.get(raw)
    if (other !== undefined) {
      throw new Error(`DNA code ${raw} is held by both ${other} and ${id}`)
    }
    holders.set(raw, id)
    out.set(id, raw)
  }
  return out
}
