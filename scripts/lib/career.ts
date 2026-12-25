// Pure career assembly for research/persons.json: the format's season labels, Serie B rows plus P54 club spells
// (roster table wins, duplicate spells stay), the Serie B mainClub by seasons/appearances/first season, and the
// role from roster letters with the Wikidata group as fallback. No IO and no network.
export type Role = 'goalkeeper' | 'defender' | 'midfielder' | 'forward'

export interface SerieBRow {
  season: string
  club: string
  apps?: number
  goals?: number
  conceded?: number
}

export interface Spell {
  teamQid: string
  label: string
  startYear: number | null
  endYear: number | null
}

export interface CareerRow {
  season: string
  club?: string
  clubName?: string
  apps?: number
  goals?: number
  conceded?: number
}

export interface BuildCareerInput {
  serieB: SerieBRow[]
  spells: Spell[]
  clubOfTeam: (teamQid: string) => string | undefined
}

/** The format's two-year season: 1998 -> "1998/99", 1999 -> "1999/00". */
export function seasonLabel(startYear: number): string {
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`
}

const seasonStartYear = (season: string): number => {
  const year = Number(season.slice(0, 4))
  return Number.isFinite(year) ? year : Number.MAX_SAFE_INTEGER
}

const EARLIEST_SPELL_YEAR = 1900 // Wikidata sometimes dates a loan to year 19, which is not a season.

/**
 * One row per Serie B row as it is, then each spell expanded to the seasons startYear..endYear-1 (endYear equal to
 * startYear or null gives the single season startYear; no startYear gives nothing). A season with a Serie B row is
 * never repeated from a spell; two spells covering the same season both stay; spell rows carry no figures.
 */
export function buildCareer({ serieB, spells, clubOfTeam }: BuildCareerInput): CareerRow[] {
  const rows: CareerRow[] = []
  const serieBSeasons = new Set<string>()
  for (const row of serieB) {
    serieBSeasons.add(row.season)
    const out: CareerRow = { season: row.season, club: row.club }
    // A goals or conceded figure only counts beside its appearances: a page that leaves the appearances column empty
    // gives a figure nothing can be compared with, so it is dropped here, where it is read (CAR-001).
    if (row.apps !== undefined) {
      out.apps = row.apps
      if (row.goals !== undefined) out.goals = row.goals
      if (row.conceded !== undefined) out.conceded = row.conceded
    }
    rows.push(out)
  }
  for (const spell of spells) {
    if (spell.startYear === null) continue
    if (spell.startYear < EARLIEST_SPELL_YEAR) continue
    if (spell.endYear !== null && spell.endYear < EARLIEST_SPELL_YEAR) continue
    const years: number[] = []
    if (spell.endYear === null || spell.endYear === spell.startYear) years.push(spell.startYear)
    else for (let year = spell.startYear; year < spell.endYear; year++) years.push(year)
    const club = clubOfTeam(spell.teamQid)
    for (const year of years) {
      const season = seasonLabel(year)
      if (serieBSeasons.has(season)) continue
      rows.push(club ? { season, club } : { season, clubName: spell.label })
    }
  }
  rows.sort((a, b) => seasonStartYear(a.season) - seasonStartYear(b.season))
  return rows
}

interface ClubTally {
  club: string
  seasons: Set<string>
  apps: number
  firstSeason: number
}

/** The club with most Serie B seasons; ties go to more appearances summed over rows with apps, then earlier first season. */
export function mainClubOf(serieBRows: SerieBRow[]): string | null {
  const tallies = new Map<string, ClubTally>()
  for (const row of serieBRows) {
    let tally = tallies.get(row.club)
    if (!tally) {
      tally = { club: row.club, seasons: new Set(), apps: 0, firstSeason: Number.MAX_SAFE_INTEGER }
      tallies.set(row.club, tally)
    }
    tally.seasons.add(row.season)
    if (typeof row.apps === 'number' && Number.isFinite(row.apps)) tally.apps += row.apps
    tally.firstSeason = Math.min(tally.firstSeason, seasonStartYear(row.season))
  }
  let best: ClubTally | null = null
  for (const tally of tallies.values()) {
    if (
      !best ||
      tally.seasons.size > best.seasons.size ||
      (tally.seasons.size === best.seasons.size && tally.apps > best.apps) ||
      (tally.seasons.size === best.seasons.size && tally.apps === best.apps && tally.firstSeason < best.firstSeason)
    ) {
      best = tally
    }
  }
  return best ? best.club : null
}

const LETTER_ROLE: Record<string, Role> = { P: 'goalkeeper', D: 'defender', C: 'midfielder', A: 'forward' }
const GROUP_ROLE: Record<string, Role> = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', FWD: 'forward' }

function roleFromWikidata(value: string | null): Role | null {
  if (!value) return null
  if (GROUP_ROLE[value]) return GROUP_ROLE[value]
  const lower = value.toLowerCase()
  if (lower === 'goalkeeper' || lower === 'defender' || lower === 'midfielder' || lower === 'forward') return lower
  return null
}

export interface RoleInput {
  roster: string[]
  wikidata: string | null
}
export interface RoleResult {
  role: Role | null
  roleRoster: Role | null
  roleWikidata: Role | null
}

/** Roster letters' majority (ties to the first letter by season order), else the Wikidata group. */
export function roleOf({ roster, wikidata }: RoleInput): RoleResult {
  const roleWikidata = roleFromWikidata(wikidata)
  const counts = new Map<string, number>()
  const firstIndex = new Map<string, number>()
  roster.forEach((letter, index) => {
    if (!LETTER_ROLE[letter]) return
    counts.set(letter, (counts.get(letter) ?? 0) + 1)
    if (!firstIndex.has(letter)) firstIndex.set(letter, index)
  })
  let bestLetter: string | null = null
  let bestCount = 0
  let bestFirst = Number.MAX_SAFE_INTEGER
  for (const [letter, count] of counts) {
    const first = firstIndex.get(letter)!
    if (count > bestCount || (count === bestCount && first < bestFirst)) {
      bestLetter = letter
      bestCount = count
      bestFirst = first
    }
  }
  const roleRoster = bestLetter ? LETTER_ROLE[bestLetter] : null
  return { role: roleRoster ?? roleWikidata, roleRoster, roleWikidata }
}
