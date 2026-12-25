// Club conformance checks: the id follows the name and founding year, and the club is Italian with an area.
// Each check is pure and takes one club document (or its id and document) so unit tests can feed it bad fixtures.
import { deepStrictEqual } from 'node:assert'
import { slug, type Doc } from '../../scripts/lib/almanac.ts'

const AREAS = new Set(['north', 'centre', 'south-islands'])
const MANIFEST_AREAS = [
  { id: 'north', name: 'Northern League' },
  { id: 'centre', name: 'Central League' },
  { id: 'south-islands', name: 'Southern and Island League' },
]

/** CLB-001: an id is the slug of the name, then the founding year when known, then an optional -2 clash suffix. */
export function checkClubId(id: string, club: Doc): string[] {
  if (!club || typeof club !== 'object' || Array.isArray(club)) return ['club is not an object']
  if (typeof club.name !== 'string' || !club.name.trim()) return ['club has no name']
  let year: string | null = null
  if (club.founded !== undefined) {
    const match = /^([0-9]{4})/.exec(String(club.founded))
    if (!match) return [`founded ${JSON.stringify(club.founded)} has no founding year`]
    year = match[1]
  }
  const base = year ? `${slug(club.name)}-${year}` : slug(club.name)
  if (id === base || id === `${base}-2`) return []
  return [`id ${JSON.stringify(id)} is not ${JSON.stringify(base)} or ${JSON.stringify(`${base}-2`)}`]
}

/** CLB-002: every club is Italian and names one of the three areas. */
export function checkClubCountryArea(club: Doc): string[] {
  if (!club || typeof club !== 'object' || Array.isArray(club)) return ['club is not an object']
  const problems: string[] = []
  if (club.country !== 'ITA') problems.push(`country is ${JSON.stringify(club.country)}, not "ITA"`)
  const area = club.area
  if (!AREAS.has(area)) problems.push(`area is ${JSON.stringify(area)}, not north, centre or south-islands`)
  return problems
}

/** GAM-001: every person's player.mainClub is a club file that names one of the three areas. */
export function checkMainClubAreas(people: ReadonlyMap<string, Doc>, clubs: ReadonlyMap<string, Doc>): string[] {
  const sorted = [...people].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const problems: string[] = []
  for (const [id, person] of sorted) {
    const player = person?.player && typeof person.player === 'object' && !Array.isArray(person.player) ? person.player : null
    const mainClub = player?.mainClub
    if (typeof mainClub !== 'string') {
      const problem = mainClub === undefined ? 'has no player.mainClub' : `player.mainClub ${JSON.stringify(mainClub)} is not a string`
      problems.push(`people/${id}.json: ${problem}`)
      continue
    }
    const club = clubs.get(mainClub)
    if (!club || typeof club !== 'object' || Array.isArray(club)) {
      problems.push(`people/${id}.json: mainClub ${JSON.stringify(mainClub)} is not a club file`)
      continue
    }
    const area = club.area
    if (!AREAS.has(area)) {
      problems.push(
        `people/${id}.json: mainClub ${JSON.stringify(mainClub)} has area ${JSON.stringify(area)}, not north, centre or south-islands`,
      )
    }
  }
  return problems
}

/** MAN-001: the manifest is format 1.2 and lists the almanac's three areas with their league names. */
export function checkManifestAreas(manifest: Doc): string[] {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return ['manifest is not an object']
  const problems: string[] = []
  if (manifest.formatVersion !== '1.2') problems.push(`formatVersion is ${JSON.stringify(manifest.formatVersion)}, not "1.2"`)
  try {
    deepStrictEqual(manifest.areas, MANIFEST_AREAS)
  } catch {
    problems.push(
      `areas is ${JSON.stringify(manifest.areas)}, not north, centre and south-islands with the league names Northern League, Central League and Southern and Island League`,
    )
  }
  return problems
}
