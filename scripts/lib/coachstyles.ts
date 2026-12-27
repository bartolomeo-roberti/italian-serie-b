// The format's ten coach characteristics and the helpers that read the judges, merge values, estimate a value and
// read research/coach-styles.json.
import crypto from 'node:crypto'
import fs from 'node:fs'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The six slider characteristics, integers 1 to 5, in the format's order. */
export const SLIDERS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const
/** The four trait characteristics, integers -2 to 2, in the format's order. */
export const TRAITS = ['discipline', 'reading', 'developing', 'motivating'] as const
/** The ten characteristics of the format, sliders first, traits second. */
export const CHARACTERISTICS = [...SLIDERS, ...TRAITS] as const

export type Slider = (typeof SLIDERS)[number]
export type Trait = (typeof TRAITS)[number]
export type Characteristic = (typeof CHARACTERISTICS)[number]

/** How a value of research/coach-styles.json was obtained. */
export const METHODS = ['legends', 'judged', 'read', 'estimated'] as const
export type StyleMethod = (typeof METHODS)[number]

/** A judge's confidence level: K > P > U. */
export type JudgeLevel = 'K' | 'P' | 'U'

/** The values of the characteristics that are present; an absent kind has no value. */
export type CharacteristicValues = Partial<Record<Characteristic, number>>

export interface JudgeEntry {
  level: JudgeLevel
  values: CharacteristicValues
}

/** A judge file by coach id. */
export type JudgeFile = Map<string, JudgeEntry>

export interface StyleEntry {
  values: Record<Characteristic, number>
  methods: Record<Characteristic, StyleMethod>
}

/** The coach styles file, by coach id. */
export type StyleFile = Record<string, StyleEntry>

const isSlider = (kind: string): boolean => (SLIDERS as readonly string[]).includes(kind)

/** True when kind is a characteristic and value is an integer in its range. */
export function isCharacteristic(kind: unknown, value: unknown): boolean {
  if (typeof kind !== 'string' || typeof value !== 'number' || !Number.isInteger(value)) return false
  if (isSlider(kind)) return value >= 1 && value <= 5
  if ((TRAITS as readonly string[]).includes(kind)) return value >= -2 && value <= 2
  return false
}

const isMethod = (value: unknown): value is StyleMethod =>
  typeof value === 'string' && (METHODS as readonly string[]).includes(value)

/**
 * Parses a judge file: one `id|K|v v v v v v v v v v` line per coach, with level K, P or U, `-` for no value and
 * the values in CHARACTERISTICS order. Blank lines are skipped; a bad line throws naming it.
 */
export function parseJudge(text: string): JudgeFile {
  const out: JudgeFile = new Map()
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  lines.forEach((raw, index) => {
    if (raw.trim() === '') return
    const line = index + 1
    const where = `judge line ${line}`
    const parts = raw.split('|')
    if (parts.length !== 3) throw new Error(`${where}: expected id|level|values`)
    const id = parts[0].trim()
    if (!id) throw new Error(`${where}: id is missing`)
    const level = parts[1].trim()
    if (level !== 'K' && level !== 'P' && level !== 'U') {
      throw new Error(`${where}: level ${JSON.stringify(parts[1])} is not K, P or U`)
    }
    const field = parts[2].trim()
    const tokens = field === '' ? [] : field.split(/\s+/)
    if (tokens.length !== CHARACTERISTICS.length) {
      throw new Error(`${where}: ${tokens.length} values, expected ${CHARACTERISTICS.length}`)
    }
    const values: CharacteristicValues = {}
    tokens.forEach((token, position) => {
      const kind = CHARACTERISTICS[position]
      if (token === '-') return
      if (!/^[+-]?[0-9]+$/.test(token)) {
        throw new Error(`${where}: ${kind} value ${JSON.stringify(token)} is not an integer or -`)
      }
      const value = Number(token)
      if (!isCharacteristic(kind, value)) {
        throw new Error(`${where}: ${kind} value ${token} is out of range`)
      }
      values[kind] = value === 0 ? 0 : value
    })
    if (out.has(id)) throw new Error(`${where}: repeated id ${id}`)
    out.set(id, { level, values })
  })
  return out
}

const LEVEL_RANK: Record<JudgeLevel, number> = { K: 3, P: 2, U: 1 }

/**
 * Merges two judge values: both absent gives undefined, one gives it, a gap of two or more gives 'disagree', equal
 * gives the value, and a gap of one takes the higher level's value, or at equal levels the one nearer the middle.
 */
export function mergeValue(
  a: number | undefined,
  b: number | undefined,
  levelA: JudgeLevel,
  levelB: JudgeLevel,
  middle: number,
): number | 'disagree' | undefined {
  if (a === undefined && b === undefined) return undefined
  if (a === undefined) return b
  if (b === undefined) return a
  if (Math.abs(a - b) >= 2) return 'disagree'
  if (a === b) return a
  if (LEVEL_RANK[levelA] !== LEVEL_RANK[levelB]) return LEVEL_RANK[levelA] > LEVEL_RANK[levelB] ? a : b
  return Math.abs(a - middle) <= Math.abs(b - middle) ? a : b
}

/** The facts the estimate reads: era, stars, results and the first formation. */
export interface EstimateFacts {
  midYear: number
  born: number
  stars: number
  promotions: number
  relegations: number
  formations: readonly string[]
}

const FORMATION_SHIFT: Record<string, Partial<Record<Slider, number>>> = {
  '4-3-3': { width: 0.7, mentality: 0.6, pressing: 0.3 },
  '3-4-3': { width: 0.7, mentality: 0.6, pressing: 0.3 },
  '4-2-4': { width: 0.7, mentality: 0.6, pressing: 0.3 },
  '3-3-1-3': { width: 0.7, mentality: 0.6, pressing: 0.3 },
  '3-5-2': { width: 0.4 },
  '3-4-2-1': { width: 0.4 },
  '3-4-1-2': { width: 0.4 },
  '5-3-2': { lineHeight: -0.7, mentality: -0.7, width: -0.1 },
  '5-4-1': { lineHeight: -0.7, mentality: -0.7, width: -0.1 },
  '4-5-1': { lineHeight: -0.7, mentality: -0.7, width: -0.1 },
  '4-1-4-1': { lineHeight: -0.7, mentality: -0.7, width: -0.1 },
  '4-3-1-2': { width: -0.7, passingStyle: -0.4 },
  '4-3-2-1': { width: -0.7, passingStyle: -0.4 },
  '4-1-2-1-2': { width: -0.7, passingStyle: -0.4 },
  '4-2-2-2': { width: -0.7, passingStyle: -0.4 },
  '1-3-3-3': { lineHeight: -1, mentality: -0.7, passingStyle: 0.4 },
  '1-3-3-1-2': { lineHeight: -1, mentality: -0.7, passingStyle: 0.4 },
  '2-3-5': { width: 0.5, mentality: 0.4 },
  '3-2-2-3': { width: 0.5, mentality: 0.4 },
  '2-3-2-3': { width: 0.5, mentality: 0.4 },
  '4-2-3-1': { width: 0.3, passingStyle: -0.3 },
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/**
 * A deterministic estimate of one characteristic from the coach's facts and a seeded step in [-1, 1), rounded and
 * clamped to the characteristic's range.
 */
export function estimate(
  coach: string | { id?: unknown },
  kind: Characteristic,
  facts: EstimateFacts,
): number {
  if (!(CHARACTERISTICS as readonly string[]).includes(kind)) {
    throw new Error(`unknown characteristic ${JSON.stringify(kind)}`)
  }
  const coachId = typeof coach === 'string' ? coach : typeof coach?.id === 'string' ? coach.id : ''
  const slider = isSlider(kind)
  const min = slider ? 1 : -2
  const max = slider ? 5 : 2
  let base = slider ? 3 : 0

  const formation = facts.formations?.[0]
  if (formation) {
    const shift = FORMATION_SHIFT[formation]
    if (shift && kind in shift) base += shift[kind as Slider] ?? 0
  }

  if (facts.midYear >= 1960 && facts.midYear <= 1985) {
    if (kind === 'lineHeight') base -= 0.4
    else if (kind === 'mentality') base -= 0.3
    else if (kind === 'pressing') base -= 0.2
  } else if (facts.midYear >= 2012) {
    if (kind === 'pressing') base += 0.4
    else if (kind === 'passingStyle') base -= 0.4
    else if (kind === 'lineHeight') base += 0.3
  }

  const d = clamp(facts.promotions - facts.relegations, -2, 2)
  if (kind === 'mentality') base += 0.15 * d
  else if (kind === 'motivating') base += 0.4 * d

  if (kind === 'reading') base += clamp(0.4 * (facts.stars - 4), -0.8, 0.8)
  else if (kind === 'discipline' && facts.born < 1935) base += 0.4

  const digest = crypto.createHash('sha256').update(`${coachId}:${kind}`).digest()
  const u = (digest.readUInt32BE(0) / 2 ** 32) * 2 - 1
  const value = clamp(Math.round(base + u), min, max)
  return value === 0 ? 0 : value
}

/** Reads the coach styles file; a missing file is empty, a malformed entry throws naming the id. */
export function readStyleFile(file: string): StyleFile {
  if (!fs.existsSync(file)) return {}
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`styles file ${file}: not a JSON object`)
  const out: StyleFile = {}
  for (const [id, raw] of Object.entries(parsed)) {
    if (!isObject(raw)) throw new Error(`styles ${id}: entry is not an object`)
    if (!isObject(raw.values)) throw new Error(`styles ${id}: values is not an object`)
    if (!isObject(raw.methods)) throw new Error(`styles ${id}: methods is not an object`)
    for (const key of Object.keys(raw.values)) {
      if (!(CHARACTERISTICS as readonly string[]).includes(key)) {
        throw new Error(`styles ${id}: values has unknown characteristic ${key}`)
      }
    }
    for (const key of Object.keys(raw.methods)) {
      if (!(CHARACTERISTICS as readonly string[]).includes(key)) {
        throw new Error(`styles ${id}: methods has unknown characteristic ${key}`)
      }
    }
    const values = {} as Record<Characteristic, number>
    const methods = {} as Record<Characteristic, StyleMethod>
    for (const kind of CHARACTERISTICS) {
      if (!Object.hasOwn(raw.values, kind)) throw new Error(`styles ${id}: values is missing ${kind}`)
      const value = raw.values[kind]
      if (!isCharacteristic(kind, value)) {
        throw new Error(`styles ${id}: ${kind} ${JSON.stringify(value)} is not an integer in range`)
      }
      values[kind] = value
      if (!Object.hasOwn(raw.methods, kind)) throw new Error(`styles ${id}: methods is missing ${kind}`)
      const method = raw.methods[kind]
      if (!isMethod(method)) {
        throw new Error(`styles ${id}: ${kind} method ${JSON.stringify(method)} is not one of ${METHODS.join(', ')}`)
      }
      methods[kind] = method
    }
    out[id] = { values, methods }
  }
  return out
}
