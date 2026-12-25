// Writes one people/<id>.json per rated person of research/persons.json through the format's canonical writer.
// A legend (legend: true) copies its name and appearance from ../all-time-legends/people/<id>.json; its ratings,
// stature, attributes, categories, career and honours are never copied from there. Persons without a rating or whose
// mainClub is not a club file are skipped.
// Usage: node scripts/write-people.ts [--limit N]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { OUT, ROOT, args, commit, readJsonl, type Change, type Doc } from './lib/almanac.ts'

const isObject = (value: unknown): value is Doc =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const CAREER_KEYS = ['season', 'club', 'clubName', 'apps', 'goals', 'conceded'] as const

/** Builds one format person document from a research person, his rating and his sibling legend file when he is one. */
export function personDoc(
  person: Doc,
  rating: Doc,
  legend?: Doc | null,
  clubIds?: ReadonlySet<string>,
): Doc {
  if (!isObject(person)) throw new Error('person is not an object')
  if (!isObject(rating)) throw new Error(`person ${person.id ?? '(no id)'}: rating is not an object`)
  const label = person.id ?? '(no id)'
  if (typeof person.mainClub !== 'string' || !person.mainClub) {
    throw new Error(`person ${label}: mainClub is missing`)
  }
  if (clubIds && !clubIds.has(person.mainClub)) {
    throw new Error(`person ${label}: mainClub ${JSON.stringify(person.mainClub)} is not a club file`)
  }

  const sibling = person.legend === true && isObject(legend) ? legend : null
  let name: Doc
  if (sibling && isObject(sibling.name)) {
    name = structuredClone(sibling.name)
  } else {
    const known = person.name?.known
    if (typeof known !== 'string' || !known) throw new Error(`person ${label}: name.known is missing`)
    name = { known }
  }

  let appearance: Doc | undefined
  if (sibling && isObject(sibling.appearance)) {
    appearance = structuredClone(sibling.appearance)
  } else if (
    typeof person.height === 'number' &&
    Number.isInteger(person.height) &&
    person.height >= 140 &&
    person.height <= 215
  ) {
    appearance = { height: person.height }
  }

  const career = (Array.isArray(person.career) ? person.career : []).map((row: Doc, index: number) => {
    if (!isObject(row)) throw new Error(`person ${label}: career/${index} is not an object`)
    const copy: Doc = {}
    for (const key of CAREER_KEYS) if (row[key] !== undefined) copy[key] = row[key]
    return copy
  })

  const player: Doc = {
    role: person.role,
    mainPosition: rating.mainPosition,
    foot: rating.foot,
    stature: rating.stature,
    primeYear: rating.primeYear,
    mainClub: person.mainClub,
    attributes: structuredClone(rating.attributes),
    career,
  }

  const doc: Doc = {
    name,
    born: String(person.born),
    nationality: person.nationality,
  }
  if (appearance) doc.appearance = appearance
  doc.player = player
  if (typeof person.q === 'string') doc.sources = [{ type: 'wikidata', reference: person.q }]
  return doc
}

/** The sibling legend file's id: the person's legendOf when it is a string, else the person's own id. */
export function siblingIdOf(person: Doc): string | undefined {
  if (typeof person.legendOf === 'string') return person.legendOf
  return typeof person.id === 'string' ? person.id : undefined
}

function readSibling(dir: string, id: string): Doc | null {
  const file = path.join(dir, `${id}.json`)
  if (!fs.existsSync(file)) return null
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function run(): Promise<void> {
  const { flags } = args()
  const limitFlag = flags.get('limit')
  let limit: number | null = null
  if (limitFlag !== undefined) {
    if (typeof limitFlag !== 'string' || !/^[0-9]+$/.test(limitFlag)) {
      console.error('Usage: node scripts/write-people.ts [--limit N]')
      process.exit(2)
    }
    limit = Number(limitFlag)
  }

  const persons = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'persons.json'), 'utf8')) as Doc[]
  const ratingsById = new Map<string, Doc>()
  for (const record of readJsonl(path.join(OUT, 'ratings.jsonl'))) {
    if (typeof record?.id === 'string') ratingsById.set(record.id, record)
  }

  const clubsDir = path.join(ROOT, 'clubs')
  const clubIds = new Set(
    fs.existsSync(clubsDir)
      ? fs
          .readdirSync(clubsDir)
          .filter((name) => name.endsWith('.json'))
          .map((name) => name.slice(0, -'.json'.length))
      : [],
  )
  const siblingDir = path.join(ROOT, '..', 'all-time-legends', 'people')

  let withoutRating = 0
  let withoutClub = 0
  let missingLegend = 0
  const changes: Change[] = []

  for (const person of persons) {
    const rating = ratingsById.get(person.id)
    if (!rating) {
      withoutRating++
      continue
    }
    if (typeof person.mainClub !== 'string' || !clubIds.has(person.mainClub)) {
      withoutClub++
      continue
    }
    if (limit !== null && changes.length >= limit) continue
    let legendDoc: Doc | null = null
    if (person.legend === true) {
      const siblingId = siblingIdOf(person)
      legendDoc = siblingId ? readSibling(siblingDir, siblingId) : null
      if (!legendDoc) missingLegend++
    }
    changes.push({ kind: 'person', id: person.id, doc: personDoc(person, rating, legendDoc, clubIds) })
  }

  const ok = await commit(changes)
  console.log(`written: ${changes.length}`)
  console.log(`persons without a rating: ${withoutRating}`)
  console.log(`persons whose mainClub is not a club file: ${withoutClub}`)
  console.log(`legends whose sibling file was missing: ${missingLegend}`)
  if (!ok) process.exitCode = 1
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) await run()
