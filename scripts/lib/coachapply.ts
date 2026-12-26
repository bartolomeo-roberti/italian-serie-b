// Pure helpers that copy formations from All-Time Legends and apply the answers of the formation passes.
import { MAX_FORMATIONS, isFormation, mergeFormations, parseFormations, rankByYears } from './coachforms.ts'
import type { FormationEntry, FormationFile } from './coachforms.ts'
import type { Doc } from './almanac.ts'

const cloneEntry = (entry: FormationEntry): FormationEntry => ({
  ...entry,
  formations: [...entry.formations],
  methods: [...entry.methods],
})

const cloneFile = (file: FormationFile): FormationFile => {
  const out: FormationFile = {}
  for (const [id, entry] of Object.entries(file)) out[id] = cloneEntry(entry)
  return out
}

const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key)

/** Copies each coach's formations, all of them, from the legends person with the same Wikidata item, keeping existing entries. */
export function copyEntries(
  coaches: readonly Doc[],
  legends: readonly { id: string; doc: Doc }[],
  existing: FormationFile,
): FormationFile {
  const out = cloneFile(existing)
  const byQ = new Map<string, { id: string; doc: Doc }>()
  for (const legend of legends) {
    const sources = Array.isArray(legend.doc?.sources) ? legend.doc.sources : []
    for (const source of sources) {
      if (source?.type === 'wikidata' && typeof source.reference === 'string' && !byQ.has(source.reference)) {
        byQ.set(source.reference, legend)
      }
    }
  }
  for (const coach of coaches) {
    if (typeof coach?.q !== 'string' || !coach.q) continue
    if (hasOwn(existing, coach.id) || hasOwn(out, coach.id)) continue
    const legend = byQ.get(coach.q)
    if (!legend) continue
    const formation = legend.doc?.coach?.formation
    if (!isFormation(formation)) continue
    const other = Array.isArray(legend.doc.coach.otherFormations) ? legend.doc.coach.otherFormations : []
    out[coach.id] = {
      formations: mergeFormations([formation], other, Number.POSITIVE_INFINITY),
      methods: ['legends'],
      copiedFrom: legend.id,
    }
  }
  return out
}

/** Applies the answers of one stage to the formation file, ranking spell answers by their years. */
export function applyAnswers(
  stage: string,
  answers: readonly { key: string; answer?: unknown }[],
  coaches: readonly Doc[],
  existing: FormationFile,
): FormationFile {
  const out = cloneFile(existing)
  const coachById = new Map<string, Doc>()
  for (const coach of coaches) if (typeof coach?.id === 'string') coachById.set(coach.id, coach)

  const applyOne = (id: string, found: readonly string[]): void => {
    if (!found.length) return
    const entry = out[id]
    const current = entry?.formations ?? []
    const merged = mergeFormations(current, found)
    if (merged.length <= current.length) return
    if (entry) {
      entry.formations = merged
      if (!entry.methods.includes(stage)) entry.methods = [...entry.methods, stage]
    } else {
      out[id] = { formations: merged, methods: [stage] }
    }
  }

  if (stage === 'career') {
    for (const row of answers) {
      if (typeof row?.key !== 'string') continue
      const [keyStage, ...rest] = row.key.split(':')
      if (keyStage !== 'career') continue
      const id = rest.join(':')
      if (!coachById.has(id)) continue
      applyOne(id, parseFormations(row.answer))
    }
    return out
  }

  if (stage !== 'lineups' && stage !== 'team') return out

  const grouped = new Map<string, { years: number; formations: string[] }[]>()
  for (const row of answers) {
    if (typeof row?.key !== 'string') continue
    const parts = row.key.split(':')
    if (parts.length !== 3 || parts[0] !== stage) continue
    const id = parts[1]
    const index = Number(parts[2])
    if (!Number.isInteger(index) || index < 0) continue
    const coach = coachById.get(id)
    if (!coach) continue
    const spells = Array.isArray(coach.spells) ? coach.spells : []
    const spell = spells[index]
    if (!spell || typeof spell.from !== 'number' || typeof spell.to !== 'number') continue
    const years = Math.max(1, spell.to - spell.from)
    const list = grouped.get(id) ?? []
    list.push({ years, formations: parseFormations(row.answer) })
    grouped.set(id, list)
  }
  for (const [id, list] of grouped) applyOne(id, rankByYears(list))
  return out
}

/** The counts of coaches by number of formations and of entries by method. */
export function summarise(
  coaches: readonly Doc[],
  file: FormationFile,
): { byCount: Record<string, number>; byMethod: Record<string, number> } {
  const byCount: Record<string, number> = { '0': 0, '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }
  for (const coach of coaches) {
    const id = typeof coach?.id === 'string' ? coach.id : ''
    const count = Math.min(MAX_FORMATIONS, file[id]?.formations.length ?? 0)
    const key = String(count)
    byCount[key] = (byCount[key] ?? 0) + 1
  }
  const byMethod: Record<string, number> = {}
  for (const entry of Object.values(file)) {
    for (const method of new Set(entry.methods)) {
      byMethod[method] = (byMethod[method] ?? 0) + 1
    }
  }
  return { byCount, byMethod }
}
