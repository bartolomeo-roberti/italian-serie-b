// Security test for THREAT-SOURCE: runs the SEC-001 check over the almanac on disk so every source entry is a
// Wikidata Q-number or a https Wikipedia link on en/it, with no other source type anywhere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ROOT, readAlmanac } from '../../scripts/lib/almanac.ts'
import { CHECKS } from '../checks/index.ts'

test('SEC-001: every source entry of every club and person is Wikidata or Wikipedia', () => {
  const almanac = readAlmanac(ROOT)
  const failures = CHECKS['SEC-001'](almanac)
  assert.deepEqual(failures, [], `SEC-001 failed:\n${failures.join('\n')}`)
})
