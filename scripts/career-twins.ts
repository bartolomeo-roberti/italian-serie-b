// Merges the career rows a player has twice for the same season and club: the two become one with every figure either
// of them has. Where they disagree the figures are in FIGURES as [apps, goals], from the games recorded that season or
// from the player's own page; in MOVES the second row belonged to another season or club.
// Rewrites research/persons.json. Usage: node scripts/career-twins.ts [--apply]
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, args } from './lib/almanac.ts'

interface Row { season: string; club?: string; clubName?: string; apps?: number; goals?: number; conceded?: number }
const FIGURES: Record<string, [number, number]> = {
  'aloisi-1976 1991/92': [21, 8], 'andrea-cossu-1980 2000/01': [21, 4], 'bizzarri-1933 1961/62': [26, 9],
  'elio-rinero-1947 1968/69': [18, 3], 'giuliano-fortunato-1940 1967/68': [34, 5], 'mozart-1979 1999/00': [2, 0],
  'paolo-carosi-1938 1961/62': [24, 2], 'paolo-ferrario-1942 1961/62': [7, 0], 'pedro-kamata-1981 2002/03': [1, 0],
  'ramirez-1990 2016/17': [24, 2], 'stefano-bernini-1936 1961/62': [36, 3], 'vincenzo-gasperi-1937 1961/62': [29, 3],
}
const MOVES: Record<string, Row> = {
  'ramirez-1990 2016/17': { season: '2015/16', clubName: 'Middlesbrough F.C.', apps: 18, goals: 7 },
  'pedro-kamata-1981 2002/03': { season: '2002/03', clubName: 'Clermont Foot 63', apps: 18, goals: 2 },
}
const file = path.join(ROOT, 'research', 'persons.json')
const persons = JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string; career?: Row[] }[]
let merged = 0
let changed = 0
for (const person of persons) {
  const career = person.career ?? []
  const kept: Row[] = []
  const at = new Map<string, Row>()
  for (const row of career) {
    const key = `${row.season} ${row.club ?? `name:${row.clubName}`}`
    const first = at.get(key)
    if (!first) { at.set(key, row); kept.push(row); continue }
    merged++
    const name = `${person.id} ${row.season}`
    if (FIGURES[name]) {
      [first.apps, first.goals] = FIGURES[name]
      if (MOVES[name]) kept.push(MOVES[name])
      continue
    }
    for (const k of ['apps', 'goals', 'conceded'] as const) {
      if (first[k] !== undefined && row[k] !== undefined && first[k] !== row[k]) throw new Error(`${name}: ${k} ${first[k]} and ${row[k]}`)
      if (first[k] === undefined && row[k] !== undefined) first[k] = row[k]
    }
  }
  if (kept.length < career.length || at.size < career.length) {
    changed++
    person.career = kept.map((row, index) => ({ row, index })).sort((a, b) => Number(a.row.season.slice(0, 4)) - Number(b.row.season.slice(0, 4)) || a.index - b.index).map((x) => x.row)
  }
}
console.log(`${merged} rows merged, ${changed} players`)
if (args().flags.has('apply')) fs.writeFileSync(file, `[\n${persons.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`)
