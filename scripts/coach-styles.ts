// Checks the two coach style judges against the sibling almanac and builds research/coach-styles.json from the judges,
// the hand fixes, the sibling values and the seeded estimate.
// Usage: node scripts/coach-styles.ts check | build
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, starsOf, type Doc } from './lib/almanac.ts'
import { readFormationFile, type FormationFile } from './lib/coachforms.ts'
import {
  CHARACTERISTICS,
  METHODS,
  SLIDERS,
  estimate,
  isCharacteristic,
  mergeValue,
  parseJudge,
  type Characteristic,
  type CharacteristicValues,
  type EstimateFacts,
  type JudgeFile,
  type StyleEntry,
  type StyleFile,
  type StyleMethod,
} from './lib/coachstyles.ts'

const COACHES_FILE = path.join(ROOT, 'research', 'coaches.json')
const FORMATIONS_FILE = path.join(ROOT, 'research', 'coach-formations.json')
const FIXES_FILE = path.join(ROOT, 'research', 'coach-style-fixes.json')
const STYLES_FILE = path.join(ROOT, 'research', 'coach-styles.json')
const JUDGE_A_FILE = path.join(ROOT, 'scripts', 'out', 'coach-style-judge-a.txt')
const JUDGE_B_FILE = path.join(ROOT, 'scripts', 'out', 'coach-style-judge-b.txt')
const SIBLING_DIR = path.join(ROOT, '..', 'all-time-legends', 'people')
const PEOPLE_DIR = path.join(ROOT, 'people')

export type FixesFile = Record<string, CharacteristicValues>

/** The sibling characteristics by coach id, matched on the wikidata source reference equal to the coach's q. */
export function siblingValues(coaches: readonly Doc[], legends: readonly Doc[]): Map<string, CharacteristicValues> {
  const byQ = new Map<string, Doc>()
  for (const legend of legends) {
    const sources = Array.isArray(legend?.sources) ? legend.sources : []
    for (const source of sources) {
      if (source?.type === 'wikidata' && typeof source.reference === 'string' && !byQ.has(source.reference)) {
        byQ.set(source.reference, legend)
      }
    }
  }
  const out = new Map<string, CharacteristicValues>()
  for (const coach of coaches) {
    if (typeof coach?.id !== 'string' || typeof coach?.q !== 'string') continue
    const legend = byQ.get(coach.q)
    const raw = legend?.coach?.characteristics
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const values: CharacteristicValues = {}
    for (const kind of CHARACTERISTICS) {
      const value = raw[kind]
      if (isCharacteristic(kind, value)) values[kind] = value
    }
    if (Object.keys(values).length > 0) out.set(coach.id, values)
  }
  return out
}

/** The estimate facts of one coach from his record, his people file and his formations. */
export function coachFacts(coach: Doc, person: Doc | undefined, formations: readonly string[]): EstimateFacts {
  const label = typeof coach?.id === 'string' ? coach.id : '(no id)'
  const spells = Array.isArray(coach?.spells) ? coach.spells : []
  if (spells.length === 0) throw new Error(`coach ${label}: has no spells`)
  const midYear = Math.round(
    spells.reduce((sum: number, spell: Doc) => {
      if (typeof spell?.from !== 'number' || typeof spell?.to !== 'number') {
        throw new Error(`coach ${label}: spell has no numeric from and to`)
      }
      return sum + (spell.from + spell.to) / 2
    }, 0) / spells.length,
  )
  if (typeof coach.born !== 'number') throw new Error(`coach ${label}: born is not a number`)
  const stature = person?.coach?.stature
  if (typeof stature !== 'number') throw new Error(`coach ${label}: people file has no coach stature`)
  const seasons = Array.isArray(coach.seasons) ? coach.seasons : []
  let promotions = 0
  let relegations = 0
  for (const row of seasons) {
    if (row?.result === 'promoted') promotions++
    else if (row?.result === 'relegated') relegations++
  }
  return {
    midYear,
    born: coach.born,
    stars: starsOf(stature),
    promotions,
    relegations,
    formations: [...formations],
  }
}

export interface AgreementRow {
  kind: Characteristic
  compared: number
  equal: number
  withinOne: number
}

export interface Disagreement {
  id: string
  kind: Characteristic
  a: number
  b: number
}

export interface CheckResult {
  agreements: { a: AgreementRow[]; b: AgreementRow[] }
  disagreements: Disagreement[]
}

const sortedIds = (coaches: readonly Doc[]): string[] =>
  coaches
    .map((coach) => (typeof coach?.id === 'string' ? coach.id : null))
    .filter((id): id is string => id !== null)
    .sort()

/** Compares each judge with the sibling values and lists the disagreements neither sibling nor fixes settles. */
export function checkStyles(input: {
  coaches: readonly Doc[]
  judgeA: JudgeFile
  judgeB: JudgeFile
  fixes?: FixesFile
  siblings?: ReadonlyMap<string, CharacteristicValues>
}): CheckResult {
  const { coaches, judgeA, judgeB, fixes = {}, siblings = new Map() } = input
  const ids = sortedIds(coaches)
  const agreement = (judge: JudgeFile): AgreementRow[] =>
    CHARACTERISTICS.map((kind) => {
      let compared = 0
      let equal = 0
      let withinOne = 0
      for (const id of ids) {
        const siblingValue = siblings.get(id)?.[kind]
        if (siblingValue === undefined) continue
        const value = judge.get(id)?.values[kind]
        if (value === undefined) continue
        compared++
        if (value === siblingValue) equal++
        if (Math.abs(value - siblingValue) <= 1) withinOne++
      }
      return { kind, compared, equal, withinOne }
    })
  const disagreements: Disagreement[] = []
  for (const id of ids) {
    const aEntry = judgeA.get(id)
    const bEntry = judgeB.get(id)
    if (!aEntry || !bEntry) continue
    for (const kind of CHARACTERISTICS) {
      const a = aEntry.values[kind]
      const b = bEntry.values[kind]
      if (a === undefined || b === undefined) continue
      if (Math.abs(a - b) < 2) continue
      if (siblings.get(id)?.[kind] !== undefined) continue
      if (fixes[id]?.[kind] !== undefined) continue
      disagreements.push({ id, kind, a, b })
    }
  }
  return { agreements: { a: agreement(judgeA), b: agreement(judgeB) }, disagreements }
}

export interface BuildInput {
  coaches: readonly Doc[]
  judgeA: JudgeFile
  judgeB: JudgeFile
  fixes?: FixesFile
  siblings?: ReadonlyMap<string, CharacteristicValues>
  facts: ReadonlyMap<string, EstimateFacts>
}

export interface BuildResult {
  file: StyleFile
  counts: Record<StyleMethod, number>
  allEstimated: string[]
  distribution: Record<Characteristic, Record<number, number>>
}

/**
 * Builds the styles file from the sibling values, the hand fixes, the merged judges and the estimate. A missing judge
 * line, a fix on a sibling value or an unsettled disagreement throws.
 */
export function buildStyles(input: BuildInput): BuildResult {
  const { coaches, judgeA, judgeB, fixes = {}, siblings = new Map(), facts } = input
  const problems: string[] = []

  for (const [id, entry] of Object.entries(fixes)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      problems.push(`fixes ${id}: entry is not an object`)
      continue
    }
    for (const [kind, value] of Object.entries(entry)) {
      if (!(CHARACTERISTICS as readonly string[]).includes(kind)) {
        problems.push(`fixes ${id}: unknown characteristic ${kind}`)
      } else if (!isCharacteristic(kind, value)) {
        problems.push(`fixes ${id}: ${kind} ${JSON.stringify(value)} is not an integer in range`)
      }
    }
  }

  const ids = sortedIds(coaches)
  for (const coach of coaches) {
    if (typeof coach?.id !== 'string') problems.push('coach has no id')
  }
  for (const id of ids) {
    if (!judgeA.has(id)) problems.push(`coach ${id}: missing from judge a`)
    if (!judgeB.has(id)) problems.push(`coach ${id}: missing from judge b`)
    const sibling = siblings.get(id)
    const fix = fixes[id]
    if (!sibling || !fix) continue
    for (const kind of CHARACTERISTICS) {
      if (sibling[kind] !== undefined && fix[kind] !== undefined) {
        problems.push(`coach ${id}: fix on ${kind} conflicts with the sibling value`)
      }
    }
  }
  if (problems.length) throw new Error(problems.join('\n'))

  const file: StyleFile = {}
  const counts: Record<StyleMethod, number> = { legends: 0, judged: 0, read: 0, estimated: 0 }
  const allEstimated: string[] = []
  const distribution = {} as Record<Characteristic, Record<number, number>>
  for (const kind of CHARACTERISTICS) {
    const values = (SLIDERS as readonly string[]).includes(kind) ? [1, 2, 3, 4, 5] : [-2, -1, 0, 1, 2]
    distribution[kind] = Object.fromEntries(values.map((value) => [value, 0])) as Record<number, number>
  }

  for (const id of ids) {
    const fact = facts.get(id)
    if (!fact) throw new Error(`coach ${id}: missing estimate facts`)
    const sibling = siblings.get(id) ?? {}
    const fix = fixes[id] ?? {}
    const aEntry = judgeA.get(id)!
    const bEntry = judgeB.get(id)!
    const values = {} as Record<Characteristic, number>
    const methods = {} as Record<Characteristic, StyleMethod>
    let estimatedCount = 0
    for (const kind of CHARACTERISTICS) {
      let value: number
      let method: StyleMethod
      if (sibling[kind] !== undefined) {
        value = sibling[kind]!
        method = 'legends'
      } else if (fix[kind] !== undefined) {
        value = fix[kind]!
        method = 'read'
      } else {
        const middle = (SLIDERS as readonly string[]).includes(kind) ? 3 : 0
        const merged = mergeValue(
          aEntry.values[kind],
          bEntry.values[kind],
          aEntry.level,
          bEntry.level,
          middle,
        )
        if (merged === 'disagree') {
          problems.push(
            `coach ${id}: ${kind} judges disagree (${aEntry.values[kind]} vs ${bEntry.values[kind]}) with no sibling or fix`,
          )
          continue
        }
        if (merged === undefined) {
          value = estimate(id, kind, fact)
          method = 'estimated'
          estimatedCount++
        } else {
          value = merged
          method = 'judged'
        }
      }
      values[kind] = value
      methods[kind] = method
      counts[method]++
      distribution[kind][value] = (distribution[kind][value] ?? 0) + 1
    }
    if (estimatedCount === CHARACTERISTICS.length) allEstimated.push(id)
    file[id] = { values, methods }
  }
  if (problems.length) throw new Error(problems.join('\n'))

  return { file, counts, allEstimated, distribution }
}

function readCoaches(): Doc[] {
  return JSON.parse(fs.readFileSync(COACHES_FILE, 'utf8')) as Doc[]
}

function readLegends(dir: string): Doc[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Doc)
}

function readFixes(file: string): FixesFile {
  if (!fs.existsSync(file)) return {}
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`fixes file ${file}: not a JSON object`)
  }
  const out: FixesFile = {}
  for (const [id, raw] of Object.entries(parsed)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`fixes ${id}: entry is not an object`)
    const values: CharacteristicValues = {}
    for (const [kind, value] of Object.entries(raw)) {
      if (!(CHARACTERISTICS as readonly string[]).includes(kind)) {
        throw new Error(`fixes ${id}: unknown characteristic ${kind}`)
      }
      if (!isCharacteristic(kind, value)) {
        throw new Error(`fixes ${id}: ${kind} ${JSON.stringify(value)} is not an integer in range`)
      }
      values[kind as Characteristic] = value as number
    }
    out[id] = values
  }
  return out
}

function factsFor(coaches: readonly Doc[], formations: FormationFile): Map<string, EstimateFacts> {
  const out = new Map<string, EstimateFacts>()
  for (const coach of coaches) {
    if (typeof coach?.id !== 'string') continue
    const file = path.join(PEOPLE_DIR, `${coach.id}.json`)
    const person = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Doc) : undefined
    out.set(coach.id, coachFacts(coach, person, formations[coach.id]?.formations ?? []))
  }
  return out
}

function run(): void {
  const mode = process.argv[2]
  if (mode !== 'check' && mode !== 'build') {
    console.error('Usage: node scripts/coach-styles.ts check | build')
    process.exitCode = 2
    return
  }
  const coaches = readCoaches()
  const judgeA = parseJudge(fs.readFileSync(JUDGE_A_FILE, 'utf8'))
  const judgeB = parseJudge(fs.readFileSync(JUDGE_B_FILE, 'utf8'))
  const fixes = readFixes(FIXES_FILE)
  const siblings = siblingValues(coaches, readLegends(SIBLING_DIR))

  if (mode === 'check') {
    const result = checkStyles({ coaches, judgeA, judgeB, fixes, siblings })
    for (const side of ['a', 'b'] as const) {
      console.log(`judge ${side} vs sibling`)
      for (const row of result.agreements[side]) {
        console.log(`${row.kind}: compared ${row.compared}, equal ${row.equal}, within 1 ${row.withinOne}`)
      }
    }
    console.log('unsettled disagreements')
    if (result.disagreements.length === 0) console.log('none')
    else for (const d of result.disagreements) console.log(`${d.id} ${d.kind} ${d.a} ${d.b}`)
    return
  }

  const formations = readFormationFile(FORMATIONS_FILE)
  const facts = factsFor(coaches, formations)
  let result: BuildResult
  try {
    result = buildStyles({ coaches, judgeA, judgeB, fixes, siblings, facts })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
    return
  }
  const sorted: StyleFile = {}
  for (const id of Object.keys(result.file).sort()) sorted[id] = result.file[id]
  fs.writeFileSync(STYLES_FILE, `${JSON.stringify(sorted, null, 2)}\n`)
  console.log(`values by method: ${METHODS.map((method) => `${method} ${result.counts[method]}`).join(' · ')}`)
  console.log(
    `coaches with all ten estimated: ${result.allEstimated.length}${result.allEstimated.length ? ` (${result.allEstimated.join(', ')})` : ''}`,
  )
  for (const kind of CHARACTERISTICS) {
    const values = (SLIDERS as readonly string[]).includes(kind) ? [1, 2, 3, 4, 5] : [-2, -1, 0, 1, 2]
    console.log(`${kind}: ${values.map((value) => `${value}:${result.distribution[kind][value] ?? 0}`).join(' ')}`)
  }
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) run()
