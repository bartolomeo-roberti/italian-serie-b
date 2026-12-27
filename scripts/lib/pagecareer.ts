// Pure helpers for career rows read from a player's Italian Wikipedia page: parsing the `Squadre` career table,
// learning club-file targets from existing rows, filling seasons missing between existing career rows, and finding
// implausible rows to drop. No IO and no network.
export interface ParsedRow {
  from: number
  to: number | null
  open: boolean
  loan: boolean
  club: string
  apps?: number
  goals?: number
  conceded?: number
}

export interface CareerRow {
  season: string
  club?: string
  clubName?: string
  apps?: number
  goals?: number
  conceded?: number
}

export interface ClubVote {
  target: string
  year: number
}

export type ClubVotes = Map<string, ClubVote[]>

export type DropReason = 'child' | 'over-fifty' | 'after-page'

export interface Implausible {
  index: number
  reason: DropReason
}

const NO_CLUB = /^(?:inattivo|svincolato|squalificato|ritirato)(?:\b|$)/i

function stripRefs(text: string): string {
  return text
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
}

function splitTopLevel(content: string): string[] {
  const parts: string[] = []
  let current = ''
  let links = 0
  let templates = 0
  for (let i = 0; i < content.length; i++) {
    const a = content[i]
    const b = content[i + 1]
    if (a === '[' && b === '[') {
      links++
      current += '[['
      i++
    } else if (a === ']' && b === ']' && links > 0) {
      links--
      current += ']]'
      i++
    } else if (a === '{' && b === '{') {
      templates++
      current += '{{'
      i++
    } else if (a === '}' && b === '}' && templates > 0) {
      templates--
      current += '}}'
      i++
    } else if (a === '|' && links === 0 && templates === 0) {
      parts.push(current)
      current = ''
    } else {
      current += a
    }
  }
  parts.push(current)
  return parts
}

function cleanText(raw: string): string {
  let out = raw.replace(/<!--[\s\S]*?-->/g, '')
  out = stripRefs(out)
  for (let i = 0; i < 10; i++) {
    const next = out.replace(/\{\{\s*(?:simbolo|bandiera)\s*\|[^{}]*\}\}/gi, '')
    if (next === out) break
    out = next
  }
  for (let i = 0; i < 10 && out.includes('[['); i++) {
    const next = out.replace(/\[\[([^\[\]]*)\]\]/g, (_match, inner: string) => {
      const parts = splitTopLevel(inner)
      const target = parts[0].trim()
      if (parts.length > 1) {
        const display = parts.slice(1).join('|').trim()
        return display || target.replace(/#.*$/, '').trim()
      }
      return target.replace(/#.*$/, '').trim()
    })
    if (next === out) break
    out = next
  }
  for (let i = 0; i < 20 && /\{\{[^{}]*\}\}/.test(out); i++) {
    const next = out.replace(/\{\{([^{}]*)\}\}/g, (_match, inner: string) => {
      const parts = splitTopLevel(inner)
      const name = parts[0].trim()
      if (/^(?:simbolo|bandiera)\b/i.test(name)) return ''
      const calcio = /^calcio\s+(.+)$/i.exec(name)
      if (calcio) return calcio[1].trim()
      if (/^calcio$/i.test(name)) return (parts[1] ?? '').trim()
      if (parts.length > 1) {
        let arg = parts[1].trim()
        const eq = arg.indexOf('=')
        if (eq > 0 && /^[A-Za-z0-9_]+\s*$/.test(arg.slice(0, eq))) arg = arg.slice(eq + 1).trim()
        return arg
      }
      return ''
    })
    if (next === out) break
    out = next
  }
  out = out.replace(/'''?/g, '')
  return out.replace(/\s+/g, ' ').trim()
}

function cleanClub(raw: string): { club: string; loan: boolean } {
  let text = cleanText(raw)
  const loan = /→|&rarr;/i.test(text)
  if (loan) text = text.replace(/→|&rarr;/gi, ' ')
  text = text.replace(/\s+/g, ' ').trim()
  return { club: text, loan }
}

function parseYears(text: string): { from: number; to: number | null; open: boolean } | null {
  const value = text.trim()
  const open = /^(\d{4})\s*[-–—]\s*$/.exec(value)
  if (open) return { from: Number(open[1]), to: null, open: true }
  const closed = /^(\d{4})\s*[-–—]\s*(\d{4})$/.exec(value)
  if (closed) return { from: Number(closed[1]), to: Number(closed[2]), open: false }
  const single = /^(\d{4})$/.exec(value)
  if (single) return { from: Number(single[1]), to: null, open: false }
  return null
}

function parseFigures(raw: string): { apps?: number; goals?: number; conceded?: number } {
  const value = cleanText(raw)
  const out: { apps?: number; goals?: number; conceded?: number } = {}
  if (!value) return out
  const appsMatch = /^(\d+|\?)/.exec(value)
  if (!appsMatch) return out
  if (appsMatch[1] !== '?') out.apps = Number(appsMatch[1])
  const bracket = /\(\s*(-?\d+|\?)\s*\)/.exec(value)
  if (bracket && bracket[1] !== '?') {
    const number = Number(bracket[1])
    if (number < 0) out.conceded = -number
    else out.goals = number
  }
  return out
}

/** The `Squadre` career-table rows of a player's Italian Wikipedia page. */
export function parseCareerTable(wikitext: string): ParsedRow[] {
  if (typeof wikitext !== 'string' || !wikitext) return []
  const source = stripRefs(wikitext.replace(/<!--[\s\S]*?-->/g, ''))
  const start = /^\s*\|\s*Squadre\s*=/m.exec(source)
  if (!start) return []
  const rest = source.slice(start.index + start[0].length)
  const stops = [
    /^\s*\|\s*Name\s*=/mi,
    /^\s*\|\s*(?:Squadre\s*Nazionali|Squadre\s*Giovanili|Giovanili|Nazionali)\s*=/mi,
    /^\s*\}\}/m,
  ]
  let end = rest.length
  for (const pattern of stops) {
    const match = pattern.exec(rest)
    if (match && match.index < end) end = match.index
  }
  const body = rest.slice(0, end)
  const rows: ParsedRow[] = []
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) continue
    const columns = splitTopLevel(trimmed.slice(1))
    if (columns.length < 2) continue
    const years = parseYears(cleanText(columns[0]))
    if (!years) continue
    const { club, loan } = cleanClub(columns[1] ?? '')
    const figures = parseFigures(columns[2] ?? '')
    const row: ParsedRow = { from: years.from, to: years.to, open: years.open, loan, club }
    if (figures.apps !== undefined) row.apps = figures.apps
    if (figures.goals !== undefined) row.goals = figures.goals
    if (figures.conceded !== undefined) row.conceded = figures.conceded
    rows.push(row)
  }
  return rows
}

function fold(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isNoClub(club: string): boolean {
  return NO_CLUB.test(club.trim())
}

function isRange(row: ParsedRow): boolean {
  return row.open || row.to !== null
}

function coversRange(row: ParsedRow, year: number): boolean {
  if (!isRange(row)) return false
  if (row.open) return year >= row.from
  return year >= row.from && year < (row.to as number)
}

function rowYear(row: { season?: unknown }): number | null {
  const season = row?.season
  if (typeof season !== 'string') return null
  const slash = /^(\d{4})\/(\d{2})$/.exec(season)
  if (slash) return Number(slash[1])
  const bare = /^(\d{4})$/.exec(season)
  if (bare) return Number(bare[1])
  return null
}

function seasonLabel(year: number): string {
  return `${year}/${String((year + 1) % 100).padStart(2, '0')}`
}

function targetOf(row: CareerRow): string | null {
  if (typeof row.club === 'string' && row.club.length > 0) return `club:${row.club}`
  if (typeof row.clubName === 'string' && row.clubName.length > 0) return `name:${row.clubName}`
  return null
}

/** Votes from folded table club names to career-row club targets, one per career row covered by exactly one range. */
export function learnClubs(players: readonly { rows: readonly ParsedRow[]; career: readonly CareerRow[] }[]): ClubVotes {
  const votes: ClubVotes = new Map()
  for (const player of players) {
    for (const careerRow of player.career ?? []) {
      const year = rowYear(careerRow)
      if (year === null) continue
      const target = targetOf(careerRow)
      if (!target) continue
      let covering: ParsedRow | null = null
      let count = 0
      for (const row of player.rows ?? []) {
        if (!coversRange(row, year)) continue
        if (row.club.trim() === '' || isNoClub(row.club)) continue
        covering = row
        count++
      }
      if (count !== 1 || !covering) continue
      const key = fold(covering.club)
      if (!key) continue
      const list = votes.get(key) ?? []
      list.push({ target, year })
      votes.set(key, list)
    }
  }
  return votes
}

/** The learned target for a table club name at a season start year, or null when no rule decides one. */
export function clubFor(votes: ReadonlyMap<string, readonly ClubVote[]>, name: string, year: number): string | null {
  const list = votes.get(fold(name))
  if (!list || !list.length) return null
  const counts = new Map<string, number>()
  for (const vote of list) counts.set(vote.target, (counts.get(vote.target) ?? 0) + 1)
  for (const [target, count] of counts) {
    if (count >= 2 && count * 5 >= list.length * 3) return target
  }
  const eligible: string[] = []
  for (const [target, count] of counts) if (count >= 2) eligible.push(target)
  if (eligible.length < 2) return null
  let best: { target: string; distance: number; count: number } | null = null
  for (const target of eligible) {
    let distance = Infinity
    for (const vote of list) {
      if (vote.target !== target) continue
      const value = Math.abs(vote.year - year)
      if (value < distance) distance = value
    }
    const count = counts.get(target) ?? 0
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && (count > best.count || (count === best.count && target < best.target)))
    ) {
      best = { target, distance, count }
    }
  }
  return best ? best.target : null
}

function rowFor(entry: ParsedRow, year: number, lookup: (name: string, year: number) => string | null): CareerRow {
  const season = seasonLabel(year)
  const target = lookup(entry.club, year)
  if (typeof target === 'string' && target.startsWith('club:')) {
    return { season, club: target.slice('club:'.length) }
  }
  if (typeof target === 'string' && target.startsWith('name:')) {
    return { season, clubName: target.slice('name:'.length) }
  }
  return { season, clubName: entry.club }
}

function addFigures(row: CareerRow, entry: ParsedRow): void {
  if (entry.apps === undefined) return
  const allowed = entry.apps === 0 || (entry.apps >= 1 && entry.apps <= 70)
  if (!allowed) return
  row.apps = entry.apps
  if (entry.goals !== undefined) row.goals = entry.goals
  if (entry.conceded !== undefined) row.conceded = entry.conceded
}

/** Two spells at one club in one season become one row; its figures are the sums, left out when a spell has none. */
function joinSpells(rows: CareerRow[]): CareerRow[] {
  const out: CareerRow[] = []
  for (const row of rows) {
    const first = out.find((r) => r.season === row.season && r.club === row.club && r.clubName === row.clubName)
    if (!first) { out.push(row); continue }
    for (const key of ['apps', 'goals', 'conceded'] as const) {
      if (first[key] === undefined || row[key] === undefined) delete first[key]
      else first[key] += row[key]
    }
  }
  return out
}

/** Career rows for the seasons strictly between the first and last career start year that have no row. */
export function missingRows({
  career,
  rows,
  clubFor: lookup,
  born,
}: {
  career: readonly CareerRow[]
  rows: readonly ParsedRow[]
  clubFor: (name: string, year: number) => string | null
  born?: number
}): CareerRow[] {
  const years = new Set<number>()
  for (const row of career ?? []) {
    const year = rowYear(row)
    if (year !== null) years.add(year)
  }
  if (!years.size) return []
  let first = Infinity
  let last = -Infinity
  for (const year of years) {
    if (year < first) first = year
    if (year > last) last = year
  }
  const missing: number[] = []
  for (let year = first + 1; year < last; year++) {
    if (years.has(year)) continue
    if (year === 1943 || year === 1944) continue
    if (born !== undefined && year - born < 15) continue
    missing.push(year)
  }
  const missingSet = new Set(missing)
  const out: CareerRow[] = []
  for (const year of missing) {
    const covering: ParsedRow[] = []
    for (const row of rows ?? []) {
      if (!coversRange(row, year)) continue
      if (row.club.trim() === '' || isNoClub(row.club)) continue
      covering.push(row)
    }
    if (covering.length) {
      for (const entry of covering) {
        const row = rowFor(entry, year, lookup)
        if (!entry.open && entry.to !== null && entry.to - entry.from === 1) addFigures(row, entry)
        out.push(row)
      }
      continue
    }
    for (const entry of rows ?? []) {
      if (entry.open || entry.to !== null) continue
      if (entry.club.trim() === '' || isNoClub(entry.club)) continue
      const candidates = [entry.from - 1, entry.from].filter((candidate) => missingSet.has(candidate))
      if (candidates.length !== 1 || candidates[0] !== year) continue
      const row = rowFor(entry, year, lookup)
      addFigures(row, entry)
      out.push(row)
    }
  }
  return joinSpells(out)
}

/** The indexes of career rows to drop, each with its reason. */
export function implausibleRows({
  career,
  born,
  rows,
  played,
  clubFor: lookup,
}: {
  career: readonly CareerRow[]
  born?: number
  rows: readonly ParsedRow[]
  played: ReadonlySet<number>
  clubFor?: (name: string, year: number) => string | null
}): Implausible[] {
  const list = rows ?? []
  const knownRows = list.length > 0
  const hasOpen = list.some((row) => row.open)
  let lastEntry: ParsedRow | null = null
  let lastTableYear = Number.NEGATIVE_INFINITY
  for (const row of list) {
    const end = row.to ?? row.from
    if (end >= lastTableYear) {
      lastTableYear = end
      lastEntry = row
    }
  }
  const out: Implausible[] = []
  ;(career ?? []).forEach((row, index) => {
    const year = rowYear(row)
    if (year === null) return
    const inPlayed = played.has(year)
    if (born !== undefined) {
      const age = year - born
      if (age < 15 && !inPlayed) {
        out.push({ index, reason: 'child' })
        return
      }
      if (age >= 50) {
        out.push({ index, reason: 'over-fifty' })
        return
      }
      if (knownRows && !hasOpen && year >= lastTableYear + 2 && age >= 38 && !inPlayed) {
        const rowTarget = targetOf(row)
        let appears = false
        if (rowTarget !== null) {
          if (lookup) {
            const lastTarget = lastEntry ? lookup(lastEntry.club, year) : null
            appears = lastTarget !== null && rowTarget === lastTarget
          } else if (lastEntry) {
            appears = typeof row.clubName === 'string' && fold(row.clubName) === fold(lastEntry.club)
          }
        }
        if (!appears) out.push({ index, reason: 'after-page' })
      }
    }
  })
  return out
}
