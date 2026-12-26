// One call to a model through OpenRouter. The key is the author's own, read from OPENROUTER_API_KEY and never written
// anywhere; the model is LLM_MODEL (deepseek/deepseek-v4.1-flash-1214 by default), or the one a script names.
import { parseJsonArray } from './llm-json.ts'

export const LLM_MODEL = process.env.LLM_MODEL || 'deepseek/deepseek-v4.1-flash-1214'
const DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1214'
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 300_000

export interface Usage {
  prompt_tokens: number
  completion_tokens: number
}

interface Price {
  inPerM: number
  outPerM: number
}

interface AskOptions {
  model?: string
  temperature?: number
  maxTokens?: number
}

interface AskResult {
  text: string
  usage: Usage
}

export function requireKey(): void {
  if (!process.env.OPENROUTER_API_KEY) {
    console.error('OPENROUTER_API_KEY is not set: export your own OpenRouter key in this shell first.')
    process.exit(2)
  }
}

/** An error message with the key and any request headers removed. */
function errorText(e: unknown): string {
  const name = e instanceof Error ? e.name : 'Error'
  const raw = e instanceof Error ? e.message : String(e)
  const key = process.env.OPENROUTER_API_KEY
  let message = key ? raw.split(key).join('[redacted]') : raw
  message = message.replace(/Authorization\s*:\s*[^\n]*/gi, '[redacted]')
  message = message.replace(/Bearer\s+\S+/gi, '[redacted]')
  return `${name}: ${message}`.slice(0, 120)
}

/** The model's answer as text and token usage, or null when the call fails. */
export async function ask(
  prompt: string,
  options: AskOptions = {},
  fetchImpl: typeof fetch = fetch,
): Promise<AskResult | null> {
  try {
    const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model ?? (process.env.LLM_MODEL || DEFAULT_MODEL),
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 32000,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error(`  OpenRouter ${res.status}`)
      return null
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]
      usage?: { prompt_tokens?: unknown; completion_tokens?: unknown }
    }
    const text = data.choices?.[0]?.message?.content
    if (data.choices?.[0]?.finish_reason === 'length') console.error('  answer cut at max_tokens')
    if (typeof text !== 'string') return null
    const promptTokens =
      typeof data.usage?.prompt_tokens === 'number' && Number.isFinite(data.usage.prompt_tokens)
        ? data.usage.prompt_tokens
        : 0
    const completionTokens =
      typeof data.usage?.completion_tokens === 'number' && Number.isFinite(data.usage.completion_tokens)
        ? data.usage.completion_tokens
        : 0
    return { text, usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens } }
  } catch (e) {
    console.error(`  call failed: ${errorText(e)}`)
    return null
  }
}

/** The search-grounded model's answer, with the URLs it cited, or null when the call fails or the text is empty. */
export async function askSonar(
  prompt: string,
  options: { model?: string; maxTokens?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; sources: string[]; usage: Usage } | null> {
  try {
    const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model ?? (process.env.SONAR_MODEL || 'perplexity/sonar-pro'),
        temperature: 0.1,
        max_tokens: options.maxTokens ?? 1500,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error(`  OpenRouter ${res.status}`)
      return null
    }
    const data = (await res.json()) as {
      choices?: {
        message?: { content?: unknown; annotations?: unknown }
        finish_reason?: unknown
      }[]
      citations?: unknown
      usage?: { prompt_tokens?: unknown; completion_tokens?: unknown }
    }
    const text = data.choices?.[0]?.message?.content
    if (data.choices?.[0]?.finish_reason === 'length') console.error('  answer cut at max_tokens')
    if (typeof text !== 'string' || text.trim() === '') return null
    const sources: string[] = []
    const addSource = (value: unknown) => {
      if (typeof value === 'string' && value && !sources.includes(value)) sources.push(value)
    }
    const annotations = data.choices?.[0]?.message?.annotations
    if (Array.isArray(annotations)) {
      for (const annotation of annotations) {
        if (annotation && typeof annotation === 'object') addSource((annotation as { url_citation?: { url?: unknown } }).url_citation?.url)
      }
    }
    if (Array.isArray(data.citations)) {
      for (const citation of data.citations) {
        if (typeof citation === 'string') addSource(citation)
        else if (citation && typeof citation === 'object') addSource((citation as { url?: unknown }).url)
      }
    }
    const promptTokens =
      typeof data.usage?.prompt_tokens === 'number' && Number.isFinite(data.usage.prompt_tokens)
        ? data.usage.prompt_tokens
        : 0
    const completionTokens =
      typeof data.usage?.completion_tokens === 'number' && Number.isFinite(data.usage.completion_tokens)
        ? data.usage.completion_tokens
        : 0
    return { text, sources, usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens } }
  } catch (e) {
    console.error(`  call failed: ${errorText(e)}`)
    return null
  }
}

export async function askArray(
  prompt: string,
  options: AskOptions = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ answer: unknown[]; usage: Usage } | null> {
  const result = await ask(prompt, options, fetchImpl)
  if (!result) return null
  const answer = parseJsonArray(result.text)
  return answer ? { answer, usage: result.usage } : null
}

/** The model's list price in dollars per million tokens, or null when the public list has no price for it. */
export async function listPrice(model: string, fetchImpl: typeof fetch = fetch): Promise<Price | null> {
  try {
    const res = await fetchImpl('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      data?: { id?: unknown; pricing?: { prompt?: unknown; completion?: unknown } }[]
    }
    const found = (data.data ?? []).find((entry) => entry && entry.id === model)
    if (!found) return null
    const prompt = Number(found.pricing?.prompt)
    const completion = Number(found.pricing?.completion)
    if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null
    return { inPerM: prompt * 1_000_000, outPerM: completion * 1_000_000 }
  } catch {
    return null
  }
}

/** The cost in dollars of a usage at a list price. */
export function costOf(usage: Usage, price: Price): number {
  return (usage.prompt_tokens * price.inPerM + usage.completion_tokens * price.outPerM) / 1_000_000
}
