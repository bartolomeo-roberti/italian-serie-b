// Pure helpers for the coaches build: the spells of a coach from his Serie B seasons.
export interface SpellRow {
  club: string
  season: string
}
export interface Spell {
  team: string
  from: number
  to: number
}

/** One spell for each run of consecutive seasons at the same club, sorted by from then team. */
export function spellsOf(rows: SpellRow[]): Spell[] {
  const yearsByClub = new Map<string, Set<number>>()
  for (const row of rows) {
    const year = Number(row.season.slice(0, 4))
    if (!Number.isFinite(year)) continue
    let years = yearsByClub.get(row.club)
    if (!years) {
      years = new Set()
      yearsByClub.set(row.club, years)
    }
    years.add(year)
  }
  const spells: Spell[] = []
  for (const [team, set] of yearsByClub) {
    const years = [...set].sort((a, b) => a - b)
    let start = years[0]
    let last = years[0]
    for (let i = 1; i < years.length; i++) {
      if (years[i] === last + 1) {
        last = years[i]
        continue
      }
      spells.push({ team, from: start, to: last + 1 })
      start = years[i]
      last = years[i]
    }
    spells.push({ team, from: start, to: last + 1 })
  }
  return spells.sort((a, b) => a.from - b.from || (a.team < b.team ? -1 : a.team > b.team ? 1 : 0))
}
