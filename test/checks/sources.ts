// Source security check (SEC-001): a source entry is either a Wikidata Q-number or a https Wikipedia link on en/it.
// No other type is allowed; this is the one implementation used by the conformance adapter and the security test.
import type { Doc } from '../../scripts/lib/almanac.ts'

const WIKIPEDIA_HOSTS = new Set(['en.wikipedia.org', 'it.wikipedia.org'])

/** SEC-001 for one `sources` entry: returns what is wrong, or an empty list when the entry is allowed. */
export function checkSourceEntry(entry: Doc): string[] {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['source entry is not an object']
  const reference = entry.reference
  if (entry.type === 'wikidata') {
    if (typeof reference !== 'string' || !/^Q[1-9][0-9]*$/.test(reference)) {
      return [`wikidata reference ${JSON.stringify(reference)} is not a Q-number`]
    }
    return []
  }
  if (entry.type === 'wikipedia') {
    if (typeof reference !== 'string') return ['wikipedia reference is not a string']
    let url: URL
    try {
      url = new URL(reference)
    } catch {
      return [`wikipedia reference ${JSON.stringify(reference)} is not a URL`]
    }
    if (url.protocol !== 'https:') return [`wikipedia reference ${JSON.stringify(reference)} is not https`]
    if (!WIKIPEDIA_HOSTS.has(url.hostname.toLowerCase())) {
      return [`wikipedia reference ${JSON.stringify(reference)} is not on en.wikipedia.org or it.wikipedia.org`]
    }
    if (url.pathname.length <= 1) return [`wikipedia reference ${JSON.stringify(reference)} names no page`]
    return []
  }
  return [`source type ${JSON.stringify(entry.type)} is not wikidata or wikipedia`]
}
