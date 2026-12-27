// Assigns every person of the almanac a unique three-letter DNA code made from his name, keeping the codes already in
// research/dna-codes.json unless --fresh, and writes the file sorted by id.
// Usage: node scripts/dna-codes.ts [--fresh]
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, args, qidOf, type Doc } from './lib/almanac.ts'
import {
  assignCodes,
  lettersOf,
  nameLettersOf,
  readDnaCodeFile,
  surnameOf,
  type DnaPerson,
} from './lib/dnacode.ts'

const isObject = (value: unknown): value is Doc =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function subsequence(code: string, letters: string): boolean {
  let at = 0
  for (const letter of letters) {
    if (letter === code[at]) at++
    if (at === code.length) return true
  }
  return at === code.length
}

function readDocs(dir: string): Map<string, Doc> {
  const docs = new Map<string, Doc>()
  if (!fs.existsSync(dir)) return docs
  for (const name of fs
    .readdirSync(dir)
    .filter((entry) => entry.endsWith('.json'))
    .sort()) {
    const id = name.slice(0, -'.json'.length)
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
    if (isObject(parsed)) docs.set(id, parsed)
  }
  return docs
}

function main(): void {
  const { flags } = args()
  const fresh = flags.has('fresh')
  const peopleDir = path.join(ROOT, 'people')
  const legendsDir = path.join(ROOT, '..', 'all-time-legends', 'people')
  const outFile = path.join(ROOT, 'research', 'dna-codes.json')

  const legendCodes = new Map<string, string>()
  for (const legend of readDocs(legendsDir).values()) {
    const qid = qidOf(legend)
    const code = legend.extensions?.footballReborn?.dnaCode
    if (typeof qid === 'string' && typeof code === 'string') legendCodes.set(qid, code)
  }

  const docs = readDocs(peopleDir)
  const people: DnaPerson[] = []
  for (const [id, doc] of docs) {
    const playerStature = typeof doc.player?.stature === 'number' ? doc.player.stature : 0
    const coachStature = typeof doc.coach?.stature === 'number' ? doc.coach.stature : 0
    const stature = Math.max(playerStature, coachStature)
    const qid = qidOf(doc)
    people.push({
      id,
      name: isObject(doc.name) ? doc.name : {},
      legendCode: typeof qid === 'string' ? legendCodes.get(qid) : undefined,
      weight: 1 + 3 * (stature / 250) ** 2,
    })
  }

  const kept = fresh ? new Map<string, string>() : readDnaCodeFile(outFile)
  const codes = assignCodes(people, kept)

  const sorted: Record<string, string> = {}
  for (const [id, code] of [...codes.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    sorted[id] = code
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  fs.writeFileSync(outFile, `${JSON.stringify(sorted, null, 2)}\n`)

  let equalFirstThree = 0
  let inSurname = 0
  let inName = 0
  let outsideName = 0
  for (const [id, doc] of docs) {
    const code = codes.get(id)
    if (!code) continue
    const surname = lettersOf(surnameOf(doc.name))
    const name = nameLettersOf(doc.name)
    if (surname.length >= 3 && code === surname.slice(0, 3)) equalFirstThree++
    if (subsequence(code, surname)) inSurname++
    if (subsequence(code, name)) inName++
    if ([...code].some((letter) => !name.includes(letter))) outsideName++
  }

  console.log(`people: ${docs.size}`)
  console.log(`codes equal to the first three letters of the surname: ${equalFirstThree}`)
  console.log(`codes in the surname: ${inSurname}`)
  console.log(`codes in the name: ${inName}`)
  console.log(`codes with a letter that is not in the name: ${outsideName}`)
}

main()
