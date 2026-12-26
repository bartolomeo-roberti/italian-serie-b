// The format's 25 formations and the helpers that read, merge, rank and store the formations of a coach.
import fs from 'node:fs'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The format's formations, in the format's order. */
export const FORMATIONS: readonly string[] = [
  '4-4-2',
  '4-3-3',
  '4-2-3-1',
  '4-1-2-1-2',
  '3-5-2',
  '5-3-2',
  '4-4-1-1',
  '4-1-4-1',
  '4-5-1',
  '4-3-1-2',
  '4-3-2-1',
  '4-2-2-2',
  '4-6-0',
  '3-4-3',
  '3-4-2-1',
  '3-4-1-2',
  '3-3-1-3',
  '5-4-1',
  '2-3-5',
  '3-2-2-3',
  '2-3-2-3',
  '4-2-4',
  '1-3-3-3',
  '1-3-3-1-2',
  '1-2-5-2',
]

/** The most formations a coach profile may hold: the preferred one and its others. */
export const MAX_FORMATIONS = 5

/** True when the value is one of the format's formations. */
export function isFormation(value: unknown): value is string {
  return typeof value === 'string' && FORMATIONS.includes(value)
}

/** The valid, deduplicated formations of a judge's JSON answer, in the order given. */
export function parseFormations(answer: unknown): string[] {
  if (!isObject(answer) || !Array.isArray(answer.formations)) return []
  const out: string[] = []
  for (const value of answer.formations) {
    if (isFormation(value) && !out.includes(value)) out.push(value)
  }
  return out
}

/** The valid, deduplicated current formations, then the valid found ones not already there, at most cap in all. */
export function mergeFormations(
  current: readonly string[],
  found: readonly string[],
  cap = MAX_FORMATIONS,
): string[] {
  const out: string[] = []
  for (const value of [...current, ...found]) {
    if (out.length >= cap) break
    if (isFormation(value) && !out.includes(value)) out.push(value)
  }
  return out
}

/** The formations by summed years/(1 + position) score, descending, ties in order of first appearance. */
export function rankByYears(answers: readonly { years: number; formations: readonly string[] }[]): string[] {
  const scores = new Map<string, number>()
  const first = new Map<string, number>()
  for (const answer of answers) {
    answer.formations.forEach((value, position) => {
      if (!isFormation(value)) return
      if (!scores.has(value)) first.set(value, first.size)
      scores.set(value, (scores.get(value) ?? 0) + answer.years / (1 + position))
    })
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || first.get(a[0])! - first.get(b[0])!)
    .map(([value]) => value)
}

/** One coach's formations in research/coach-formations.json, with how they were found and copied from whom. */
export interface FormationEntry {
  formations: string[]
  methods: string[]
  copiedFrom?: string
}

/** The coach formations file, by coach id. */
export type FormationFile = Record<string, FormationEntry>

/** Reads the coach formations file; a missing file is empty, a malformed file or entry throws naming the id. */
export function readFormationFile(file: string): FormationFile {
  if (!fs.existsSync(file)) return {}
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`formations file ${file}: not a JSON object`)
  const out: FormationFile = {}
  for (const [id, raw] of Object.entries(parsed)) {
    if (!isObject(raw)) throw new Error(`formations ${id}: entry is not an object`)
    const formations = raw.formations
    if (
      !Array.isArray(formations) ||
      formations.some((value) => !isFormation(value)) ||
      new Set(formations).size !== formations.length
    ) {
      throw new Error(`formations ${id}: formations is not a list of valid formations without repeats`)
    }
    const methods = raw.methods
    if (!Array.isArray(methods) || methods.some((value) => typeof value !== 'string')) {
      throw new Error(`formations ${id}: methods is not a list of strings`)
    }
    out[id] = { ...raw, formations: [...formations], methods: [...methods] }
  }
  return out
}

/** Writes the coach formations file with its ids sorted, in the format's JSON style. */
export function writeFormationFile(file: string, data: FormationFile): void {
  const sorted: FormationFile = {}
  for (const id of Object.keys(data).sort()) sorted[id] = data[id]
  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`)
}
