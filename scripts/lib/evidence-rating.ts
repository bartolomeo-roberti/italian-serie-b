// Evidence-based ratings: the seeded outfield goalkeeping value used by ratingsOf.
import { createHash } from 'node:crypto'

/** An outfield player's goalkeeping value: a seeded draw of 7, 23 or 42 (0.5, 1.0 or 1.5 stars). */
export function outfieldKeepingValue(id: string, attr: string): number {
  const u = createHash('sha256').update(`${id}:${attr}`).digest().readUInt32BE(0) / 2 ** 32
  if (u < 0.60) return 7
  if (u < 0.85) return 23
  return 42
}
