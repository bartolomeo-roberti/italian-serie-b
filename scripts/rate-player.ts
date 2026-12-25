// Rates Serie B players with a model: the 60 sub-attributes and the stature, at the player's prime, on the scale of
// lib/anchors.ts. A keeper's ten goalkeeping attributes are set on the level his stature supports; an outfielder's
// come from the seeded draw of lib/evidence-rating.ts, keyed by his id. An answer that fails checkAnswer goes to
// scripts/out/rate-rejects.jsonl and is never written anywhere else. Accepted answers append to
// scripts/out/ratings.jsonl; ids already there are skipped (resume). --all rates every unrated person of
// research/persons.json with a bounded worker pool and one retry pass. Needs OPENROUTER_API_KEY (your own key);
// LLM_MODEL, deepseek/deepseek-v4.1-flash-1214 by default.
// Usage: node scripts/rate-player.ts --pilot [--n 18] | --ids a,b,c | --all [--concurrency 8]
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { OUT, ROOT, appendJsonl, args, readJsonl, sleep, starsOf, type Doc } from './lib/almanac.ts'
import { ANCHORS, SS_SCALE } from './lib/anchors.ts'
import { LLM_MODEL, askArray, costOf, listPrice, requireKey } from './lib/openrouter.ts'
import { checkAnswer, evidenceOf, ratingPrompt, ratingsOf } from './lib/rating.ts'

interface Usage {
  prompt_tokens: number
  completion_tokens: number
}

export interface ClubInfo {
  name: string
  seasons: ReadonlySet<string>
}

interface RateOptions {
  persons?: Doc[]
  ids?: string[]
  pilot?: boolean
  all?: boolean
  n?: number
  concurrency?: number
  batchSize?: number
  progressEvery?: number
  outDir?: string
  pilotFile?: string
  model?: string
  ask?: (prompt: string) => Promise<{ answer: unknown[] | null; usage: Usage } | null>
  fetchImpl?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  now?: () => Date
  clubName?: (id: string) => ClubInfo | undefined
}

const TARGETS: Record<string, number> = { goalkeeper: 0.39, defender: 0.25, midfielder: 0.24, forward: 0.25 }
const FOUR_STARS = 137
const ROLES = ['goalkeeper', 'defender', 'midfielder', 'forward']

const foldName = (value: unknown): string =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .trim()

const eraOf = (born: unknown): number => {
  const year = Number(born)
  if (Number.isFinite(year) && year < 1960) return 0
  if (Number.isFinite(year) && year <= 1979) return 1
  return 2
}

const hashId = (id: string): string => createHash('sha256').update(id).digest('hex')

export function clubLookupFrom(
  researchClubs: { q?: string; seasons?: string[] }[],
  clubsDir: string,
): (id: string) => ClubInfo | undefined {
  const seasonsByQid = new Map<string, Set<string>>()
  for (const club of researchClubs) if (club.q) seasonsByQid.set(club.q, new Set(club.seasons ?? []))
  const lookup = new Map<string, ClubInfo>()
  for (const file of fs.readdirSync(clubsDir).filter((name) => name.endsWith('.json')).sort()) {
    const id = file.slice(0, -'.json'.length)
    const doc = JSON.parse(fs.readFileSync(path.join(clubsDir, file), 'utf8')) as Doc
    const qid = doc.sources?.find((source: Doc) => source?.type === 'wikidata')?.reference
    const seasons = typeof qid === 'string' ? seasonsByQid.get(qid) ?? new Set<string>() : new Set<string>()
    lookup.set(id, { name: typeof doc.name === 'string' ? doc.name : id, seasons })
  }
  return (id: string) => lookup.get(id)
}

function readClubLookup(): (id: string) => ClubInfo | undefined {
  const researchClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as {
    q?: string
    seasons?: string[]
  }[]
  return clubLookupFrom(researchClubs, path.join(ROOT, 'clubs'))
}

const careerOf = (person: Doc): Doc[] => (Array.isArray(person?.career) ? person.career : [])

function yearsOf(person: Doc): number[] {
  const years = new Set<number>()
  for (const row of careerOf(person)) {
    const match = /^(\d{4})/.exec(String(row?.season ?? ''))
    if (match) years.add(Number(match[1]))
  }
  return [...years].sort((a, b) => a - b)
}

function bAppsOf(person: Doc, clubName: (id: string) => ClubInfo | undefined): number {
  let apps = 0
  for (const row of careerOf(person)) {
    if (typeof row?.club !== 'string') continue
    const info = clubName(row.club)
    if (!info || !info.seasons.has(String(row.season ?? '').replace('/', '-'))) continue
    if (typeof row.apps === 'number' && Number.isFinite(row.apps)) apps += row.apps
  }
  return apps
}

function samplePilot(persons: Doc[], n: number): Doc[] {
  const anchors = new Set(ANCHORS.map((anchor) => anchor.id))
  const candidates = persons.filter((person) => !anchors.has(person.id))
  const sorted = [...candidates].sort((a, b) => {
    const ha = hashId(a.id)
    const hb = hashId(b.id)
    return ha < hb ? -1 : ha > hb ? 1 : 0
  })
  const chosen: Doc[] = []
  const chosenIds = new Set<string>()
  for (const role of ROLES) {
    for (let era = 0; era < 3; era++) {
      const first = sorted.find(
        (person) => person.role === role && eraOf(person.born) === era && !chosenIds.has(person.id),
      )
      if (first) {
        chosen.push(first)
        chosenIds.add(first.id)
      }
    }
  }
  if (n < chosen.length) chosen.splice(n)
  for (const person of sorted) {
    if (chosen.length >= n) break
    if (chosenIds.has(person.id)) continue
    chosen.push(person)
    chosenIds.add(person.id)
  }
  return chosen
}

function answerMatches(answer: Doc, person: Doc): boolean {
  if (answer.id === person.id) return true
  const known = foldName(person.name?.known)
  if (known && answer.knownAs !== undefined && foldName(answer.knownAs) === known) return true
  if (known && answer.name !== undefined && foldName(answer.name) === known) return true
  return false
}

export async function ratePlayers(options: RateOptions = {}) {
  const persons =
    options.persons ??
    (JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'persons.json'), 'utf8')) as Doc[])
  const clubName = options.clubName ?? readClubLookup()
  const pilot = Boolean(options.pilot)
  const all = Boolean(options.all)
  const n = options.n ?? 18

  let selected: Doc[]
  if (pilot) {
    selected = samplePilot(persons, n)
  } else if (options.ids?.length) {
    const byId = new Map(persons.map((person) => [person.id, person]))
    selected = options.ids.map((id) => byId.get(id)).filter((person): person is Doc => Boolean(person))
  } else if (all) {
    selected = persons
  } else {
    selected = []
  }

  const outDir = options.outDir ?? OUT
  const ratingsFile = path.join(outDir, 'ratings.jsonl')
  const rejectsFile = path.join(outDir, 'rate-rejects.jsonl')
  const existing = readJsonl(ratingsFile)
  const ratingsById = new Map<string, Doc>()
  for (const record of existing) if (typeof record?.id === 'string') ratingsById.set(record.id, record)
  const ratedIds = new Set(ratingsById.keys())
  const toRate = selected.filter((person) => !ratedIds.has(person.id))

  const model = options.model ?? LLM_MODEL
  const fetchImpl = options.fetchImpl ?? fetch
  const askFn =
    options.ask ?? ((prompt: string) => askArray(prompt, { temperature: 0.3, maxTokens: 32000 }, fetchImpl))
  const sleepFn = options.sleepFn ?? sleep
  const now = options.now ?? (() => new Date())
  const usage: Usage = { prompt_tokens: 0, completion_tokens: 0 }
  const batchSize = Math.max(1, Math.floor(Number(options.batchSize ?? (Number(process.env.BATCH) || 5))))
  const concurrency = Math.max(1, Math.floor(Number(options.concurrency ?? 8)))
  const progressEvery = Math.max(1, Math.floor(Number(options.progressEvery ?? 500)))

  let price: Awaited<ReturnType<typeof listPrice>> | null = null
  let priceLoaded = false
  if (all) {
    price = await listPrice(model, fetchImpl)
    priceLoaded = true
  }

  const retryIds = new Set<string>()
  const failReasons = new Map<string, string>()
  let ratedCount = 0

  const printProgress = () => {
    const cost = price ? costOf(usage, price) : null
    console.log(
      `rated ${ratedCount} of ${toRate.length} · prompt ${usage.prompt_tokens} tokens · completion ${usage.completion_tokens} tokens · ${price && cost !== null ? `$${cost.toFixed(4)}` : 'price unknown'} at list price`,
    )
  }

  const processBatch = async (batch: Doc[], pass: 1 | 2, batchNumber: number): Promise<void> => {
    const validYears = new Map(batch.map((person) => [person.id, yearsOf(person)]))
    const subjects = batch.map((person) => ({
      id: person.id,
      name: person.name?.known ?? person.id,
      born: Number(person.born),
      role: person.role,
      nationality: person.nationality,
      evidence: evidenceOf(person, clubName),
    }))
    const result = await askFn(ratingPrompt(subjects, validYears))
    if (result?.usage) {
      if (typeof result.usage.prompt_tokens === 'number' && Number.isFinite(result.usage.prompt_tokens)) {
        usage.prompt_tokens += result.usage.prompt_tokens
      }
      if (typeof result.usage.completion_tokens === 'number' && Number.isFinite(result.usage.completion_tokens)) {
        usage.completion_tokens += result.usage.completion_tokens
      }
    }
    if (!result || !Array.isArray(result.answer)) {
      console.error(`  batch ${batchNumber}: no answer`)
      for (const person of batch) {
        if (pass === 1) retryIds.add(person.id)
        else failReasons.set(person.id, 'no answer from the model')
      }
      return
    }
    for (const person of batch) {
      const answer = result.answer.find(
        (item): item is Doc => Boolean(item && typeof item === 'object' && !Array.isArray(item) && answerMatches(item as Doc, person)),
      )
      const why = answer ? checkAnswer(answer, person) : ['no answer for this player']
      if (why.length) {
        appendJsonl(rejectsFile, { id: person.id, knownAs: person.name?.known ?? person.id, why })
        console.error(`  REJECTED ${person.id}: ${why.join('; ')}`)
        if (pass === 1) retryIds.add(person.id)
        else failReasons.set(person.id, why.join('; '))
        continue
      }
      const ratings = ratingsOf(answer!, person.role === 'goalkeeper', person.id)
      const record: Doc = {
        id: person.id,
        model,
        at: now().toISOString(),
        primeYear: answer!.primeYear,
        mainPosition: answer!.mainPosition,
        foot: answer!.foot,
        stature: ratings.stature,
        attributes: ratings.attributes,
      }
      appendJsonl(ratingsFile, record)
      ratingsById.set(person.id, record)
      ratedIds.add(person.id)
      console.log(`RATED ${person.id}: ${starsOf(ratings.stature).toFixed(1)} stars`)
      if (all) {
        ratedCount++
        if (ratedCount % progressEvery === 0) printProgress()
      }
    }
  }

  const runPool = async (list: Doc[], pass: 1 | 2, workers: number): Promise<void> => {
    const batches: Doc[][] = []
    for (let i = 0; i < list.length; i += batchSize) batches.push(list.slice(i, i + batchSize))
    if (!batches.length) return
    let next = 0
    const worker = async () => {
      while (true) {
        const index = next++
        if (index >= batches.length) return
        await processBatch(batches[index], pass, index + 1)
        if (next < batches.length) await sleepFn(1500)
      }
    }
    await Promise.all(Array.from({ length: Math.min(workers, batches.length) }, () => worker()))
  }

  if (all) {
    await runPool(toRate, 1, concurrency)
    const retryPersons = toRate.filter((person) => retryIds.has(person.id) && !ratedIds.has(person.id))
    if (retryPersons.length) await runPool(retryPersons, 2, concurrency)
    const failed = toRate
      .filter((person) => !ratedIds.has(person.id))
      .map((person) => ({ id: person.id, why: failReasons.get(person.id) ?? 'not rated' }))
    fs.mkdirSync(outDir, { recursive: true })
    fs.writeFileSync(path.join(outDir, 'rate-failed.json'), `${JSON.stringify(failed, null, 2)}\n`)
    console.log(`unrated: ${failed.length}`)
    for (const entry of failed.slice(0, 20)) console.log(`  ${entry.id}: ${entry.why}`)
  } else {
    await runPool(toRate, 1, 1)
  }

  const rows = selected.flatMap((person) => {
    const record = ratingsById.get(person.id)
    if (!record) return []
    const stature = Number(record.stature)
    return [
      {
        id: person.id,
        role: person.role,
        bSeasons: Number(person.bSeasons ?? 0),
        bApps: bAppsOf(person, clubName),
        stature,
        statureStars: starsOf(stature),
        attributes: record.attributes,
      },
    ]
  })

  const distribution = new Map<number, number>()
  for (const row of rows) distribution.set(row.statureStars, (distribution.get(row.statureStars) ?? 0) + 1)

  const countAtLeast = (list: typeof rows) => list.filter((row) => row.stature >= FOUR_STARS).length
  const shareOf = (count: number, total: number) => (total ? count / total : 0)
  const overall = {
    count: countAtLeast(rows),
    total: rows.length,
    share: shareOf(countAtLeast(rows), rows.length),
  }
  const byRole = Object.fromEntries(
    Object.entries(TARGETS).map(([role, target]) => {
      const roleRows = rows.filter((row) => row.role === role)
      const count = countAtLeast(roleRows)
      return [role, { count, total: roleRows.length, share: shareOf(count, roleRows.length), target }]
    }),
  )
  const share = { threshold: FOUR_STARS, overall, byRole }

  console.log('id | role | B seasons | B apps | stature stars')
  for (const row of rows) {
    console.log(`${row.id} | ${row.role} | ${row.bSeasons} | ${row.bApps} | ${row.statureStars.toFixed(1)}`)
  }
  console.log('stature distribution:')
  const levels = [...new Set(SS_SCALE.map((level) => level.ss))].sort((a, b) => b - a)
  for (const level of levels) console.log(`  ${level.toFixed(1)}: ${distribution.get(level) ?? 0}`)
  console.log(
    `share at 4 stars or more (stature >= ${FOUR_STARS}): ${overall.count}/${overall.total} = ${(overall.share * 100).toFixed(1)}%`,
  )
  for (const [role, target] of Object.entries(TARGETS)) {
    const roleShare = byRole[role]
    console.log(
      `${role}: ${roleShare.count}/${roleShare.total} = ${(roleShare.share * 100).toFixed(1)}% (target ${(target * 100).toFixed(0)}%)`,
    )
  }

  const finalPrice = priceLoaded ? price : await listPrice(model, fetchImpl)
  const cost = finalPrice ? costOf(usage, finalPrice) : null
  const totalTokens = usage.prompt_tokens + usage.completion_tokens
  console.log(`tokens: ${usage.prompt_tokens} prompt + ${usage.completion_tokens} completion = ${totalTokens}`)
  console.log(`cost at list price: ${finalPrice && cost !== null ? `$${cost.toFixed(4)}` : 'price unknown'}`)

  if (pilot) {
    const pilotFile = options.pilotFile ?? path.join(ROOT, 'research', 'pilot-ratings.json')
    fs.mkdirSync(path.dirname(pilotFile), { recursive: true })
    fs.writeFileSync(pilotFile, `${JSON.stringify({ rows, model, share, tokens: usage, cost }, null, 2)}\n`)
  }

  return { rows, share, tokens: usage, cost }
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags } = args()
  const pilot = flags.has('pilot')
  const all = flags.has('all')
  const idsFlag = flags.get('ids')
  if (!pilot && !all && typeof idsFlag !== 'string') {
    console.error('Usage: node scripts/rate-player.ts --pilot [--n 18] | --ids a,b,c | --all [--concurrency 8]')
    process.exit(2)
  }
  let n = 18
  const nFlag = flags.get('n')
  if (nFlag !== undefined) {
    if (typeof nFlag !== 'string' || !/^[0-9]+$/.test(nFlag) || Number(nFlag) < 1) {
      console.error('Usage: --n takes a positive integer')
      process.exit(2)
    }
    n = Number(nFlag)
  }
  let concurrency = 8
  const concurrencyFlag = flags.get('concurrency')
  if (concurrencyFlag !== undefined) {
    if (typeof concurrencyFlag !== 'string' || !/^[0-9]+$/.test(concurrencyFlag) || Number(concurrencyFlag) < 1) {
      console.error('Usage: --concurrency takes a positive integer')
      process.exit(2)
    }
    concurrency = Number(concurrencyFlag)
  }
  requireKey()
  const ids = typeof idsFlag === 'string' ? idsFlag.split(',').map((id) => id.trim()).filter(Boolean) : undefined
  await ratePlayers({ pilot, n, ids, all, concurrency })
  process.exit(0)
}
