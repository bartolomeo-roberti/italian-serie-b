// Wikidata player parsing adapted from the sibling almanac's factcheck helpers: birth year with known corrections,
// P54 spells with start/end years, position and citizenship ids, height, team classification and position groups.
// Pure functions over the raw entities; the paced fetch and cache live in wikidata.ts, tests run on fixtures.
import type { RawEntity as WikidataEntity } from './wikidata.ts'

export interface RawSnak {
  snaktype?: string
  datavalue?: { value?: any }
}
export interface RawClaim {
  id?: string
  rank?: string
  mainsnak?: RawSnak
  qualifiers?: Record<string, Array<{ datavalue?: { value?: any } }>>
}
export interface RawEntity extends Omit<WikidataEntity, 'claims'> {
  claims?: Record<string, RawClaim[]>
}

export type TeamKind = 'club' | 'national' | 'other'
export type PosGroup = 'GK' | 'DEF' | 'MID' | 'FWD'

export interface P54Entry {
  teamQid: string
  claimId: string
  startYear: number | null
  endYear: number | null
  rank: string
}

export interface PlayerClaims {
  qid: string
  birthYear: number | null
  birthPrecision: number | null
  birthRank: string | null
  birthClaimId: string | null
  p54: P54Entry[]
  positionQids: string[]
  citizenshipQids: string[]
}

/** A name folded for comparison: no accents, lowercase, single spaces. */
export function fold(s: unknown): string {
  if (s == null) return ''
  return String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** A birth date Wikidata holds wrongly: the year it gives, and the year the sources give. */
export const WIKIDATA_BIRTH_ERRORS: { qid: string; wikidata: number; year: number; why: string }[] = [
  { qid: 'Q6100150', wikidata: 1969, year: 1989, why: 'en, es and it Wikipedia give 14 October 1989; Wikidata P569 has 1969, and his senior career runs from 2008' },
  { qid: 'Q317282', wikidata: 1981, year: 1980, why: 'it.wikipedia gives 10 February 1980; Wikidata holds two birth claims of equal rank (1981 and 1980) and the first is read' },
  { qid: 'Q1421875', wikidata: 1933, year: 1978, why: 'it.wikipedia gives 28 September 1978; Wikidata holds two birth claims of equal rank (1933 and 1978) and the first is read' },
  { qid: 'Q1081386', wikidata: 1979, year: 1977, why: 'it.wikipedia gives 19 November 1977; Wikidata holds two birth claims of equal rank (1979 and 1977) and the first is read' },
  { qid: 'Q27929711', wikidata: 1990, year: 1989, why: 'it.wikipedia gives 24 September 1989; Wikidata holds two birth claims of equal rank (1990 and 1989) and the first is read' },
  { qid: 'Q3725988', wikidata: 1965, year: 1961, why: 'it.wikipedia gives 23 November 1961; Wikidata holds two birth claims of equal rank (1965 and 1961) and the first is read' },
  { qid: 'Q1081935', wikidata: 1983, year: 1982, why: 'it.wikipedia gives 17 November 1982; Wikidata holds two birth claims of equal rank (1983 and 1982) and the first is read' },
  { qid: 'Q10555888', wikidata: 1980, year: 1981, why: 'it.wikipedia gives 27 January 1981; Wikidata holds two birth claims of equal rank (1980 and 1981) and the first is read' },
  { qid: 'Q3368938', wikidata: 1984, year: 1986, why: 'it.wikipedia gives 3 October 1986; Wikidata holds two birth claims of equal rank (1984 and 1986) and the first is read' },
]

/** The year a Wikidata birth claim stands for: the sources' year when the claim is a known error, else the claim's. */
export function correctedBirthYear(qid: string | undefined, year: number | null): number | null {
  const known = WIKIDATA_BIRTH_ERRORS.find((entry) => entry.qid === qid && entry.wikidata === year)
  return known ? known.year : year
}

// Association-football club/team classes seen on real club entities; national sides are matched first.
export const CLUB_CLASS_QIDS = new Set(['Q476028', 'Q103229495'])
export const NATIONAL_CLASS_QIDS = new Set(['Q6979593', 'Q135408445', 'Q1194951'])

/** Fast-path position QIDs (their labels are stable); everything else is classified by fetched label. */
export const POSITION_QID_GROUP: Record<string, PosGroup> = {
  Q201330: 'GK',
  Q193592: 'MID',
  Q280658: 'FWD',
}

export const yearFromTime = (time: unknown): number | null => {
  if (typeof time !== 'string') return null
  const m = /^([+-])(\d{1,})-/.exec(time)
  if (!m) return null
  const y = Number(m[2])
  if (!Number.isFinite(y)) return null
  return m[1] === '-' ? -y : y
}

/** P569 to the best birth date: skip deprecated ranks, prefer 'preferred', then better precision. */
export function parseBirth(entity: RawEntity): {
  year: number | null
  precision: number | null
  rank: string | null
  claimId: string | null
} {
  const claims = entity.claims?.P569 ?? []
  let best: { year: number | null; precision: number | null; rank: string; claimId: string | null } | null = null
  for (const c of claims) {
    if (c.rank === 'deprecated') continue
    const v = c.mainsnak?.datavalue?.value
    if (!v || typeof v !== 'object') continue
    const year = yearFromTime((v as any).time)
    const precision = typeof (v as any).precision === 'number' ? (v as any).precision : null
    const cand = { year, precision, rank: c.rank ?? 'normal', claimId: c.id ?? null }
    if (!best) best = cand
    else {
      const rankScore = (r: string) => (r === 'preferred' ? 2 : r === 'normal' ? 1 : 0)
      if (rankScore(cand.rank) > rankScore(best.rank)) best = cand
      else if (rankScore(cand.rank) === rankScore(best.rank) && (cand.precision ?? 0) > (best.precision ?? 0)) best = cand
    }
  }
  if (!best) return { year: null, precision: null, rank: null, claimId: null }
  return { ...best, year: correctedBirthYear(entity.id, best.year) }
}

/** P54 to normalized membership entries with the P580/P582 years. */
export function parseP54(entity: RawEntity): P54Entry[] {
  const out: P54Entry[] = []
  for (const c of entity.claims?.P54 ?? []) {
    const teamQid = c.mainsnak?.datavalue?.value?.id
    if (typeof teamQid !== 'string') continue
    const startYear = yearFromTime(c.qualifiers?.P580?.[0]?.datavalue?.value?.time)
    const endYear = yearFromTime(c.qualifiers?.P582?.[0]?.datavalue?.value?.time)
    out.push({ teamQid, claimId: c.id ?? '', startYear, endYear, rank: c.rank ?? 'normal' })
  }
  return out
}

export function mainIds(entity: RawEntity, prop: string): string[] {
  const out: string[] = []
  for (const c of entity.claims?.[prop] ?? []) {
    if (c.rank === 'deprecated') continue
    const id = c.mainsnak?.datavalue?.value?.id
    if (typeof id === 'string') out.push(id)
  }
  return out
}

export function parsePlayerClaims(qid: string, entity: RawEntity): PlayerClaims {
  const b = parseBirth(entity)
  return {
    qid,
    birthYear: b.year,
    birthPrecision: b.precision,
    birthRank: b.rank,
    birthClaimId: b.claimId,
    p54: parseP54(entity),
    positionQids: [...new Set(mainIds(entity, 'P413'))],
    citizenshipQids: [...new Set(mainIds(entity, 'P27'))],
  }
}

/** P2048 in centimetres (metres are multiplied by 100), or null when absent or unreadable. */
export function parseHeight(entity: RawEntity): number | null {
  const claim = entity.claims?.P2048?.find((c) => c.rank !== 'deprecated')
  const value = claim?.mainsnak?.datavalue?.value
  if (!value || typeof value !== 'object') return null
  const amount = Number((value as any).amount)
  if (!Number.isFinite(amount)) return null
  const unit = String((value as any).unit ?? '')
  return Math.round(amount * (unit.endsWith('Q11573') ? 100 : 1))
}

/** Classify a team from P31 (instance of) and P1532 (country for sport). */
export function classifyTeam(entity: RawEntity): { kind: TeamKind; label: string; countryQid?: string } {
  const label = (entity.labels?.en ?? entity.labels?.mul ?? entity.labels?.it)?.value ?? entity.id ?? ''
  const p31 = new Set(mainIds(entity, 'P31'))
  const p1532 = mainIds(entity, 'P1532')
  const p17 = mainIds(entity, 'P17')
  const p31UnambiguousClub = p31.has('Q476028')
  const p31National = [...p31].some((q) => NATIONAL_CLASS_QIDS.has(q))
  if (p31National) return { kind: 'national', label, countryQid: p1532[0] ?? p17[0] }
  if (p1532.length > 0 && !p31UnambiguousClub) return { kind: 'national', label, countryQid: p1532[0] ?? p17[0] }
  if ([...p31].some((q) => CLUB_CLASS_QIDS.has(q))) return { kind: 'club', label }
  return { kind: 'other', label }
}

/** Classify a P413 position by its English label; unknown gives null. */
export function positionGroupFromLabel(label: string): PosGroup | null {
  const s = fold(label)
  if (!s) return null
  if (/goalkeeper|keeper/.test(s)) return 'GK'
  if (/forward|striker|winger|wing\b|attacker/.test(s)) return 'FWD'
  if (/midfield/.test(s)) return 'MID'
  if (/back|defender|defence|defense|libero|sweeper|fullback/.test(s)) return 'DEF'
  return null
}
