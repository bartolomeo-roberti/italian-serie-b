// Pure parsers for the Italian Wikipedia pages of Serie B: the participants table of a season page, the roster
// and statistics blocks of a club-season page, and the attachment of statistics to roster entries.
export interface Participant {
  key: string
  page: string | null
}

export interface RosterEntry {
  title: string | null
  name: string
  role: string | null
  nation: string | null
}

export interface StatRow {
  title: string | null
  name: string
  apps: number | null
  goals: number | null
  conceded: number | null
}

export type MatchedRosterEntry = RosterEntry & {
  apps: number | null
  goals: number | null
  conceded: number | null
}

/** Splits template parameters on top-level `|`, ignoring pipes inside links and nested templates. */
function splitParams(content: string): string[] {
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

function paramsOf(content: string): { named: Map<string, string>; positional: string[] } {
  const named = new Map<string, string>()
  const positional: string[] = []
  for (const part of splitParams(content)) {
    const eq = part.indexOf('=')
    if (eq > 0) {
      const key = part.slice(0, eq).trim()
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        named.set(key, part.slice(eq + 1).trim())
        continue
      }
    }
    positional.push(part.trim())
  }
  return { named, positional }
}

function displayText(value: string): string {
  let out = value.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, target: string, display?: string) =>
    (display ?? target).trim(),
  )
  let previous = ''
  while (previous !== out) {
    previous = out
    out = out.replace(/\{\{[^{}]*\}\}/g, '')
  }
  return out.replace(/'''?/g, '').trim()
}

const NATION_CODES: Readonly<Record<string, string>> = {
  italia: 'ITA', italy: 'ITA', romania: 'ROU', argentina: 'ARG', brasile: 'BRA', brazil: 'BRA',
  francia: 'FRA', france: 'FRA', spagna: 'ESP', spain: 'ESP', germania: 'GER', germany: 'GER',
  inghilterra: 'ENG', england: 'ENG', portogallo: 'POR', portugal: 'POR', olanda: 'NED', netherlands: 'NED',
  belgio: 'BEL', belgium: 'BEL', svizzera: 'SUI', switzerland: 'SUI', austria: 'AUT', jugoslavia: 'YUG',
  croazia: 'CRO', serbia: 'SRB', slovenia: 'SVN', slovacchia: 'SVK', cecoslovacchia: 'TCH',
  czechoslovakia: 'TCH', 'repubblica ceca': 'CZE', 'czech republic': 'CZE', ungheria: 'HUN', hungary: 'HUN',
  polonia: 'POL', poland: 'POL', danimarca: 'DEN', denmark: 'DEN', svezia: 'SWE', sweden: 'SWE',
  norvegia: 'NOR', norway: 'NOR', finlandia: 'FIN', finland: 'FIN', irlanda: 'IRL', ireland: 'IRL',
  scozia: 'SCO', scotland: 'SCO', galles: 'WAL', wales: 'WAL', albania: 'ALB', grecia: 'GRE', greece: 'GRE',
  turchia: 'TUR', turkey: 'TUR', uruguay: 'URU', paraguay: 'PAR', cile: 'CHI', chile: 'CHI',
  colombia: 'COL', peru: 'PER', messico: 'MEX', mexico: 'MEX', 'stati uniti': 'USA', usa: 'USA',
  canada: 'CAN', australia: 'AUS', nigeria: 'NGA', camerun: 'CMR', cameroon: 'CMR', ghana: 'GHA',
  senegal: 'SEN', marocco: 'MAR', morocco: 'MAR', tunisia: 'TUN', algeria: 'ALG', egitto: 'EGY',
  sudafrica: 'RSA', 'south africa': 'RSA', giappone: 'JPN', japan: 'JPN', 'corea del sud': 'KOR',
  'south korea': 'KOR', cina: 'CHN', china: 'CHN',
}

function normalizeNation(raw: string | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (/^[A-Za-z]{3}$/.test(value)) return value.toUpperCase()
  return NATION_CODES[value.toLowerCase()] ?? value
}

/** The rows of the `== Squadre partecipanti ==` table: the club key and its details page. */
export function parseParticipants(wikitext: string): Participant[] {
  const heading = /^==\s*Squadre partecipanti\s*==\s*$/m.exec(wikitext)
  if (!heading) return []
  const rest = wikitext.slice(heading.index + heading[0].length)
  const next = /^==[^=]/m.exec(rest)
  const section = next ? rest.slice(0, next.index) : rest
  const start = section.indexOf('{|')
  if (start < 0) return []
  const table = section.slice(start)
  const chunks = table.split(/^\|-.*$/m).slice(1)
  const rows: Participant[] = []
  for (const chunk of chunks) {
    const lines = chunk.split(/\r?\n/).filter((line) => line.startsWith('|'))
    if (!lines.length) continue
    const first = lines[0].replace(/^\|/, '').trim()
    // The template name is case-insensitive on the wiki, and a few pages of the 1950s write `{{calcio Novara|N}}`.
    const template = /\{\{\s*calcio ([^|}]+)/i.exec(first)
    const link = /\[\[([^\]|]+)/.exec(first)
    const key = template ? `Calcio ${template[1].trim()}` : link ? link[1].trim() : first.slice(0, 40)
    if (key === '}') continue
    const details = /\[\[([^\]|]+)\|\s*(?:''\s*)?dettagli\s*(?:''\s*)?\]\]/.exec(chunk)
    rows.push({ key, page: details ? details[1].trim() : null })
  }
  return rows
}

/** Every `{{Calciatore in rosa|...}}` entry of a club-season page. */
export function parseRoster(wikitext: string): RosterEntry[] {
  const roster: RosterEntry[] = []
  const template = /\{\{\s*Calciatore in rosa\s*\|([^\n]*?)\}\}/g
  for (const match of wikitext.matchAll(template)) {
    const { named } = paramsOf(match[1])
    const nome = named.get('nome')
    if (nome === undefined) continue
    const link = /\[\[([^\]|#]+)/.exec(nome)
    roster.push({
      title: link ? link[1].trim() : null,
      name: displayText(nome),
      role: named.get('ruolo')?.trim() || null,
      nation: normalizeNation(named.get('nazione')),
    })
  }
  return roster
}

function templateAt(wikitext: string, start: number): string | null {
  let depth = 0
  for (let i = start; i < wikitext.length - 1; i++) {
    if (wikitext[i] === '{' && wikitext[i + 1] === '{') {
      depth++
      i++
    } else if (wikitext[i] === '}' && wikitext[i + 1] === '}') {
      depth--
      i++
      if (depth === 0) return wikitext.slice(start, i + 1)
    }
  }
  return null
}

function statNumber(raw: string | undefined): number | null {
  const value = raw?.trim().replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '').trim()
  if (!value) return null
  const match = /^(-?\d+)(?:\+.*)?$/.exec(value)
  if (!match) return null
  const number = Number(match[1])
  return Object.is(number, -0) ? 0 : number
}

function parseSortname(content: string): { title: string | null; name: string } {
  const { named, positional } = paramsOf(content)
  const nolink = named.has('nolink') && named.get('nolink') !== '0' && named.get('nolink') !== 'false'
  const third = positional[2]?.trim()
  const title = !nolink && third && third !== 'nolink=1' ? third : null
  const full = title ? title.replace(/\s*\(calciatore\)\s*$/i, '').trim() : ''
  const name = full || [positional[0], positional[1]].filter(Boolean).join(' ').trim()
  return { title, name }
}

/** The rows of the `{{Statistiche dei giocatori ...}}` block, or null when it is not a Serie B table. */
export function parseStats(wikitext: string): StatRow[] | null {
  const start = /\{\{\s*Statistiche dei giocatori\b/i.exec(wikitext)
  if (!start) return null
  const block = templateAt(wikitext, start.index)
  if (!block) return null
  const competition = /\|\s*Competizione1\s*=\s*([^\n]*)/i.exec(block)
  if (!competition || !/Serie B/i.test(competition[1])) return null
  const rows: StatRow[] = []
  for (const line of block.split(/\r?\n/)) {
    if (!/\{\{\s*sortname\s*\|/i.test(line)) continue
    const sortnames = [...line.matchAll(/\{\{\s*sortname\s*\|([^{}]*?)\}\}/gi)]
    const sommas = [...line.matchAll(/\{\{\s*sommastat\s*\|([^{}]*?)\}\}/gi)]
    for (let i = 0; i < Math.min(sortnames.length, sommas.length); i++) {
      const { title, name } = parseSortname(sortnames[i][1])
      const values = paramsOf(sommas[i][1]).positional
      const apps = statNumber(values[0])
      const rawGoals = statNumber(values[1])
      let goals: number | null = null
      let conceded: number | null = null
      if (rawGoals !== null) {
        if (rawGoals < 0) conceded = -rawGoals
        else goals = rawGoals
      }
      rows.push({ title, name, apps, goals, conceded })
    }
  }
  return rows
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Attaches each statistic row to the roster entry with the same title, else the same folded name. */
export function matchStats(roster: RosterEntry[], stats: StatRow[]): MatchedRosterEntry[] {
  const used = new Set<number>()
  const result: MatchedRosterEntry[] = roster.map((entry) => ({ ...entry, apps: null, goals: null, conceded: null }))
  for (const row of stats) {
    let index = -1
    if (row.title) index = roster.findIndex((entry, i) => !used.has(i) && entry.title === row.title)
    if (index < 0) {
      const name = fold(row.name)
      index = roster.findIndex((entry, i) => !used.has(i) && fold(entry.name) === name)
    }
    if (index < 0) continue
    used.add(index)
    result[index].apps = row.apps
    result[index].goals = row.goals
    result[index].conceded = row.conceded
  }
  return result
}

/**
 * The pages that may be a club's own article, newest season first: the title of each season page of the club without its
 * season. A club's name changes over the years, so the newest page is the likeliest to be the one that has a Wikidata item.
 */
export function clubPageCandidates(rows: { year: number; page: string | null }[]): string[] {
  const titles = rows
    .filter((r): r is { year: number; page: string } => r.page !== null)
    .sort((a, b) => b.year - a.year)
    .map((r) => r.page.replace(/\s+\d{4}-\d{4}$/, '').trim())
  return [...new Set(titles)]
}
