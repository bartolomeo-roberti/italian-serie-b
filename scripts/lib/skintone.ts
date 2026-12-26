// The format's five skin tones and the steps that settle them, and the reader of research/skin-tones.json.
import fs from 'node:fs'

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The format's five skin tones, in the format's order. */
export const SKIN_TONES: readonly string[] = ['very-light', 'light', 'medium', 'dark', 'very-dark']

/** The steps that settle a player's tone, in the order they answer. */
export const SKIN_STEPS: readonly string[] = ['legends', 'photo', 'model', 'nation', 'owner']

/** One player's skin tone in research/skin-tones.json, with the step that gave it. */
export interface SkinToneEntry {
  tone: string
  from: string
}

/** The skin tones file, by player id. */
export type SkinToneFile = Record<string, SkinToneEntry>

/** Reads the skin tones file; a missing file is empty, a malformed file or entry throws naming the id. */
export function readSkinToneFile(file: string): Map<string, SkinToneEntry> {
  const out = new Map<string, SkinToneEntry>()
  if (!fs.existsSync(file)) return out
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`skin tones file ${file}: not a JSON object`)
  for (const [id, raw] of Object.entries(parsed)) {
    const fail = (message: string): never => {
      throw new Error(`skin tone ${id}: ${message}`)
    }
    if (!isObject(raw)) fail('entry is not an object')
    const tone = raw.tone
    if (typeof tone !== 'string' || !SKIN_TONES.includes(tone)) {
      fail(`tone ${JSON.stringify(tone)} is not one of SKIN_TONES`)
    }
    const from = raw.from
    if (typeof from !== 'string' || !SKIN_STEPS.includes(from)) {
      fail(`from ${JSON.stringify(from)} is not one of SKIN_STEPS`)
    }
    out.set(id, { tone, from })
  }
  return out
}
