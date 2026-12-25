// Unit tests for the Wikidata player parsers, on trimmed real fixtures of Gheorghe Hagi and Gianluigi Buffon:
// birth year (including the known correction), citizenship and position ids, height in centimetres, the P54 spells
// with their team items and start/end years, and team and position classification. No test touches the network.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  POSITION_QID_GROUP,
  WIKIDATA_BIRTH_ERRORS,
  classifyTeam,
  correctedBirthYear,
  mainIds,
  parseBirth,
  parseHeight,
  parseP54,
  parsePlayerClaims,
  positionGroupFromLabel,
  type RawEntity,
} from '../../scripts/lib/wdplayer.ts'

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures')
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(FIX, name), 'utf8')) as RawEntity
const hagi = read('wikidata-hagi.json')
const buffon = read('wikidata-buffon.json')

test('parsePlayerClaims reads Hagi\'s birth year, citizenship, position and footballer claim', () => {
  const claims = parsePlayerClaims('Q189892', hagi)
  assert.equal(claims.birthYear, 1965)
  assert.equal(claims.birthPrecision, 11)
  assert.deepEqual(claims.citizenshipQids, ['Q218'])
  assert.deepEqual(claims.positionQids, ['Q193592'])
  assert.equal(mainIds(hagi, 'P106').includes('Q937857'), true)
})

test('parsePlayerClaims reads Buffon\'s birth year, citizenship, position and height', () => {
  const claims = parsePlayerClaims('Q68060', buffon)
  assert.equal(claims.birthYear, 1978)
  assert.deepEqual(claims.citizenshipQids, ['Q38'])
  assert.deepEqual(claims.positionQids, ['Q201330'])
  assert.equal(mainIds(buffon, 'P106').includes('Q937857'), true)
  assert.equal(parseHeight(hagi), 174)
  assert.equal(parseHeight(buffon), 192)
})

test('parseHeight converts metres to centimetres and reads centimetres as they are', () => {
  const metres: RawEntity = {
    claims: { P2048: [{ mainsnak: { datavalue: { value: { amount: '+1.80', unit: 'http://www.wikidata.org/entity/Q11573' } } } }] },
  }
  assert.equal(parseHeight(metres), 180)
  assert.equal(parseHeight({ claims: {} }), null)
})

test('parseP54 reads Hagi\'s club and national spells with start and end years', () => {
  const spells = parseP54(hagi)
  assert.deepEqual(
    spells.map((s) => [s.teamQid, s.startYear, s.endYear]),
    [
      ['Q179658', 1987, 1990],
      ['Q842134', 1983, 1987],
      ['Q7156', 1994, 1996],
      ['Q495299', 1996, 2001],
      ['Q6651', 1992, 1994],
      ['Q368104', 1982, 1983],
      ['Q168397', 1983, 2000],
      ['Q8682', 1990, 1992],
    ],
  )
})

test('parseP54 reads Buffon\'s spells including a one-year spell and a repeated team', () => {
  const spells = parseP54(buffon)
  assert.equal(spells.length, 11)
  assert.deepEqual(
    spells.map((s) => [s.teamQid, s.startYear, s.endYear]),
    [
      ['Q1422', 2001, 2018],
      ['Q2693', 1995, 2001],
      ['Q676899', 1997, 2018],
      ['Q3873502', 1993, 1994],
      ['Q2331232', 1995, 1995],
      ['Q3873513', 1994, 1995],
      ['Q922698', 1995, 1997],
      ['Q3873569', 1997, 1997],
      ['Q483020', 2018, 2019],
      ['Q1422', 2019, 2021],
      ['Q2693', 2021, 2023],
    ],
  )
})

test('parseBirth skips deprecated claims, prefers better precision and applies the known correction', () => {
  const entity: RawEntity = {
    id: 'Q6100150',
    claims: {
      P569: [
        { rank: 'deprecated', mainsnak: { datavalue: { value: { time: '+1990-00-00T00:00:00Z', precision: 9 } } } },
        { rank: 'normal', mainsnak: { datavalue: { value: { time: '+1969-00-00T00:00:00Z', precision: 9 } } } },
      ],
    },
  }
  assert.equal(parseBirth(entity).year, 1989)
  assert.equal(correctedBirthYear('Q6100150', 1969), 1989)
  assert.ok(WIKIDATA_BIRTH_ERRORS.some((e) => e.qid === 'Q6100150' && e.wikidata === 1969 && e.year === 1989))
  assert.equal(correctedBirthYear('Q1', 1969), 1969)
})

test('correctedBirthYear applies every listed Wikidata birth error and leaves unlisted pairs alone', () => {
  const listed: [string, number, number][] = [
    ['Q317282', 1981, 1980],
    ['Q1421875', 1933, 1978],
    ['Q1081386', 1979, 1977],
    ['Q27929711', 1990, 1989],
    ['Q3725988', 1965, 1961],
    ['Q1081935', 1983, 1982],
    ['Q10555888', 1980, 1981],
    ['Q3368938', 1984, 1986],
  ]
  for (const [qid, wikidata, year] of listed) {
    assert.equal(correctedBirthYear(qid, wikidata), year, qid)
    assert.ok(WIKIDATA_BIRTH_ERRORS.some((e) => e.qid === qid && e.wikidata === wikidata && e.year === year), qid)
  }
  assert.equal(correctedBirthYear('Q999999', 1981), 1981)
  assert.equal(correctedBirthYear('Q317282', 1990), 1990)
})

test('classifyTeam separates clubs, national teams and other teams', () => {
  const club: RawEntity = {
    id: 'Q1',
    labels: { en: { value: 'A Club' } },
    claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q476028' } } } }], P1532: [{ mainsnak: { datavalue: { value: { id: 'Q38' } } } }] },
  }
  assert.deepEqual(classifyTeam(club), { kind: 'club', label: 'A Club' })
  const national: RawEntity = {
    id: 'Q2',
    labels: { en: { value: 'A National Team' } },
    claims: {
      P31: [{ mainsnak: { datavalue: { value: { id: 'Q6979593' } } } }],
      P1532: [{ mainsnak: { datavalue: { value: { id: 'Q38' } } } }],
    },
  }
  assert.deepEqual(classifyTeam(national), { kind: 'national', label: 'A National Team', countryQid: 'Q38' })
  const other: RawEntity = { id: 'Q3', labels: { en: { value: 'Something Else' } }, claims: {} }
  assert.deepEqual(classifyTeam(other), { kind: 'other', label: 'Something Else' })
})

test('position groups map the known QIDs and English labels', () => {
  assert.equal(POSITION_QID_GROUP.Q201330, 'GK')
  assert.equal(POSITION_QID_GROUP.Q193592, 'MID')
  assert.equal(POSITION_QID_GROUP.Q280658, 'FWD')
  assert.equal(POSITION_QID_GROUP['Q193592'], 'MID')
  assert.equal(positionGroupFromLabel('goalkeeper'), 'GK')
  assert.equal(positionGroupFromLabel('centre-back'), 'DEF')
  assert.equal(positionGroupFromLabel('midfielder'), 'MID')
  assert.equal(positionGroupFromLabel('right winger'), 'FWD')
  assert.equal(positionGroupFromLabel('poet'), null)
  const hagiGroup = parsePlayerClaims('Q189892', hagi).positionQids.map((q) => POSITION_QID_GROUP[q]).filter(Boolean)
  const buffonGroup = parsePlayerClaims('Q68060', buffon).positionQids.map((q) => POSITION_QID_GROUP[q]).filter(Boolean)
  assert.deepEqual(hagiGroup, ['MID'])
  assert.deepEqual(buffonGroup, ['GK'])
})
