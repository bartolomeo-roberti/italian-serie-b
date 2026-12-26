// Fills research/coach-formations.json for the coaches of research/coaches.json: copies the formations of the same
// person from All-Time Legends, queues a career search and spell searches, answers them with a search-grounded model
// and a judge model, applies the answers and reports the counts.
// Usage: node scripts/coach-forms.ts copy [--legends <dir>] [--write] | queue <stage> <queue.jsonl> [--only id,id] |
//   answer <queue.jsonl> <out.jsonl> [--concurrency N] [--limit N] | apply <stage> <out.jsonl> [--write] | report
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, appendJsonl, args, readJsonl, writeJsonl, type Doc } from './lib/almanac.ts'
import { ask, askSonar, costOf, listPrice, requireKey } from './lib/openrouter.ts'
import { isFormation, readFormationFile, writeFormationFile } from './lib/coachforms.ts'
import { buildQueue, type QueueLine, type Stage } from './lib/coachqueue.ts'
import { applyAnswers, copyEntries, summarise } from './lib/coachapply.ts'
import { answerQueue } from './lib/answerqueue.ts'

/** The search fee in dollars of one search-grounded call, on top of its token price. */
export const SONAR_SEARCH_FEE = 0.005

const DEFAULT_SONAR_MODEL = 'perplexity/sonar-pro'
const DEFAULT_HAIKU_MODEL = 'anthropic/claude-haiku-4.5'

const USAGE = 'Usage: node scripts/coach-forms.ts copy [--legends <dir>] [--write] | queue <stage> <queue.jsonl> [--only id,id] | answer <queue.jsonl> <out.jsonl> [--concurrency N] [--limit N] | apply <stage> <out.jsonl> [--write] | report'

const coachesFile = path.join(ROOT, 'research', 'coaches.json')
const formationsFile = path.join(ROOT, 'research', 'coach-formations.json')

function readCoaches(): Doc[] {
  return JSON.parse(fs.readFileSync(coachesFile, 'utf8')) as Doc[]
}

function isStage(value: string | undefined): value is Stage {
  return value === 'career' || value === 'lineups' || value === 'team'
}

function readClubNames(): (id: string) => string | undefined {
  const dir = path.join(ROOT, 'clubs')
  const names = new Map<string, string>()
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc
      if (typeof doc?.name === 'string') names.set(file.slice(0, -5), doc.name)
    }
  }
  return (id: string) => names.get(id)
}

function readLegends(dir: string): { id: string; doc: Doc }[] {
  if (!fs.existsSync(dir)) throw new Error(`legends folder not found: ${dir}`)
  const out: { id: string; doc: Doc }[] = []
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    out.push({ id: file.slice(0, -5), doc: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Doc })
  }
  return out
}

function copyStats(coaches: Doc[], legends: { id: string; doc: Doc }[]): { matched: number; withFormations: number } {
  const byQ = new Map<string, { id: string; doc: Doc }>()
  for (const legend of legends) {
    const sources = Array.isArray(legend.doc?.sources) ? legend.doc.sources : []
    for (const source of sources) {
      if (source?.type === 'wikidata' && typeof source.reference === 'string' && !byQ.has(source.reference)) {
        byQ.set(source.reference, legend)
      }
    }
  }
  let matched = 0
  let withFormations = 0
  for (const coach of coaches) {
    if (typeof coach?.q !== 'string') continue
    const legend = byQ.get(coach.q)
    if (!legend || !legend.doc?.coach) continue
    matched++
    if (isFormation(legend.doc.coach.formation)) withFormations++
  }
  return { matched, withFormations }
}

function positiveInt(flags: Map<string, string | true>, name: string, fallback: number): number {
  const value = flags.get(name)
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value) || Number(value) < 1) {
    console.error(`Usage: --${name} takes a positive integer`)
    process.exit(2)
  }
  return Number(value)
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags, rest } = args()
  const mode = rest[0]
  const write = flags.has('write')

  if (mode === 'copy') {
    const legendsFlag = flags.get('legends')
    if (legendsFlag !== undefined && typeof legendsFlag !== 'string') {
      console.error(USAGE)
      process.exit(2)
    }
    const legendsDir = legendsFlag ?? path.join(ROOT, '..', 'all-time-legends', 'people')
    const coaches = readCoaches()
    const legends = readLegends(legendsDir)
    const existing = readFormationFile(formationsFile)
    const result = copyEntries(coaches, legends, existing)
    const { matched, withFormations } = copyStats(coaches, legends)
    const copied = Object.keys(result).filter((id) => !Object.prototype.hasOwnProperty.call(existing, id)).length
    console.log(`matched ${matched} · with formations ${withFormations} · copied ${copied}`)
    if (write) writeFormationFile(formationsFile, result)
  } else if (mode === 'queue') {
    const stage = rest[1]
    const queueFile = rest[2]
    if (!isStage(stage) || !queueFile) {
      console.error(USAGE)
      process.exit(2)
    }
    const onlyFlag = flags.get('only')
    let only: Set<string> | undefined
    if (onlyFlag !== undefined) {
      if (typeof onlyFlag !== 'string') {
        console.error('Usage: --only takes a comma-separated list of ids')
        process.exit(2)
      }
      only = new Set(onlyFlag.split(',').map((id) => id.trim()).filter(Boolean))
    }
    const lines = buildQueue(stage, readCoaches(), readFormationFile(formationsFile), readClubNames(), only)
    writeJsonl(queueFile, lines)
    console.log(`${lines.length} lines written to ${queueFile}`)
  } else if (mode === 'answer') {
    const queueFile = rest[1]
    const outFile = rest[2]
    if (!queueFile || !outFile) {
      console.error(USAGE)
      process.exit(2)
    }
    const concurrency = positiveInt(flags, 'concurrency', 6)
    const limit = flags.has('limit') ? positiveInt(flags, 'limit', 0) : undefined
    requireKey()
    const lines = readJsonl(queueFile) as QueueLine[]
    const done = new Set(
      readJsonl(outFile)
        .map((row) => row?.key)
        .filter((key): key is string => typeof key === 'string'),
    )
    const sonarModel = process.env.SONAR_MODEL || DEFAULT_SONAR_MODEL
    const judgeModel = process.env.HAIKU_MODEL || DEFAULT_HAIKU_MODEL
    const result = await answerQueue(
      lines,
      done,
      {
        sonar: (prompt) => askSonar(prompt, { model: sonarModel }),
        judge: (prompt) => ask(prompt, { model: judgeModel, temperature: 0.1, maxTokens: 1500 }),
        append: (row) => appendJsonl(outFile, row),
        log: (line) => console.error(line),
      },
      { concurrency, limit },
    )
    console.log(
      `done ${result.done.size} · skipped ${result.skipped} · failed ${result.failed} · sonar calls ${result.sonarCalls}`,
    )
    console.log(
      `sonar tokens ${result.sonarUsage.prompt_tokens} + ${result.sonarUsage.completion_tokens} · judge tokens ${result.judgeUsage.prompt_tokens} + ${result.judgeUsage.completion_tokens}`,
    )
    const [sonarPrice, judgePrice] = await Promise.all([listPrice(sonarModel), listPrice(judgeModel)])
    if (!sonarPrice || !judgePrice) {
      console.log('cost at list price: price unknown')
    } else {
      const cost =
        costOf(result.sonarUsage, sonarPrice) +
        result.sonarCalls * SONAR_SEARCH_FEE +
        costOf(result.judgeUsage, judgePrice)
      console.log(`cost at list price: $${cost.toFixed(4)}`)
    }
  } else if (mode === 'apply') {
    const stage = rest[1]
    const outFile = rest[2]
    if (!isStage(stage) || !outFile) {
      console.error(USAGE)
      process.exit(2)
    }
    const coaches = readCoaches()
    const existing = readFormationFile(formationsFile)
    const result = applyAnswers(stage, readJsonl(outFile), coaches, existing)
    let gainedCoaches = 0
    let gainedFormations = 0
    for (const coach of coaches) {
      const before = existing[coach.id]?.formations.length ?? 0
      const after = result[coach.id]?.formations.length ?? 0
      if (after > before) {
        gainedCoaches++
        gainedFormations += after - before
      }
    }
    console.log(`${gainedCoaches} coaches gained ${gainedFormations} formations`)
    if (write) writeFormationFile(formationsFile, result)
  } else if (mode === 'report') {
    const summary = summarise(readCoaches(), readFormationFile(formationsFile))
    const counts = Object.entries(summary.byCount)
      .map(([count, n]) => `${count}: ${n}`)
      .join(' · ')
    const methods = Object.entries(summary.byMethod)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([method, n]) => `${method}: ${n}`)
      .join(' · ')
    console.log(`coaches by formations: ${counts}`)
    console.log(`entries by method: ${methods || 'none'}`)
  } else {
    console.error(USAGE)
    process.exit(2)
  }
  process.exit(0)
}
