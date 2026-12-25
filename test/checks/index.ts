// Registry of the spec checks: each stable spec id maps to one runner over the almanac on disk.
// The conformance adapter uses it to execute rows, and the security test runs SEC-001 through it.
import type { Doc } from '../../scripts/lib/almanac.ts'
import { checkClubId, checkClubCountryArea, checkMainClubAreas, checkManifestAreas } from './clubs.ts'
import {
  checkCareerFigures,
  checkMainClubInRange,
  checkPerson,
  checkRatings,
  checkStatureCounts,
} from './players.ts'
import { checkSourceEntry } from './sources.ts'

export interface AlmanacData {
  manifest: Doc
  people: Map<string, Doc>
  clubs: Map<string, Doc>
  researchPeople?: Doc[]
  researchPilotRatings?: Doc
}

export type CheckRunner = (almanac: AlmanacData) => string[]

const sorted = (docs: Map<string, Doc>) => [...docs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

export const CHECKS: Record<string, CheckRunner> = {
  'CLB-001': (almanac) =>
    sorted(almanac.clubs).flatMap(([id, club]) => checkClubId(id, club).map((problem) => `clubs/${id}.json: ${problem}`)),
  'CLB-002': (almanac) =>
    sorted(almanac.clubs).flatMap(([id, club]) =>
      checkClubCountryArea(club).map((problem) => `clubs/${id}.json: ${problem}`),
    ),
  'GAM-001': (almanac) => checkMainClubAreas(almanac.people, almanac.clubs),
  'MAN-001': (almanac) => checkManifestAreas(almanac.manifest),
  'PLY-001': (almanac) => {
    const clubIds = new Set(almanac.clubs.keys())
    const peopleFailures = sorted(almanac.people).flatMap(([id, doc]) =>
      checkPerson(doc, clubIds).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkPerson(doc, clubIds).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-001': (almanac) => {
    const peopleFailures = sorted(almanac.people).flatMap(([id, doc]) =>
      checkCareerFigures(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkCareerFigures(doc).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
  'CAR-002': (almanac) => {
    const peopleFailures = sorted(almanac.people).flatMap(([id, doc]) =>
      checkMainClubInRange(doc).map((problem) => `people/${id}.json: ${problem}`),
    )
    const researchFailures = (almanac.researchPeople ?? []).flatMap((doc, index) => {
      const label = typeof doc?.id === 'string' ? `research/persons.json ${doc.id}` : `research/persons.json[${index}]`
      return checkMainClubInRange(doc).map((problem) => `${label}: ${problem}`)
    })
    return [...peopleFailures, ...researchFailures]
  },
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
