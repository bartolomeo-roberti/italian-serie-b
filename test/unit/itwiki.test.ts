// Unit tests for the Italian Wikipedia parsers: the participants table, the club-season roster and statistics
// blocks, and the attachment of statistics to roster entries, all on the real 1993-94 fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseParticipants, parseRoster, parseStats, matchStats, clubPageCandidates } from '../../scripts/lib/itwiki.ts'

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures')
const read = (name: string) => fs.readFileSync(path.join(FIX, name), 'utf8')
const participants = read('serie-b-1993-94.participants.wiki')
const brescia = read('brescia-1993-94.wiki')
const fiorentina = read('fiorentina-1993-94.wiki')
const participants2025 = read('serie-b-2025-26.participants.wiki')
const catanzaro2025 = read('catanzaro-2025-26.stats.wiki')
const bari2025 = read('bari-2025-26.stats.wiki')
const arezzo1971 = read('arezzo-1971-72.stats.wiki')

test('parseParticipants reads the 20 clubs of 1993-94, each with a details page', () => {
  const rows = parseParticipants(participants)
  assert.equal(rows.length, 20)
  for (const row of rows) assert.ok(row.page, `no page for ${row.key}`)
  assert.ok(rows.every((row) => row.key !== '}'))
  assert.deepEqual(rows.find((row) => row.key === 'Calcio Brescia'), {
    key: 'Calcio Brescia',
    page: 'Brescia Calcio 1993-1994',
  })
  assert.deepEqual(rows.find((row) => row.key === 'Calcio Vicenza'), {
    key: 'Calcio Vicenza',
    page: 'Vicenza Calcio 1993-1994',
  })
  assert.equal(rows[0].key, 'Calcio Acireale')
  assert.equal(rows[0].page, 'Associazione Sportiva Acireale 1993-1994')
})

test('parseParticipants reads a club template written with a lowercase name as the same key', () => {
  const wikitext = '== Squadre partecipanti ==\n{|\n|-\n|{{calcio Novara|N}}\n|[[Novara 1952-1953|dettagli]]\n|-\n|{{Calcio Padova|N}}\n|}\n'
  assert.deepEqual(parseParticipants(wikitext), [
    { key: 'Calcio Novara', page: 'Novara 1952-1953' },
    { key: 'Calcio Padova', page: null },
  ])
})

test('parseParticipants returns an empty list when the section or table is absent', () => {
  assert.deepEqual(parseParticipants('== Altro ==\ntext'), [])
})

test('parseParticipants reads the 2025-26 layout with italic markup around dettagli', () => {
  const rows = parseParticipants(participants2025)
  assert.equal(rows.length, 20)
  for (const row of rows) assert.ok(row.page, `no page for ${row.key}`)
  assert.equal(rows.find((row) => row.key === 'Calcio Avellino')?.page, 'Unione Sportiva Avellino 1912 2025-2026')
})

test('parseRoster reads links, names, roles and nations, and normalises nation names', () => {
  const roster = parseRoster(brescia)
  const hagi = roster.find((p) => p.name === 'Gheorghe Hagi')
  assert.deepEqual(hagi, { title: 'Gheorghe Hagi', name: 'Gheorghe Hagi', role: 'C', nation: 'ROU' })

  const giunta = roster.find((p) => p.name === 'Salvatore Giunta')
  assert.deepEqual(giunta, {
    title: 'Salvatore Giunta (calciatore)',
    name: 'Salvatore Giunta',
    role: 'C',
    nation: 'ITA',
  })

  const torchio = roster.find((p) => p.name === 'Roberto Torchio')
  assert.deepEqual(torchio, { title: null, name: 'Roberto Torchio', role: 'C', nation: 'ITA' })
})

test('parseRoster handles the Fiorentina fixture and ignores extra parameters', () => {
  const roster = parseRoster(fiorentina)
  const batistuta = roster.find((p) => p.name === 'Gabriel Batistuta')
  assert.deepEqual(batistuta, { title: 'Gabriel Batistuta', name: 'Gabriel Batistuta', role: 'A', nation: 'ARG' })
  const iachini = roster.find((p) => p.name === 'Giuseppe Iachini')
  assert.equal(iachini?.role, 'C')
  const sacchini = roster.find((p) => p.name === 'Edoardo Sacchini')
  assert.equal(sacchini?.title, null)
})

test('parseStats reads Serie B appearances, goals and goalkeeper goals conceded', () => {
  const stats = parseStats(brescia)
  assert.ok(stats)
  assert.deepEqual(stats.find((s) => s.title === 'Gheorghe Hagi'), {
    title: 'Gheorghe Hagi',
    name: 'Gheorghe Hagi',
    apps: 30,
    goals: 9,
    conceded: null,
  })
  assert.deepEqual(stats.find((s) => s.title === 'Nello Cusin'), {
    title: 'Nello Cusin',
    name: 'Nello Cusin',
    apps: 22,
    goals: null,
    conceded: 31,
  })
  assert.deepEqual(stats.find((s) => s.title === 'Salvatore Giunta (calciatore)'), {
    title: 'Salvatore Giunta (calciatore)',
    name: 'Salvatore Giunta',
    apps: 27,
    goals: 2,
    conceded: null,
  })
  const passiatore = stats.find((s) => s.name === 'F. Passiatore')
  assert.equal(passiatore?.title, null)
  assert.equal(passiatore?.apps, 1)
  assert.equal(passiatore?.goals, 0)
})

test('parseStats reads the Fiorentina fixture and ignores the second competition', () => {
  const stats = parseStats(fiorentina)
  assert.ok(stats)
  assert.deepEqual(stats.find((s) => s.title === 'Gabriel Batistuta'), {
    title: 'Gabriel Batistuta',
    name: 'Gabriel Batistuta',
    apps: 26,
    goals: 16,
    conceded: null,
  })
  const toldo = stats.find((s) => s.title === 'Francesco Toldo')
  assert.equal(toldo?.apps, 33)
  assert.equal(toldo?.goals, null)
  assert.equal(toldo?.conceded, 14)
  const baiano = stats.find((s) => s.title === 'Francesco Baiano')
  assert.equal(baiano?.apps, 11)
  assert.equal(baiano?.goals, 4)
  assert.equal(baiano?.conceded, null)
})

test('parseStats returns null when Competizione1 is not Serie B', () => {
  const other = brescia.replace('| Competizione1 = Serie B', '| Competizione1 = Coppa Italia')
  assert.equal(parseStats(other), null)
  assert.equal(parseStats('== Rosa ==\n'), null)
})

test('parseStats reads the 1971-72 layout with a named C=no before the values', () => {
  const stats = parseStats(arezzo1971)
  assert.ok(stats)
  assert.deepEqual(stats.find((s) => s.title === 'Lorenzo Barlassina'), {
    title: 'Lorenzo Barlassina',
    name: 'Lorenzo Barlassina',
    apps: 34,
    goals: 4,
    conceded: null,
  })
  assert.deepEqual(stats.find((s) => s.title === 'Avelino Moriggi'), {
    title: 'Avelino Moriggi',
    name: 'Avelino Moriggi',
    apps: 26,
    goals: null,
    conceded: 20,
  })
})

test('parseStats reads the 2025-26 layout with lowercase sortname and zero goals', () => {
  const stats = parseStats(catanzaro2025)
  assert.ok(stats)
  assert.deepEqual(stats.find((s) => s.title === 'Davide Bettella'), {
    title: 'Davide Bettella',
    name: 'Davide Bettella',
    apps: 8,
    goals: 0,
    conceded: null,
  })
  const alesi = stats.find((s) => s.name === 'G. Alesi')
  assert.equal(alesi?.title, null)
  assert.equal(alesi?.apps, 2)
  assert.equal(alesi?.goals, 0)
})

test('parseStats reads the 2025-26 layout with refs between templates and plus values', () => {
  const stats = parseStats(bari2025)
  assert.ok(stats)
  assert.deepEqual(stats.find((s) => s.title === 'Federico Artioli'), {
    title: 'Federico Artioli',
    name: 'Federico Artioli',
    apps: 11,
    goals: 1,
    conceded: null,
  })
  const cerofolini = stats.find((s) => s.title === 'Michele Cerofolini')
  assert.equal(cerofolini?.apps, 37)
  assert.equal(cerofolini?.goals, null)
  assert.equal(cerofolini?.conceded, 58)
  assert.deepEqual(stats.find((s) => s.title === 'Nicola Bellomo (calciatore)'), {
    title: 'Nicola Bellomo (calciatore)',
    name: 'Nicola Bellomo',
    apps: 13,
    goals: 2,
    conceded: null,
  })
})

test('matchStats attaches by title and falls back to the accent-folded full name', () => {
  const roster = parseRoster(brescia)
  const stats = parseStats(brescia)
  assert.ok(stats)
  const rows = matchStats(roster, stats)
  assert.equal(rows.length, roster.length)

  const hagi = rows.find((p) => p.name === 'Gheorghe Hagi')
  assert.equal(hagi?.apps, 30)
  assert.equal(hagi?.goals, 9)
  assert.equal(hagi?.conceded, null)

  const cusin = rows.find((p) => p.name === 'Nello Cusin')
  assert.equal(cusin?.apps, 22)
  assert.equal(cusin?.goals, null)
  assert.equal(cusin?.conceded, 31)

  const unmatched = rows.find((p) => p.name === 'Roberto Torchio')
  assert.equal(unmatched?.apps, null)
  assert.equal(unmatched?.goals, null)
  assert.equal(unmatched?.conceded, null)
})

test('matchStats falls back to folded name equality when titles differ or are null', () => {
  const roster = [
    { title: 'Ioan Sabău (calciatore)', name: 'Ioan Sabău', role: 'C', nation: 'ROU' },
    { title: null, name: 'Marco Rossi', role: 'D', nation: 'ITA' },
  ]
  const stats = [
    { title: 'Ioan Sabau', name: 'Ioan Sabau', apps: 25, goals: 6, conceded: null },
    { title: null, name: 'Marco Rossi', apps: 20, goals: 1, conceded: null },
  ]
  const rows = matchStats(roster, stats)
  assert.equal(rows[0].apps, 25)
  assert.equal(rows[0].goals, 6)
  assert.equal(rows[1].apps, 20)
  assert.equal(rows[1].goals, 1)
})

test('clubPageCandidates lists the club pages newest season first, without the season and without repeats', () => {
  const rows = [
    { year: 1971, page: 'Associazione Calcio Brescia 1971-1972' },
    { year: 2021, page: 'Brescia Calcio 2021-2022' },
    { year: 2020, page: 'Brescia Calcio 2020-2021' },
    { year: 1975, page: null },
  ]
  assert.deepEqual(clubPageCandidates(rows), ['Brescia Calcio', 'Associazione Calcio Brescia'])
  assert.deepEqual(clubPageCandidates([{ year: 1999, page: null }]), [])
})
