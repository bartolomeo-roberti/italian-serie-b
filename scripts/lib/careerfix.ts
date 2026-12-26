// Pure helpers for career-row fixes: index-only figure fixes that never touch a row that already has apps or change
// season, club or clubName, plus mainClub recomputation after a fix. No IO and no network.
import { mainClubOf, type SerieBRow } from './career.ts'

/** The start year of the last season the almanac covers (2025-26); a later season is still being played and carries no figures. */
export const LAST_SEASON_START = 2025

export interface CareerFix {
  id: string
  row: number
  season: string
  apps: number
  goals?: number
}

/**
 * Returns the persons with apps and goals set only on the rows a fix names by index and only when the row has no apps;
 * never adds or removes a row and never changes season, club or clubName. Throws when a fix does not match the file.
 */
export function applyFixes<T extends { id?: string; career?: any[] }>(persons: readonly T[], fixes: readonly CareerFix[]): T[] {
  const byPerson = new Map<string, CareerFix[]>()
  for (const fix of fixes) {
    const list = byPerson.get(fix.id) ?? []
    list.push(fix)
    byPerson.set(fix.id, list)
  }
  const known = new Map<string, T>()
  for (const person of persons) if (typeof person.id === 'string') known.set(person.id, person)
  for (const fix of fixes) {
    if (typeof fix.id !== 'string' || !known.has(fix.id)) {
      throw new Error(`fix names person ${JSON.stringify(fix.id)}, which is not in the file`)
    }
  }
  return persons.map((person) => {
    const list = typeof person.id === 'string' ? byPerson.get(person.id) : undefined
    if (!list) return person
    const career = person.career
    if (!Array.isArray(career)) throw new Error(`person ${JSON.stringify(person.id)} has no career list`)
    const rowFixes = new Map<number, CareerFix>()
    for (const fix of list) {
      if (!Number.isInteger(fix.row) || fix.row < 0 || fix.row >= career.length) {
        throw new Error(`fix for ${person.id} names row ${JSON.stringify(fix.row)}, outside the career`)
      }
      const row = career[fix.row]
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`fix for ${person.id} row ${fix.row} is not an object`)
      }
      if (row.season !== fix.season) {
        throw new Error(
          `fix for ${person.id} row ${fix.row} names season ${JSON.stringify(fix.season)}, but the file has ${JSON.stringify(row.season)}`,
        )
      }
      rowFixes.set(fix.row, fix)
    }
    const nextCareer = career.map((row, index) => {
      const fix = rowFixes.get(index)
      if (!fix || row.apps !== undefined) return row
      const next = { ...row, apps: fix.apps }
      if (fix.goals !== undefined) next.goals = fix.goals
      return next
    })
    if (nextCareer.every((row, index) => row === career[index])) return person
    return { ...person, career: nextCareer }
  })
}

/**
 * Recomputes a person's mainClub from the career rows that are Serie B rows: rows with a club whose season
 * (1986/87 -> 1986-87) is in that club's seasons set in serieBSeasonsByClub. No Serie B row keeps the current mainClub.
 */
export function recomputeMainClub<T extends { mainClub?: string; career?: any[] }>(
  person: T,
  serieBSeasonsByClub: ReadonlyMap<string, ReadonlySet<string>>,
): string | undefined {
  const rows: SerieBRow[] = []
  for (const row of person.career ?? []) {
    if (typeof row?.club !== 'string') continue
    const seasons = serieBSeasonsByClub.get(row.club)
    const season = String(row.season ?? '').replace('/', '-')
    if (!seasons?.has(season)) continue
    const out: SerieBRow = { season: String(row.season), club: row.club }
    if (typeof row.apps === 'number') out.apps = row.apps
    if (typeof row.goals === 'number') out.goals = row.goals
    rows.push(out)
  }
  if (!rows.length) return person.mainClub
  return mainClubOf(rows) ?? person.mainClub
}
