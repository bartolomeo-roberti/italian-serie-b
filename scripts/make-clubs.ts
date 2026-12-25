// Builds the almanac's club files from research/clubs.json, reusing the id and copied fields of any club already in
// ../all-time-legends/clubs/ with the same Wikidata item, and writing every file through the format's canonical writer.
// Successor items founded after the club's first Serie B season lose their founding year and the year of their id.
import fs from 'node:fs'
import path from 'node:path'
import { commit, newId, pageName, qidOf, ROOT, type Change, type Doc } from './lib/almanac.ts'

interface ResearchClub {
  key: string
  keys: string[]
  title: string
  q: string | null
  label: string
  enwiki: string | null
  founded: string | null
  region: string
  area: string
  seasons: string[]
}

const overrides: Record<string, { name?: string }> = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'club-overrides.json'), 'utf8'))

/** The club's name: an override of research/club-overrides.json, else the English Wikipedia title, else the English label. */
function nameOf(club: ResearchClub): string {
  return club.keys.map((k) => overrides[k]?.name).find(Boolean) ?? (club.enwiki ? pageName(club.enwiki) : club.label)
}

interface LegendClub {
  id: string
  doc: Doc
}

const COPY_FIELDS = ['name', 'fullName', 'shortName', 'country', 'founded', 'colours', 'crest', 'kits', 'sources'] as const

const yearFromTime = (time: unknown): number | null => {
  if (typeof time !== 'string') return null
  const match = /^([+-])(\d+)-/.exec(time)
  if (!match) return null
  const year = Number(match[2])
  if (!Number.isFinite(year)) return null
  return match[1] === '-' ? -year : year
}

const pageUrl = (title: string, host: string): string =>
  `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',')}`

function readLegends(): Map<string, LegendClub> {
  const dir = path.join(ROOT, '..', 'all-time-legends', 'clubs')
  const byQid = new Map<string, LegendClub>()
  if (!fs.existsSync(dir)) return byQid
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc
    const qid = qidOf(doc)
    if (qid) byQid.set(qid, { id: file.slice(0, -'.json'.length), doc })
  }
  return byQid
}

function fromLegend(entry: LegendClub, club: ResearchClub, successor: boolean): Doc {
  const doc: Doc = {}
  for (const field of COPY_FIELDS) {
    if (field === 'founded' && successor) continue
    if (entry.doc[field] !== undefined) doc[field] = entry.doc[field]
  }
  doc.area = club.area
  doc.extensions = { serieB: { region: club.region } }
  return doc
}

function buildNew(club: ResearchClub, year: number | null, successor: boolean): Doc {
  const name = nameOf(club)
  if (!name) throw new Error(`club ${club.key} has no name`)
  const sources: Doc[] = []
  if (club.q) {
    sources.push({ type: 'wikidata', reference: club.q })
    if (club.enwiki) sources.push({ type: 'wikipedia', reference: pageUrl(club.enwiki, 'en.wikipedia.org') })
  } else {
    sources.push({ type: 'wikipedia', reference: pageUrl(club.title, 'it.wikipedia.org') })
  }
  return {
    name,
    ...(club.label && club.label !== name ? { fullName: club.label } : {}),
    country: 'ITA',
    area: club.area,
    ...(year !== null && !successor ? { founded: String(year) } : {}),
    sources,
    extensions: { serieB: { region: club.region } },
  }
}

const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as ResearchClub[]
const legends = readLegends()
const prepared = clubs.map((club) => {
  const year = yearFromTime(club.founded)
  const firstSeasonYear = club.seasons.length ? Number(club.seasons[0].slice(0, 4)) : null
  const successor = year !== null && firstSeasonYear !== null && year > firstSeasonYear
  const legend = club.q ? legends.get(club.q) : undefined
  return { club, year, successor, legend }
})

const taken = new Set<string>()
const ids: string[] = new Array(prepared.length)
for (let i = 0; i < prepared.length; i++) {
  const { year, successor, legend } = prepared[i]
  if (!legend) continue
  let id = legend.id
  if (successor) {
    const suffix = year !== null ? `-${year}` : ''
    const base = suffix && id.endsWith(suffix) ? id.slice(0, -suffix.length) : newId(legend.doc.name, null, (x) => taken.has(x))
    id = taken.has(base) ? newId(legend.doc.name, null, (x) => taken.has(x)) : base
  }
  ids[i] = id
  taken.add(id)
}
for (let i = 0; i < prepared.length; i++) {
  const { club, year, successor, legend } = prepared[i]
  if (legend) continue
  const name = nameOf(club)
  const id = newId(name, successor ? null : year, (x) => taken.has(x))
  ids[i] = id
  taken.add(id)
}

const changes: Change[] = []
const areaCounts: Record<string, number> = {}
const successors: string[] = []
let reused = 0
let created = 0
let withoutFounded = 0
for (let i = 0; i < prepared.length; i++) {
  const { club, year, successor, legend } = prepared[i]
  const id = ids[i]
  const doc = legend ? fromLegend(legend, club, successor) : buildNew(club, year, successor)
  if (legend) reused++
  else created++
  if (doc.founded === undefined) withoutFounded++
  areaCounts[club.area] = (areaCounts[club.area] ?? 0) + 1
  if (successor) successors.push(`${club.key} -> ${id}`)
  changes.push({ kind: 'club', id, doc })
}

console.log(`reused ids: ${reused}`)
console.log(`new clubs: ${created}`)
console.log(`clubs without a founding year: ${withoutFounded}`)
console.log(`clubs per area: ${Object.entries(areaCounts).map(([area, count]) => `${area} ${count}`).join(', ')}`)
console.log(`successor items without a founding year: ${successors.join('; ')}`)

process.exit((await commit(changes)) ? 0 : 1)
