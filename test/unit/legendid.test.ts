// Unit tests for the legend id reuse helper: a legend id is reused only when the year it ends in is the birth year,
// with an optional trailing collision suffix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reusableLegendId } from '../../scripts/lib/almanac.ts'

test('reusableLegendId reuses an id only when its year is the birth year', () => {
  assert.equal(reusableLegendId('handanovic-1985', 1984), undefined)
  assert.equal(reusableLegendId('handanovic-1985', 1985), 'handanovic-1985')
  assert.equal(reusableLegendId('luca-rossi-1980-2', 1980), 'luca-rossi-1980-2')
  assert.equal(reusableLegendId('franco-1976', 1977), undefined)
  assert.equal(reusableLegendId(undefined, 1985), undefined)
})
