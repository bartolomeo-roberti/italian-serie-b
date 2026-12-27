// Measures the reference almanac (../all-time-legends/people/*.json) and writes research/spread-target.json and
// research/champions.json for write-people.ts's move by rank. The target is compact deterministic JSON with sorted keys
// and one attribute per line. The champions are the reference's players with stature 232 or more, by our person id,
// matched by Wikidata source, with their stature and all their attributes as they are.
// Usage: node scripts/spread-target.ts
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, qidOf, type Doc } from './lib/almanac.ts'
import {
  countedAttributeIndices,
  gridIndex,
  GRID_STEPS,
  ROLES,
  type Champion,
  type OffsetEntry,
  type Role,
  type SpreadTarget,
} from './lib/spread.ts'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const LEVEL_MIN = 7
const LEVEL_MAX = 12
const CHAMPION_STATURE = 232
const FALLBACK_PLAYERS = 40

const levelOf = (statureIndex: number): number => Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, statureIndex))

function readDocs(dir: string): Map<string, Doc> {
  const docs = new Map<string, Doc>()
  if (!fs.existsSync(dir)) return docs
  for (const name of fs
    .readdirSync(dir)
    .filter((entry) => entry.endsWith('.json'))
    .sort()) {
    const id = name.slice(0, -'.json'.length)
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
    if (isObject(parsed)) docs.set(id, parsed)
  }
  return docs
}

function serializeTarget(target: SpreadTarget): string {
  const lines: string[] = ['{']
  lines.push('  "attributeSpread": {')
  const spreadRoles = ROLES.filter((role) => role in target.attributeSpread).sort()
  spreadRoles.forEach((role, index) => {
    lines.push(
      `    ${JSON.stringify(role)}: ${JSON.stringify(target.attributeSpread[role])}${index < spreadRoles.length - 1 ? ',' : ''}`,
    )
  })
  lines.push('  },')
  lines.push(`  "coachStature": ${JSON.stringify(target.coachStature)},`)
  lines.push('  "offsets": {')
  const keys = Object.keys(target.offsets).sort()
  keys.forEach((key, keyIndex) => {
    const entry = target.offsets[key]
    lines.push(`    ${JSON.stringify(key)}: {`)
    lines.push(`      "players": ${entry.players},`)
    lines.push('      "attributes": {')
    const attrs = Object.keys(entry.attributes).sort()
    attrs.forEach((attr, attrIndex) => {
      const counts = entry.attributes[attr]
      const offsets = Object.keys(counts)
        .map((raw) => ({ raw, value: Number(raw) }))
        .filter(({ value }) => Number.isInteger(value))
        .sort((a, b) => a.value - b.value || (a.raw < b.raw ? -1 : a.raw > b.raw ? 1 : 0))
      const body = offsets.map(({ raw, value }) => `${JSON.stringify(String(value))}:${counts[raw]}`).join(',')
      lines.push(`        ${JSON.stringify(attr)}: {${body}}${attrIndex < attrs.length - 1 ? ',' : ''}`)
    })
    lines.push('      }')
    lines.push(`    }${keyIndex < keys.length - 1 ? ',' : ''}`)
  })
  lines.push('  },')
  lines.push('  "stature": {')
  const roles = ROLES.filter((role) => role in target.stature).sort()
  roles.forEach((role, index) => {
    lines.push(
      `    ${JSON.stringify(role)}: ${JSON.stringify(target.stature[role])}${index < roles.length - 1 ? ',' : ''}`,
    )
  })
  lines.push('  }')
  lines.push('}')
  return `${lines.join('\n')}\n`
}

function main(): void {
  const legends = readDocs(path.join(ROOT, '..', 'all-time-legends', 'people'))
  const people = readDocs(path.join(ROOT, 'people'))

  const stature = Object.fromEntries(ROLES.map((role) => [role, new Array<number>(GRID_STEPS).fill(0)])) as Record<
    Role,
    number[]
  >
  const coachStature = new Array<number>(GRID_STEPS).fill(0)
  const offsets = new Map<string, OffsetEntry>()
  const spreadSums = Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<Role, number>
  const spreadCounts = Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<Role, number>

  for (const doc of legends.values()) {
    const player = doc?.player
    if (isObject(player) && typeof player.role === 'string' && (ROLES as readonly string[]).includes(player.role)) {
      const role = player.role as Role
      const statureIndex = gridIndex(player.stature)
      stature[role][statureIndex]++
      const attrs = countedAttributeIndices(player.attributes, role)
      const values = [...attrs.values()]
      if (values.length > 0) {
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length
        const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
        spreadSums[role] += Math.sqrt(variance) / 2
        spreadCounts[role]++
      }
      const level = levelOf(statureIndex)
      const keys = [`${player.mainPosition}|${level}`, `${role}|${level}`]
      for (const key of keys) {
        let entry = offsets.get(key)
        if (!entry) {
          entry = { players: 0, attributes: {} }
          offsets.set(key, entry)
        }
        entry.players++
        for (const [attr, attrIndex] of attrs) {
          const offset = attrIndex - statureIndex
          let counts = entry.attributes[attr]
          if (!counts) {
            counts = {}
            entry.attributes[attr] = counts
          }
          const offsetKey = String(offset)
          counts[offsetKey] = (counts[offsetKey] ?? 0) + 1
        }
      }
    }
    const coach = doc?.coach
    if (isObject(coach) && typeof coach.stature === 'number') {
      coachStature[gridIndex(coach.stature)]++
    }
  }

  const attributeSpread = Object.fromEntries(
    ROLES.map((role) => [
      role,
      spreadCounts[role] > 0 ? Math.round((spreadSums[role] / spreadCounts[role]) * 10000) / 10000 : 0,
    ]),
  ) as Record<Role, number>

  const sortedOffsets: Record<string, OffsetEntry> = {}
  for (const key of [...offsets.keys()].sort()) sortedOffsets[key] = offsets.get(key)!
  const target: SpreadTarget = { stature, coachStature, attributeSpread, offsets: sortedOffsets }

  const legendByQid = new Map<string, Doc>()
  for (const id of [...legends.keys()].sort()) {
    const doc = legends.get(id)!
    const qid = qidOf(doc)
    if (typeof qid === 'string' && !legendByQid.has(qid)) legendByQid.set(qid, doc)
  }
  const champions: Record<string, Champion> = {}
  for (const id of [...people.keys()].sort()) {
    const doc = people.get(id)!
    if (!isObject(doc.player)) continue
    const qid = qidOf(doc)
    if (typeof qid !== 'string') continue
    const legendPlayer = legendByQid.get(qid)?.player
    if (!isObject(legendPlayer) || typeof legendPlayer.stature !== 'number') continue
    if (legendPlayer.stature < CHAMPION_STATURE) continue
    if (!isObject(legendPlayer.attributes)) continue
    champions[id] = {
      stature: legendPlayer.stature,
      attributes: structuredClone(legendPlayer.attributes),
    }
  }

  const researchDir = path.join(ROOT, 'research')
  fs.mkdirSync(researchDir, { recursive: true })
  fs.writeFileSync(path.join(researchDir, 'spread-target.json'), serializeTarget(target))
  const sortedChampions: Record<string, Champion> = {}
  for (const id of Object.keys(champions).sort()) sortedChampions[id] = champions[id]
  fs.writeFileSync(path.join(researchDir, 'champions.json'), `${JSON.stringify(sortedChampions, null, 2)}\n`)

  const playerCount = Object.values(stature).reduce((sum, counts) => sum + counts.reduce((a, b) => a + b, 0), 0)
  const coachCount = coachStature.reduce((a, b) => a + b, 0)
  console.log(`reference players: ${playerCount}`)
  console.log(`reference coaches: ${coachCount}`)
  console.log(`reference offset keys: ${Object.keys(sortedOffsets).length}`)
  console.log(`champions: ${Object.keys(champions).length}`)
  console.log(`minimum fallback players: ${FALLBACK_PLAYERS}`)
}

main()
