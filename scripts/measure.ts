// Resumable measurement of Serie B from Italian Wikipedia and Wikidata: season participants, club-season rosters and
// statistics, player items, club items and regions, then the two committed tables under research/.
// Every request goes through the shared paced Wikimedia client; every step resumes from scripts/out/cache/it/.
// Usage: node scripts/measure.ts <seasons|clubseasons|qids|clubs|tables|coaches|all> [--from 1970] [--to 2025]
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { args, OUT, ROOT } from './lib/almanac.ts'
import { wikimedia } from './lib/wikimedia.ts'
import { parseParticipants, parseRoster, parseStats, matchStats, clubPageCandidates, parseCoaches, parseSeasonResult, type RosterEntry, type StatRow } from './lib/itwiki.ts'
import { macroRegion } from './lib/regions.ts'
import { entities, type RawEntity } from './lib/wikidata.ts'

const API = 'https://it.wikipedia.org/w/api.php'
const CACHE = path.join(OUT, 'cache', 'it')
const STEPS = ['seasons', 'clubseasons', 'qids', 'clubs', 'tables', 'coaches'] as const
type Step = (typeof STEPS)[number]

const { flags, rest } = args()
const step = rest[0] ?? ''
const from = Number(flags.get('from') ?? 1970)
const to = Number(flags.get('to') ?? 2025)

if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) {
  console.error('Usage: node scripts/measure.ts <seasons|clubseasons|qids|clubs|tables|coaches|all> [--from 1970] [--to 2025]')
  process.exit(2)
}

const seasonLabel = (year: number) => `${year}-${String((year + 1) % 100).padStart(2, '0')}`
const seasonStart = (label: string) => Number(label.slice(0, 4))
const hashOf = (items: string[]) => crypto.createHash('sha1').update(items.join('\n')).digest('hex').slice(0, 16)
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file: string, value: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value))
}
const seasonFile = (year: number) => path.join(CACHE, 'seasons', `${year}.json`)

interface Row {
  year: number
  season: string
  key: string
  page: string | null
}

function readSeason(year: number): any | null {
  const file = seasonFile(year)
  return fs.existsSync(file) ? readJson(file) : null
}

function seasonWikitext(year: number): string | null {
  const data = readSeason(year)
  return data?.parse?.wikitext ?? null
}

function collectRows(): Row[] {
  const rows: Row[] = []
  for (let year = from; year <= to; year++) {
    const wikitext = seasonWikitext(year)
    if (wikitext === null) throw new Error(`season ${year} is not cached: run the seasons step first`)
    for (const participant of parseParticipants(wikitext)) {
      rows.push({ year, season: seasonLabel(year), ...participant })
    }
  }
  return rows
}

async function stepSeasons(): Promise<void> {
  const problems: string[] = []
  for (let year = from; year <= to; year++) {
    const file = seasonFile(year)
    let data: any
    let status = 'cached'
    if (fs.existsSync(file)) {
      data = readJson(file)
    } else {
      const page = `Serie B ${year}-${year + 1}`
      const params = new URLSearchParams({
        action: 'parse',
        page,
        prop: 'wikitext|links',
        format: 'json',
        formatversion: '2',
        redirects: '1',
      })
      data = await wikimedia.getJson(`${API}?${params}`)
      writeJson(file, data)
      status = 'fetched'
    }
    const wikitext = data?.parse?.wikitext ?? ''
    const rows = wikitext ? parseParticipants(wikitext) : []
    const label = seasonLabel(year)
    if (!wikitext) {
      console.log(`${label}: ${status}, no wikitext`)
      problems.push(`${label}: no wikitext`)
    } else if (!rows.length) {
      console.log(`${label}: ${status}, no table`)
      problems.push(`${label}: no table`)
    } else {
      console.log(`${label}: ${status}, ${rows.length} clubs`)
      if (rows.length !== 20) problems.push(`${label}: ${rows.length} clubs`)
    }
  }
  console.log(`seasons: ${to - from + 1} checked, problems: ${problems.length ? problems.join('; ') : 'none'}`)
}

interface ClubseasonCache {
  requested: Map<string, { finalTitle: string; content: string | null }>
}

function resolveChain(map: Map<string, string>, title: string): string {
  let current = title
  for (let i = 0; i < 5 && map.has(current); i++) current = map.get(current)!
  return current
}

function loadClubseasons(): ClubseasonCache {
  const dir = path.join(CACHE, 'clubseasons')
  const requested = new Map<string, { finalTitle: string; content: string | null }>()
  if (!fs.existsSync(dir)) return { requested }
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const batch = readJson(path.join(dir, name))
    const titles: string[] = batch.titles ?? []
    const query = batch.response?.query ?? {}
    const redirects = new Map<string, string>()
    for (const r of query.redirects ?? []) redirects.set(r.from, r.to)
    for (const r of query.normalized ?? []) if (!redirects.has(r.from)) redirects.set(r.from, r.to)
    const pages = new Map<string, string | null>()
    for (const p of query.pages ?? []) pages.set(p.title, p.revisions?.[0]?.slots?.main?.content ?? null)
    for (const title of titles) {
      const finalTitle = resolveChain(redirects, title)
      const content = pages.has(finalTitle) ? pages.get(finalTitle)! : pages.has(title) ? pages.get(title)! : null
      requested.set(title, { finalTitle, content })
    }
  }
  return { requested }
}

async function stepClubseasons(): Promise<void> {
  const rows = collectRows()
  const pages = [...new Set(rows.map((r) => r.page).filter((p): p is string => p !== null))].sort()
  const before = loadClubseasons()
  const missing = pages.filter((p) => !before.requested.has(p))
  const batchSize = 25
  for (let i = 0; i < missing.length; i += batchSize) {
    const batch = missing.slice(i, i + batchSize)
    const file = path.join(CACHE, 'clubseasons', `batch_${hashOf(batch)}.json`)
    if (fs.existsSync(file)) continue
    const data = await wikimedia.postJson(API, {
      action: 'query',
      prop: 'revisions',
      rvprop: 'content',
      rvslots: 'main',
      titles: batch.join('|'),
      redirects: '1',
      format: 'json',
      formatversion: '2',
    })
    writeJson(file, { titles: batch, response: data })
    console.log(`clubseasons batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(missing.length / batchSize)}: ${batch.length} titles`)
  }
  const after = loadClubseasons()
  const without = pages.filter((p) => after.requested.get(p)?.content == null)
  console.log(`clubseasons: ${pages.length} distinct pages, ${pages.length - without.length} with content, ${without.length} without content`)
  for (const page of without) console.log(`  without content: ${page}`)
}

interface PagePropResult {
  finalTitle: string
  q: string | null
}

function loadPageProps(cacheName: string): Map<string, PagePropResult> {
  const dir = path.join(CACHE, cacheName)
  const out = new Map<string, PagePropResult>()
  if (!fs.existsSync(dir)) return out
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const batch = readJson(path.join(dir, name))
    const titles: string[] = batch.titles ?? []
    const query = batch.response?.query ?? {}
    const redirects = new Map<string, string>()
    for (const r of query.redirects ?? []) redirects.set(r.from, r.to)
    for (const r of query.normalized ?? []) if (!redirects.has(r.from)) redirects.set(r.from, r.to)
    const props = new Map<string, string | null>()
    for (const p of query.pages ?? []) props.set(p.title, p.pageprops?.wikibase_item ?? null)
    for (const title of titles) {
      const finalTitle = resolveChain(redirects, title)
      const q = props.has(finalTitle) ? props.get(finalTitle)! : props.has(title) ? props.get(title)! : null
      out.set(title, { finalTitle, q })
    }
  }
  return out
}

async function resolvePageProps(titles: string[], cacheName: string): Promise<Map<string, PagePropResult>> {
  const existing = loadPageProps(cacheName)
  const unique = [...new Set(titles)].sort()
  const missing = unique.filter((t) => !existing.has(t))
  const batchSize = 50
  for (let i = 0; i < missing.length; i += batchSize) {
    const batch = missing.slice(i, i + batchSize)
    const file = path.join(CACHE, cacheName, `batch_${hashOf(batch)}.json`)
    if (fs.existsSync(file)) continue
    const data = await wikimedia.postJson(API, {
      action: 'query',
      prop: 'pageprops',
      ppprop: 'wikibase_item',
      titles: batch.join('|'),
      redirects: '1',
      format: 'json',
      formatversion: '2',
    })
    writeJson(file, { titles: batch, response: data })
    console.log(`${cacheName} batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(missing.length / batchSize)}: ${batch.length} titles`)
  }
  return loadPageProps(cacheName)
}

function linkedRosterTitles(): string[] {
  const cache = loadClubseasons()
  const titles = new Set<string>()
  for (const row of collectRows()) {
    if (!row.page) continue
    const content = cache.requested.get(row.page)?.content
    if (!content) continue
    for (const entry of parseRoster(content)) if (entry.title) titles.add(entry.title)
  }
  return [...titles].sort()
}

async function stepQids(): Promise<void> {
  const titles = linkedRosterTitles()
  console.log(`qids: ${titles.length} linked roster titles`)
  await resolvePageProps(titles, 'qids')
}

function claimIds(entity: RawEntity | undefined, ...props: string[]): string[] {
  const out: string[] = []
  for (const prop of props) {
    for (const claim of entity?.claims?.[prop] ?? []) {
      const value = claim?.mainsnak?.datavalue?.value
      if (value && typeof value === 'object' && 'id' in value && typeof (value as { id: unknown }).id === 'string') {
        out.push((value as { id: string }).id)
      }
    }
  }
  return out
}

function inceptionOf(entity: RawEntity | undefined): string | null {
  const claims = entity?.claims?.P571 ?? []
  const claim = claims.find((c) => c.rank !== 'deprecated') ?? claims[0]
  const value = claim?.mainsnak?.datavalue?.value as { time?: unknown } | undefined
  return typeof value?.time === 'string' ? value.time : null
}

interface RegionInfo {
  label: string
  parents: string[]
  isRegion: boolean
}

async function regionsByClub(clubEntities: Map<string, RawEntity>, qids: string[]): Promise<Map<string, string[]>> {
  const start = new Map<string, string[]>()
  const frontier = new Set<string>()
  for (const q of qids) {
    const entity = clubEntities.get(q)
    const locations = [...new Set(claimIds(entity, 'P159', 'P131', 'P115'))].sort()
    start.set(q, locations)
    for (const loc of locations) frontier.add(loc)
  }
  const info = new Map<string, RegionInfo>()
  let current = frontier
  for (let hop = 0; hop < 7; hop++) {
    const todo = [...current].filter((q) => !info.has(q))
    if (!todo.length) break
    const ents = await entities(todo, 'claims|labels', 'regions')
    const next = new Set<string>()
    for (const q of todo) {
      const entity = ents.get(q)
      if (!entity) {
        info.set(q, { label: q, parents: [], isRegion: false })
        continue
      }
      const label = entity.labels?.en?.value ?? q
      const p31 = claimIds(entity, 'P31')
      const p131 = claimIds(entity, 'P131')
      const isRegion = p31.includes('Q16110') || p131.includes('Q38')
      info.set(q, { label, parents: p131, isRegion })
      if (!isRegion) for (const parent of p131) next.add(parent)
    }
    current = next
  }
  const memo = new Map<string, Set<string>>()
  const regionsOf = (q: string, depth = 0): Set<string> => {
    if (!info.has(q) || depth > 8) return new Set()
    const item = info.get(q)!
    if (item.isRegion) return new Set([item.label])
    const out = new Set<string>()
    for (const parent of item.parents) for (const region of regionsOf(parent, depth + 1)) out.add(region)
    return out
  }
  const result = new Map<string, string[]>()
  for (const q of qids) {
    if (memo.has(q)) {
      result.set(q, [...memo.get(q)!].sort())
      continue
    }
    const regions = new Set<string>()
    for (const loc of start.get(q) ?? []) for (const region of regionsOf(loc)) regions.add(region)
    memo.set(q, regions)
    result.set(q, [...regions].sort())
  }
  return result
}

interface ClubRecord {
  key: string
  title: string | null
  q: string | null
  label: string | null
  enwiki: string | null
  founded: string | null
  region: string | null
  regions: string[]
}

const clubCacheFile = path.join(CACHE, 'clubs', 'clubs.json')

async function stepClubs(): Promise<void> {
  const rows = collectRows()
  // Each key's candidate article titles, newest season first; the first one with a Wikidata item is the club's.
  const candidates = new Map<string, string[]>()
  for (const key of new Set(rows.map((r) => r.key))) candidates.set(key, clubPageCandidates(rows.filter((r) => r.key === key)))
  const pageTitles = [...new Set([...candidates.values()].flat())]
  const props = await resolvePageProps(pageTitles, 'qids')
  const keys = [...candidates.keys()].sort()
  const titles = new Map<string, string | null>()
  const qOfKey = new Map<string, string | null>()
  for (const key of keys) {
    const found = candidates.get(key)!.find((t) => props.get(t)?.q)
    titles.set(key, found ?? candidates.get(key)![0] ?? null)
    qOfKey.set(key, found ? props.get(found)!.q : null)
  }
  const overridesFile = path.join(ROOT, 'research', 'club-overrides.json')
  const overrides: Record<string, any> = fs.existsSync(overridesFile) ? readJson(overridesFile) : {}
  // An override's item replaces the one found by title, so its label, region and year are read from that item.
  for (const [key, override] of Object.entries(overrides)) if (qOfKey.has(key) && override && 'q' in override) qOfKey.set(key, override.q ?? null)
  const allQids = [...new Set([...qOfKey.values()].filter((q): q is string => q !== null))].sort()
  const clubEntities = await entities(allQids, 'claims|labels|sitelinks', 'clubs')
  const regions = await regionsByClub(clubEntities, allQids)
  const records: ClubRecord[] = keys.map((key) => {
    const title = titles.get(key)
    const q = qOfKey.get(key) ?? null
    const entity = q ? clubEntities.get(q) : undefined
    const rawRegions = q ? regions.get(q) ?? [] : []
    const record: ClubRecord = {
      key,
      title,
      q,
      label: entity?.labels?.en?.value ?? null,
      enwiki: entity?.sitelinks?.enwiki?.title ?? null,
      founded: inceptionOf(entity),
      region: rawRegions.length === 1 ? rawRegions[0] : null,
      regions: rawRegions,
    }
    const override = overrides[key]
    if (override && typeof override === 'object') {
      if ('region' in override) record.region = override.region ?? null
      if ('label' in override) record.label = override.label ?? null
      if ('founded' in override) record.founded = override.founded ?? null
    }
    return record
  })
  writeJson(clubCacheFile, records)
  const withQ = records.filter((r) => r.q).length
  const unresolved = records.filter((r) => r.regions.length !== 1)
  console.log(`clubs: ${records.length} keys, ${withQ} with a Wikidata item, ${unresolved.length} with not exactly one region`)
  for (const r of unresolved) console.log(`  region problem: ${r.key} [${r.regions.join(', ')}] -> ${r.region ?? 'none'}`)
}

function readClubCache(): ClubRecord[] {
  if (!fs.existsSync(clubCacheFile)) throw new Error('clubs are not cached: run the clubs step first')
  return readJson(clubCacheFile)
}

function seasonEntries(clubs: any[]): any[] {
  const seasonYear = (s: string) => Number(s.slice(0, 4))
  return [...clubs].sort((a, b) => seasonYear(a.season) - seasonYear(b.season) || String(a.club).localeCompare(String(b.club)))
}

function sortByKey<T>(items: T[], keyOf: (item: T) => string): T[] {
  return items.sort((a, b) => {
    const ka = keyOf(a)
    const kb = keyOf(b)
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
}

const foldName = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

function countMatchedStatRows(roster: RosterEntry[], stats: StatRow[]): number {
  const used = new Set<number>()
  let matched = 0
  for (const row of stats) {
    let index = -1
    if (row.title) index = roster.findIndex((entry, i) => !used.has(i) && entry.title === row.title)
    if (index < 0) {
      const name = foldName(row.name)
      index = roster.findIndex((entry, i) => !used.has(i) && foldName(entry.name) === name)
    }
    if (index < 0) continue
    used.add(index)
    matched++
  }
  return matched
}

async function stepTables(): Promise<void> {
  const rows = collectRows()
  const clubRecords = readClubCache()
  const clubByKey = new Map(clubRecords.map((record) => [record.key, record]))
  const csCache = loadClubseasons()
  const qidMap = loadPageProps('qids')

  const seasonsByKey = new Map<string, Set<number>>()
  for (const row of rows) {
    if (!seasonsByKey.has(row.key)) seasonsByKey.set(row.key, new Set())
    seasonsByKey.get(row.key)!.add(row.year)
  }

  const groups = new Map<string, string[]>()
  for (const key of seasonsByKey.keys()) {
    const q = clubByKey.get(key)?.q ?? null
    const groupKey = q ? `q:${q}` : `k:${key}`
    if (!groups.has(groupKey)) groups.set(groupKey, [])
    groups.get(groupKey)!.push(key)
  }
  const firstField = (keys: string[], field: keyof ClubRecord) => {
    for (const key of keys) {
      const value = clubByKey.get(key)?.[field]
      if (value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0)) return value
    }
    return null
  }
  const clubProblems: string[] = []
  const clubs = [...groups.values()].map((group) => {
    const keys = [...group].sort()
    const key = keys[0]
    const q = firstField(keys, 'q') as string | null
    const region = firstField(keys, 'region') as string | null
    let area: string | null = null
    if (region) {
      try {
        area = macroRegion(region)
      } catch (error) {
        clubProblems.push(`${key}: ${(error as Error).message}`)
      }
    }
    const seasons = new Set<number>()
    for (const k of keys) for (const year of seasonsByKey.get(k) ?? []) seasons.add(year)
    return {
      key,
      keys,
      title: firstField(keys, 'title') as string | null,
      q,
      label: firstField(keys, 'label') as string | null,
      enwiki: firstField(keys, 'enwiki') as string | null,
      founded: firstField(keys, 'founded') as string | null,
      region,
      area,
      seasons: [...seasons].sort((a, b) => a - b).map(seasonLabel),
    }
  })
  sortByKey(clubs, (c) => c.key)
  const researchDir = path.join(ROOT, 'research')
  fs.mkdirSync(researchDir, { recursive: true })
  fs.writeFileSync(path.join(researchDir, 'clubs.json'), `${JSON.stringify(clubs, null, 1)}\n`)

  interface PlayerNode {
    title: string
    q: string | null
    season: Record<string, unknown>
  }
  const nodes: PlayerNode[] = []
  const perDecade = new Map<number, { found: number; withRoster: number }>()
  for (let year = from; year <= to; year++) perDecade.set(Math.floor(year / 10) * 10, { found: 0, withRoster: 0 })
  let rosterRows = 0
  let linkedRows = 0
  let unlinkedRows = 0
  let statRows = 0
  let matchedStatRows = 0
  const pagesWithoutContent = new Set<string>()
  const seasonProblems: string[] = []
  for (let year = from; year <= to; year++) {
    const wikitext = seasonWikitext(year)
    const parsed = wikitext ? parseParticipants(wikitext) : []
    if (!wikitext) seasonProblems.push(`${seasonLabel(year)}: no wikitext`)
    else if (!parsed.length) seasonProblems.push(`${seasonLabel(year)}: no table`)
    else if (parsed.length !== 20) seasonProblems.push(`${seasonLabel(year)}: ${parsed.length} clubs`)
  }
  for (const row of rows) {
    if (!row.page) continue
    const content = csCache.requested.get(row.page)?.content
    if (content == null) {
      pagesWithoutContent.add(row.page)
      continue
    }
    const decade = perDecade.get(Math.floor(row.year / 10) * 10)!
    decade.found++
    const roster = parseRoster(content)
    if (roster.length) decade.withRoster++
    const stats = parseStats(content) ?? []
    statRows += stats.length
    matchedStatRows += countMatchedStatRows(roster, stats)
    const matched = matchStats(roster, stats)
    for (const entry of matched) {
      rosterRows++
      if (entry.title === null) {
        unlinkedRows++
        continue
      }
      linkedRows++
      const resolved = qidMap.get(entry.title)
      const title = resolved?.finalTitle ?? entry.title
      const q = resolved?.q ?? null
      const season: Record<string, unknown> = {
        season: row.season,
        club: row.key,
        role: entry.role,
        nation: entry.nation,
      }
      if (entry.apps !== null) season.apps = entry.apps
      if (entry.goals !== null) season.goals = entry.goals
      if (entry.conceded !== null) season.conceded = entry.conceded
      nodes.push({ title, q, season })
    }
  }

  const parent = nodes.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }
  const titleFirst = new Map<string, number>()
  const qFirst = new Map<string, number>()
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (titleFirst.has(node.title)) union(i, titleFirst.get(node.title)!)
    else titleFirst.set(node.title, i)
    if (node.q !== null) {
      if (qFirst.has(node.q)) union(i, qFirst.get(node.q)!)
      else qFirst.set(node.q, i)
    }
  }
  const components = new Map<number, PlayerNode[]>()
  for (let i = 0; i < nodes.length; i++) {
    const root = find(i)
    if (!components.has(root)) components.set(root, [])
    components.get(root)!.push(nodes[i])
  }
  const players = [...components.values()].map((group) => {
    const titles = [...new Set(group.map((n) => n.title))].sort()
    const q = group.find((n) => n.q !== null)?.q ?? null
    return {
      title: titles[0],
      q,
      seasons: seasonEntries(group.map((n) => n.season)),
    }
  })
  sortByKey(players, (p) => p.title)
  fs.writeFileSync(path.join(researchDir, 'players.json'), `${JSON.stringify(players, null, 1)}\n`)

  console.log(`tables: wrote research/clubs.json (${clubs.length} clubs) and research/players.json (${players.length} players)`)
  for (const [decade, counts] of [...perDecade].sort((a, b) => a[0] - b[0])) {
    console.log(`${decade}s: ${counts.found} club-seasons, ${counts.withRoster} with a roster`)
  }
  console.log(`roster rows: ${rosterRows}, linked: ${linkedRows}, unlinked: ${unlinkedRows}`)
  const withQ = players.filter((p) => p.q !== null).length
  console.log(`distinct players: ${players.length}, with a Wikidata item: ${withQ}, without: ${players.length - withQ}`)
  const areas: Record<string, { clubs: number; clubSeasons: number }> = {
    north: { clubs: 0, clubSeasons: 0 },
    centre: { clubs: 0, clubSeasons: 0 },
    'south-islands': { clubs: 0, clubSeasons: 0 },
    unknown: { clubs: 0, clubSeasons: 0 },
  }
  for (const club of clubs) {
    const area = club.area ?? 'unknown'
    areas[area].clubs++
    areas[area].clubSeasons += club.seasons.length
  }
  for (const [area, counts] of Object.entries(areas)) {
    console.log(`area ${area}: ${counts.clubs} clubs, ${counts.clubSeasons} club-seasons`)
  }
  const keyToMerged = new Map<string, string>()
  for (const club of clubs) for (const key of club.keys) keyToMerged.set(key, club.key)
  const clubsWithPlayers = new Set<string>()
  for (const player of players) {
    for (const season of player.seasons as Array<{ club: string }>) {
      clubsWithPlayers.add(keyToMerged.get(season.club) ?? season.club)
    }
  }
  console.log(`clubs with at least one player: ${clubsWithPlayers.size}`)
  const rate = statRows ? `${((matchedStatRows / statRows) * 100).toFixed(1)}%` : 'n/a'
  console.log(`stats-match rate: ${matchedStatRows}/${statRows} (${rate})`)
  console.log(`season problems: ${seasonProblems.length ? seasonProblems.join('; ') : 'none'}`)
  console.log(`pages without content: ${pagesWithoutContent.size}`)
  for (const page of [...pagesWithoutContent].sort()) console.log(`  without content: ${page}`)
  const regionProblems = clubRecords.filter((r) => r.regions.length !== 1)
  console.log(`clubs with more than one region or none: ${regionProblems.length}`)
  for (const r of regionProblems) console.log(`  ${r.key}: [${r.regions.join(', ')}] -> ${r.region ?? 'none'}`)
  for (const problem of clubProblems) console.log(`  club problem: ${problem}`)
}

async function stepCoaches(): Promise<void> {
  const cache = loadClubseasons()
  const draft: Array<{
    club: string
    season: string
    title: string | null
    name: string
    nation: string | null
    shared: boolean
    position: number | null
    result: 'promoted' | 'relegated' | null
  }> = []
  for (const row of collectRows()) {
    if (!row.page) continue
    const content = cache.requested.get(row.page)?.content
    if (!content) continue
    const coaches = parseCoaches(content)
    const seasonResult = parseSeasonResult(content)
    for (const coach of coaches) {
      draft.push({
        club: row.key,
        season: row.season,
        title: coach.title,
        name: coach.name,
        nation: coach.nation,
        shared: coaches.length > 1,
        position: seasonResult.position,
        result: seasonResult.result,
      })
    }
  }
  const titles = [...new Set(draft.map((entry) => entry.title).filter((t): t is string => t !== null))].sort()
  const props = await resolvePageProps(titles, 'coachqids')
  const entries = draft.map((entry) => {
    const resolved = entry.title === null ? undefined : props.get(entry.title)
    return {
      ...entry,
      title: entry.title === null ? null : resolved?.finalTitle ?? entry.title,
      q: entry.title === null ? null : resolved?.q ?? null,
    }
  })
  entries.sort((a, b) => a.season.localeCompare(b.season) || a.club.localeCompare(b.club))
  const file = path.join(ROOT, 'research', 'coach-seasons.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `[\n${entries.map((entry) => JSON.stringify(entry)).join(',\n')}\n]\n`)
  const withQ = titles.filter((t) => props.get(t)?.q).length
  const withoutTitle = entries.filter((entry) => entry.title === null).length
  console.log(`coaches: ${entries.length} rows, ${titles.length} distinct linked titles, ${withQ} resolve to a Wikidata id, ${withoutTitle} rows without a title`)
}

async function run(name: Step): Promise<void> {
  if (name === 'seasons') return stepSeasons()
  if (name === 'clubseasons') return stepClubseasons()
  if (name === 'qids') return stepQids()
  if (name === 'clubs') return stepClubs()
  if (name === 'tables') return stepTables()
  return stepCoaches()
}

if (step === 'all') {
  for (const name of STEPS) await run(name)
} else if ((STEPS as readonly string[]).includes(step)) {
  await run(step as Step)
} else {
  console.error('Usage: node scripts/measure.ts <seasons|clubseasons|qids|clubs|tables|coaches|all> [--from 1970] [--to 2025]')
  process.exit(2)
}
