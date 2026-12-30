// The format's 16 positions and the helpers that read, validate, copy and review the position fixes of players.
import fs from 'node:fs'
import type { Doc } from './almanac.ts'
import type { QueueLine } from './coachqueue.ts'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The format's 16 positions, in the format's order. */
export const POSITIONS: readonly string[] = [
  'GK',
  'LDF',
  'CDF',
  'RDF',
  'LDM',
  'CDM',
  'RDM',
  'LMF',
  'CMF',
  'RMF',
  'LAM',
  'CAM',
  'RAM',
  'LFW',
  'CFW',
  'RFW',
]

/** The 15 outfield positions: every position except the goalkeeper's. */
export const OUTFIELD: readonly string[] = POSITIONS.filter((position) => position !== 'GK')

const LINES: Readonly<Record<string, 'defender' | 'midfielder' | 'forward' | 'goalkeeper'>> = {
  GK: 'goalkeeper',
  LDF: 'defender',
  CDF: 'defender',
  RDF: 'defender',
  LDM: 'midfielder',
  CDM: 'midfielder',
  RDM: 'midfielder',
  LMF: 'midfielder',
  CMF: 'midfielder',
  RMF: 'midfielder',
  LAM: 'midfielder',
  CAM: 'midfielder',
  RAM: 'midfielder',
  LFW: 'forward',
  CFW: 'forward',
  RFW: 'forward',
}

/** The line of a position: defence is defender, every midfield line is midfielder and attack is forward. */
export function lineOf(position: string): 'defender' | 'midfielder' | 'forward' | 'goalkeeper' {
  const line = LINES[position]
  if (!line) throw new Error(`unknown position: ${position}`)
  return line
}

/** One player's fixed positions in research/position-fixes.json, with how they were found and copied from whom. */
export interface PositionFix {
  mainPosition: string
  role: string
  otherPositions?: { position: string; level: number }[]
  methods: string[]
  copiedFrom?: string
}

/** The position fixes file, by player id. */
export type PositionFile = Record<string, PositionFix>

const cloneFix = (fix: PositionFix): PositionFix => {
  const out: PositionFix = { ...fix }
  out.mainPosition = fix.mainPosition
  out.role = fix.role
  out.methods = [...fix.methods]
  if (fix.otherPositions !== undefined) {
    out.otherPositions = fix.otherPositions.map((other) => ({ position: other.position, level: other.level }))
  }
  return out
}

const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key)

/** Throws naming the id when a position fix breaks a rule of the format. */
export function validateFix(id: string, fix: unknown): void {
  const fail = (message: string): never => {
    throw new Error(`position fix ${id}: ${message}`)
  }
  if (!isObject(fix)) return fail('entry is not an object')
  const main = fix.mainPosition
  if (typeof main !== 'string' || !OUTFIELD.includes(main)) {
    return fail(`mainPosition ${JSON.stringify(main)} is not one of the outfield positions`)
  }
  const line = lineOf(main)
  if (typeof fix.role !== 'string' || fix.role !== line) {
    return fail(`role ${JSON.stringify(fix.role)} is not ${line} for ${main}`)
  }
  if (!Array.isArray(fix.methods) || fix.methods.some((method) => typeof method !== 'string')) {
    return fail('methods is not a list of strings')
  }
  if (fix.otherPositions !== undefined) {
    if (!Array.isArray(fix.otherPositions)) return fail('otherPositions is not a list')
    const seen = new Set<string>()
    fix.otherPositions.forEach((other: unknown, index: number) => {
      if (!isObject(other)) return fail(`otherPositions/${index} is not an object`)
      const position = other.position
      if (typeof position !== 'string' || !POSITIONS.includes(position)) {
        return fail(`otherPositions/${index} position ${JSON.stringify(position)} is unknown`)
      }
      if (position === 'GK') return fail(`otherPositions/${index} position GK is only for goalkeepers`)
      if (seen.has(position)) return fail(`otherPositions/${index} repeats ${position}`)
      if (position === main) return fail(`otherPositions/${index} equals the main position ${main}`)
      const level = other.level
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 4) {
        return fail(`otherPositions/${index} level ${JSON.stringify(level)} is not an integer 1 to 4`)
      }
      seen.add(position)
    })
  }
}

/** Reads the position fixes file; a missing file is empty, a malformed file or entry throws naming the id. */
export function readPositionFile(file: string): PositionFile {
  if (!fs.existsSync(file)) return {}
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`position fixes file ${file}: not a JSON object`)
  const out: PositionFile = {}
  for (const [id, raw] of Object.entries(parsed)) {
    validateFix(id, raw)
    out[id] = cloneFix(raw as PositionFix)
  }
  return out
}

/** Writes the position fixes file with its ids sorted, in the format's JSON style, validating each entry. */
export function writePositionFile(file: string, data: PositionFile): void {
  const sorted: PositionFile = {}
  for (const id of Object.keys(data).sort()) {
    validateFix(id, data[id])
    sorted[id] = cloneFix(data[id])
  }
  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`)
}

/** Copies the outfield positions of a legend person to this almanac's player, or null for a goalkeeper or invalid main. */
export function copyFix(legend: Doc, current: Doc): PositionFix | null {
  const legendPlayer = legend?.player
  const currentPlayer = current?.player
  if (!isObject(legendPlayer) || !isObject(currentPlayer)) return null
  const main = legendPlayer.mainPosition
  if (legendPlayer.role === 'goalkeeper' || currentPlayer.role === 'goalkeeper') return null
  if (main === 'GK' || currentPlayer.mainPosition === 'GK') return null
  if (typeof main !== 'string' || !OUTFIELD.includes(main)) return null

  const others: { position: string; level: number }[] = []
  const seen = new Set<string>()
  if (Array.isArray(legendPlayer.otherPositions)) {
    for (const other of legendPlayer.otherPositions) {
      if (!isObject(other)) continue
      const position = other.position
      const level = other.level
      if (typeof position !== 'string' || !OUTFIELD.includes(position)) continue
      if (position === main || seen.has(position)) continue
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 4) continue
      seen.add(position)
      others.push({ position, level })
    }
  }

  const fix: PositionFix = { mainPosition: main, role: lineOf(main), methods: ['legends'] }
  if (others.length) fix.otherPositions = others
  return fix
}

/** Refreshes an existing legend-copied fix from the legend document, or null when it is not a pure copy or changes nothing. */
export function refreshFix(
  existing: PositionFix,
  legendDoc: Doc,
  current: Doc,
  legendId: string,
): PositionFix | null {
  if (existing.methods.length !== 1 || existing.methods[0] !== 'legends') return null
  const fix = copyFix(legendDoc, current)
  if (!fix) return null
  if (fix.mainPosition === existing.mainPosition && fix.role === existing.role) {
    const key = (other: { position: string; level: number }): string => `${other.position}:${other.level}`
    const before = new Set((existing.otherPositions ?? []).map(key))
    const after = new Set((fix.otherPositions ?? []).map(key))
    if (before.size === after.size && [...before].every((entry) => after.has(entry))) return null
  }
  return { ...fix, copiedFrom: legendId }
}

/** The review queue line of one player: a search over every position he played, then one judge. */
export function buildLine(person: Doc, clubName: string): QueueLine {
  const name = person?.name?.known ?? ''
  const year = String(person?.born ?? '').slice(0, 4)
  const nationality = person?.nationality ?? ''
  const player = person?.player ?? {}
  const peak = player.primeYear
  const main = player.mainPosition
  const search = `Positions played by the footballer ${name} (born ${year}, nationality code ${nationality}, peak around ${peak}, main club ${clubName}) over his career: his main position and every other position or side he played, such as right or left back, wing-back, defensive midfield, flank of a midfield four, wide attacking midfield, winger, second striker, centre-forward. Which did he play regularly and which only a few times? Cite sources (Wikipedia, position databases, match reports).`
  const judge = `For the footballer ${name} (born ${year}, nationality code ${nationality}, peak around ${peak}, main club ${clubName}), read the evidence and give his main position and how often he played each position over his career. Positions: CDF centre-back, RDF right-back, LDF left-back, CDM defensive midfield, CMF central midfield, RMF right flank of a midfield four or five, LMF left flank, CAM attacking midfielder behind the strikers, RAM right wide attacking midfielder who cuts inside and creates, LAM left wide attacking midfielder, RFW right winger of a front three who finishes and defends little, LFW left winger, CFW centre-forward. Criteria: a winger who attacks from the flank and scores is RFW or LFW; RAM and LAM are for the wide playmaker who drifts inside; RMF and LMF are the flank of a flat midfield four with defensive duty; CFW only for a true centre-forward, a second striker is CAM or a flank; when the evidence is split between the centre and a flank, the flank wins; before 1983 the outside winger (tornante, ala) is RFW or LFW and the wide midfielder of a 4-4-2 is RMF or LMF. Levels: 4 = his main position, 3 = played regularly with success (seasons at it, or listed as a secondary position), 2 = played several times, 1 = rarely, 0 = never or no evidence. Stored now: main ${main}. Reply only JSON: {"main":"<position>","confidence":"high|medium|low","levels":{"CDF":n,"RDF":n,"LDF":n,"CDM":n,"CMF":n,"RMF":n,"LMF":n,"CAM":n,"RAM":n,"LAM":n,"RFW":n,"LFW":n,"CFW":n},"why":"<one sentence with the evidence>"}.`
  return { key: `pos:${person.id}`, search, judge }
}

/** The position fix of one judged answer, or null when the answer is unusable or changes nothing. */
export function fixFromAnswer(answer: unknown, current: Doc): PositionFix | null {
  if (!isObject(answer)) return null
  const player = current?.player
  if (!isObject(player)) return null
  if (player.role === 'goalkeeper' || player.mainPosition === 'GK') return null
  const currentMain = player.mainPosition
  const currentRole = player.role
  if (typeof currentMain !== 'string' || !OUTFIELD.includes(currentMain)) return null

  const main = answer.main
  const confidence = answer.confidence
  const levels = answer.levels
  if (typeof main !== 'string') return null
  if (confidence !== 'high' && confidence !== 'medium' && confidence !== 'low') return null
  if (!isObject(levels)) return null

  const judged = (position: string): number => {
    const value = levels[position]
    return typeof value === 'number' && Number.isFinite(value) ? value : 0
  }
  const mainChanges =
    OUTFIELD.includes(main) && main !== currentMain && confidence === 'high' && judged(main) === 4
  const finalMain = mainChanges ? main : currentMain
  const finalRole = lineOf(finalMain)

  const others: { position: string; level: number }[] = []
  for (const position of OUTFIELD) {
    if (position === finalMain) continue
    const value = judged(position)
    if (value < 2) continue
    const level = mainChanges && position === currentMain ? 3 : Math.min(value, 3)
    others.push({ position, level })
  }
  others.sort((a, b) => b.level - a.level || OUTFIELD.indexOf(a.position) - OUTFIELD.indexOf(b.position))
  const capped = others.slice(0, 5)

  if (finalMain === currentMain && finalRole === currentRole && capped.length === 0) return null
  const fix: PositionFix = { mainPosition: finalMain, role: finalRole, methods: ['review'] }
  if (capped.length) fix.otherPositions = capped
  return fix
}

/** Applies the position answers to the fixes file, keeping existing entries and ignoring other keys and unknown ids. */
export function applyAnswers(
  answers: readonly { key: string; answer?: unknown }[],
  persons: Record<string, Doc>,
  existing: PositionFile,
): PositionFile {
  const out: PositionFile = {}
  for (const [id, entry] of Object.entries(existing)) out[id] = cloneFix(entry)
  for (const row of answers) {
    if (typeof row?.key !== 'string' || !row.key.startsWith('pos:')) continue
    const id = row.key.slice('pos:'.length)
    if (!hasOwn(persons, id)) continue
    if (hasOwn(out, id)) continue
    const fix = fixFromAnswer(row.answer, persons[id])
    if (fix) out[id] = fix
  }
  return out
}

/** The counts of entries, entries by method, entries changing the main position and entries gaining other positions. */
export function summarise(
  file: PositionFile,
  people: Record<string, Doc> | readonly Doc[],
): { entries: number; byMethod: Record<string, number>; mainChanged: number; withOthers: number } {
  const byId = new Map<string, Doc>()
  if (Array.isArray(people)) {
    for (const person of people) if (typeof person?.id === 'string') byId.set(person.id, person)
  } else {
    for (const [id, person] of Object.entries(people ?? {})) byId.set(id, person)
  }
  const byMethod: Record<string, number> = {}
  let mainChanged = 0
  let withOthers = 0
  for (const [id, entry] of Object.entries(file)) {
    for (const method of new Set(entry.methods)) {
      byMethod[method] = (byMethod[method] ?? 0) + 1
    }
    const current = byId.get(id)?.player?.mainPosition
    if (typeof current === 'string' && current !== entry.mainPosition) mainChanged++
    if ((entry.otherPositions?.length ?? 0) > 0) withOthers++
  }
  return { entries: Object.keys(file).length, byMethod, mainChanged, withOthers }
}
