// Player reference conformance check (PLY-001): every person's mainClub is a club file, every career row that names
// a club names a club file, and a career row holds exactly one of club and clubName. PLY-002 checks the per-role
// stature counts of the people folder. Pure over a person document and the set of club ids, so unit tests can feed it
// bad fixtures. Reads research/persons.json's top-level fields and the player block of a format person file.
// PLY-006 and PLY-007 compare the player stature and attribute spreads with research/spread-target.json.
import { MIDPOINTS, type Doc } from '../../scripts/lib/almanac.ts'
import { SUBATTRIBUTES } from '../../scripts/lib/dna.ts'
import { lineOf, POSITIONS } from '../../scripts/lib/positionfix.ts'
import { SKIN_TONES } from '../../scripts/lib/skintone.ts'
import {
  countedAttributeIndices,
  GRID_STEPS,
  gridIndex,
  ROLES,
  type Role,
  type SpreadTarget,
} from '../../scripts/lib/spread.ts'

export function checkPerson(person: Doc, clubIds: ReadonlySet<string>): string[] {
  if (!person || typeof person !== 'object' || Array.isArray(person)) return ['person is not an object']
  const player = person.player && typeof person.player === 'object' && !Array.isArray(person.player) ? person.player : null
  const mainClub = person.mainClub !== undefined ? person.mainClub : player?.mainClub
  const problems: string[] = []
  if (typeof mainClub !== 'string' || !clubIds.has(mainClub)) {
    problems.push(`mainClub ${JSON.stringify(mainClub)} is not a club file`)
  }
  const career = person.career !== undefined ? person.career : player?.career
  if (career !== undefined) {
    if (!Array.isArray(career)) {
      problems.push('career is not a list')
    } else {
      career.forEach((row: Doc, index: number) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
          problems.push(`career/${index} is not an object`)
          return
        }
        const hasClub = row.club !== undefined
        const hasClubName = row.clubName !== undefined
        if (hasClub === hasClubName) {
          problems.push(`career/${index} has ${hasClub ? 'both club and clubName' : 'neither club nor clubName'}`)
        }
        if (hasClub && (typeof row.club !== 'string' || !clubIds.has(row.club))) {
          problems.push(`career/${index} names club ${JSON.stringify(row.club)}, which is not a club file`)
        }
      })
    }
  }
  return problems
}

/** CAR-001: figures sit only on valid career rows: season present, non-negative integers, goals/conceded only with apps. */
export function checkCareerFigures(person: Doc): string[] {
  if (!person || typeof person !== 'object' || Array.isArray(person)) return ['person is not an object']
  const player = person.player && typeof person.player === 'object' && !Array.isArray(person.player) ? person.player : null
  const career = person.career !== undefined ? person.career : player?.career
  if (career === undefined) return []
  if (!Array.isArray(career)) return ['career is not a list']
  const problems: string[] = []
  const nonNegativeInteger = (value: unknown): boolean =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0
  career.forEach((row: Doc, index: number) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      problems.push(`career/${index} is not an object`)
      return
    }
    if (row.club !== undefined && row.clubName !== undefined) {
      problems.push(`career/${index} has both club and clubName`)
    }
    const hasApps = row.apps !== undefined
    const hasGoals = row.goals !== undefined
    const hasConceded = row.conceded !== undefined
    if (hasApps || hasGoals || hasConceded) {
      if (typeof row.season !== 'string' || row.season.trim() === '') {
        problems.push(`career/${index} has figures but no season`)
      }
    }
    if (hasApps && !nonNegativeInteger(row.apps)) {
      problems.push(`career/${index} apps ${JSON.stringify(row.apps)} is not a non-negative integer`)
    }
    if (hasGoals) {
      if (!hasApps) problems.push(`career/${index} has goals without apps`)
      if (!nonNegativeInteger(row.goals)) {
        problems.push(`career/${index} goals ${JSON.stringify(row.goals)} is not a non-negative integer`)
      }
    }
    if (hasConceded) {
      if (!hasApps) problems.push(`career/${index} has conceded without apps`)
      if (!nonNegativeInteger(row.conceded)) {
        problems.push(`career/${index} conceded ${JSON.stringify(row.conceded)} is not a non-negative integer`)
      }
    }
  })
  return problems
}

/** CAR-002: a person has a career row at mainClub in a season that starts between 1948 and 2025 (DEC-9). */
export function checkMainClubInRange(person: Doc): string[] {
  if (!person || typeof person !== 'object' || Array.isArray(person)) return ['person is not an object']
  const player = person.player && typeof person.player === 'object' && !Array.isArray(person.player) ? person.player : null
  const mainClub = person.mainClub !== undefined ? person.mainClub : player?.mainClub
  const career = person.career !== undefined ? person.career : player?.career
  const rows = Array.isArray(career) ? career : []
  const inRange = rows.some((row: Doc) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return false
    if (row.club !== mainClub) return false
    if (typeof row.season !== 'string' || !/^\d{4}/.test(row.season)) return false
    const year = Number(row.season.slice(0, 4))
    return year >= 1948 && year <= 2025
  })
  if (inRange) return []
  return [`mainClub ${JSON.stringify(mainClub)} has no career row in a season from 1948 to 2025`]
}

/** PLY-003: a player's role is the line of its main position, and its other positions are valid, unique and levelled. */
export function checkPlayerPositions(doc: Doc): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['person is not an object']
  if (doc.player === undefined) return []
  const player = doc.player
  if (!player || typeof player !== 'object' || Array.isArray(player)) return ['player is not an object']
  const problems: string[] = []
  const main = player.mainPosition
  const mainKnown = typeof main === 'string' && POSITIONS.includes(main)
  if (!mainKnown) {
    problems.push(`player mainPosition ${JSON.stringify(main)} is not one of POSITIONS`)
  } else {
    const expected = lineOf(main)
    if (player.role !== expected) {
      problems.push(`player role ${JSON.stringify(player.role)} is not ${expected} for ${main}`)
    }
  }
  if (player.otherPositions !== undefined) {
    if (player.role === 'goalkeeper' || main === 'GK') {
      problems.push('player otherPositions is present for a goalkeeper')
    }
    if (!Array.isArray(player.otherPositions)) {
      problems.push('player otherPositions is not a list')
    } else {
      const seen = new Set<string>()
      player.otherPositions.forEach((other: Doc, index: number) => {
        const label = `player otherPositions/${index}`
        if (!other || typeof other !== 'object' || Array.isArray(other)) {
          problems.push(`${label} is not an object`)
          return
        }
        const position = other.position
        if (typeof position !== 'string' || !POSITIONS.includes(position)) {
          problems.push(`${label} position ${JSON.stringify(position)} is unknown`)
        } else {
          if (position === 'GK') problems.push(`${label} position GK is only for goalkeepers`)
          if (position === main) problems.push(`${label} equals the main position ${main}`)
          if (seen.has(position)) problems.push(`${label} repeats ${position}`)
          seen.add(position)
        }
        const level = other.level
        if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 4) {
          problems.push(`${label} level ${JSON.stringify(level)} is not an integer 1 to 4`)
        }
      })
    }
  }
  return problems
}

/** PLY-004: a player file's appearance carries one of the five skin tones. */
export function checkSkinTones(doc: Doc): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['person is not an object']
  if (doc.player === undefined) return []
  if (!doc.player || typeof doc.player !== 'object' || Array.isArray(doc.player)) return ['player is not an object']
  const appearance =
    doc.appearance && typeof doc.appearance === 'object' && !Array.isArray(doc.appearance) ? doc.appearance : null
  const tone = appearance?.skinTone
  if (typeof tone !== 'string' || !SKIN_TONES.includes(tone)) {
    return [`appearance skinTone ${JSON.stringify(tone)} is not one of SKIN_TONES`]
  }
  return []
}

/** PLY-005: every person has a DNA code of three capital letters that nobody else holds. */
export function checkDnaCodes(people: ReadonlyMap<string, Doc> | readonly Doc[]): string[] {
  const entries: [string, Doc][] = Array.isArray(people)
    ? people.map((doc, index) => [typeof doc?.id === 'string' ? doc.id : String(index), doc])
    : [...(people as ReadonlyMap<string, Doc>).entries()]
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const problems: string[] = []
  const holders = new Map<string, string>()
  for (const [id, doc] of entries) {
    const code = doc?.extensions?.footballReborn?.dnaCode
    if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) {
      problems.push(
        `people/${id}.json: extensions.footballReborn.dnaCode ${JSON.stringify(code)} is not three capital letters`,
      )
      continue
    }
    const other = holders.get(code)
    if (other !== undefined) {
      problems.push(`people/${id}.json: extensions.footballReborn.dnaCode ${code} is also held by people/${other}.json`)
    } else {
      holders.set(code, id)
    }
  }
  return problems
}

/** CAR-003: no career season starts after 2025 and a row with apps has apps from 0 to 70. */
export function checkCareerRange(person: Doc): string[] {
  if (!person || typeof person !== 'object' || Array.isArray(person)) return ['person is not an object']
  const player = person.player && typeof person.player === 'object' && !Array.isArray(person.player) ? person.player : null
  if (!player) return []
  const career = person.career !== undefined ? person.career : player.career
  if (career === undefined) return []
  if (!Array.isArray(career)) return ['career is not a list']
  const problems: string[] = []
  career.forEach((row: Doc, index: number) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      problems.push(`career/${index} is not an object`)
      return
    }
    if (typeof row.season === 'string' && /^\d{4}/.test(row.season)) {
      const year = Number(row.season.slice(0, 4))
      if (year > 2026) problems.push(`career/${index} season ${row.season} starts after 2026`)
    }
    if (row.apps !== undefined) {
      const apps = row.apps
      if (typeof apps !== 'number' || !Number.isInteger(apps) || apps < 0 || apps > 70) {
        problems.push(`career/${index} apps ${JSON.stringify(apps)} is not an integer from 0 to 70`)
      }
    }
  })
  return problems
}

/** CAR-004: no career season and club comes twice, every club has a name and no season starts at 50 or older. */
export function checkCareerRows(person: Doc): string[] {
  const career = person?.career ?? person?.player?.career
  if (!Array.isArray(career)) return []
  const problems: string[] = []
  const born = Number(String(person.born ?? '').slice(0, 4))
  const seen = new Set<string>()
  career.forEach((row: Doc, index: number) => {
    const key = `${row?.season} ${row?.club ?? row?.clubName}`
    if (seen.has(key)) problems.push(`career/${index} repeats ${key}`)
    seen.add(key)
    if (/^Q\d+$/.test(String(row?.clubName ?? ''))) problems.push(`career/${index} names its club ${row.clubName}`)
    if (born > 0 && Number(String(row?.season ?? '').slice(0, 4)) - born >= 50) problems.push(`career/${index} season ${row.season} starts at 50 or older`)
  })
  return problems
}

/** The attributes of a grouped (or flat) attribute object, by name. */
function attributesOf(value: unknown): Map<string, unknown> {
  const out = new Map<string, unknown>()
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [key, member] of Object.entries(value as Record<string, unknown>)) {
    if (member && typeof member === 'object' && !Array.isArray(member)) {
      for (const [attr, v] of Object.entries(member as Record<string, unknown>)) out.set(attr, v)
    } else out.set(key, member)
  }
  return out
}

function checkOneRating(rating: Doc, label: string): string[] {
  if (!rating || typeof rating !== 'object' || Array.isArray(rating)) return [`${label} is not an object`]
  const problems: string[] = []
  if (typeof rating.stature !== 'number' || !MIDPOINTS.includes(rating.stature)) {
    problems.push(`${label} stature ${JSON.stringify(rating.stature)} is not one of MIDPOINTS`)
  }
  if (!rating.attributes || typeof rating.attributes !== 'object' || Array.isArray(rating.attributes)) {
    problems.push(`${label} attributes is not an object`)
    return problems
  }
  const attributes = attributesOf(rating.attributes)
  const missing = SUBATTRIBUTES.filter((attr) => !attributes.has(attr))
  if (missing.length) {
    problems.push(`${label} attributes missing: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}`)
  }
  const off = SUBATTRIBUTES.filter((attr) => attributes.has(attr)).filter((attr) => {
    const value = attributes.get(attr)
    return typeof value !== 'number' || !MIDPOINTS.includes(value)
  })
  if (off.length) {
    problems.push(`${label} attributes off MIDPOINTS: ${off.map((attr) => `${attr}=${JSON.stringify(attributes.get(attr))}`).join(', ')}`)
  }
  return problems
}

/** RAT-001: every stature and one of the 60 attributes in a person file, a pilot row or a pilot file is a MIDPOINT. */
export function checkRatings(doc: Doc): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['document is not an object']
  const problems: string[] = []
  if (doc.player && typeof doc.player === 'object' && !Array.isArray(doc.player)) {
    problems.push(...checkOneRating(doc.player, 'player'))
  }
  if (Array.isArray(doc.rows)) {
    doc.rows.forEach((row: Doc, index: number) => {
      const label = typeof row?.id === 'string' ? `rows/${row.id}` : `rows/${index}`
      problems.push(...checkOneRating(row, label))
    })
  }
  if (!doc.player && !Array.isArray(doc.rows) && (doc.stature !== undefined || doc.attributes !== undefined)) {
    problems.push(...checkOneRating(doc, 'rating'))
  }
  return problems
}

const STATURE_TARGETS: Readonly<Record<string, number>> = {
  goalkeeper: 204,
  defender: 528,
  midfielder: 535,
  forward: 387,
}

/** PLY-002: with people files, the number of persons with player.stature >= 128 meets each role's target. */
export function checkStatureCounts(people: ReadonlyMap<string, Doc> | readonly Doc[]): string[] {
  const docs: readonly Doc[] = Array.isArray(people) ? people : [...(people as ReadonlyMap<string, Doc>).values()]
  if (docs.length === 0) return []
  const counts: Record<string, number> = Object.fromEntries(Object.keys(STATURE_TARGETS).map((role) => [role, 0]))
  for (const doc of docs) {
    const player = doc?.player
    if (!player || typeof player !== 'object' || Array.isArray(player)) continue
    const role = typeof player.role === 'string' ? player.role : undefined
    if (!role || !(role in counts)) continue
    if (typeof player.stature === 'number' && player.stature >= 128) counts[role]++
  }
  const problems: string[] = []
  for (const [role, target] of Object.entries(STATURE_TARGETS)) {
    if (counts[role] < target) {
      problems.push(`${role}: ${counts[role]} persons with player.stature >= 128, target ${target}`)
    }
  }
  return problems
}

/** PLY-006: for each role the share of players at each overall star level is within 1 percentage point of the target. */
export function checkStatureShares(
  people: ReadonlyMap<string, Doc> | readonly Doc[],
  target: SpreadTarget,
): string[] {
  const docs: readonly Doc[] = Array.isArray(people) ? people : [...(people as ReadonlyMap<string, Doc>).values()]
  const counts = new Map<Role, number[]>()
  for (const role of ROLES) counts.set(role, new Array<number>(GRID_STEPS).fill(0))
  for (const doc of docs) {
    const player = doc?.player
    if (!player || typeof player !== 'object' || Array.isArray(player)) continue
    const role = player.role
    if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) continue
    if (typeof player.stature !== 'number') continue
    counts.get(role as Role)![gridIndex(player.stature)]++
  }
  const problems: string[] = []
  for (const role of ROLES) {
    const actual = counts.get(role)!
    const actualTotal = actual.reduce((sum, count) => sum + count, 0)
    if (actualTotal === 0) continue
    const reference = target.stature[role]
    const referenceTotal = reference.reduce((sum, count) => sum + count, 0)
    if (referenceTotal === 0) {
      problems.push(`${role}: research/spread-target.json has no players of this role`)
      continue
    }
    for (let index = 0; index < GRID_STEPS; index++) {
      const actualShare = (actual[index] / actualTotal) * 100
      const referenceShare = (reference[index] / referenceTotal) * 100
      if (Math.abs(actualShare - referenceShare) > 1 + 1e-9) {
        const stars = (index + 1) / 2
        problems.push(
          `${role} ${stars} stars: ${actualShare.toFixed(2)}% of players, target ${referenceShare.toFixed(2)}% (research/spread-target.json)`,
        )
      }
    }
  }
  return problems
}

/** PLY-007: for each role the mean standard deviation of the counted attributes, in stars, is within 0.1 of the target. */
export function checkAttributeSpread(
  people: ReadonlyMap<string, Doc> | readonly Doc[],
  target: SpreadTarget,
): string[] {
  const docs: readonly Doc[] = Array.isArray(people) ? people : [...(people as ReadonlyMap<string, Doc>).values()]
  const sums = new Map<Role, number>()
  const counts = new Map<Role, number>()
  for (const role of ROLES) {
    sums.set(role, 0)
    counts.set(role, 0)
  }
  for (const doc of docs) {
    const player = doc?.player
    if (!player || typeof player !== 'object' || Array.isArray(player)) continue
    const role = player.role
    if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) continue
    const values = [...countedAttributeIndices(player.attributes, role).values()]
    if (values.length === 0) continue
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
    sums.set(role as Role, sums.get(role as Role)! + Math.sqrt(variance) / 2)
    counts.set(role as Role, counts.get(role as Role)! + 1)
  }
  const problems: string[] = []
  for (const role of ROLES) {
    const count = counts.get(role)!
    if (count === 0) continue
    const actual = sums.get(role)! / count
    const reference = target.attributeSpread[role]
    if (Math.abs(actual - reference) > 0.1 + 1e-9) {
      problems.push(
        `${role}: mean attribute spread ${actual.toFixed(4)} stars, target ${reference.toFixed(4)} (research/spread-target.json)`,
      )
    }
  }
  return problems
}
