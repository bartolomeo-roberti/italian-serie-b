// Fills research/position-fixes.json for the players of people/: copies the positions of the same person from
// All-Time Legends, queues position reviews for the wide and flank players, applies the answers and reports the counts.
// Usage: node scripts/position-review.ts copy [--legends <dir>] [--refresh] [--write] | queue <queue.jsonl> [--only id,id] |
//   apply <out.jsonl> [--write] | report
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, args, readJsonl, writeJsonl, type Doc } from './lib/almanac.ts'
import type { QueueLine } from './lib/coachqueue.ts'
import {
  applyAnswers,
  buildLine,
  copyFix,
  readPositionFile,
  refreshFix,
  summarise,
  writePositionFile,
  type PositionFile,
} from './lib/positionfix.ts'

const USAGE = 'Usage: node scripts/position-review.ts copy [--legends <dir>] [--refresh] [--write] | queue <queue.jsonl> [--only id,id] | apply <out.jsonl> [--write] | report'

const fixesFile = path.join(ROOT, 'research', 'position-fixes.json')
const peopleDir = path.join(ROOT, 'people')
const clubsDir = path.join(ROOT, 'clubs')
const REVIEW_POSITIONS = new Set(['RAM', 'LAM', 'RFW', 'LFW', 'RMF', 'LMF', 'CAM'])

const formatOthers = (others?: { position: string; level: number }[]): string =>
  (others ?? []).map((other) => `${other.position}:${other.level}`).join(' ')

function readPeople(): Record<string, Doc> {
  const out: Record<string, Doc> = {}
  if (!fs.existsSync(peopleDir)) return out
  for (const file of fs.readdirSync(peopleDir).filter((name) => name.endsWith('.json')).sort()) {
    out[file.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(peopleDir, file), 'utf8')) as Doc
  }
  return out
}

function readClubNames(): (id: string) => string | undefined {
  const names = new Map<string, string>()
  if (fs.existsSync(clubsDir)) {
    for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json'))) {
      const doc = JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')) as Doc
      if (typeof doc?.name === 'string') names.set(file.slice(0, -5), doc.name)
    }
  }
  return (id: string) => names.get(id)
}

function readLegends(dir: string): { id: string; doc: Doc }[] {
  if (!fs.existsSync(dir)) throw new Error(`legends folder not found: ${dir}`)
  const out: { id: string; doc: Doc }[] = []
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    out.push({ id: file.slice(0, -5), doc: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc })
  }
  return out
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags, rest } = args()
  const mode = rest[0]
  const write = flags.has('write')

  if (mode === 'copy') {
    const refresh = flags.has('refresh')
    const legendsFlag = flags.get('legends')
    if (legendsFlag !== undefined && typeof legendsFlag !== 'string') {
      console.error(USAGE)
      process.exit(2)
    }
    const legendsDir = legendsFlag ?? path.join(ROOT, '..', 'all-time-legends', 'people')
    const people = readPeople()
    const legends = readLegends(legendsDir)
    const existing = readPositionFile(fixesFile)
    const byQ = new Map<string, { id: string; doc: Doc }>()
    for (const legend of legends) {
      const sources = Array.isArray(legend.doc?.sources) ? legend.doc.sources : []
      for (const source of sources) {
        if (source?.type === 'wikidata' && typeof source.reference === 'string' && !byQ.has(source.reference)) {
          byQ.set(source.reference, legend)
        }
      }
    }
    const result: PositionFile = structuredClone(existing)
    let matched = 0
    let copied = 0
    let differentMain = 0
    let gainedOthers = 0
    let refreshed = 0
    for (const [id, person] of Object.entries(people)) {
      if (!person?.player) continue
      const sources = Array.isArray(person.sources) ? person.sources : []
      const q = sources.find((source: Doc) => source?.type === 'wikidata' && typeof source.reference === 'string')
        ?.reference
      if (typeof q !== 'string') continue
      const legend = byQ.get(q)
      if (!legend || !legend.doc?.player) continue
      matched++
      if (Object.prototype.hasOwnProperty.call(existing, id)) {
        if (!refresh) continue
        const updated = refreshFix(existing[id], legend.doc, person, legend.id)
        if (!updated) continue
        result[id] = updated
        refreshed++
        console.log(
          `${id}: ${existing[id].mainPosition} [${formatOthers(existing[id].otherPositions)}] -> ${updated.mainPosition} [${formatOthers(updated.otherPositions)}]`,
        )
        continue
      }
      const fix = copyFix(legend.doc, person)
      if (!fix) continue
      result[id] = { ...fix, copiedFrom: legend.id }
      copied++
      if (fix.mainPosition !== person.player.mainPosition) differentMain++
      if ((fix.otherPositions?.length ?? 0) > 0) gainedOthers++
    }
    const refreshPart = refresh ? ` · refreshed ${refreshed}` : ''
    console.log(
      `matched ${matched} · copied ${copied} · different main ${differentMain} · gain other positions ${gainedOthers}${refreshPart}`,
    )
    if (write) writePositionFile(fixesFile, result)
  } else if (mode === 'queue') {
    const queueFile = rest[1]
    if (!queueFile) {
      console.error(USAGE)
      process.exit(2)
    }
    const onlyFlag = flags.get('only')
    let only: Set<string> | undefined
    if (onlyFlag !== undefined) {
      if (typeof onlyFlag !== 'string') {
        console.error('Usage: --only takes a comma-separated list of ids')
        process.exit(2)
      }
      only = new Set(onlyFlag.split(',').map((id) => id.trim()).filter(Boolean))
    }
    const people = readPeople()
    const existing = readPositionFile(fixesFile)
    const clubName = readClubNames()
    const lines: QueueLine[] = []
    for (const [id, person] of Object.entries(people)) {
      if (!person?.player) continue
      if (only && !only.has(id)) continue
      if (!REVIEW_POSITIONS.has(person.player.mainPosition)) continue
      if (Object.prototype.hasOwnProperty.call(existing, id)) continue
      const club = clubName(person.player.mainClub) ?? String(person.player.mainClub ?? '')
      lines.push(buildLine({ ...person, id }, club))
    }
    writeJsonl(queueFile, lines)
    console.log(`${lines.length} lines written to ${queueFile}`)
  } else if (mode === 'apply') {
    const outFile = rest[1]
    if (!outFile) {
      console.error(USAGE)
      process.exit(2)
    }
    const people = readPeople()
    const existing = readPositionFile(fixesFile)
    const result = applyAnswers(readJsonl(outFile), people, existing)
    const gained = Object.keys(result).filter((id) => !Object.prototype.hasOwnProperty.call(existing, id))
    let changedMain = 0
    let gainedOthers = 0
    const changes = new Map<string, number>()
    for (const id of gained) {
      const fix = result[id]
      const currentMain = people[id]?.player?.mainPosition
      if (typeof currentMain === 'string' && fix.mainPosition !== currentMain) {
        changedMain++
        const pair = `${currentMain}>${fix.mainPosition}`
        changes.set(pair, (changes.get(pair) ?? 0) + 1)
      }
      if ((fix.otherPositions?.length ?? 0) > 0) gainedOthers++
    }
    const top = [...changes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12)
    console.log(
      `${gained.length} players gained entries · ${changedMain} changed main position · ${gainedOthers} gained other positions`,
    )
    console.log(`main changes: ${top.map(([pair, n]) => `${pair}: ${n}`).join(' · ') || 'none'}`)
    if (write) writePositionFile(fixesFile, result)
  } else if (mode === 'report') {
    const summary = summarise(readPositionFile(fixesFile), readPeople())
    const methods = Object.entries(summary.byMethod)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([method, n]) => `${method}: ${n}`)
      .join(' · ')
    console.log(
      `entries ${summary.entries} · main changed ${summary.mainChanged} · with other positions ${summary.withOthers}`,
    )
    console.log(`entries by method: ${methods || 'none'}`)
  } else {
    console.error(USAGE)
    process.exit(2)
  }
  process.exit(0)
}
