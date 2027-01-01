// Writes one people/<id>.json per rated person of research/persons.json through the format's canonical writer, and
// the coach profile of every rated coach of research/coaches.json: on the player's file when he is also a player, else
// in a file of his own. A legend (legend: true) copies its name and appearance from ../all-time-legends/people/<id>.json;
// its ratings, stature, attributes, categories, career and honours are never copied from there. Persons without a rating
// or whose mainClub is not a club file are skipped.
// Usage: node scripts/write-people.ts [--limit N]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { OUT, ROOT, args, commit, ratingOf, readJsonl, starsOf, type Change, type Doc } from './lib/almanac.ts'
import { levelKeeper } from './lib/anchors.ts'
import { isFormation, readFormationFile } from './lib/coachforms.ts'
import { CHARACTERISTICS, isCharacteristic, readStyleFile } from './lib/coachstyles.ts'
import { readDnaCodeFile } from './lib/dnacode.ts'
import { applyPace, readPaceFile } from './lib/pacefix.ts'
import { POSITIONS, lineOf, readPositionFile, type PositionFix } from './lib/positionfix.ts'
import { readSkinToneFile, type SkinToneEntry } from './lib/skintone.ts'
import { readChampions, readSpreadTarget, respread } from './lib/spread.ts'

const isObject = (value: unknown): value is Doc =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const CAREER_KEYS = ['season', 'club', 'clubName', 'apps', 'goals', 'conceded'] as const

function validatedCharacteristics(label: unknown, characteristics: unknown): Doc {
  if (!isObject(characteristics)) throw new Error(`coach ${label}: characteristics is not an object`)
  for (const key of Object.keys(characteristics)) {
    if (!(CHARACTERISTICS as readonly string[]).includes(key)) {
      throw new Error(`coach ${label}: characteristics has unknown kind ${JSON.stringify(key)}`)
    }
    if (!isCharacteristic(key, characteristics[key])) {
      throw new Error(
        `coach ${label}: characteristics.${key} ${JSON.stringify(characteristics[key])} is not an integer in range`,
      )
    }
  }
  const out: Doc = {}
  for (const kind of CHARACTERISTICS) {
    if (!Object.hasOwn(characteristics, kind)) {
      throw new Error(`coach ${label}: characteristics is missing ${kind}`)
    }
    out[kind] = characteristics[kind]
  }
  return out
}

/** The format coach profile of a research coach: his rating's stature, formations, characteristics and spells. */
export function coachProfile(
  coach: Doc,
  rating: Doc,
  clubIds?: ReadonlySet<string>,
  formations?: readonly string[],
  characteristics?: Readonly<Record<string, unknown>>,
): Doc {
  if (!isObject(coach)) throw new Error('coach is not an object')
  const label = coach.id ?? coach.name?.known ?? '(no id)'
  if (!isObject(rating)) throw new Error(`coach ${label}: rating is not an object`)
  const spells = Array.isArray(coach.spells) ? coach.spells : []
  if (spells.length === 0) throw new Error(`coach ${label}: has no spells`)
  const copied = spells.map((spell: Doc, index: number) => {
    if (!isObject(spell)) throw new Error(`coach ${label}: spells/${index} is not an object`)
    if (clubIds && (typeof spell.team !== 'string' || !clubIds.has(spell.team))) {
      throw new Error(`coach ${label}: spells/${index} names team ${JSON.stringify(spell.team)}, which is not a club file`)
    }
    if (typeof spell.from === 'number' && typeof spell.to === 'number' && spell.from > spell.to) {
      throw new Error(`coach ${label}: spells/${index} ends in ${spell.to}, before it starts in ${spell.from}`)
    }
    return { team: spell.team, from: spell.from, to: spell.to }
  })
  const wanted = formations ?? []
  const seen = new Set<string>()
  for (const value of wanted) {
    if (!isFormation(value)) {
      throw new Error(`coach ${label}: formations names ${JSON.stringify(value)}, which is not a formation`)
    }
    if (seen.has(value)) throw new Error(`coach ${label}: formations repeats ${JSON.stringify(value)}`)
    seen.add(value)
  }
  const cleanCharacteristics = characteristics === undefined ? undefined : validatedCharacteristics(label, characteristics)
  const profile: Doc = { stature: rating.stature }
  if (wanted.length > 0) profile.formation = wanted[0]
  if (wanted.length > 1) profile.otherFormations = wanted.slice(1)
  if (cleanCharacteristics) profile.characteristics = cleanCharacteristics
  profile.spells = copied
  return profile
}

/** Builds a format person document for a coach who is not a player: no player profile, only his coach profile. */
export function coachOnlyDoc(
  coach: Doc,
  rating: Doc,
  clubIds?: ReadonlySet<string>,
  formations?: readonly string[],
  dnaCode?: string | null,
  characteristics?: Readonly<Record<string, unknown>>,
): Doc {
  if (!isObject(coach)) throw new Error('coach is not an object')
  const label = coach.id ?? '(no id)'
  const known = coach.name?.known
  if (typeof known !== 'string' || !known) throw new Error(`coach ${label}: name.known is missing`)
  const name: Doc = { known }
  if (typeof coach.name.full === 'string') name.full = coach.name.full
  const doc: Doc = { name, born: String(coach.born) }
  if (coach.died !== undefined && coach.died !== null) doc.died = String(coach.died)
  doc.nationality = coach.nationality
  doc.coach = coachProfile(coach, rating, clubIds, formations, characteristics)
  doc.sources = [{ type: 'wikidata', reference: coach.q }]
  if (dnaCode) doc.extensions = { footballReborn: { dnaCode } }
  return doc
}

/** A rating's attributes with a goalkeeper's goalkeeping levelled to his stature under the current rule. */
export function levelledAttributes(role: string, rating: Doc): Doc {
  const attributes: Doc = structuredClone(rating.attributes)
  if (role !== 'goalkeeper' || !isObject(attributes) || !isObject(attributes.goalkeeping)) return attributes
  const keeping = attributes.goalkeeping
  const row = Object.fromEntries(Object.entries(keeping).map(([a, v]) => [a, typeof v === 'number' ? starsOf(v) : v]))
  const stature = typeof rating.stature === 'number' ? starsOf(rating.stature) : rating.stature
  const levelled = levelKeeper(row, stature)
  if (Object.keys(levelled).length === 0) return attributes
  attributes.goalkeeping = Object.fromEntries(Object.entries(levelled).map(([a, v]) => [a, ratingOf(v)]))
  return attributes
}

/** Builds one format person document from a research person, his rating and his sibling legend file when he is one. */
export function personDoc(
  person: Doc,
  rating: Doc,
  legend?: Doc | null,
  clubIds?: ReadonlySet<string>,
  coach?: Doc,
  fix?: PositionFix | null,
  skinTone?: SkinToneEntry | null,
  dnaCode?: string | null,
): Doc {
  if (!isObject(person)) throw new Error('person is not an object')
  if (!isObject(rating)) throw new Error(`person ${person.id ?? '(no id)'}: rating is not an object`)
  const label = person.id ?? '(no id)'
  if (fix && (person.role === 'goalkeeper' || rating.mainPosition === 'GK')) {
    throw new Error(`person ${label}: position fix on a goalkeeper`)
  }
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

  if (skinTone && (appearance?.skinTone === undefined || skinTone.from === 'owner')) {
    appearance = appearance ?? {}
    appearance.skinTone = skinTone.tone
  }

  const career = (Array.isArray(person.career) ? person.career : []).map((row: Doc, index: number) => {
    if (!isObject(row)) throw new Error(`person ${label}: career/${index} is not an object`)
    const copy: Doc = {}
    for (const key of CAREER_KEYS) if (row[key] !== undefined) copy[key] = row[key]
    return copy
  })

  const player: Doc = {
    // The role is the line of the main position, so a rating that moves a forward to attacking midfield (or back) cannot leave the two disagreeing.
    role: fix ? fix.role : POSITIONS.includes(rating.mainPosition) ? lineOf(rating.mainPosition) : person.role,
    mainPosition: fix ? fix.mainPosition : rating.mainPosition,
    foot: rating.foot,
    stature: rating.stature,
    primeYear: rating.primeYear,
    mainClub: person.mainClub,
    attributes: levelledAttributes(person.role, rating),
    career,
  }
  if (fix && Array.isArray(fix.otherPositions) && fix.otherPositions.length > 0) {
    player.otherPositions = fix.otherPositions.map((other) => ({ position: other.position, level: other.level }))
  }

  const doc: Doc = {
    name,
    born: String(person.born),
    nationality: person.nationality,
  }
  if (appearance) doc.appearance = appearance
  doc.player = player
  if (coach) doc.coach = coach
  if (typeof person.q === 'string') doc.sources = [{ type: 'wikidata', reference: person.q }]
  if (dnaCode) doc.extensions = { footballReborn: { dnaCode } }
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
  const coaches = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'coaches.json'), 'utf8')) as Doc[]
  const coachFormations = readFormationFile(path.join(ROOT, 'research', 'coach-formations.json'))
  const coachStyles = readStyleFile(path.join(ROOT, 'research', 'coach-styles.json'))
  const positionFixes = readPositionFile(path.join(ROOT, 'research', 'position-fixes.json'))
  const skinTones = readSkinToneFile(path.join(ROOT, 'research', 'skin-tones.json'))
  const dnaCodes = readDnaCodeFile(path.join(ROOT, 'research', 'dna-codes.json'))
  const coachRatingsById = new Map<string, Doc>()
  for (const record of readJsonl(path.join(OUT, 'coach-ratings.jsonl'))) {
    if (typeof record?.id === 'string') coachRatingsById.set(record.id, record)
  }
  const coachesById = new Map<string, Doc>()
  for (const coach of coaches) if (typeof coach?.id === 'string') coachesById.set(coach.id, coach)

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
  let coachProfilesOnPlayers = 0
  let coachFiles = 0
  let coachesWithoutRating = 0
  let coachPlayersNotWritten = 0
  const writtenPersonIds = new Set<string>()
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
    const coach = coachesById.get(person.id)
    const coachRating = coachRatingsById.get(person.id)
    const profile =
      coach && coach.player === true && coachRating
        ? coachProfile(
            coach,
            coachRating,
            clubIds,
            coachFormations[coach.id]?.formations,
            coachStyles[coach.id]?.values,
          )
        : undefined
    const fix = typeof person.id === 'string' ? positionFixes[person.id] : undefined
    const skinTone = typeof person.id === 'string' ? skinTones.get(person.id) : undefined
    const dnaCode = typeof person.id === 'string' ? dnaCodes.get(person.id) : undefined
    changes.push({ kind: 'person', id: person.id, doc: personDoc(person, rating, legendDoc, clubIds, profile, fix, skinTone, dnaCode) })
    writtenPersonIds.add(person.id)
  }

  for (const coach of coaches) {
    const rating = coachRatingsById.get(coach.id)
    if (!rating) {
      coachesWithoutRating++
      continue
    }
    if (coach.player === true) {
      if (writtenPersonIds.has(coach.id)) coachProfilesOnPlayers++
      else coachPlayersNotWritten++
      continue
    }
    if (limit !== null && changes.length >= limit) continue
    changes.push({
      kind: 'person',
      id: coach.id,
      doc: coachOnlyDoc(
        coach,
        rating,
        clubIds,
        coachFormations[coach.id]?.formations,
        typeof coach.id === 'string' ? dnaCodes.get(coach.id) : undefined,
        coachStyles[coach.id]?.values,
      ),
    })
    coachFiles++
  }

  if (limit !== null) {
    console.log('spread skipped: --limit')
  } else {
    const target = readSpreadTarget(path.join(ROOT, 'research', 'spread-target.json'))
    const champions = readChampions(path.join(ROOT, 'research', 'champions.json'))
    const docs = new Map<string, Doc>()
    for (const change of changes) docs.set(change.id, change.doc)
    const moved = respread(docs, target, champions)
    const paceFixes = readPaceFile(path.join(ROOT, 'research', 'pace-fixes.json'))
    const paced = applyPace(moved, paceFixes)
    for (const change of changes) change.doc = paced.docs.get(change.id) ?? change.doc
    console.log(`speed fixes: ${paced.changed} applied, ${paced.unknown.length} unknown`)
  }

  const ok = await commit(changes)
  console.log(`written: ${changes.length}`)
  console.log(`persons without a rating: ${withoutRating}`)
  console.log(`persons whose mainClub is not a club file: ${withoutClub}`)
  console.log(`legends whose sibling file was missing: ${missingLegend}`)
  console.log(`coach profiles on player files: ${coachProfilesOnPlayers}`)
  console.log(`coach files: ${coachFiles}`)
  console.log(`coaches without a rating: ${coachesWithoutRating}`)
  console.log(`coach players that were not written: ${coachPlayersNotWritten}`)
  if (!ok) process.exitCode = 1
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) await run()
