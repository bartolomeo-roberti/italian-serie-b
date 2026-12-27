// Registry of the spec checks: each stable spec id maps to one runner over the almanac on disk.
// The conformance adapter uses it to execute rows, and the security test runs SEC-001 through it.
import type { Doc } from '../../scripts/lib/almanac.ts'
import type { SpreadTarget } from '../../scripts/lib/spread.ts'
import { checkClubId, checkClubCountryArea, checkMainClubAreas, checkManifestAreas } from './clubs.ts'
import {
  checkCoachCharacteristics,
  checkCoachProfile,
  checkCoachFiles,
  checkCoachFormations,
  checkCoachStatureShares,
} from './coaches.ts'
import {
  checkAttributeSpread,
  checkCareerFigures,
  checkCareerRange,
  checkCareerRows,
  checkDnaCodes,
  checkMainClubInRange,
  checkPerson,
  checkPlayerPositions,
  checkRatings,
  checkSkinTones,
  checkStatureCounts,
  checkStatureShares,
} from './players.ts'
import { checkSourceEntry } from './sources.ts'

export interface AlmanacData {
  manifest: Doc
  people: Map<string, Doc>
  clubs: Map<string, Doc>
  researchPeople?: Doc[]
  researchPilotRatings?: Doc
  researchCoaches?: Doc[]
  researchSpreadTarget?: SpreadTarget
}

export type CheckRunner = (almanac: AlmanacData) => string[]

const sorted = (docs: Map<string, Doc>) => [...docs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

/** The people files that hold a player profile: a coach who never played has none, and the player rules do not apply to him. */
const players = (people: Map<string, Doc>): Map<string, Doc> =>
  new Map([...people].filter(([, doc]) => doc?.player && typeof doc.player === 'object' && !Array.isArray(doc.player)))

export const CHECKS: Record<string, CheckRunner> = {
  'CLB-001': (almanac) =>
    sorted(almanac.clubs).flatMap(([id, club]) => checkClubId(id, club).map((problem) => `clubs/${id}.json: ${problem}`)),
  'CLB-002': (almanac) =>
    sorted(almanac.clubs).flatMap(([id, club]) =>
      checkClubCountryArea(club).map((problem) => `clubs/${id}.json: ${problem}`),
    ),
  'GAM-001': (almanac) => checkMainClubAreas(players(almanac.people), almanac.clubs),
  'MAN-001': (almanac) => checkManifestAreas(almanac.manifest),
  'PLY-001': (almanac) => {
    const clubIds = new Set(almanac.clubs.keys())
    const peopleFailures = sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkPerson(doc, clubIds).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkPerson(doc, clubIds).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-001': (almanac) => {
    const peopleFailures = sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkCareerFigures(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkCareerFigures(doc).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-002': (almanac) => {
    const peopleFailures = sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkMainClubInRange(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkMainClubInRange(doc).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-004': (almanac) => {
    const peopleFailures = sorted(almanac.people).flatMap(([id, doc]) =>
      checkCareerRows(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkCareerRows(doc).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-003': (almanac) =>
    sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkCareerRange(doc).map((problem) => `people/${id}.json: ${problem}`),
    ),
  'RAT-001': (almanac) => {
    const peopleFailures = sorted(almanac.people).flatMap(([id, doc]) =>
      checkRatings(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const pilotFailures = almanac.researchPilotRatings
      ? checkRatings(almanac.researchPilotRatings).map((problem) => `research/pilot-ratings.json: ${problem}`)
      : []
    return [...peopleFailures, ...pilotFailures]
  },
  'PLY-002': (almanac) => checkStatureCounts(almanac.people),
  'PLY-003': (almanac) =>
    sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkPlayerPositions(doc).map((problem) => `people/${id}.json: ${problem}`),
    ),
  'PLY-004': (almanac) =>
    sorted(players(almanac.people)).flatMap(([id, doc]) =>
      checkSkinTones(doc).map((problem) => `people/${id}.json: ${problem}`),
    ),
  'PLY-005': (almanac) => checkDnaCodes(almanac.people),
  'PLY-006': (almanac) =>
    almanac.researchSpreadTarget ? checkStatureShares(almanac.people, almanac.researchSpreadTarget) : [],
  'PLY-007': (almanac) =>
    almanac.researchSpreadTarget ? checkAttributeSpread(almanac.people, almanac.researchSpreadTarget) : [],
  'COA-001': (almanac) => {
    const clubIds = new Set(almanac.clubs.keys())
    return sorted(almanac.people).flatMap(([id, doc]) =>
      checkCoachProfile(doc, clubIds).map((problem) => `people/${id}.json: ${problem}`),
    )
  },
  'COA-002': (almanac) => checkCoachFiles(almanac.researchCoaches ?? [], almanac.people),
  'COA-003': (almanac) =>
    sorted(almanac.people).flatMap(([id, doc]) =>
      checkCoachFormations(doc).map((problem) => `people/${id}.json: ${problem}`),
    ),
  'COA-004': (almanac) =>
    almanac.researchSpreadTarget ? checkCoachStatureShares(almanac.people, almanac.researchSpreadTarget) : [],
  'COA-005': (almanac) =>
    sorted(almanac.people).flatMap(([id, doc]) =>
      checkCoachCharacteristics(doc).map((problem) => `people/${id}.json: ${problem}`),
    ),
  'SEC-001': (almanac) =>
    [
      ...sorted(almanac.clubs).map(([id, doc]) => ['clubs', id, doc] as const),
      ...sorted(almanac.people).map(([id, doc]) => ['people', id, doc] as const),
    ].flatMap(([folder, id, doc]) => {
      const sources = Array.isArray(doc.sources) ? doc.sources : []
      return sources.flatMap((entry: Doc, index: number) =>
        checkSourceEntry(entry).map((problem) => `${folder}/${id}.json sources/${index}: ${problem}`),
      )
    }),
}
