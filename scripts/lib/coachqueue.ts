// The queue lines of the coach formation passes: one line per coach's career, or one per club spell.
import { FORMATIONS } from './coachforms.ts'
import type { FormationFile } from './coachforms.ts'
import type { Doc } from './almanac.ts'

export interface QueueLine {
  key: string
  search: string
  judge: string
}

export type Stage = 'career' | 'lineups' | 'team'

export interface NamedSpell {
  club: string
  from: number
  to: number
}

type ClubName = (id: string) => string | { name: string } | undefined

const formationList = FORMATIONS.join(', ')

/** A season label such as 1952-53 from its first year. */
function seasonLabel(year: number): string {
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`
}

/** The seasons from `from` to `to` (exclusive), e.g. 1952-53 or 1952-53 to 1954-55. */
export function seasonsText(from: number, to: number): string {
  const first = seasonLabel(from)
  if (to - from <= 1) return first
  return `${first} to ${seasonLabel(to - 1)}`
}

const nameOf = (coach: Doc): string => coach.name?.known ?? coach.id

/** The career line of a coach: one search over every spell, then one judge. */
export function careerLine(coach: Doc, spells: readonly NamedSpell[]): QueueLine {
  const name = nameOf(coach)
  const spellList = spells.map((spell) => `${spell.club} (${seasonsText(spell.from, spell.to)})`).join('; ')
  const search = `Every tactical formation used by the football coach ${name} (born ${coach.born}, nationality code ${coach.nationality}) as head coach over his career, among the clubs ${spellList}: which formations his teams lined up in, regularly or in important periods, with teams and years. Cite sources.`
  const judge = `From the evidence, list the formations used by the football coach ${name} (born ${coach.born}) as head coach, most used first. Only formations the evidence says his teams played; never guess. Use only these exact names: ${formationList}. Reply only JSON: {"formations":["4-4-2", ...]} with an empty list if the evidence gives none.`
  return { key: `career:${coach.id}`, search, judge }
}

/** One spell's line: the club's line-ups or system of play in those seasons, then one judge. */
export function spellLine(
  stage: Stage,
  coach: Doc,
  index: number,
  club: string,
  from: number,
  to: number,
): QueueLine {
  const name = nameOf(coach)
  const seasons = seasonsText(from, to)
  if (stage === 'lineups') {
    const search = `Tactical formations of the Italian football club ${club} in the seasons ${seasons}, under its coach ${name}: take its significant matches in those seasons (league games, cup ties, derbies) and the line-ups reported in match reports, season pages and club histories: which formations did the team line up in, most used first? Cite sources.`
    const judge = `From the evidence, list the formations in which the football club ${club} lined up in the seasons ${seasons} (coach ${name}), most used first. Only formations that the evidence gives for the team's matches or season in those years; never guess. Use only these exact names: ${formationList}. Reply only JSON: {"formations":["4-4-2", ...]} with an empty list if the evidence gives none.`
    return { key: `lineups:${coach.id}:${index}`, search, judge }
  }
  if (stage === 'team') {
    const search = `How did the Italian football club ${club} play in the seasons ${seasons}: its system of play and the formation(s) it lined up in (match reports, season pages, club histories, books; for old teams the system such as the pyramid 2-3-5 or the WM 3-2-2-3, for modern ones numbers such as 4-4-2)? Cite sources.`
    const judge = `From the evidence, list the formations of the football club ${club} in the seasons ${seasons}, most used first. Translate systems to these exact names only: pyramid or 2-3-5 is 2-3-5; WM or W-M is 3-2-2-3; WW is 3-2-2-3; 4-2-4, 4-3-3, 4-4-2 and so on stay as they are. Use only: ${formationList}. Only what the evidence says about the team in those seasons; never guess. Reply only JSON: {"formations":["4-4-2", ...]} with an empty list if the evidence gives none.`
    return { key: `team:${coach.id}:${index}`, search, judge }
  }
  throw new Error(`spellLine: ${stage} is not a spell stage`)
}

/** The queue lines for the coaches with fewer than two formations, optionally restricted to `only`. */
export function buildQueue(
  stage: Stage,
  coaches: readonly Doc[],
  entries: FormationFile,
  clubName: ClubName,
  only?: ReadonlySet<string> | readonly string[],
): QueueLine[] {
  const onlySet = only === undefined ? null : only instanceof Set ? only : new Set(only)
  const nameFor = (team: string): string => {
    const raw = clubName(team)
    return typeof raw === 'string' ? raw : raw?.name ?? team
  }
  const lines: QueueLine[] = []
  for (const coach of coaches) {
    if (onlySet && !onlySet.has(coach.id)) continue
    if ((entries[coach.id]?.formations.length ?? 0) >= 2) continue
    const spells: Doc[] = Array.isArray(coach.spells) ? coach.spells : []
    if (stage === 'career') {
      const named = spells.map((spell) => ({ club: nameFor(spell.team), from: spell.from, to: spell.to }))
      lines.push(careerLine(coach, named))
    } else {
      spells.forEach((spell, index) => {
        lines.push(spellLine(stage, coach, index, nameFor(spell.team), spell.from, spell.to))
      })
    }
  }
  return lines
}
