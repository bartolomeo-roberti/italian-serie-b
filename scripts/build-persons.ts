// Builds research/persons.json from research/players.json, research/clubs.json and clubs/: Wikidata identity, role,
// height, Serie B rows plus P54 club spells, the Serie B mainClub and reused all-time-legends ids. Resumable from
// scripts/out/cache/wikidata/; every request goes through the shared paced client, with no language model.
// Usage: node scripts/build-persons.ts [--limit N]
import fs from 'node:fs'
import path from 'node:path'
import { args, countries, newId, pageName, qidOf, reusableLegendId, ROOT, type Doc } from './lib/almanac.ts'
import { entities } from './lib/wikidata.ts'
import {
  POSITION_QID_GROUP,
  classifyTeam,
  fold,
  mainIds,
  parseHeight,
  parsePlayerClaims,
  positionGroupFromLabel,
  type PlayerClaims,
  type PosGroup,
} from './lib/wdplayer.ts'
import { buildCareer, mainClubOf, roleOf, seasonLabel, type Role, type SerieBRow, type Spell } from './lib/career.ts'

interface ResearchSeason {
  season: string
  club: string
  role: string | null
  nation: string
  apps?: number
  goals?: number
  conceded?: number
}
interface ResearchPlayer {
  title: string
  q: string | null
  seasons: ResearchSeason[]
}
interface ResearchClub {
  key: string
  keys: string[]
  q: string | null
  label: string
  enwiki: string | null
  area: string
  seasons: string[]
}
interface ClubInfo {
  id: string
  name: string
  area: string
  seasons: number
}

const FOOTBALLER = 'Q937857'
const AREAS = ['north', 'centre', 'south-islands']
const EXCLUSION_REASONS = ['not a footballer', 'no birth year', 'no nationality', 'birth year outside 1900-2010']

const { flags } = args()
const limitFlag = flags.get('limit')
let limit: number | null = null
if (limitFlag !== undefined) {
  if (typeof limitFlag !== 'string' || !/^[0-9]+$/.test(limitFlag) || Number(limitFlag) < 0) {
    console.error('Usage: node scripts/build-persons.ts [--limit N]')
    process.exit(2)
  }
  limit = Number(limitFlag)
}

const allPlayers = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'players.json'), 'utf8')) as ResearchPlayer[]
const researchClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as ResearchClub[]

const clubFileByQid = new Map<string, string>()
const clubNameByFile = new Map<string, string>()
const clubsDir = path.join(ROOT, 'clubs')
for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json')).sort()) {
  const id = file.slice(0, -'.json'.length)
  const doc = JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')) as Doc
  const qid = qidOf(doc)
  if (qid) clubFileByQid.set(qid, id)
  if (typeof doc.name === 'string') clubNameByFile.set(id, doc.name)
}
const clubFileByKey = new Map<string, string>()
const clubInfoByFile = new Map<string, ClubInfo>()
for (const club of researchClubs) {
  const fileId = club.q ? clubFileByQid.get(club.q) : undefined
  if (!fileId) continue
  for (const key of [club.key, ...club.keys]) clubFileByKey.set(key, fileId)
  clubInfoByFile.set(fileId, {
    id: fileId,
    name: clubNameByFile.get(fileId) ?? club.label ?? club.key,
    area: club.area,
    seasons: club.seasons.length,
  })
}

function readLegendIds(): Map<string, string> {
  const dir = path.join(ROOT, '..', 'all-time-legends', 'people')
  const byQid = new Map<string, string>()
  if (!fs.existsSync(dir)) return byQid
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc
    const qid = qidOf(doc)
    if (qid) byQid.set(qid, file.slice(0, -'.json'.length))
  }
  return byQid
}
const legendByQid = readLegendIds()

const withQ = allPlayers.filter((p) => p.q)
const withoutQ = allPlayers.length - withQ.length
const byTitle = [...withQ].sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
const players = limit === null ? byTitle : byTitle.slice(0, limit)

const personEnts = await entities(players.map((p) => p.q!), 'claims|labels|sitelinks', 'persons')
const claimsByQid = new Map<string, PlayerClaims>()
for (const p of players) {
  const e = personEnts.get(p.q!)
  if (e) claimsByQid.set(p.q!, parsePlayerClaims(p.q!, e))
}

const teamQids = [...claimsByQid.values()].flatMap((claims) => claims.p54.map((spell) => spell.teamQid))
const teamEnts = await entities(teamQids, 'claims|labels', 'teams')
const teamInfo = new Map<string, ReturnType<typeof classifyTeam>>()
for (const [qid, entity] of teamEnts) teamInfo.set(qid, classifyTeam(entity))

const labelQids = [
  ...[...claimsByQid.values()].flatMap((claims) => [...claims.positionQids, ...claims.citizenshipQids]),
  ...[...teamInfo.values()].flatMap((team) => (team.kind === 'national' && team.countryQid ? [team.countryQid] : [])),
].filter(Boolean)
const labelEnts = await entities(labelQids, 'labels', 'labels')
const labelOf = (qid?: string): string | undefined => (qid ? labelEnts.get(qid)?.labels?.en?.value : undefined)

const { codeOf } = countries()
const codeOfLabel = (label: string | undefined): string | undefined => {
  if (!label) return undefined
  return codeOf.get(label.toLowerCase())
}

function nationalityOf(claims: PlayerClaims): string | undefined {
  for (const spell of claims.p54) {
    if (spell.rank === 'deprecated') continue
    const team = teamInfo.get(spell.teamQid)
    if (team?.kind !== 'national') continue
    const code = codeOfLabel(labelOf(team.countryQid))
    if (code) return code
  }
  for (const qid of claims.citizenshipQids) {
    const code = codeOfLabel(labelOf(qid))
    if (code) return code
  }
  return undefined
}

function wikidataGroupOf(claims: PlayerClaims): PosGroup | null {
  const groups = claims.positionQids
    .map((qid) => POSITION_QID_GROUP[qid] ?? positionGroupFromLabel(labelOf(qid) ?? ''))
    .filter((group): group is PosGroup => group != null)
  const counts = new Map<PosGroup, number>()
  for (const group of groups) counts.set(group, (counts.get(group) ?? 0) + 1)
  let best: PosGroup | null = null
  let bestCount = 0
  for (const [group, count] of counts) {
    if (count > bestCount) {
      best = group
      bestCount = count
    }
  }
  return best
}

const toSeason = (season: string): string => {
  const year = Number(season.slice(0, 4))
  return Number.isFinite(year) ? seasonLabel(year) : season.replace('-', '/')
}

const taken = new Set<string>()
for (const p of allPlayers) {
  if (!p.q) continue
  const legendId = legendByQid.get(p.q)
  if (legendId) taken.add(legendId)
}

const excluded: Record<string, number> = Object.fromEntries(EXCLUSION_REASONS.map((reason) => [reason, 0]))
const persons: Doc[] = []
const roleCounts: Record<Role, number> = { goalkeeper: 0, defender: 0, midfielder: 0, forward: 0 }
const roleDisagreements: string[] = []
const nonSerieBCareers: string[] = []
const mainClubCounts = new Map<string, number>()
let legendReused = 0
let serieBRowCount = 0

for (const p of players) {
  const qid = p.q!
  const entity = personEnts.get(qid)
  if (!entity || !mainIds(entity, 'P106').includes(FOOTBALLER)) {
    excluded['not a footballer']++
    continue
  }
  const claims = claimsByQid.get(qid)!
  const born = claims.birthYear
  if (born == null) {
    excluded['no birth year']++
    continue
  }
  const nationality = nationalityOf(claims)
  if (!nationality) {
    excluded['no nationality']++
    continue
  }
  if (born < 1900 || born > 2010) {
    excluded['birth year outside 1900-2010']++
    continue
  }

  const heightValue = parseHeight(entity)
  const height = heightValue !== null && heightValue >= 140 && heightValue <= 215 ? heightValue : undefined
  const enwiki = entity.sitelinks?.enwiki?.title ?? null
  const enLabel = entity.labels?.en?.value ?? null
  const itwiki = p.title
  const known = enwiki ? pageName(enwiki) : (enLabel ?? itwiki)
  const name: Doc = { known }
  if (enLabel && fold(enLabel) !== fold(known)) name.full = enLabel

  const roleInfo = roleOf({
    roster: p.seasons.map((s) => s.role).filter((role): role is string => typeof role === 'string'),
    wikidata: wikidataGroupOf(claims),
  })
  if (!roleInfo.role) {
    excluded['no role'] = (excluded['no role'] ?? 0) + 1
    continue
  }

  const serieB: SerieBRow[] = []
  for (const s of p.seasons) {
    const clubFile = clubFileByKey.get(s.club)
    if (!clubFile) {
      console.error(`club key ${JSON.stringify(s.club)} of ${p.title} has no club file: stopping`)
      process.exit(1)
    }
    const row: SerieBRow = { season: toSeason(s.season), club: clubFile }
    if (s.apps !== undefined && s.apps !== null) row.apps = s.apps
    if (s.goals !== undefined && s.goals !== null) row.goals = s.goals
    if (s.conceded !== undefined && s.conceded !== null) row.conceded = s.conceded
    serieB.push(row)
  }
  serieBRowCount += serieB.length

  const spells: Spell[] = []
  for (const spell of claims.p54) {
    if (spell.rank === 'deprecated') continue
    const team = teamInfo.get(spell.teamQid)
    if (team?.kind !== 'club') continue
    spells.push({ teamQid: spell.teamQid, label: team.label, startYear: spell.startYear, endYear: spell.endYear })
  }
  const career = buildCareer({ serieB, spells, clubOfTeam: (teamQid) => clubFileByQid.get(teamQid) })
  const mainClub = mainClubOf(serieB)
  if (!mainClub) {
    console.error(`${p.title} has no Serie B row with a club file: stopping`)
    process.exit(1)
  }

  const legendId = legendByQid.get(qid)
  const reused = reusableLegendId(legendId, born)
  const id = reused ?? newId(known, born, (candidate) => taken.has(candidate))
  taken.add(id)
  if (reused) legendReused++
  if (legendId && !reused) {
    console.log(`legend id kept out: ${legendId} ends in a year other than the birth year ${born}; new id ${id}`)
  }

  const person: Doc = {
    id,
    q: qid,
    ...(legendId ? { legend: true } : {}),
    ...(legendId && !reused ? { legendOf: legendId } : {}),
    itwiki,
    ...(enwiki ? { enwiki } : {}),
    name,
    born,
    nationality,
    role: roleInfo.role,
    ...(roleInfo.roleRoster ? { roleRoster: roleInfo.roleRoster } : {}),
    ...(roleInfo.roleWikidata ? { roleWikidata: roleInfo.roleWikidata } : {}),
    ...(height !== undefined ? { height } : {}),
    mainClub,
    bSeasons: new Set(serieB.map((row) => row.season)).size,
    career,
  }
  persons.push(person)

  roleCounts[roleInfo.role]++
  if (roleInfo.roleRoster && roleInfo.roleWikidata && roleInfo.roleRoster !== roleInfo.roleWikidata) {
    roleDisagreements.push(id)
  }
  if (career.length > serieB.length) nonSerieBCareers.push(id)
  mainClubCounts.set(mainClub, (mainClubCounts.get(mainClub) ?? 0) + 1)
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
persons.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
const output = `[\n${persons.map((person) => JSON.stringify(clean(person))).join(',\n')}\n]\n`
fs.writeFileSync(path.join(ROOT, 'research', 'persons.json'), output)

let clubRows = 0
let clubNameRows = 0
for (const person of persons) {
  for (const row of person.career as Doc[]) {
    if (row.club !== undefined) clubRows++
    if (row.clubName !== undefined) clubNameRows++
  }
}
const clubOutsideSerieB = clubRows - serieBRowCount

const listSome = (ids: string[]): string => {
  if (!ids.length) return ''
  const shown = ids.slice(0, 20).join(', ')
  return ` (${shown}${ids.length > 20 ? `, +${ids.length - 20} more` : ''})`
}
const excludedText = [
  ...EXCLUSION_REASONS.map((reason) => `${reason} ${excluded[reason] ?? 0}`),
  ...(excluded['no role'] ? [`no role ${excluded['no role']}`] : []),
].join(', ')

console.log(`players read: ${players.length} of ${allPlayers.length} (${withoutQ} without a Wikidata item)`)
console.log(`excluded: ${excludedText}`)
console.log(`persons written: ${persons.length}`)
console.log(`legend ids reused: ${legendReused}`)
console.log(
  `roles: goalkeeper ${roleCounts.goalkeeper}, defender ${roleCounts.defender}, midfielder ${roleCounts.midfielder}, forward ${roleCounts.forward}`,
)
console.log(`roster and Wikidata role disagree: ${roleDisagreements.length}${listSome(roleDisagreements)}`)
console.log(`careers with at least one non-Serie-B row: ${nonSerieBCareers.length}${listSome(nonSerieBCareers)}`)
console.log(
  `career rows: club in Serie B ${serieBRowCount}, club outside Serie B ${clubOutsideSerieB}, clubName ${clubNameRows}`,
)

for (const area of AREAS) {
  const clubs = [...clubInfoByFile.values()].filter((club) => club.area === area)
  const withPeople = clubs
    .map((club) => ({ ...club, count: mainClubCounts.get(club.id) ?? 0 }))
    .filter((club) => club.count > 0)
    .sort((a, b) => b.count - a.count || b.seasons - a.seasons || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const zero = clubs
    .filter((club) => (mainClubCounts.get(club.id) ?? 0) === 0)
    .map((club) => club.id)
    .sort()
  console.log(`heritage ${area}: ${withPeople.length} clubs with at least one person as mainClub`)
  for (const club of withPeople) {
    const flag = club.seasons < 3 ? ' [fewer than 3 Serie B seasons]' : ''
    console.log(`  ${club.id} (${club.name}): ${club.count} persons, ${club.seasons} Serie B seasons${flag}`)
  }
  console.log(`  heritage 0 (${zero.length}): ${zero.join(', ') || 'none'}`)
}
