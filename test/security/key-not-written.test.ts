// Security test for THREAT-KEY: no published, research or output file holds an OpenRouter key or a Bearer token.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from '../../scripts/lib/almanac.ts'

function filesUnder(target: string): string[] {
  if (!fs.existsSync(target)) return []
  const stat = fs.statSync(target)
  if (stat.isFile()) return [target]
  if (!stat.isDirectory()) return []
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(target, entry.name)
    return entry.isDirectory() ? filesUnder(full) : [full]
  })
}

/** Scans the files under the given directories (or the given files) for an OpenRouter key or a Bearer token. */
export function scanKeyLeaks(paths: string[]): string[] {
  const failures: string[] = []
  for (const target of paths) {
    for (const file of filesUnder(target)) {
      let text: string
      try {
        text = fs.readFileSync(file, 'utf8')
      } catch {
        continue
      }
      const where = path.relative(ROOT, file) || file
      if (text.includes('sk-or-')) failures.push(`${where} contains sk-or-`)
      if (/Bearer\s+\S{32,}/.test(text)) failures.push(`${where} contains a Bearer token`)
    }
  }
  return failures
}

function scanTargets(): string[] {
  const outDir = path.join(ROOT, 'scripts', 'out')
  const outFiles = fs.existsSync(outDir)
    ? fs
        .readdirSync(outDir)
        .filter((name) => name.endsWith('.jsonl') || name.endsWith('.json'))
        .sort()
        .map((name) => path.join(outDir, name))
    : []
  return [
    path.join(ROOT, 'people'),
    path.join(ROOT, 'clubs'),
    path.join(ROOT, 'research'),
    path.join(ROOT, 'build'),
    path.join(ROOT, 'manifest.json'),
    ...outFiles,
  ]
}

test('THREAT-KEY: no people, club, research, build, manifest or output file holds an OpenRouter key or Bearer token', () => {
  const failures = scanKeyLeaks(scanTargets())
  assert.deepEqual(failures, [], failures.join('\n'))
})

test('THREAT-KEY: the scan detects a planted sk-or-test file in a temporary directory', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serie-b-key-scan-'))
  try {
    fs.writeFileSync(path.join(dir, 'leak.txt'), 'Authorization: Bearer sk-or-test\n')
    const failures = scanKeyLeaks([dir])
    assert.ok(
      failures.some((failure) => failure.includes('leak.txt') && failure.includes('sk-or-')),
      failures.join('\n'),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
