// Security test for THREAT-IDENTITY: the manifest names only the allowed author and the shared Wikimedia
// User-Agent is the generic one, with no email or personal name in it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../../scripts/lib/almanac.ts'
import { USER_AGENT } from '../../scripts/lib/wikimedia.ts'

test('manifest authors are exactly bartolomeo-roberti', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.authors, ['bartolomeo-roberti'])
})

test('USER_AGENT is the generic research agent and carries no email', () => {
  assert.match(USER_AGENT, /^serie-b-almanac-research\/1\.0 \(football almanac research\)$/)
  assert.ok(!USER_AGENT.includes('@'), `USER_AGENT carries an email: ${USER_AGENT}`)
})
