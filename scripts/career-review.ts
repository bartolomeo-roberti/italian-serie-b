// Reviews the career rows of research/persons.json that still have no league appearances: queues a search and judge
// line per chunk of rows for the best-rated players, then applies the judged answers back to the file.
// Usage: node scripts/career-review.ts queue <queue.jsonl> [--max-players N] [--min-rows K] |
//   apply <out.jsonl> [--write]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, args, qidOf, readJsonl, writeJsonl, type Doc } from './lib/almanac.ts'
import { applyFixes, recomputeMainClub } from './lib/careerfix.ts'
import { buildLines, fixesFromAnswers } from './lib/careerreview.ts'

const USAGE =
  'Usage: node scripts/career-review.ts queue <queue.jsonl> [--max-players N] [--min-rows K] | apply <out.jsonl> [--write]'

const personsFile = path.join(ROOT, 'research', 'persons.json')
const peopleDir = path.join(ROOT, 'people')
const clubsDir = path.join(ROOT, 'clubs')

function readPersons(): Doc[] {
  return JSON.parse(fs.readFileSync(personsFile, 'utf8')) as Doc[]
}

function readPeople(): Record<string, Doc> {
  const out: Record<string, Doc> = {}
  if (!fs.existsSync(peopleDir)) return out
  for (const file of fs.readdirSync(peopleDir).filter((name) => name.endsWith('.json')).sort()) {
    out[file.slice(0, -'.json'.length)] = JSON.parse(fs.readFileSync(path.join(peopleDir, file), 'utf8')) as Doc
  }
  return out
}

function readClubs(): Map<string, Doc> {
  const clubs = new Map<string, Doc>()
  if (!fs.existsSync(clubsDir)) return clubs
  for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json')).sort()) {
    clubs.set(file.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')) as Doc)
  }
  return clubs
}

function clubNameOf(clubs: ReadonlyMap<string, Doc>): (id: string) => string | undefined {
  return (id: string) => {
    const name = clubs.get(id)?.name
    return typeof name === 'string' ? name : undefined
  }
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

function positiveInt(flags: Map<string, string | true>, name: string, fallback: number): number {
  const value = flags.get(name)
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value) || Number(value) < 1) {
    console.error(`Usage: --${name} takes a positive integer`)
    process.exit(2)
  }
  return Number(value)
}

function serieBSeasonsByFile(clubs: ReadonlyMap<string, Doc>): Map<string, Set<string>> {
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

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags, rest } = args()
  const mode = rest[0]
  const file = rest[1]

  if (mode === 'queue') {
    if (!file) {
      console.error(USAGE)
      process.exit(2)
    }
    const maxPlayers = flags.has('max-players') ? positiveInt(flags, 'max-players', 1) : undefined
    const minRows = positiveInt(flags, 'min-rows', 1)
    const persons = readPersons()
    const people = readPeople()
    const clubName = clubNameOf(readClubs())
    const candidates: { person: Doc; stature: number; gaps: number }[] = []
    for (const person of persons) {
      if (typeof person?.id !== 'string') continue
      const stature = people[person.id]?.player?.stature
      if (typeof stature !== 'number' || !Number.isFinite(stature)) continue
      const career = Array.isArray(person.career) ? person.career : []
      const gaps = career.filter((row: Doc) => row?.apps === undefined).length
      if (gaps < minRows) continue
      candidates.push({ person, stature, gaps })
    }
    candidates.sort(
      (a, b) =>
        b.stature - a.stature ||
        (a.person.id < b.person.id ? -1 : a.person.id > b.person.id ? 1 : 0),
    )
    const selected = maxPlayers === undefined ? candidates : candidates.slice(0, maxPlayers)
    const lines = selected.flatMap(({ person }) => buildLines(person, clubName))
    writeJsonl(file, lines)
    const rowsCovered = selected.reduce((sum, entry) => sum + entry.gaps, 0)
    console.log(`players: ${selected.length}`)
    console.log(`lines: ${lines.length}`)
    console.log(`rows covered: ${rowsCovered}`)
  } else if (mode === 'apply') {
    if (!file) {
      console.error(USAGE)
      process.exit(2)
    }
    const write = flags.has('write')
    const answers = readJsonl(file) as { key: string; answer?: unknown }[]
    const persons = readPersons()
    const personById: Record<string, Doc> = {}
    for (const person of persons) if (typeof person?.id === 'string') personById[person.id] = person
    const fixes = fixesFromAnswers(answers, personById)
    let updated: Doc[]
    try {
      updated = applyFixes(persons, fixes)
    } catch (err) {
      console.error(`refused: ${(err as Error).message}`)
      process.exit(1)
    }
    let personsTouched = 0
    let rowsFilled = 0
    let rowsLeft = 0
    updated.forEach((person, index) => {
      const before = persons[index]
      if (person !== before) personsTouched++
      const beforeCareer = Array.isArray(before?.career) ? before.career : []
      const afterCareer = Array.isArray(person?.career) ? person.career : []
      for (const row of afterCareer) if (row?.apps === undefined) rowsLeft++
      for (let row = 0; row < afterCareer.length; row++) {
        if (beforeCareer[row]?.apps === undefined && afterCareer[row]?.apps !== undefined) rowsFilled++
      }
    })
    const clubs = readClubs()
    const serieBSeasons = serieBSeasonsByFile(clubs)
    const final = updated.map((person, index) => {
      const before = persons[index]
      if (!before || person === before) return person
      const next = recomputeMainClub(person, serieBSeasons)
      if (next === person.mainClub) return person
      return { ...person, mainClub: next }
    })
    console.log(`persons touched: ${personsTouched}`)
    console.log(`rows filled: ${rowsFilled}`)
    console.log(`rows left: ${rowsLeft}`)
    if (write) {
      const output = `[\n${final.map((person) => JSON.stringify(clean(person))).join(',\n')}\n]\n`
      fs.writeFileSync(personsFile, output)
    }
  } else {
    console.error(USAGE)
    process.exit(2)
  }
  process.exit(0)
}
