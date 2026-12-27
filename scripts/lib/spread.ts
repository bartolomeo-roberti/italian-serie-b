// Moves the overall stars and the attributes of the almanac's people to the distribution of the reference almanac,
// by rank, and reads the reference target and champions from research/spread-target.json and research/champions.json.
import fs from 'node:fs'
import { MIDPOINTS, type Doc } from './almanac.ts'
import { CATEGORY_GROUPS } from './dna.ts'

/** The four roles of the format, in the order the target file stores them. */
export const ROLES = ['goalkeeper', 'defender', 'midfielder', 'forward'] as const
export type Role = (typeof ROLES)[number]

/** The number of steps on the rating grid (MIDPOINTS has 14 values, from 0.5 to 7 stars). */
export const GRID_STEPS = MIDPOINTS.length

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

const GOALKEEPING_ATTRS = new Set(CATEGORY_GROUPS.goalkeeping)

/** The index of the nearest rating on the grid: the prototype's ix(). Ties take the lower index. */
export function gridIndex(value: number): number {
  let best = 0
  for (let index = 1; index < MIDPOINTS.length; index++) {
    if (Math.abs(MIDPOINTS[index] - value) < Math.abs(MIDPOINTS[best] - value)) best = index
  }
  return best
}

/** A player's counted attributes as attribute name -> grid index. Outfield players leave goalkeeping out. */
export function countedAttributeIndices(attributes: unknown, role: string): Map<string, number> {
  const out = new Map<string, number>()
  if (!isObject(attributes)) return out
  const outfield = role !== 'goalkeeper'
  for (const [category, group] of Object.entries(attributes)) {
    if (category === 'goalkeeping' && outfield) continue
    if (isObject(group)) {
      for (const [attr, value] of Object.entries(group)) {
        if (outfield && GOALKEEPING_ATTRS.has(attr)) continue
        if (typeof value === 'number') out.set(attr, gridIndex(value))
      }
    } else if (typeof group === 'number') {
      if (outfield && GOALKEEPING_ATTRS.has(category)) continue
      out.set(category, gridIndex(group))
    }
  }
  return out
}

/** One reference key's players and their attribute offsets: offset (attribute index - stature index) -> count. */
export interface OffsetEntry {
  players: number
  attributes: Record<string, Record<string, number>>
}

/** The reference distribution measured on the reference almanac. */
export interface SpreadTarget {
  stature: Record<Role, number[]>
  coachStature: number[]
  attributeSpread: Record<Role, number>
  offsets: Record<string, OffsetEntry>
}

/** A champion's reference values: the stature and the whole attributes object of the reference person. */
export interface Champion {
  stature: number
  attributes: Doc
}

/** Reads research/spread-target.json; a malformed file throws with a message naming the file. */
export function readSpreadTarget(file: string): SpreadTarget {
  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`spread target file ${file}: ${(error as Error).message}`)
  }
  const fail = (message: string): never => {
    throw new Error(`spread target file ${file}: ${message}`)
  }
  if (!isObject(parsed)) return fail('not a JSON object')

  if (!isObject(parsed.stature)) fail('stature is not an object')
  const stature = {} as Record<Role, number[]>
  for (const role of ROLES) {
    const counts = parsed.stature[role]
    if (!Array.isArray(counts) || counts.length !== GRID_STEPS || !counts.every(isCount)) {
      fail(`stature.${role} is not ${GRID_STEPS} non-negative integers`)
    }
    stature[role] = [...(counts as number[])]
  }

  const coachStature = parsed.coachStature
  if (!Array.isArray(coachStature) || coachStature.length !== GRID_STEPS || !coachStature.every(isCount)) {
    fail(`coachStature is not ${GRID_STEPS} non-negative integers`)
  }

  if (!isObject(parsed.attributeSpread)) fail('attributeSpread is not an object')
  const attributeSpread = {} as Record<Role, number>
  for (const role of ROLES) {
    const value = parsed.attributeSpread[role]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail(`attributeSpread.${role} is not a non-negative number`)
    }
    attributeSpread[role] = value as number
  }

  if (!isObject(parsed.offsets)) fail('offsets is not an object')
  const offsets: Record<string, OffsetEntry> = {}
  for (const key of Object.keys(parsed.offsets).sort()) {
    const raw = parsed.offsets[key]
    if (!isObject(raw)) fail(`offsets.${key} is not an object`)
    if (!isCount(raw.players)) fail(`offsets.${key}.players is not a non-negative integer`)
    if (!isObject(raw.attributes)) fail(`offsets.${key}.attributes is not an object`)
    const attributes: Record<string, Record<string, number>> = {}
    for (const attr of Object.keys(raw.attributes).sort()) {
      const counts = raw.attributes[attr]
      if (!isObject(counts)) fail(`offsets.${key}.attributes.${attr} is not an object`)
      const parsedCounts: Record<string, number> = {}
      for (const offsetKey of Object.keys(counts).sort()) {
        if (!/^-?\d+$/.test(offsetKey) || !Number.isInteger(Number(offsetKey))) {
          fail(`offsets.${key}.attributes.${attr} has offset ${JSON.stringify(offsetKey)}, not an integer`)
        }
        const count = counts[offsetKey]
        if (!isCount(count)) {
          fail(`offsets.${key}.attributes.${attr}.${offsetKey} is not a non-negative integer`)
        }
        parsedCounts[offsetKey] = count as number
      }
      attributes[attr] = parsedCounts
    }
    offsets[key] = { players: raw.players as number, attributes }
  }

  return { stature, coachStature: [...(coachStature as number[])], attributeSpread, offsets }
}

/** Reads research/champions.json: id -> the reference person's stature and attributes. */
export function readChampions(file: string): Map<string, Champion> {
  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`champions file ${file}: ${(error as Error).message}`)
  }
  const fail = (message: string): never => {
    throw new Error(`champions file ${file}: ${message}`)
  }
  if (!isObject(parsed)) return fail('not a JSON object')
  const out = new Map<string, Champion>()
  for (const id of Object.keys(parsed).sort()) {
    const raw = parsed[id]
    if (!isObject(raw)) fail(`${id} is not an object`)
    if (typeof raw.stature !== 'number' || !Number.isFinite(raw.stature)) {
      fail(`${id}.stature is not a number`)
    }
    if (!isObject(raw.attributes)) fail(`${id}.attributes is not an object`)
    out.set(id, {
      stature: raw.stature as number,
      attributes: structuredClone(raw.attributes as Doc),
    })
  }
  return out
}

const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

function expandCounts(counts: readonly number[]): number[] {
  const out: number[] = []
  counts.forEach((count, index) => {
    for (let n = 0; n < count; n++) out.push(index)
  })
  return out
}

function expandOffsets(counts: Record<string, number>): number[] {
  const pairs = Object.entries(counts)
    .map(([key, count]) => ({ offset: Number(key), count }))
    .filter(({ offset }) => Number.isInteger(offset))
    .sort((a, b) => a.offset - b.offset)
  const out: number[] = []
  for (const { offset, count } of pairs) {
    for (let n = 0; n < count; n++) out.push(offset)
  }
  return out
}

function totalApps(career: unknown): number {
  if (!Array.isArray(career)) return 0
  let total = 0
  for (const row of career) {
    if (isObject(row) && typeof row.apps === 'number') total += row.apps
  }
  return total
}

function coachSeasons(spells: unknown): number {
  if (!Array.isArray(spells)) return 0
  let total = 0
  for (const spell of spells) {
    if (!isObject(spell)) continue
    const from = spell.from
    const to = spell.to
    if (typeof from === 'number' && Number.isFinite(from) && typeof to === 'number' && Number.isFinite(to)) {
      total += Math.max(1, to - from)
    }
  }
  return total
}

const levelOf = (statureIndex: number): number => Math.min(12, Math.max(7, statureIndex))

function updateAttributes(attributes: unknown, role: string, updates: ReadonlyMap<string, number>): void {
  if (!isObject(attributes)) return
  const outfield = role !== 'goalkeeper'
  for (const [category, group] of Object.entries(attributes)) {
    if (category === 'goalkeeping' && outfield) continue
    if (isObject(group)) {
      for (const attr of Object.keys(group)) {
        if (outfield && GOALKEEPING_ATTRS.has(attr)) continue
        const index = updates.get(attr)
        if (index !== undefined) group[attr] = MIDPOINTS[index]
      }
    } else if (typeof group === 'number') {
      if (outfield && GOALKEEPING_ATTRS.has(category)) continue
      const index = updates.get(category)
      if (index !== undefined) attributes[category] = MIDPOINTS[index]
    }
  }
}

interface PlayerInfo {
  id: string
  player: Doc
  role: Role
  oldStature: number
  attrs: Map<string, number>
  meanAttr: number
  apps: number
}

interface AttrGroupEntry {
  info: PlayerInfo
  secondKey: number
  apps: number
}

export function respread(
  docs: ReadonlyMap<string, Doc>,
  target: SpreadTarget,
  champions?: ReadonlyMap<string, Champion>,
): Map<string, Doc>
export function respread(
  docs: readonly { id: string; doc: Doc }[],
  target: SpreadTarget,
  champions?: ReadonlyMap<string, Champion>,
): { id: string; doc: Doc }[]
export function respread(
  docs: ReadonlyMap<string, Doc> | readonly { id: string; doc: Doc }[],
  target: SpreadTarget,
  champions: ReadonlyMap<string, Champion> = new Map(),
): Map<string, Doc> | { id: string; doc: Doc }[] {
  const isMap = docs instanceof Map
  const entries: [string, Doc][] = isMap
    ? [...(docs as ReadonlyMap<string, Doc>).entries()]
    : (docs as readonly { id: string; doc: Doc }[]).map((entry) => [entry.id, entry.doc])
  const cloned = new Map<string, Doc>()
  for (const [id, doc] of entries) cloned.set(id, structuredClone(doc))

  const players: PlayerInfo[] = []
  for (const [id, doc] of cloned) {
    const player = doc?.player
    if (!isObject(player)) continue
    const role = player.role
    if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) continue
    const attrs = countedAttributeIndices(player.attributes, role)
    const oldStature = typeof player.stature === 'number' ? gridIndex(player.stature) : 0
    const values = [...attrs.values()]
    const meanAttr = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : oldStature
    players.push({
      id,
      player,
      role: role as Role,
      oldStature,
      attrs,
      meanAttr,
      apps: totalApps(player.career),
    })
  }

  // a. Overall stars by role, by rank.
  const movedStature = new Map<string, number>()
  for (const role of ROLES) {
    const group = players.filter((player) => player.role === role)
    if (group.length === 0) continue
    const reference = expandCounts(target.stature[role])
    group.sort(
      (a, b) =>
        a.oldStature - b.oldStature ||
        a.meanAttr - b.meanAttr ||
        a.apps - b.apps ||
        compareIds(a.id, b.id),
    )
    for (let n = 0; n < group.length; n++) {
      if (reference.length === 0) {
        movedStature.set(group[n].id, group[n].oldStature)
        continue
      }
      const index = Math.floor(((n + 0.5) / group.length) * reference.length)
      movedStature.set(group[n].id, reference[Math.min(reference.length - 1, index)])
    }
  }

  // d. Champion stature exceptions, decided before the attributes move.
  const finalStature = new Map<string, number>()
  const legendChampions = new Set<string>()
  for (const info of players) {
    let index = movedStature.get(info.id) ?? info.oldStature
    if (info.player.stature === MIDPOINTS[GRID_STEPS - 1]) index = Math.max(index, GRID_STEPS - 1)
    const champion = champions.get(info.id)
    if (champion && typeof champion.stature === 'number' && champion.stature >= 232) {
      index = Math.max(index, gridIndex(champion.stature))
      legendChampions.add(info.id)
    }
    finalStature.set(info.id, index)
  }

  // b. Attributes by (mainPosition, new level, role), by rank within each group and attribute.
  const groups = new Map<string, { mainPosition: string; level: number; role: Role; players: PlayerInfo[] }>()
  for (const info of players) {
    const mainPosition = typeof info.player.mainPosition === 'string' ? info.player.mainPosition : ''
    const level = levelOf(finalStature.get(info.id) ?? info.oldStature)
    const key = `${mainPosition}|${level}|${info.role}`
    let group = groups.get(key)
    if (!group) {
      group = { mainPosition, level, role: info.role, players: [] }
      groups.set(key, group)
    }
    group.players.push(info)
  }

  const newAttributeIndices = new Map<string, Map<string, number>>()
  for (const group of groups.values()) {
    const mainKey = `${group.mainPosition}|${group.level}`
    const roleKey = `${group.role}|${group.level}`
    const mainEntry = target.offsets[mainKey]
    const roleEntry = target.offsets[roleKey]
    const sourceKey = mainEntry && mainEntry.players >= 40 ? mainKey : roleKey
    const sourceEntry = target.offsets[sourceKey]

    const entries: AttrGroupEntry[] = group.players.map((info) => {
      const meanOffset = info.meanAttr - info.oldStature
      return { info, secondKey: info.oldStature + meanOffset, apps: info.apps }
    })
    const attrNames = new Set<string>()
    for (const entry of entries) for (const attr of entry.info.attrs.keys()) attrNames.add(attr)

    for (const attr of [...attrNames].sort()) {
      const refCounts = sourceEntry?.attributes?.[attr] ?? roleEntry?.attributes?.[attr]
      if (!refCounts) continue
      const refOffsets = expandOffsets(refCounts)
      if (refOffsets.length === 0) continue
      const ordered = [...entries].sort((a, b) => {
        const aAttr = a.info.attrs.get(attr) ?? a.info.oldStature
        const bAttr = b.info.attrs.get(attr) ?? b.info.oldStature
        return (
          aAttr - bAttr ||
          a.secondKey - b.secondKey ||
          a.apps - b.apps ||
          compareIds(a.info.id, b.info.id)
        )
      })
      for (let n = 0; n < ordered.length; n++) {
        const entry = ordered[n]
        const index = Math.floor(((n + 0.5) / ordered.length) * refOffsets.length)
        const offset = refOffsets[Math.min(refOffsets.length - 1, index)]
        const stature = finalStature.get(entry.info.id) ?? entry.info.oldStature
        const newIndex = Math.max(0, Math.min(GRID_STEPS - 1, stature + offset))
        let updates = newAttributeIndices.get(entry.info.id)
        if (!updates) {
          updates = new Map()
          newAttributeIndices.set(entry.info.id, updates)
        }
        updates.set(attr, newIndex)
      }
    }
  }

  // c. Coaches together, by rank on coachStature.
  const coaches: { id: string; coach: Doc; oldStature: number; seasons: number }[] = []
  for (const [id, doc] of cloned) {
    const coach = doc?.coach
    if (!isObject(coach) || typeof coach.stature !== 'number') continue
    coaches.push({
      id,
      coach,
      oldStature: gridIndex(coach.stature),
      seasons: coachSeasons(coach.spells),
    })
  }
  coaches.sort(
    (a, b) => a.oldStature - b.oldStature || a.seasons - b.seasons || compareIds(a.id, b.id),
  )
  const coachReference = expandCounts(target.coachStature)
  if (coachReference.length > 0) {
    for (let n = 0; n < coaches.length; n++) {
      const index = Math.floor(((n + 0.5) / coaches.length) * coachReference.length)
      const newIndex = coachReference[Math.min(coachReference.length - 1, index)]
      coaches[n].coach.stature = MIDPOINTS[newIndex]
    }
  }

  // Apply the player stature, the champion attributes and the other attributes to the cloned documents.
  for (const info of players) {
    const statureIndex = finalStature.get(info.id) ?? info.oldStature
    info.player.stature = MIDPOINTS[statureIndex]
    const champion = legendChampions.has(info.id) ? champions.get(info.id) : undefined
    if (champion) {
      info.player.attributes = structuredClone(champion.attributes)
    } else {
      updateAttributes(info.player.attributes, info.role, newAttributeIndices.get(info.id) ?? new Map())
    }
  }

  if (isMap) {
    const out = new Map<string, Doc>()
    for (const id of [...cloned.keys()].sort(compareIds)) out.set(id, cloned.get(id)!)
    return out
  }
  const input = docs as readonly { id: string; doc: Doc }[]
  const ordered = [...input].sort((a, b) => compareIds(a.id, b.id))
  return ordered.map((entry) => ({ ...entry, id: entry.id, doc: cloned.get(entry.id)! }))
}
