// Reads and applies the speed corrections of research/pace-fixes.json: a fixed pace, acceleration or elevation
// per player, on the rating grid, with the ground for the correction.
import fs from 'node:fs'
import { MIDPOINTS, type Doc } from './almanac.ts'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The three physical attributes a pace fix can set. */
export const PACE_KEYS = ['pace', 'acceleration', 'elevation'] as const
export type PaceKey = (typeof PACE_KEYS)[number]

/** One player's fixed speed values in research/pace-fixes.json, with the ground for the correction. */
export interface PaceFix {
  pace?: number
  acceleration?: number
  elevation?: number
  why: string
}

/** The pace fixes file, by player id. */
export type PaceFile = Record<string, PaceFix>

const ALLOWED_KEYS = new Set<string>([...PACE_KEYS, 'why'])
const GRID = new Set<number>(MIDPOINTS)

/** Throws naming the id when a pace fix breaks a rule of the format. */
export function validatePace(id: string, fix: unknown): void {
  const fail = (message: string): never => {
    throw new Error(`pace fix ${id}: ${message}`)
  }
  if (!isObject(fix)) return fail('entry is not an object')
  for (const key of Object.keys(fix)) {
    if (!ALLOWED_KEYS.has(key)) return fail(`unknown key ${JSON.stringify(key)}`)
  }
  if (typeof fix.why !== 'string' || fix.why.trim() === '') return fail('why is missing or empty')
  let hasValue = false
  for (const key of PACE_KEYS) {
    if (fix[key] === undefined) continue
    hasValue = true
    if (typeof fix[key] !== 'number' || !GRID.has(fix[key])) {
      return fail(`${key} ${JSON.stringify(fix[key])} is not a grid value`)
    }
  }
  if (!hasValue) return fail('has none of pace, acceleration, elevation')
}

const cloneFix = (fix: PaceFix): PaceFix => {
  const out: PaceFix = { why: fix.why }
  for (const key of PACE_KEYS) {
    if (fix[key] !== undefined) out[key] = fix[key]
  }
  return out
}

/** Reads the pace fixes file; a missing file is empty, a malformed file or entry throws naming the id. */
export function readPaceFile(file: string): PaceFile {
  if (!fs.existsSync(file)) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`pace fixes file ${file}: ${(error as Error).message}`)
  }
  if (!isObject(parsed)) throw new Error(`pace fixes file ${file}: not a JSON object`)
  const out: PaceFile = {}
  for (const [id, raw] of Object.entries(parsed)) {
    validatePace(id, raw)
    out[id] = cloneFix(raw as PaceFix)
  }
  return out
}

/**
 * Applies the pace fixes to the documents without mutating them: only player.attributes.physical.pace, acceleration
 * and elevation are set, and only the documents whose values really change are cloned.
 */
export function applyPace(
  docs: ReadonlyMap<string, Doc>,
  fixes: PaceFile,
): { docs: Map<string, Doc>; changed: number; unknown: string[] } {
  const out = new Map<string, Doc>(docs)
  const unknown: string[] = []
  let changed = 0
  for (const [id, fix] of Object.entries(fixes)) {
    const doc = out.get(id)
    const player = doc?.player
    if (!isObject(player)) {
      unknown.push(id)
      continue
    }
    const attributes = player.attributes
    const physical = isObject(attributes) ? attributes.physical : undefined
    if (!isObject(physical)) {
      unknown.push(id)
      continue
    }
    let differs = false
    for (const key of PACE_KEYS) {
      const value = fix[key]
      if (value !== undefined && physical[key] !== value) {
        differs = true
        break
      }
    }
    if (!differs) continue
    const next = structuredClone(doc) as Doc
    for (const key of PACE_KEYS) {
      const value = fix[key]
      if (value !== undefined) next.player.attributes.physical[key] = value
    }
    out.set(id, next)
    changed++
  }
  return { docs: out, changed, unknown }
}
