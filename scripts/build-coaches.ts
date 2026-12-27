// Builds research/coaches.json and research/coaches-excluded.json from research/coach-seasons.json: Wikidata identity,
// birth year and nationality, the id of the player file when the coach is also a player of the almanac, his spells at
// the clubs of the almanac and the seasons of his rows. Resumable from scripts/out/cache/wikidata/; every request goes
// through the shared paced client, with no language model.
// Usage: node scripts/build-coaches.ts
import fs from 'node:fs'
import path from 'node:path'
import { countries, newId, pageName, qidOf, reusableLegendId, ROOT, type Doc } from './lib/almanac.ts'
import { entities } from './lib/wikidata.ts'
import { fold, mainIds, parsePlayerClaims, yearFromTime, type PlayerClaims } from './lib/wdplayer.ts'
import { spellsOf } from './lib/coaches.ts'

interface CoachRow {
  club: string
  season: string
  title: string | null
  name: string
  nation: string | null
  shared: boolean
  position: number
  result: string | null
  q: string | null
}
interface ResearchClub {
  key: string
  keys: string[]
  q: string | null
}
interface PersonRecord {
  id: string
  q: string | null
  itwiki: string
  enwiki?: string
  name: Doc
  born: number
  nationality: string
}

const EXCLUSION_REASONS = [
  'no page',
  'no Wikidata item',
  'not a human',
  'no birth year',
  'birth year outside 1880-2010',
  'no nationality',
  'another person',
]

/** Wikidata items the club-season pages link by mistake: the item is a namesake who never coached. */
const WRONG_PERSON = new Set([
  'Q932101', // Piero Ferrari, born 1945, the car maker's owner, linked for the Reggiana coach of 1948-49
])

/** Wikidata items whose English label is not the person's name; the coach keeps the name he is known by. */
const WRONG_LABEL = new Set([
  'Q1042372', // Carlo Parola, "don panini"
  'Q1473987', // Vilmos Wilheim, "Wilmas Wilhelm"
])

const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'coach-seasons.json'), 'utf8')) as CoachRow[]
const researchClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as ResearchClub[]
const persons = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'persons.json'), 'utf8')) as PersonRecord[]

const clubFileByQid = new Map<string, string>()
const clubsDir = path.join(ROOT, 'clubs')
for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json')).sort()) {
  const id = file.slice(0, -'.json'.length)
  const doc = JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')) as Doc
  const qid = qidOf(doc)
  if (qid) clubFileByQid.set(qid, id)
}
const clubFileByKey = new Map<string, string>()
for (const club of researchClubs) {
  const fileId = club.q ? clubFileByQid.get(club.q) : undefined
  if (!fileId) continue
  for (const key of [club.key, ...club.keys]) clubFileByKey.set(key, fileId)
}

function readLegendIds(): { byQid: Map<string, string>; ids: Set<string> } {
  const dir = path.join(ROOT, '..', 'all-time-legends', 'people')
  const byQid = new Map<string, string>()
  const ids = new Set<string>()
  if (!fs.existsSync(dir)) return { byQid, ids }
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const id = file.slice(0, -'.json'.length)
    ids.add(id)
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc
    const qid = qidOf(doc)
    if (qid) byQid.set(qid, id)
  }
  return { byQid, ids }
}
const { byQid: legendByQid, ids: legendIds } = readLegendIds()

const personByQid = new Map<string, PersonRecord>()
for (const person of persons) {
  if (person.q) personByQid.set(person.q, person)
}

const taken = new Set<string>()
for (const person of persons) taken.add(person.id)
for (const id of legendIds) taken.add(id)

const rowsByQid = new Map<string, CoachRow[]>()
for (const row of rows) {
  if (!row.q) continue
  const list = rowsByQid.get(row.q)
  if (list) list.push(row)
  else rowsByQid.set(row.q, [row])
}
const qids = [...rowsByQid.keys()].sort()
const newQids = qids.filter((qid) => !personByQid.has(qid))

const coachEnts = await entities(newQids, 'claims|labels|sitelinks', 'coaches')
const claimsByQid = new Map<string, PlayerClaims>()
for (const qid of newQids) {
  const entity = coachEnts.get(qid)
  if (entity) claimsByQid.set(qid, parsePlayerClaims(qid, entity))
}

const labelQids = [...claimsByQid.values()].flatMap((claims) => claims.citizenshipQids)
const labelEnts = await entities(labelQids, 'labels', 'labels')
const labelOf = (qid: string): string | undefined => labelEnts.get(qid)?.labels?.en?.value

const { codeOf, nameOf } = countries()
const codeOfLabel = (label: string | undefined): string | undefined => {
  if (!label) return undefined
  return codeOf.get(label.toLowerCase())
}

function citizenshipOf(claims: PlayerClaims): string | undefined {
  for (const qid of claims.citizenshipQids) {
    const code = codeOfLabel(labelOf(qid))
    if (code) return code
  }
  return undefined
}

function flagOf(coachRows: CoachRow[]): string | undefined {
  for (const row of coachRows) {
    if (row.nation && nameOf.has(row.nation)) return row.nation
  }
  return undefined
}

const excluded: Record<string, number> = Object.fromEntries(EXCLUSION_REASONS.map((reason) => [reason, 0]))
const excludedRows: Doc[] = []
const addExcluded = (q: string | null, title: string | null, name: string, reason: string): void => {
  excluded[reason]++
  excludedRows.push({ q, title, name, reason })
}

const unlinked = new Map<string, CoachRow>()
for (const row of rows) {
  if (row.q) continue
  if (!unlinked.has(row.name)) unlinked.set(row.name, row)
}
for (const [name, row] of unlinked) addExcluded(null, row.title, name, 'no page')

function seasonsOf(coachRows: CoachRow[], label: string): { seasons: Doc[]; spells: Doc[] } {
  const mapped = coachRows.map((row) => {
    const clubFile = clubFileByKey.get(row.club)
    if (!clubFile) {
      console.error(`club key ${JSON.stringify(row.club)} of ${label} has no club file: stopping`)
      process.exit(1)
    }
    return { ...row, clubId: clubFile }
  })
  const seasons = mapped
    .map((row) => ({
      club: row.clubId,
      season: row.season,
      position: row.position,
      result: row.result,
      shared: row.shared,
    }))
    .sort((a, b) => (a.season < b.season ? -1 : a.season > b.season ? 1 : 0))
  const spells = spellsOf(mapped.map((row) => ({ club: row.clubId, season: row.season })))
  return { seasons, spells }
}

const coaches: Doc[] = []
let playerCount = 0
let flagCount = 0

for (const qid of qids) {
  const coachRows = rowsByQid.get(qid)!
  const title = coachRows.find((row) => row.title)?.title ?? null
  const rowName = coachRows[0].name

  const person = personByQid.get(qid)
  if (person) {
    const { seasons, spells } = seasonsOf(coachRows, person.itwiki)
    coaches.push({
      id: person.id,
      q: qid,
      itwiki: person.itwiki,
      ...(person.enwiki ? { enwiki: person.enwiki } : {}),
      name: person.name,
      born: person.born,
      nationality: person.nationality,
      player: true,
      seasons,
      spells,
    })
    playerCount++
    continue
  }

  if (WRONG_PERSON.has(qid)) {
    addExcluded(qid, title, rowName, 'another person')
    continue
  }
  const entity = coachEnts.get(qid)
  if (!entity) {
    addExcluded(qid, title, rowName, 'no Wikidata item')
    continue
  }
  if (!mainIds(entity, 'P31').includes('Q5')) {
    addExcluded(qid, title, rowName, 'not a human')
    continue
  }
  const claims = claimsByQid.get(qid)!
  const born = claims.birthYear
  if (born == null) {
    addExcluded(qid, title, rowName, 'no birth year')
    continue
  }
  if (born < 1880 || born > 2010) {
    addExcluded(qid, title, rowName, 'birth year outside 1880-2010')
    continue
  }
  let nationality = citizenshipOf(claims)
  let fromFlag = false
  if (!nationality) {
    nationality = flagOf(coachRows)
    if (nationality) fromFlag = true
  }
  if (!nationality) {
    addExcluded(qid, title, rowName, 'no nationality')
    continue
  }

  let died: number | null = null
  for (const claim of entity.claims?.P570 ?? []) {
    if (claim.rank === 'deprecated') continue
    const year = yearFromTime((claim.mainsnak?.datavalue?.value as any)?.time)
    if (year !== null) {
      died = year
      break
    }
  }

  const enwiki = entity.sitelinks?.enwiki?.title ?? null
  const enLabel = entity.labels?.en?.value ?? null
  const itwiki = title ?? rowName
  const known = enwiki ? pageName(enwiki) : (enLabel ?? itwiki)
  const name: Doc = { known }
  if (enLabel && !WRONG_LABEL.has(qid) && fold(enLabel) !== fold(known)) name.full = enLabel

  const legendId = legendByQid.get(qid)
  const reused = reusableLegendId(legendId, born)
  const id = reused ?? newId(known, born, (candidate) => taken.has(candidate))
  taken.add(id)

  const { seasons, spells } = seasonsOf(coachRows, itwiki)
  coaches.push({
    id,
    q: qid,
    itwiki,
    ...(enwiki ? { enwiki } : {}),
    name,
    born,
    ...(died !== null && died >= born ? { died } : {}),
    nationality,
    player: false,
    seasons,
    spells,
  })
  if (fromFlag) flagCount++
}

const clean = (value: any): any => {
  if (Array.isArray(value)) return value.map(clean)
  if (value && typeof value === 'object') {
    const out: Doc = {}
    for (const [key, member] of Object.entries(value)) {
      if (member !== null && member !== undefined) out[key] = clean(member)
    }
    return out
  }
  return value
}

coaches.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
const coachesOutput = `[\n${coaches.map((coach) => JSON.stringify(clean(coach))).join(',\n')}\n]\n`
fs.writeFileSync(path.join(ROOT, 'research', 'coaches.json'), coachesOutput)

const reasonIndex = new Map(EXCLUSION_REASONS.map((reason, i) => [reason, i]))
excludedRows.sort((a, b) => {
  const byReason = (reasonIndex.get(a.reason) ?? 0) - (reasonIndex.get(b.reason) ?? 0)
  if (byReason) return byReason
  if (a.name < b.name) return -1
  if (a.name > b.name) return 1
  return 0
})
const excludedOutput = `[\n${excludedRows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`
fs.writeFileSync(path.join(ROOT, 'research', 'coaches-excluded.json'), excludedOutput)

const newCount = coaches.length - playerCount
console.log(`rows read: ${rows.length}`)
console.log(`coaches kept: ${coaches.length} (already players ${playerCount}, new ${newCount}, nationality from the flag ${flagCount})`)
console.log(`excluded: ${EXCLUSION_REASONS.map((reason) => `${reason} ${excluded[reason] ?? 0}`).join(', ')}`)
const mostSeasons = [...coaches]
  .sort((a, b) => b.seasons.length - a.seasons.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  .slice(0, 5)
console.log('coaches with the most seasons:')
for (const coach of mostSeasons) {
  console.log(`  ${coach.id} (${coach.name.known}): ${coach.seasons.length} seasons`)
}
