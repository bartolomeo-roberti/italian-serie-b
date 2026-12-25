// Coach profile conformance checks (COA-001, COA-002): every coach profile on a person file has a stature on the
// rating grid and at least one valid spell, and every coach of research/coaches.json has a file with a coach profile.
import { MIDPOINTS, type Doc } from '../../scripts/lib/almanac.ts'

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
