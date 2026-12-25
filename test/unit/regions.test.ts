// Unit tests for the macro-region mapping: every Italian region label in English belongs to north, centre or
// south-islands, and an unknown label is refused.
import test from 'node:test'
import assert from 'node:assert/strict'
import { macroRegion } from '../../scripts/lib/regions.ts'

const NORTH = [
  'Piedmont',
  'Aosta Valley',
  'Lombardy',
  'Liguria',
  'Trentino-Alto Adige',
  'South Tyrol',
  'Trentino',
  'Veneto',
  'Friuli Venezia Giulia',
  'Emilia-Romagna',
]
const CENTRE = ['Tuscany', 'Umbria', 'Marche', 'Lazio']
const SOUTH = [
  'Abruzzo',
  'Molise',
  'Campania',
  'Apulia',
  'Basilicata',
  'Calabria',
  'Sicily',
  'Sardinia',
]

test('northern regions map to north', () => {
  for (const label of NORTH) assert.equal(macroRegion(label), 'north', label)
})

test('central regions map to centre', () => {
  for (const label of CENTRE) assert.equal(macroRegion(label), 'centre', label)
})

test('southern and island regions map to south-islands', () => {
  for (const label of SOUTH) assert.equal(macroRegion(label), 'south-islands', label)
})

test('an unknown region label throws', () => {
  assert.throws(() => macroRegion('Atlantis'))
})
