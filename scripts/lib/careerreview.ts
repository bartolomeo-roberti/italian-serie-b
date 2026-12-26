// Pure helpers for reviewing the career rows of research/persons.json that still have no league appearances:
// queue lines per chunk of rows, and career fixes from judged answers. No IO and no network.
import type { Doc } from './almanac.ts'
import type { QueueLine } from './coachqueue.ts'
import { LAST_SEASON_START, type CareerFix } from './careerfix.ts'

export const CHUNK = 40

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key)

/** The queue lines of a person's career rows without apps, one line per chunk of 40 rows. */
export function buildLines(person: Doc, clubName: (id: string) => string | undefined): QueueLine[] {
  const career: Doc[] = Array.isArray(person?.career) ? person.career : []
  const empty: { row: Doc; index: number }[] = []
  career.forEach((row, index) => {
    if (row?.apps === undefined) empty.push({ row, index })
  })
  if (!empty.length) return []
  const known = person?.name?.known ?? person?.id ?? '?'
  const born = person?.born ?? '?'
  const nationality = person?.nationality ?? '?'
  const who = `${known} (born ${born}, ${nationality})`
  const lines: QueueLine[] = []
  for (let chunk = 0; chunk * CHUNK < empty.length; chunk++) {
    const part = empty.slice(chunk * CHUNK, (chunk + 1) * CHUNK)
    const rowsText = part
      .map(({ row, index }) => {
        const club = row?.club ? (clubName(String(row.club)) ?? String(row.club)) : (row?.clubName ?? '?')
        return `${index}: ${row?.season ?? '?'} ${club}`
      })
      .join('\n')
    lines.push({
      key: `career:${person.id}:${chunk}`,
      search: `Season-by-season career statistics of the footballer ${who}: for each season and club, league appearances and league goals (Wikipedia, national federation or club sites, statistics databases). Seasons wanted:\n${rowsText}`,
      judge: `From the evidence, give league appearances and league goals of the footballer ${who} for each numbered row below (season and club). League only: no cups, no European games, no national team, no friendlies. Count a row only when the evidence states the figure for that club and that season; otherwise null. Never estimate, never split a total across seasons. Rows:\n${rowsText}\nReply only JSON: {"rows":{"<row number>":{"apps":n or null,"goals":n or null}}}.`,
    })
  }
  return lines
}

/** The career fixes of the judged answers, ignoring unknown people, malformed answers and rows out of range. */
export function fixesFromAnswers(answers: { key: string; answer?: unknown }[], persons: Record<string, Doc>): CareerFix[] {
  const fixes: CareerFix[] = []
  if (!Array.isArray(answers)) return fixes
  for (const entry of answers) {
    if (!isObject(entry) || typeof entry.key !== 'string' || !entry.key.startsWith('career:')) continue
    const parts = entry.key.split(':')
    if (parts.length !== 3 || !parts[1]) continue
    const id = parts[1]
    if (!isObject(persons) || !hasOwn(persons, id)) continue
    const person = persons[id]
    if (!isObject(person) || !Array.isArray(person.career)) continue
    if (!isObject(entry.answer) || !isObject(entry.answer.rows)) continue
    for (const [index, value] of Object.entries(entry.answer.rows as Record<string, unknown>)) {
      if (!/^(0|[1-9][0-9]*)$/.test(index)) continue
      const rowIndex = Number(index)
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= person.career.length) continue
      const row = person.career[rowIndex]
      if (!isObject(row) || row.apps !== undefined) continue
      const startYear = typeof row.season === 'string' ? Number(row.season.slice(0, 4)) : NaN
      if (Number.isFinite(startYear) && startYear > LAST_SEASON_START) continue
      if (!isObject(value)) continue
      const apps = value.apps
      if (typeof apps !== 'number' || !Number.isInteger(apps) || apps < 1 || apps > 70) continue
      const fix: CareerFix = { id, row: rowIndex, season: row.season, apps }
      const goals = value.goals
      if (typeof goals === 'number' && Number.isInteger(goals) && goals >= 0 && goals <= apps) fix.goals = goals
      fixes.push(fix)
    }
  }
  return fixes
}
