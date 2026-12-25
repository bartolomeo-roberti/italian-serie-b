// Finds the persons whose rating evidence changed between two builds of research/persons.json and moves their old
// rating lines out of scripts/out/ratings.jsonl into scripts/out/ratings-superseded.jsonl, so the next
// `node scripts/rate-player.ts --all` rates them again. Without --apply it only prints the counts.
// Usage: node scripts/rerate-changed.ts --before-persons <file> --before-clubs <file> [--apply]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { OUT, ROOT, args, readJsonl, type Doc } from './lib/almanac.ts'
import { evidenceOf } from './lib/rating.ts'
import { clubLookupFrom } from './rate-player.ts'

type ClubLookup = (id: string) => { name: string; seasons: ReadonlySet<string> } | undefined
type ResearchClub = { q?: string; seasons?: string[] }

/** Ids present in both lists whose evidence, role, birth year, nationality or known name differ, sorted. */
export function changedIds(before: Doc[], after: Doc[], beforeLookup: ClubLookup, afterLookup: ClubLookup): string[] {
  const beforeById = new Map<string, Doc>()
  for (const person of before) if (typeof person?.id === 'string') beforeById.set(person.id, person)
  const changed = new Set<string>()
  for (const person of after) {
    if (typeof person?.id !== 'string') continue
    const old = beforeById.get(person.id)
    if (!old) continue
    if (
      old.role !== person.role ||
      old.born !== person.born ||
      old.nationality !== person.nationality ||
      old.name?.known !== person.name?.known ||
      evidenceOf(old, beforeLookup) !== evidenceOf(person, afterLookup)
    ) {
      changed.add(person.id)
    }
  }
  return [...changed].sort()
}

/** Removes the rating lines of the ids from ratingsFile (atomic write) and appends them unchanged to supersededFile. */
export function applyMove(ids: string[], ratingsFile: string, supersededFile: string): number {
  const wanted = new Set(ids)
  const text = fs.existsSync(ratingsFile) ? fs.readFileSync(ratingsFile, 'utf8') : ''
  const lines = text.split('\n').filter(Boolean)
  const kept: string[] = []
  const removed: string[] = []
  for (const line of lines) {
    let id: unknown
    try {
      id = JSON.parse(line).id
    } catch {
      kept.push(line)
      continue
    }
    if (typeof id === 'string' && wanted.has(id)) removed.push(line)
    else kept.push(line)
  }
  if (!removed.length) return 0
  fs.mkdirSync(path.dirname(ratingsFile), { recursive: true })
  const temp = `${ratingsFile}.tmp-${process.pid}`
  fs.writeFileSync(temp, kept.length ? `${kept.join('\n')}\n` : '')
  fs.renameSync(temp, ratingsFile)
  fs.mkdirSync(path.dirname(supersededFile), { recursive: true })
  fs.appendFileSync(supersededFile, removed.map((line) => `${line}\n`).join(''))
  return removed.length
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags } = args()
  const beforePersonsFlag = flags.get('before-persons')
  const beforeClubsFlag = flags.get('before-clubs')
  const apply = flags.has('apply')
  if (typeof beforePersonsFlag !== 'string' || typeof beforeClubsFlag !== 'string') {
    console.error('Usage: node scripts/rerate-changed.ts --before-persons <file> --before-clubs <file> [--apply]')
    process.exit(2)
  }
  const beforePersons = JSON.parse(fs.readFileSync(path.resolve(beforePersonsFlag), 'utf8')) as Doc[]
  const beforeClubs = JSON.parse(fs.readFileSync(path.resolve(beforeClubsFlag), 'utf8')) as ResearchClub[]
  const afterPersons = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'persons.json'), 'utf8')) as Doc[]
  const afterClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as ResearchClub[]
  const clubsDir = path.join(ROOT, 'clubs')
  const ids = changedIds(
    beforePersons,
    afterPersons,
    clubLookupFrom(beforeClubs, clubsDir),
    clubLookupFrom(afterClubs, clubsDir),
  )
  const ratingsFile = path.join(OUT, 'ratings.jsonl')
  const supersededFile = path.join(OUT, 'ratings-superseded.jsonl')
  const ratedIds = new Set(
    readJsonl(ratingsFile)
      .map((row) => row?.id)
      .filter((id): id is string => typeof id === 'string'),
  )
  const withRating = ids.filter((id) => ratedIds.has(id)).length
  console.log(`changed: ${ids.length} persons; with a rating line: ${withRating}`)
  if (apply) {
    const moved = applyMove(ids, ratingsFile, supersededFile)
    console.log(`moved ${moved} rating lines to ${path.relative(ROOT, supersededFile)}`)
  }
}
