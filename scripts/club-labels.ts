// Gives a name to the career clubs written with their Wikidata code: the ones with no English label take the Italian
// one, else a label in any other language. A label that names another club is replaced from WRONG. Rewrites research/persons.json.
// Usage: node scripts/club-labels.ts [--apply]
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, args } from './lib/almanac.ts'
import { wikimedia } from './lib/wikimedia.ts'

const CODE = /^Q\d+$/
// Q812723 is Al-Nasr of Dubai; its English label was the Arabic name of Sharjah when it was read.
const WRONG = new Map([['Alshariqa', 'Al-Nasr SC (UAE)']])
const file = path.join(ROOT, 'research', 'persons.json')
const persons = JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string; career?: { clubName?: string }[] }[]
const codes = [...new Set(persons.flatMap((p) => (p.career ?? []).map((r) => r.clubName ?? '').filter((n) => CODE.test(n))))].sort()
const names = new Map<string, string>()
for (let i = 0; i < codes.length; i += 50) {
  const params = new URLSearchParams({ action: 'wbgetentities', ids: codes.slice(i, i + 50).join('|'), props: 'labels', format: 'json' })
  const data = await wikimedia.getJson(`https://www.wikidata.org/w/api.php?${params}`)
  for (const [q, entity] of Object.entries((data?.entities ?? {}) as Record<string, { labels?: Record<string, { value: string }> }>)) {
    const labels = entity.labels ?? {}
    const name = (labels.en ?? labels.mul ?? labels.it ?? Object.values(labels)[0])?.value
    if (name) names.set(q, name)
  }
}
let rows = 0
for (const person of persons) {
  for (const row of person.career ?? []) {
    const name = names.get(row.clubName ?? '') ?? WRONG.get(row.clubName ?? '')
    if (name) { row.clubName = name; rows++ }
  }
}
for (const code of codes) console.log(`${code}: ${names.get(code) ?? 'no label'}`)
console.log(`${rows} rows named, ${codes.length - names.size} codes without a label`)
if (args().flags.has('apply')) fs.writeFileSync(file, `[\n${persons.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`)
