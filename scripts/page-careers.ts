// Fills the seasons missing inside a player's career from the career table of his Italian Wikipedia page, and drops
// implausible career rows. Pages are cached one per file under scripts/out/cache/it-players/.
// Modes: fetch (cache pages of players with missing seasons), plan (write scripts/out/open/page-careers.json) and
// apply (rewrite research/persons.json with the plan's rows added and dropped, recomputing mainClub).
import fs from 'node:fs'
import path from 'node:path'
import { OUT, ROOT, args, qidOf } from './lib/almanac.ts'
import { wikimedia } from './lib/wikimedia.ts'
import { recomputeMainClub } from './lib/careerfix.ts'
import {
  parseCareerTable,
  learnClubs,
  clubFor,
  missingRows,
  implausibleRows,
  type CareerRow,
  type ParsedRow,
  type DropReason,
} from './lib/pagecareer.ts'

interface Person {
  id: string
  itwiki?: string
  born?: string | number
  mainClub?: string
  career?: CareerRow[]
}

interface PageCache {
  title: string
  text: string
}

interface DropEntry {
  index: number
  season: string
  reason: DropReason
}

interface PlanEntry {
  id: string
  add: CareerRow[]
  drop: DropEntry[]
}

const API = 'https://it.wikipedia.org/w/api.php'
const { rest } = args()
const mode = rest[0]
const openDir = path.join(OUT, 'open')
const cacheDir = path.join(OUT, 'cache', 'it-players')
const personsFile = path.join(ROOT, 'research', 'persons.json')

function atomicWrite(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const scratch = `${file}.part-${process.pid}`
  fs.writeFileSync(scratch, text)
  fs.renameSync(scratch, file)
}

function clean(value: any): any {
  if (Array.isArray(value)) return value.map(clean)
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const [key, member] of Object.entries(value)) {
      if (member !== null && member !== undefined) out[key] = clean(member)
    }
    return out
  }
  return value
}

function readPersons(): Person[] {
  return JSON.parse(fs.readFileSync(personsFile, 'utf8')) as Person[]
}

function cacheFile(title: string): string {
  return path.join(cacheDir, `${encodeURIComponent(title)}.json`)
}

function readCachedPage(title: string): PageCache | null {
  const file = cacheFile(title)
  if (!fs.existsSync(file)) return null
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as PageCache
  return data && typeof data.text === 'string' ? data : null
}

function bornOf(person: Person): number | undefined {
  const year = Number(String(person.born ?? '').slice(0, 4))
  return Number.isFinite(year) && year > 0 ? year : undefined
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

function insertRows(career: readonly CareerRow[], rows: readonly CareerRow[]): CareerRow[] {
  const unparsed = Number.MAX_SAFE_INTEGER
  const tagged = [
    ...career.map((row, index) => ({ row, year: rowYear(row) ?? unparsed, group: 0, index })),
    ...rows.map((row, index) => ({ row, year: rowYear(row) ?? unparsed, group: 1, index })),
  ]
  tagged.sort((a, b) => a.year - b.year || a.group - b.group || a.index - b.index)
  return tagged.map((entry) => entry.row)
}

function gapYears(career: readonly CareerRow[], born: number | undefined): number[] {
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
  return missing
}

function resolveChain(map: Map<string, string>, title: string): string {
  let current = title
  for (let i = 0; i < 5 && map.has(current); i++) current = map.get(current)!
  return current
}

function playersToFetch(persons: Person[]): string[] {
  const titles = new Set<string>()
  for (const person of persons) {
    const title = typeof person.itwiki === 'string' ? person.itwiki.trim() : ''
    if (!title) continue
    if (fs.existsSync(cacheFile(title))) continue
    if (!gapYears(person.career ?? [], bornOf(person)).length) continue
    titles.add(title)
  }
  return [...titles].sort()
}

async function fetchPages(titles: string[]): Promise<void> {
  if (!titles.length) {
    console.log('0 to fetch')
    return
  }
  fs.mkdirSync(cacheDir, { recursive: true })
  const batchSize = 50
  let fetched = 0
  for (let i = 0; i < titles.length; i += batchSize) {
    const batch = titles.slice(i, i + batchSize)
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
    if (data?.error) throw new Error(`it.wikipedia query failed: ${data.error.info ?? data.error.code ?? 'unknown error'}`)
    const query = data?.query ?? {}
    const redirects = new Map<string, string>()
    for (const item of query.redirects ?? []) redirects.set(item.from, item.to)
    for (const item of query.normalized ?? []) if (!redirects.has(item.from)) redirects.set(item.from, item.to)
    const pages = new Map<string, any>()
    for (const page of query.pages ?? []) {
      if (typeof page?.title === 'string') pages.set(page.title, page)
    }
    for (const title of batch) {
      const finalTitle = resolveChain(redirects, title)
      const page = pages.get(finalTitle) ?? pages.get(title)
      const raw = page?.revisions?.[0]?.slots?.main?.content
      const text = typeof raw === 'string' ? raw : ''
      atomicWrite(cacheFile(title), JSON.stringify({ title, text }))
      fetched++
    }
    console.log(`fetched ${fetched}/${titles.length}`)
  }
}

function readRecordedYears(): Record<string, number[]> {
  const file = path.join(openDir, 'recorded-years.json')
  if (!fs.existsSync(file)) return {}
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, number[]>) : {}
}

function plan(): void {
  const persons = readPersons()
  const rowsById = new Map<string, ParsedRow[]>()
  for (const person of persons) {
    const title = typeof person.itwiki === 'string' ? person.itwiki.trim() : ''
    if (!title) continue
    const cached = readCachedPage(title)
    if (!cached) continue
    rowsById.set(person.id, parseCareerTable(cached.text))
  }
  const votes = learnClubs(
    persons.map((person) => ({
      rows: rowsById.get(person.id) ?? [],
      career: person.career ?? [],
    })),
  )
  const lookup = (name: string, year: number) => clubFor(votes, name, year)
  const recorded = readRecordedYears()
  const entries: PlanEntry[] = []
  const addKinds = { club: 0, clubName: 0, figures: 0 }
  const dropKinds: Record<DropReason, number> = { child: 0, 'over-fifty': 0, 'after-page': 0 }
  let personsWithAdd = 0
  let personsWithDrop = 0
  let rowsAdded = 0
  let rowsDropped = 0
  for (const person of persons) {
    const career = person.career ?? []
    const rows = rowsById.get(person.id) ?? []
    const born = bornOf(person)
    const rawPlayed = recorded[person.id]
    const played = new Set<number>(
      Array.isArray(rawPlayed) ? rawPlayed.map(Number).filter((year) => Number.isFinite(year)) : [],
    )
    const implausible = implausibleRows({ career, born, rows, played, clubFor: lookup })
    const out = new Set(implausible.map((item) => item.index))
    const add = rows.length ? missingRows({ career: career.filter((_row, index) => !out.has(index)), rows, clubFor: lookup, born }) : []
    const drop: DropEntry[] = implausible.map((item) => ({
      index: item.index,
      season: String(career[item.index]?.season ?? ''),
      reason: item.reason,
    }))
    if (!add.length && !drop.length) continue
    entries.push({ id: person.id, add, drop })
    if (add.length) {
      personsWithAdd++
      rowsAdded += add.length
      for (const row of add) {
        if (typeof row.club === 'string') addKinds.club++
        else if (typeof row.clubName === 'string') addKinds.clubName++
        if (row.apps !== undefined) addKinds.figures++
      }
    }
    if (drop.length) {
      personsWithDrop++
      rowsDropped += drop.length
      for (const item of drop) dropKinds[item.reason]++
    }
  }
  atomicWrite(path.join(openDir, 'page-careers.json'), `${JSON.stringify(entries, null, 2)}\n`)
  console.log(`persons with additions: ${personsWithAdd}`)
  console.log(`rows added: ${rowsAdded}`)
  console.log(`rows with figures: ${addKinds.figures}`)
  console.log(`rows with club: ${addKinds.club}, with clubName: ${addKinds.clubName}`)
  console.log(`persons with drops: ${personsWithDrop}`)
  console.log(`rows dropped: ${rowsDropped}`)
  console.log(`drops by reason: child ${dropKinds.child}, over-fifty ${dropKinds['over-fifty']}, after-page ${dropKinds['after-page']}`)
}

const DROP_REASONS: ReadonlySet<string> = new Set(['child', 'over-fifty', 'after-page'])

function validatePlan(planEntries: PlanEntry[], personById: Map<string, Person>): void {
  if (!Array.isArray(planEntries)) throw new Error('the plan is not a list')
  const seenIds = new Set<string>()
  for (const entry of planEntries) {
    if (!entry || typeof entry !== 'object') throw new Error('a plan entry is not an object')
    if (typeof entry.id !== 'string' || !personById.has(entry.id)) {
      throw new Error(`plan entry names person ${JSON.stringify(entry.id)}, which is not in the file`)
    }
    if (seenIds.has(entry.id)) throw new Error(`plan names person ${JSON.stringify(entry.id)} more than once`)
    seenIds.add(entry.id)
    const person = personById.get(entry.id)!
    const career = Array.isArray(person.career) ? person.career : []
    if (!Array.isArray(entry.add)) throw new Error(`plan entry for ${JSON.stringify(entry.id)} has no add list`)
    if (!Array.isArray(entry.drop)) throw new Error(`plan entry for ${JSON.stringify(entry.id)} has no drop list`)
    const existingYears = new Set<number>()
    const existingSeasons = new Set<string>()
    const leaving = new Set(entry.drop.map((item) => item?.index))
    for (const row of career.filter((_row, index) => !leaving.has(index))) {
      const year = rowYear(row)
      if (year !== null) existingYears.add(year)
      if (typeof row?.season === 'string') existingSeasons.add(row.season)
    }
    for (const row of entry.add) {
      if (!row || typeof row !== 'object') throw new Error(`plan entry for ${JSON.stringify(entry.id)} has a bad add row`)
      if (typeof row.season !== 'string' || !row.season) {
        throw new Error(`plan entry for ${JSON.stringify(entry.id)} has an add row without a season`)
      }
      const hasClub = typeof row.club === 'string' && row.club.length > 0
      const hasClubName = typeof row.clubName === 'string' && row.clubName.length > 0
      if (hasClub === hasClubName) {
        throw new Error(
          `plan entry for ${JSON.stringify(entry.id)} add row ${JSON.stringify(row.season)} must have one of club or clubName`,
        )
      }
      for (const key of ['apps', 'goals', 'conceded'] as const) {
        if (row[key] !== undefined && typeof row[key] !== 'number') {
          throw new Error(
            `plan entry for ${JSON.stringify(entry.id)} add row ${JSON.stringify(row.season)} has a non-numeric ${key}`,
          )
        }
      }
      const year = rowYear(row)
      const clash = year !== null ? existingYears.has(year) : existingSeasons.has(row.season)
      if (clash) {
        throw new Error(`person ${JSON.stringify(entry.id)} already has a row in season ${JSON.stringify(row.season)}`)
      }
    }
    const dropped = new Set<number>()
    for (const item of entry.drop) {
      if (!item || typeof item !== 'object') throw new Error(`plan entry for ${JSON.stringify(entry.id)} has a bad drop row`)
      if (!Number.isInteger(item.index) || item.index < 0 || item.index >= career.length) {
        throw new Error(`drop for ${entry.id} names row ${JSON.stringify(item.index)}, outside the career`)
      }
      if (dropped.has(item.index)) throw new Error(`drop for ${entry.id} names row ${item.index} more than once`)
      dropped.add(item.index)
      if (career[item.index]?.season !== item.season) {
        throw new Error(
          `drop for ${entry.id} row ${item.index} names season ${JSON.stringify(item.season)}, but the file has ${JSON.stringify(career[item.index]?.season)}`,
        )
      }
      if (!DROP_REASONS.has(String(item.reason))) {
        throw new Error(`drop for ${entry.id} row ${item.index} has an unknown reason ${JSON.stringify(item.reason)}`)
      }
    }
  }
}

function serieBSeasonsByFile(): Map<string, Set<string>> {
  const clubs = new Map<string, any>()
  const clubsDir = path.join(ROOT, 'clubs')
  for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json')).sort()) {
    clubs.set(file.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')))
  }
  const researchClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as {
    q?: string | null
    seasons?: string[]
  }[]
  const fileByQid = new Map<string, string>()
  for (const [id, club] of clubs) {
    const qid = qidOf(club)
    if (qid) fileByQid.set(qid, id)
  }
  const out = new Map<string, Set<string>>()
  for (const club of researchClubs) {
    const fileId = club.q ? fileByQid.get(club.q) : undefined
    if (!fileId) continue
    const set = out.get(fileId) ?? new Set<string>()
    for (const season of club.seasons ?? []) set.add(String(season))
    out.set(fileId, set)
  }
  return out
}

function apply(): void {
  const persons = readPersons()
  const personById = new Map(persons.map((person) => [person.id, person]))
  const planFile = path.join(openDir, 'page-careers.json')
  let planEntries: PlanEntry[] = []
  let updated: Person[] = persons
  try {
    planEntries = JSON.parse(fs.readFileSync(planFile, 'utf8')) as PlanEntry[]
    validatePlan(planEntries, personById)
    const byPerson = new Map<string, PlanEntry>()
    for (const entry of planEntries) byPerson.set(entry.id, entry)
    updated = persons.map((person) => {
      const entry = byPerson.get(person.id)
      if (!entry) return person
      const career = Array.isArray(person.career) ? person.career : []
      const drop = new Set(entry.drop.map((item) => item.index))
      const kept = career.filter((_row, index) => !drop.has(index))
      const nextCareer = insertRows(kept, entry.add)
      const unchanged = nextCareer.length === career.length && nextCareer.every((row, index) => row === career[index])
      if (unchanged) return person
      return { ...person, career: nextCareer }
    })
  } catch (err) {
    console.error(`refused: ${(err as Error).message}`)
    process.exit(1)
  }
  let changed = 0
  updated.forEach((person, index) => {
    if (person !== persons[index]) changed++
  })
  const mainClubChanges: { id: string; old: string | undefined; next: string | undefined }[] = []
  const seasonsByClub = serieBSeasonsByFile()
  const final = updated.map((person, index) => {
    const before = persons[index]
    if (!before || person === before) return person
    const next = recomputeMainClub(person, seasonsByClub)
    if (next === person.mainClub) return person
    mainClubChanges.push({ id: person.id, old: person.mainClub, next })
    return { ...person, mainClub: next }
  })
  // A player whose only Serie B season was a dropped row is a namesake of the one who played it: he leaves the almanac.
  const gone = new Set(final.filter((person, index) => person !== persons[index] && !(person.career ?? []).some((row) => row.club && seasonsByClub.get(row.club)?.has(row.season.replace('/', '-')))).map((person) => person.id))
  const staying = final.filter((person) => !gone.has(person.id))
  for (const name of ['skin-tones.json', 'dna-codes.json']) {
    const file = path.join(ROOT, 'research', name)
    const entries = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    if (![...gone].some((id) => id in entries)) continue
    for (const id of gone) delete entries[id]
    fs.writeFileSync(file, `${JSON.stringify(entries, null, 2)}\n`)
  }
  for (const id of gone) fs.rmSync(path.join(ROOT, 'people', `${id}.json`), { force: true })
  const output = `[\n${staying.map((person) => JSON.stringify(clean(person))).join(',\n')}\n]\n`
  fs.writeFileSync(personsFile, output)
  const rowsAdded = planEntries.reduce((sum, entry) => sum + entry.add.length, 0)
  const rowsDropped = planEntries.reduce((sum, entry) => sum + entry.drop.length, 0)
  console.log(`rows added: ${rowsAdded}`)
  console.log(`rows dropped: ${rowsDropped}`)
  console.log(`persons changed: ${changed}`)
  console.log(`players without a Serie B season left, removed: ${[...gone].join(' ') || 'none'}`)
  console.log(`mainClub changed: ${mainClubChanges.length}`)
  for (const entry of mainClubChanges.slice(0, 15)) console.log(`${entry.id}: ${entry.old} -> ${entry.next}`)
}

if (mode === 'fetch') {
  const persons = readPersons()
  const titles = playersToFetch(persons)
  console.log(`${titles.length} to fetch`)
  await fetchPages(titles)
} else if (mode === 'plan') {
  plan()
} else if (mode === 'apply') {
  apply()
} else {
  console.error('Usage: node scripts/page-careers.ts fetch | plan | apply')
  process.exit(2)
}
