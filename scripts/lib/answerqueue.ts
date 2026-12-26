// Runs a queue of search-and-judge lines with bounded concurrency, one retry per call and resume by key.
import { parseJsonObject } from './llm-json.ts'
import { sleep as realSleep } from './almanac.ts'
import type { QueueLine } from './coachqueue.ts'

export interface Usage {
  prompt_tokens: number
  completion_tokens: number
}

export interface AnswerRow {
  key: string
  answer: Record<string, unknown>
  sources: string[]
  sonarText: string
}

export interface AnswerDeps {
  sonar(prompt: string): Promise<{ text: string; sources: string[]; usage: Usage } | null>
  judge(prompt: string): Promise<{ text: string; usage: Usage } | null>
  append(row: AnswerRow): void
  log(line: string): void
  sleep?: (ms: number) => Promise<void>
}

const RETRY_DELAY_MS = 1500

const addUsage = (total: Usage, usage: Usage | undefined): void => {
  if (!usage) return
  if (typeof usage.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens)) {
    total.prompt_tokens += usage.prompt_tokens
  }
  if (typeof usage.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens)) {
    total.completion_tokens += usage.completion_tokens
  }
}

/** Answers the pending lines, appends each success and returns the counts and summed usage. */
export async function answerQueue(
  lines: readonly QueueLine[],
  done: ReadonlySet<string>,
  deps: AnswerDeps,
  options: { concurrency: number; limit?: number },
) {
  const sleepFn = deps.sleep ?? realSleep
  const finished = new Set(done)
  const pending = lines.filter((line) => !finished.has(line.key))
  let skipped = lines.length - pending.length
  const limit = options.limit === undefined ? pending.length : Math.max(0, Math.floor(options.limit))
  const selected = pending.slice(0, limit)
  const concurrency = Math.max(1, Math.floor(options.concurrency))
  const sonarUsage: Usage = { prompt_tokens: 0, completion_tokens: 0 }
  const judgeUsage: Usage = { prompt_tokens: 0, completion_tokens: 0 }
  let failed = 0
  let sonarCalls = 0

  const sonarOnce = async (prompt: string) => {
    sonarCalls++
    const result = await deps.sonar(prompt)
    if (result) addUsage(sonarUsage, result.usage)
    return result
  }

  const judgeOnce = async (prompt: string) => {
    const result = await deps.judge(prompt)
    if (result) addUsage(judgeUsage, result.usage)
    return result
  }

  const processLine = async (line: QueueLine): Promise<void> => {
    if (finished.has(line.key)) {
      skipped++
      return
    }
    let sonar = await sonarOnce(line.search)
    if (!sonar) {
      await sleepFn(RETRY_DELAY_MS)
      sonar = await sonarOnce(line.search)
    }
    if (!sonar) {
      failed++
      deps.log(`FAILED ${line.key}: no search answer`)
      return
    }
    const prompt = `${line.judge}\n\nEvidence:\n${sonar.text}`
    let judged = await judgeOnce(prompt)
    if (!judged) {
      await sleepFn(RETRY_DELAY_MS)
      judged = await judgeOnce(prompt)
    }
    if (!judged) {
      failed++
      deps.log(`FAILED ${line.key}: no judge answer`)
      return
    }
    const answer = parseJsonObject(judged.text)
    if (!answer) {
      failed++
      deps.log(`FAILED ${line.key}: judge answer is not a JSON object`)
      return
    }
    deps.append({ key: line.key, answer, sources: sonar.sources, sonarText: sonar.text })
    finished.add(line.key)
  }

  let next = 0
  const worker = async () => {
    while (true) {
      const index = next++
      if (index >= selected.length) return
      await processLine(selected[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, () => worker()))

  return { done: finished, skipped, failed, sonarCalls, sonarUsage, judgeUsage }
}
