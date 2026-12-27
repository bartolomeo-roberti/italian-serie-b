// Coach profile conformance checks (COA-001, COA-002, COA-003, COA-005): every coach profile on a person file has a
// stature on the rating grid and at least one valid spell, every coach of research/coaches.json has a file with a coach
// profile, a coach profile's formations are format formations without repeats, and its characteristics are all ten in
// range. COA-004 compares the coach stature shares with research/spread-target.json.
import { MIDPOINTS, type Doc } from '../../scripts/lib/almanac.ts'
import { isFormation } from '../../scripts/lib/coachforms.ts'
import { CHARACTERISTICS, SLIDERS, isCharacteristic } from '../../scripts/lib/coachstyles.ts'
import { GRID_STEPS, gridIndex, type SpreadTarget } from '../../scripts/lib/spread.ts'

/** COA-001: a person file with a coach profile has a grid stature and valid spells; one without a coach profile passes. */
export function checkCoachProfile(doc: Doc, clubIds: ReadonlySet<string>): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['person is not an object']
  if (doc.coach === undefined) return []
  const coach = doc.coach
  if (!coach || typeof coach !== 'object' || Array.isArray(coach)) return ['coach is not an object']
  const problems: string[] = []
  if (typeof coach.stature !== 'number' || !MIDPOINTS.includes(coach.stature)) {
    problems.push(`coach stature ${JSON.stringify(coach.stature)} is not one of MIDPOINTS`)
  }
  const spells = Array.isArray(coach.spells) ? coach.spells : []
  if (spells.length === 0) {
    problems.push('coach has no spells')
    return problems
  }
  spells.forEach((spell: Doc, index: number) => {
    if (!spell || typeof spell !== 'object' || Array.isArray(spell)) {
      problems.push(`coach spells/${index} is not an object`)
      return
    }
    if (typeof spell.team !== 'string' || !clubIds.has(spell.team)) {
      problems.push(`coach spells/${index} names team ${JSON.stringify(spell.team)}, which is not a club file`)
    }
    if (Number.isInteger(spell.from) && Number.isInteger(spell.to) && spell.from > spell.to) {
      problems.push(`coach spells/${index} ends in ${spell.to}, before it starts in ${spell.from}`)
    }
    for (const key of ['from', 'to'] as const) {
      const year = spell[key]
      if (typeof year === 'number' && (year < 1948 || year > 2026)) {
        problems.push(`coach spells/${index} ${key} ${year} is outside 1948 to 2026`)
      }
    }
    if ('caretaker' in spell) problems.push(`coach spells/${index} has caretaker`)
  })
  return problems
}

/** COA-003: a person file with a coach profile has valid, unique formations; no profile passes. */
export function checkCoachFormations(doc: Doc): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['person is not an object']
  if (doc.coach === undefined) return []
  const coach = doc.coach
  if (!coach || typeof coach !== 'object' || Array.isArray(coach)) return ['coach is not an object']
  const problems: string[] = []
  const hasFormation = coach.formation !== undefined
  const hasOthers = coach.otherFormations !== undefined
  if (!hasFormation && hasOthers) problems.push('coach has otherFormations without a formation')
  const seen = new Set<string>()
  const checkFormation = (value: unknown, label: string): void => {
    if (!isFormation(value)) {
      problems.push(`${label} ${JSON.stringify(value)} is not a formation of the format`)
      return
    }
    if (seen.has(value)) {
      problems.push(`${label} repeats ${value}`)
      return
    }
    seen.add(value)
  }
  if (hasFormation) checkFormation(coach.formation, 'coach formation')
  if (hasOthers) {
    if (!Array.isArray(coach.otherFormations)) {
      problems.push('coach otherFormations is not a list')
    } else {
      coach.otherFormations.forEach((value: unknown, index: number) =>
        checkFormation(value, `coach otherFormations/${index}`),
      )
    }
  }
  return problems
}

/** COA-005: a person file with a coach profile holds all ten characteristics in range; no profile passes. */
export function checkCoachCharacteristics(doc: Doc): string[] {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['person is not an object']
  if (doc.coach === undefined) return []
  const coach = doc.coach
  if (!coach || typeof coach !== 'object' || Array.isArray(coach)) return ['coach is not an object']
  const problems: string[] = []
  const characteristics = coach.characteristics
  if (characteristics === undefined) {
    problems.push('coach has no characteristics')
    return problems
  }
  if (!characteristics || typeof characteristics !== 'object' || Array.isArray(characteristics)) {
    problems.push('coach characteristics is not an object')
    return problems
  }
  for (const kind of CHARACTERISTICS) {
    if (!Object.hasOwn(characteristics, kind)) {
      problems.push(`coach characteristics.${kind} is missing`)
      continue
    }
    const value = characteristics[kind]
    if (!isCharacteristic(kind, value)) {
      const range = (SLIDERS as readonly string[]).includes(kind) ? '1 to 5' : '-2 to 2'
      problems.push(`coach characteristics.${kind} ${JSON.stringify(value)} is not an integer from ${range}`)
    }
  }
  return problems
}

/** COA-002: every record of research/coaches.json has a people file that holds a coach profile. */
export function checkCoachFiles(coaches: Doc[], people: Map<string, Doc>): string[] {
  const problems: string[] = []
  coaches.forEach((coach, index) => {
    const id = typeof coach?.id === 'string' ? coach.id : null
    if (!id) {
      problems.push(`research/coaches.json[${index}]: has no id`)
      return
    }
    const doc = people.get(id)
    if (!doc) problems.push(`people/${id}.json: missing for a coach of research/coaches.json`)
    else if (doc.coach === undefined) problems.push(`people/${id}.json: has no coach profile`)
  })
  return problems
}

/** COA-004: the share of coaches at each overall star level is within 1.5 percentage points of the target. */
export function checkCoachStatureShares(
  people: ReadonlyMap<string, Doc> | readonly Doc[],
  target: SpreadTarget,
): string[] {
  const docs: readonly Doc[] = Array.isArray(people) ? people : [...(people as ReadonlyMap<string, Doc>).values()]
  const actual = new Array<number>(GRID_STEPS).fill(0)
  for (const doc of docs) {
    const coach = doc?.coach
    if (!coach || typeof coach !== 'object' || Array.isArray(coach)) continue
    if (typeof coach.stature !== 'number') continue
    actual[gridIndex(coach.stature)]++
  }
  const actualTotal = actual.reduce((sum, count) => sum + count, 0)
  if (actualTotal === 0) return []
  const reference = target.coachStature
  const referenceTotal = reference.reduce((sum, count) => sum + count, 0)
  if (referenceTotal === 0) return ['research/spread-target.json: coachStature has no coaches']
  const problems: string[] = []
  for (let index = 0; index < GRID_STEPS; index++) {
    const actualShare = (actual[index] / actualTotal) * 100
    const referenceShare = (reference[index] / referenceTotal) * 100
    if (Math.abs(actualShare - referenceShare) > 1.5 + 1e-9) {
      const stars = (index + 1) / 2
      problems.push(
        `coaches ${stars} stars: ${actualShare.toFixed(2)}% of coaches, target ${referenceShare.toFixed(2)}% (research/spread-target.json)`,
      )
    }
  }
  return problems
}
