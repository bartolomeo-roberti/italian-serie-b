// The Serie B rating scale: the sub-attribute ladder and the stature scale (SS), relative to the players who have
// played in Serie B since 1948-49. The text blocks are built from the structured arrays so the two cannot drift.
import { CATEGORY_GROUPS } from './dna.ts'

interface StarLevel {
  star: number
  meaning: string
}

// ★ 0.5–7.0 in half-steps, relative to the players who have played in Serie B since 1948.
export const STAR_LADDER: StarLevel[] = [
  { star: 7.0, meaning: 'the best Serie B has had at this skill' },
  { star: 6.5, meaning: 'outstanding, the best of the league in his years' },
  { star: 6.0, meaning: 'elite at it for Serie B, stands out in the whole league' },
  { star: 5.5, meaning: 'clearly above a Serie B starter' },
  { star: 5.0, meaning: 'a strength, a good Serie B starter at it' },
  { star: 4.5, meaning: 'reliable at Serie B level' },
  { star: 4.0, meaning: 'the level of an average Serie B starter at it' },
  { star: 3.5, meaning: 'squad-player level' },
  { star: 3.0, meaning: 'weak for a Serie B player' },
  { star: 2.5, meaning: 'bench-player level' },
  { star: 2.0, meaning: 'poor' },
  { star: 1.5, meaning: 'very poor' },
  { star: 1.0, meaning: 'barely does it' },
  { star: 0.5, meaning: 'absent' },
]

interface SsLevel {
  ss: number
  meaning: string
  refs?: string
}

// Stature 1–7 in half-steps, prime-peak quality relative to everyone who has played in Serie B since 1948-49.
export const SS_SCALE: SsLevel[] = [
  {
    ss: 7.0,
    meaning: 'world-class: among the best players in the world of his time wherever he played, only the few who passed through Serie B',
    refs: 'GK Buffon (Juventus 2006-07) · FW Del Piero (Juventus 2006-07) · MF Nedvěd (Juventus 2006-07) · FW Trezeguet (Juventus 2006-07)',
  },
  {
    ss: 6.5,
    meaning: 'international star: dominant in Serie B, or for years a Serie A or European starter with national-team caps',
    refs: 'FW Toni (Palermo 2003-04) · DF Chiellini (Livorno, Juventus 2006-07) · FW Dybala (Palermo 2012-13)',
  },
  {
    ss: 6.0,
    meaning: "the best player of a promotion side or the league's top scorer of his season",
    refs: 'FW Immobile (Pescara 2011-12) · MF Verratti (Pescara 2011-12) · FW Pazzini (Verona 2007-08)',
  },
  {
    ss: 5.5,
    meaning: "one of the league's best players of his years: key player of a promotion side or a top-three scorer",
    refs: 'FW Dionisi (Frosinone) · FW Cacia (Piacenza) · FW Palanca (Catanzaro)',
  },
  {
    ss: 5.0,
    meaning: "a leading starter of a good Serie B side for years, or the league's top scorer of his era",
    refs: 'FW Gibellini (SPAL) · FW Coda (Salernitana) · FW Tavano (Empoli)',
  },
  {
    ss: 4.5,
    meaning: 'a regular starter at a top-half Serie B side for many seasons',
    refs: 'DF Cagni (Brescia, 16 seasons) · GK Zunico (Cosenza)',
  },
  {
    ss: 4.0,
    meaning: 'a regular starter of Serie B clubs over several seasons',
    refs: 'DF Ottoni (Padova) · GK R. Sorrentino (Catania)',
  },
  { ss: 3.5, meaning: 'a starter in some seasons and a rotation player in others' },
  { ss: 3.0, meaning: 'a rotation or specialist player, about a third of the games' },
  {
    ss: 2.5,
    meaning: 'a bench player, a few appearances a season',
    refs: 'MF Dantoni (Frosinone) · GK Santoni (Palermo)',
  },
  {
    ss: 2.0,
    meaning: 'a handful of appearances in his whole Serie B career',
    refs: 'DF Coda (Pescara) · GK A. Sorrentino (Padova)',
  },
  { ss: 1.5, meaning: "one or two appearances, below the league's level" },
  { ss: 1.0, meaning: "one or two appearances, below the league's level" },
]

function fmtStar(l: StarLevel): string {
  return `- ${l.star.toFixed(1)} = ${l.meaning}`
}

function fmtSs(l: SsLevel): string {
  return `- ${l.ss.toFixed(1)} = ${l.meaning}${l.refs ? ` [${l.refs}]` : ''}`
}

// Prompt-injectable ★ ladder. Built from STAR_LADDER so text and data cannot drift.
export const STAR_LADDER_TEXT = [
  'Sub-attribute ladder (one skill, one number, the same for everyone; relative to the players who have played in Serie B since 1948):',
  ...STAR_LADDER.map(fmtStar),
].join('\n')

// Prompt-injectable stature scale. Built from SS_SCALE so text and data cannot drift.
export const SS_SCALE_TEXT = [
  'Stature (SS 1–7, half steps), prime-peak quality of a player as measured against everyone who has played in Serie B since 1948-49, role-aware (a 7 winger and a 7 centre-back have different profiles); judged on what he could do at his apex, not fame or club size. The ratings must use the whole range.',
  'Levels with their anchor players (each anchor is a real player of this almanac; the refs name role, name and the club or season that fits the level):',
  ...SS_SCALE.map(fmtSs),
].join('\n')

// A keeper's six core keeping skills sit on the keeping level that follows his stature on this scale.
export const GK_CORE = ['reflexes', 'shotStopping', 'handling', 'aerialCommand', 'gkPositioning', 'oneOnOnes'] as const

// Core mean of the official almanac's keepers by stature (3.5 to 7); the line from (1, 1) to (3.5, 5.1) is this
// almanac's own, since the official one has no keeper below 3.5.
export const GK_KEEPING_KNOTS: readonly (readonly [number, number])[] = [
  [1, 1],
  [3.5, 5.1],
  [4, 5.5],
  [4.5, 5.7],
  [5, 6],
  [5.5, 6.25],
  [6, 6.35],
  [6.5, 6.7],
  [7, 6.9],
]

/** A keeper's keeping level in stars: piecewise-linear through GK_KEEPING_KNOTS, clamped below 1 and above 7. */
export const gkKeepingForStature = (stature: number): number => {
  if (stature < 1) return Math.max(0.5, stature)
  if (stature > 7) return GK_KEEPING_KNOTS[GK_KEEPING_KNOTS.length - 1][1]
  for (let i = 1; i < GK_KEEPING_KNOTS.length; i++) {
    const [x1, y1] = GK_KEEPING_KNOTS[i]
    if (stature <= x1) {
      const [x0, y0] = GK_KEEPING_KNOTS[i - 1]
      return y0 + ((stature - x0) / (x1 - x0)) * (y1 - y0)
    }
  }
  return GK_KEEPING_KNOTS[GK_KEEPING_KNOTS.length - 1][1]
}

const GK_TEN: readonly string[] = CATEGORY_GROUPS.goalkeeping
const EPS = 1e-9
const clampStar = (v: number) => Math.max(0.5, Math.min(7, v))
const onGrid = (v: unknown, lo: number): v is number => typeof v === 'number' && v >= lo && v <= 7 && Number.isInteger(v * 2)

/** The mean of the six core keeping attributes, or null when one is missing. */
function keepingOf(k: Record<string, unknown>): number | null {
  const vals = GK_CORE.map((a) => k[a])
  if (!vals.every((v): v is number => typeof v === 'number')) return null
  return vals.reduce((a, b) => a + b, 0) / vals.length
}

/**
 * The ten goalkeeping attributes moved together by the fewest half-steps that bring the mean of the six core into the band
 * from a quarter of a star under `gkKeepingForStature(lo)` to a quarter over `gkKeepingForStature(hi)` (or closest to it),
 * each held between 0.5 and 7.0. A shape already in the band does not move.
 */
export function levelTo(attrs: Record<string, number>, lo: number, hi = lo): Record<string, number> {
  const bottom = gkKeepingForStature(lo) - 0.25, top = gkKeepingForStature(hi) + 0.25
  let best: { dist: number; out: Record<string, number> } | null = null
  for (let k = 0; k <= 26; k++) {
    for (const step of k === 0 ? [0] : [k, -k]) {
      const out = Object.fromEntries(GK_TEN.map((a) => [a, clampStar(attrs[a] + step * 0.5)]))
      const m = keepingOf(out) ?? 0
      const dist = m < bottom - EPS ? bottom - m : m > top + EPS ? m - top : 0
      if (!best || dist < best.dist - EPS) best = { dist, out }
    }
    if (best && best.dist === 0) break
  }
  return best!.out
}

/**
 * A keeper's ten goalkeeping attributes set on `gkKeepingForStature(stature)` by `levelTo`. Returns the ten, or nothing
 * when the stature is off the 1–7 half-step grid or one of the ten is missing or off the 0.5–7.0 grid: a value out of
 * range is left for the validation to refuse, never clamped onto the scale here.
 */
export function levelKeeper(row: Record<string, unknown>, stature: unknown): Record<string, number> {
  if (!onGrid(stature, 1) || !GK_TEN.every((a) => onGrid(row[a], 0.5))) return {}
  return levelTo(Object.fromEntries(GK_TEN.map((a) => [a, row[a] as number])), stature)
}

// The anchor persons of the scale, by id, with their intended stature in stars.
export const ANCHORS: { id: string; stature: number }[] = [
  { id: 'buffon-1978', stature: 7.0 },
  { id: 'del-piero-1974', stature: 7.0 },
  { id: 'nedved-1972', stature: 7.0 },
  { id: 'david-trezeguet-1977', stature: 7.0 },
  { id: 'chiellini-1984', stature: 6.5 },
  { id: 'luca-toni-1977', stature: 6.5 },
  { id: 'paulo-dybala-1993', stature: 6.5 },
  { id: 'ciro-immobile-1990', stature: 6.0 },
  { id: 'verratti-1992', stature: 6.0 },
  { id: 'pazzini-1984', stature: 6.0 },
  { id: 'federico-dionisi-1987', stature: 5.5 },
  { id: 'daniele-cacia-1983', stature: 5.5 },
  { id: 'massimo-palanca-1953', stature: 5.5 },
  { id: 'mauro-gibellini-1953', stature: 5.0 },
  { id: 'massimo-coda-1988', stature: 5.0 },
  { id: 'tavano-1979', stature: 5.0 },
  { id: 'luigi-cagni-1950', stature: 4.5 },
  { id: 'giacomo-zunico-1960', stature: 4.5 },
  { id: 'claudio-ottoni-1960', stature: 4.0 },
  { id: 'roberto-sorrentino-1955', stature: 4.0 },
  { id: 'david-dantoni-1979', stature: 2.5 },
  { id: 'nicola-santoni-1979', stature: 2.5 },
  { id: 'coda-1985', stature: 2.0 },
  { id: 'alessandro-sorrentino-2002', stature: 2.0 },
]
