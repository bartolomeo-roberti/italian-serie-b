// Rates the stature of every coach of research/coaches.json with a model, on the same 1–7 half-step scale as the
// players. An answer that fails checkCoachAnswer goes to scripts/out/coach-rejects.jsonl and is never written
// anywhere else. Accepted answers append to scripts/out/coach-ratings.jsonl; ids already there are skipped (resume),
// and when the file is read the last line per id wins. --ids rates the given ids even when they already have a rating:
// the new line is appended and replaces nothing, and the last line per id wins when read. --all rates every unrated
// coach with a bounded worker pool and one retry pass. Needs OPENROUTER_API_KEY (your own key); LLM_MODEL,
// deepseek/deepseek-v4.1-flash-1214 by default.
// Usage: node scripts/rate-coach.ts --ids a,b,c | --all [--concurrency 8] [--batch 10]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { OUT, ROOT, appendJsonl, args, readJsonl, sleep, starsOf, type Doc } from './lib/almanac.ts'
import { LLM_MODEL, askArray, costOf, listPrice, requireKey } from './lib/openrouter.ts'
import { checkCoachAnswer, coachPrompt, coachRatings, evidenceOfCoach } from './lib/rating-coach.ts'
import { clubLookupFrom } from './rate-player.ts'

interface Usage {
  prompt_tokens: number
  completion_tokens: number
}

type ClubName = (id: string) => { name: string } | string | undefined

interface RateOptions {
  coaches?: Doc[]
  ids?: string[]
  all?: boolean
  concurrency?: number
  batchSize?: number
  outDir?: string
  model?: string
  ask?: (prompt: string) => Promise<{ answer: unknown[] | null; usage: Usage } | null>
  fetchImpl?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  now?: () => Date
  clubName?: ClubName
}

function readClubLookup(): ClubName {
  const researchClubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'clubs.json'), 'utf8')) as {
    q?: string
    seasons?: string[]
  }[]
  return clubLookupFrom(researchClubs, path.join(ROOT, 'clubs'))
}

export async function rateCoaches(options: RateOptions = {}) {
  const coaches =
    options.coaches ??
    (JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'coaches.json'), 'utf8')) as Doc[])
  const clubName = options.clubName ?? readClubLookup()
  const all = Boolean(options.all)

  let selected: Doc[]
  if (options.ids?.length) {
    const byId = new Map(coaches.map((coach) => [coach.id, coach]))
    selected = options.ids.map((id) => byId.get(id)).filter((coach): coach is Doc => Boolean(coach))
  } else if (all) {
    selected = coaches
  } else {
    selected = []
  }

  const outDir = options.outDir ?? OUT
  const ratingsFile = path.join(outDir, 'coach-ratings.jsonl')
  const rejectsFile = path.join(outDir, 'coach-rejects.jsonl')
  const ratingsById = new Map<string, Doc>()
  for (const record of readJsonl(ratingsFile)) {
    if (typeof record?.id === 'string') ratingsById.set(record.id, record)
  }
  const ratedIds = new Set(ratingsById.keys())
  const explicitIds = Boolean(options.ids?.length)
  const toRate = explicitIds ? selected : selected.filter((coach) => !ratedIds.has(coach.id))

  const model = options.model ?? LLM_MODEL
  const fetchImpl = options.fetchImpl ?? fetch
  const askFn =
    options.ask ?? ((prompt: string) => askArray(prompt, { temperature: 0.3, maxTokens: 32000 }, fetchImpl))
  const sleepFn = options.sleepFn ?? sleep
  const now = options.now ?? (() => new Date())
  const usage: Usage = { prompt_tokens: 0, completion_tokens: 0 }
  const batchSize = Math.max(1, Math.floor(Number(options.batchSize ?? (Number(process.env.BATCH) || 5))))
  const concurrency = Math.max(1, Math.floor(Number(options.concurrency ?? 8)))

  const retryIds = new Set<string>()
  const failReasons = new Map<string, string>()
  const ratedNow = new Set<string>()
  let ratedCount = 0
  let rejectedCount = 0

  const processBatch = async (batch: Doc[], pass: 1 | 2, batchNumber: number): Promise<void> => {
    const subjects = batch.map((coach) => ({
      id: coach.id,
      name: coach.name?.known ?? coach.id,
      born: Number(coach.born),
      nationality: coach.nationality,
      evidence: evidenceOfCoach(coach, clubName),
    }))
    const result = await askFn(coachPrompt(subjects))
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
      for (const coach of batch) {
        if (pass === 1) retryIds.add(coach.id)
        else failReasons.set(coach.id, 'no answer from the model')
      }
      return
    }
    for (const coach of batch) {
      const answer = result.answer.find(
        (item): item is Doc => Boolean(item && typeof item === 'object' && !Array.isArray(item) && (item as Doc).id === coach.id),
      )
      const why = answer ? checkCoachAnswer(answer, coach) : ['no answer for this coach']
      if (why.length) {
        appendJsonl(rejectsFile, { id: coach.id, knownAs: coach.name?.known ?? coach.id, why })
        rejectedCount++
        console.error(`  REJECTED ${coach.id}: ${why.join('; ')}`)
        if (pass === 1) retryIds.add(coach.id)
        else failReasons.set(coach.id, why.join('; '))
        continue
      }
      const ratings = coachRatings(answer!)
      const record: Doc = {
        id: coach.id,
        model,
        at: now().toISOString(),
        statureScore: answer!.statureScore,
        stature: ratings.stature,
      }
      appendJsonl(ratingsFile, record)
      ratingsById.set(coach.id, record)
      ratedIds.add(coach.id)
      ratedNow.add(coach.id)
      ratedCount++
      console.log(`RATED ${coach.id}: ${starsOf(ratings.stature).toFixed(1)} stars`)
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

  await runPool(toRate, 1, concurrency)
  const retryCoaches = toRate.filter((coach) => retryIds.has(coach.id) && !ratedNow.has(coach.id))
  if (retryCoaches.length) await runPool(retryCoaches, 2, concurrency)

  const unrated = toRate.filter((coach) => !ratedNow.has(coach.id))
  console.log(`rated ${ratedCount} of ${toRate.length} · rejected ${rejectedCount} · unrated ${unrated.length}`)
  for (const coach of unrated.slice(0, 20)) console.log(`  ${coach.id}: ${failReasons.get(coach.id) ?? 'not rated'}`)

  const rows = selected.flatMap((coach) => {
    const record = ratingsById.get(coach.id)
    if (!record) return []
    const stature = Number(record.stature)
    return [
      {
        id: coach.id,
        name: coach.name?.known ?? coach.id,
        statureScore: record.statureScore,
        stature,
        statureStars: starsOf(stature),
      },
    ]
  })

  const price = await listPrice(model, fetchImpl)
  const cost = price ? costOf(usage, price) : null
  const totalTokens = usage.prompt_tokens + usage.completion_tokens
  console.log(`tokens: ${usage.prompt_tokens} prompt + ${usage.completion_tokens} completion = ${totalTokens}`)
  console.log(`cost at list price: ${price && cost !== null ? `$${cost.toFixed(4)}` : 'price unknown'}`)

  return { rows, tokens: usage, cost }
}

const isMain = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url : false
if (isMain) {
  const { flags } = args()
  const all = flags.has('all')
  const idsFlag = flags.get('ids')
  if (!all && typeof idsFlag !== 'string') {
    console.error('Usage: node scripts/rate-coach.ts --ids a,b,c | --all [--concurrency 8] [--batch 10]')
    process.exit(2)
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
  let batchSize: number | undefined
  const batchFlag = flags.get('batch')
  if (batchFlag !== undefined) {
    if (typeof batchFlag !== 'string' || !/^[0-9]+$/.test(batchFlag) || Number(batchFlag) < 1) {
      console.error('Usage: --batch takes a positive integer')
      process.exit(2)
    }
    batchSize = Number(batchFlag)
  }
  requireKey()
  const ids = typeof idsFlag === 'string' ? idsFlag.split(',').map((id) => id.trim()).filter(Boolean) : undefined
  await rateCoaches({ ids, all, concurrency, batchSize })
  process.exit(0)
}
