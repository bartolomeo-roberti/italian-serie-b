// Unit tests for the skin tone reader: an absent file is empty, a valid file is read by id, and an unknown tone or
// step throws naming the player id.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SKIN_STEPS, SKIN_TONES, readSkinToneFile } from '../../scripts/lib/skintone.ts'

test('readSkinToneFile returns an empty Map when the file is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skintone-'))
  try {
    assert.deepEqual(readSkinToneFile(path.join(dir, 'skin-tones.json')), new Map())
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readSkinToneFile reads a valid file by player id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skintone-'))
  try {
    const file = path.join(dir, 'skin-tones.json')
    fs.writeFileSync(
      file,
      JSON.stringify({
        'abate-1986': { tone: 'light', from: 'legends' },
        'rossi-1990': { tone: 'very-dark', from: 'owner' },
      }),
    )
    assert.deepEqual(
      readSkinToneFile(file),
      new Map([
        ['abate-1986', { tone: 'light', from: 'legends' }],
        ['rossi-1990', { tone: 'very-dark', from: 'owner' }],
      ]),
    )
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})

test('readSkinToneFile lists the five tones and five steps', () => {
  assert.deepEqual(SKIN_TONES, ['very-light', 'light', 'medium', 'dark', 'very-dark'])
  assert.deepEqual(SKIN_STEPS, ['legends', 'photo', 'model', 'nation', 'owner'])
})

test('readSkinToneFile throws naming the id for an unknown tone or step', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skintone-'))
  try {
    const file = path.join(dir, 'skin-tones.json')
    const write = (value: unknown) => fs.writeFileSync(file, JSON.stringify(value))

    write({ 'player-x': { tone: 'pale', from: 'photo' } })
    assert.throws(
      () => readSkinToneFile(file),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /player-x/)
        assert.match(error.message, /tone/)
        return true
      },
    )

    write({ 'player-y': { tone: 'dark', from: 'guess' } })
    assert.throws(
      () => readSkinToneFile(file),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /player-y/)
        assert.match(error.message, /from/)
        return true
      },
    )
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})
