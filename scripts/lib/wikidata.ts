// Wikidata items read through wbgetentities in batches of 50, cached one file per Q under
// scripts/out/cache/wikidata/<subdir>/<Q>.json. Every request goes through the shared paced Wikimedia client.
import fs from 'node:fs'
import path from 'node:path'
import { OUT } from './almanac.ts'
import { wikimedia } from './wikimedia.ts'

export interface RawClaim {
  rank?: string
  mainsnak?: {
    datavalue?: { value?: unknown }
  }
}

export interface RawEntity {
  id?: string
  labels?: Record<string, { value?: string }>
  claims?: Record<string, RawClaim[]>
  sitelinks?: Record<string, { title?: string }>
}

const API = 'https://www.wikidata.org/w/api.php'

export async function entities(qids: string[], props: string, subdir: string): Promise<Map<string, RawEntity>> {
  const dir = path.join(OUT, 'cache', 'wikidata', subdir)
  fs.mkdirSync(dir, { recursive: true })
  const out = new Map<string, RawEntity>()
  const missing: string[] = []
  for (const q of [...new Set(qids)]) {
    const file = path.join(dir, `${q}.json`)
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (raw && raw.missing === undefined) out.set(q, raw)
    } else {
      missing.push(q)
    }
  }
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50)
    const params = new URLSearchParams({
      action: 'wbgetentities',
      ids: batch.join('|'),
      props,
      languages: 'en|mul|it',
      ...(props.includes('sitelinks') ? { sitefilter: 'enwiki' } : {}),
      format: 'json',
    })
    const data = await wikimedia.getJson(`${API}?${params}`)
    const found = (data?.entities ?? {}) as Record<string, RawEntity & { missing?: string }>
    for (const [q, entity] of Object.entries(found)) {
      fs.writeFileSync(path.join(dir, `${q}.json`), JSON.stringify(entity))
      if (entity.missing === undefined) out.set(q, entity)
    }
    console.log(`wikidata ${subdir} batch ${i / 50 + 1}: ${batch.length} items`)
  }
  return out
}
