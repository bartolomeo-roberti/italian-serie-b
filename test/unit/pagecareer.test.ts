// Unit tests for the pure page-career helpers: the Squadre table parser, club-target learning and lookup, missing
// season rows, and implausible-row detection.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCareerTable,
  learnClubs,
  clubFor,
  missingRows,
  implausibleRows,
  type CareerRow,
  type ClubVotes,
  type ParsedRow,
} from '../../scripts/lib/pagecareer.ts'

const parsed = (from: number, to: number | null, open: boolean, club: string, extra: Partial<ParsedRow> = {}): ParsedRow => ({
  from,
  to,
  open,
  loan: false,
  club,
  ...extra,
})

test('parseCareerTable reads the Squadre template, unwraps markup and parses figures', () => {
  const wikitext = `{{Infobox calciatore
|Squadre = {{Carriera sportivo
 |sport = calcio |pos = G
 |2010-2011|→ Empoli|27 (2)
 |2011-2016|Sampdoria|136 (18)<ref>note</ref>
 |2009|Treviso |10 (1)
 |2011-2013|{{TA|Portogruaro}}|50 (3)
 |2024-|[[Unione Sportiva Salernitana 1919|Salernitana]]|31 (4)
}}
|Name = Mario Rossi
|SquadreNazionali = {{Carriera sportivo
 |2005|Italia|3 (0)
}}
}}`
  assert.deepEqual(parseCareerTable(wikitext), [
    { from: 2010, to: 2011, open: false, loan: true, club: 'Empoli', apps: 27, goals: 2 },
    { from: 2011, to: 2016, open: false, loan: false, club: 'Sampdoria', apps: 136, goals: 18 },
    { from: 2009, to: null, open: false, loan: false, club: 'Treviso', apps: 10, goals: 1 },
    { from: 2011, to: 2013, open: false, loan: false, club: 'Portogruaro', apps: 50, goals: 3 },
    { from: 2024, to: null, open: true, loan: false, club: 'Salernitana', apps: 31, goals: 4 },
  ])
})

test('parseCareerTable strips comments, simbolo, refs and reads unknown and negative figures', () => {
  const wikitext = `|Squadre = {{Carriera sportivo
 |2000-2001|{{simbolo|prestito}} {{Calcio Novara|N}}|86 (-84)<!-- note --><ref name="a">x</ref>
 |2002|?|? (?)
 |2003|{{TA|Portogruaro}}|0 (0)
}}`
  assert.deepEqual(parseCareerTable(wikitext), [
    { from: 2000, to: 2001, open: false, loan: false, club: 'Novara', apps: 86, conceded: 84 },
    { from: 2002, to: null, open: false, loan: false, club: '?' },
    { from: 2003, to: null, open: false, loan: false, club: 'Portogruaro', apps: 0, goals: 0 },
  ])
})

test('parseCareerTable stops at the next Name line and never reads SquadreNazionali or youth parameters', () => {
  const atName = `|Squadre = {{Carriera sportivo
 |2009|Treviso|10 (1)
|Name = Mario Rossi
|SquadreNazionali = {{Carriera sportivo
 |2008|Italia|3 (0)
}}`
  assert.deepEqual(parseCareerTable(atName), [
    { from: 2009, to: null, open: false, loan: false, club: 'Treviso', apps: 10, goals: 1 },
  ])
  const youth = `|Squadre = {{Carriera sportivo
 |2009|Treviso|10 (1)
|SquadreGiovanili = {{Carriera sportivo
 |2008|Primavera|20 (5)
}}`
  assert.deepEqual(parseCareerTable(youth), [
    { from: 2009, to: null, open: false, loan: false, club: 'Treviso', apps: 10, goals: 1 },
  ])
  assert.deepEqual(parseCareerTable('|SquadreNazionali = {{Carriera sportivo\n |2008|Italia|3 (0)\n}}'), [])
})

test('learnClubs votes only for career rows covered by exactly one table range', () => {
  const votes = learnClubs([
    {
      rows: [parsed(2010, 2012, false, 'Empoli'), parsed(2012, 2014, false, 'Sampdoria')],
      career: [
        { season: '2010/11', club: 'empoli' },
        { season: '2011/12', club: 'empoli' },
        { season: '2012/13', clubName: 'Sampdoria' },
        { season: '2013/14', clubName: 'Sampdoria' },
      ],
    },
    {
      rows: [parsed(2010, 2014, false, 'Empoli'), parsed(2010, 2012, false, 'Loan Club')],
      career: [{ season: '2010/11', club: 'empoli' }],
    },
  ])
  assert.equal(clubFor(votes, 'Empoli', 2011), 'club:empoli')
  assert.equal(clubFor(votes, 'empoli', 2011), 'club:empoli')
  assert.equal(clubFor(votes, 'Sampdoria', 2013), 'name:Sampdoria')
  assert.equal(clubFor(votes, 'Loan Club', 2010), null)
})

test('clubFor needs two votes and 60%, falls back to the nearest vote, else null', () => {
  const votes: ClubVotes = new Map([
    [
      'sixty',
      [
        { target: 'club:a', year: 2000 },
        { target: 'club:a', year: 2001 },
        { target: 'club:a', year: 2002 },
        { target: 'club:b', year: 2010 },
        { target: 'club:b', year: 2011 },
      ],
    ],
    [
      'tie',
      [
        { target: 'club:a', year: 2000 },
        { target: 'club:a', year: 2001 },
        { target: 'club:b', year: 2010 },
        { target: 'club:b', year: 2011 },
      ],
    ],
    [
      'one',
      [
        { target: 'club:a', year: 2000 },
        { target: 'club:a', year: 2001 },
        { target: 'club:b', year: 2010 },
        { target: 'club:c', year: 2011 },
      ],
    ],
    [
      'few',
      [
        { target: 'club:a', year: 2000 },
        { target: 'club:b', year: 2010 },
      ],
    ],
  ])
  assert.equal(clubFor(votes, 'sixty', 2000), 'club:a')
  assert.equal(clubFor(votes, 'tie', 2010), 'club:b')
  assert.equal(clubFor(votes, 'tie', 2000), 'club:a')
  assert.equal(clubFor(votes, 'one', 2000), null)
  assert.equal(clubFor(votes, 'few', 2000), null)
  assert.equal(clubFor(votes, 'unknown', 2000), null)
})

test('missingRows fills seasons strictly between the first and last, for every covering range', () => {
  const career: CareerRow[] = [
    { season: '2009/10', club: 'a' },
    { season: '2013/14', club: 'a' },
  ]
  const rows: ParsedRow[] = [
    parsed(2009, 2012, false, 'Long Club'),
    parsed(2010, 2011, false, 'One Club', { apps: 30, goals: 5 }),
    parsed(2012, 2013, false, 'Loan Club', { loan: true, apps: 0, goals: 0 }),
  ]
  const lookup = (name: string) =>
    name === 'Long Club' ? 'club:long' : name === 'One Club' ? 'name:One Canonical' : null
  assert.deepEqual(missingRows({ career, rows, clubFor: lookup, born: 1990 }), [
    { season: '2010/11', club: 'long' },
    { season: '2010/11', clubName: 'One Canonical', apps: 30, goals: 5 },
    { season: '2011/12', club: 'long' },
    { season: '2012/13', clubName: 'Loan Club', apps: 0, goals: 0 },
  ])
})

test('missingRows handles open ranges without figures and ignores the seasons outside the first and last', () => {
  const career: CareerRow[] = [
    { season: '2019/20', club: 'a' },
    { season: '2023/24', club: 'a' },
  ]
  const rows: ParsedRow[] = [parsed(2010, null, true, 'Open Club', { apps: 10, goals: 1 })]
  assert.deepEqual(missingRows({ career, rows, clubFor: () => 'club:open', born: 1990 }), [
    { season: '2020/21', club: 'open' },
    { season: '2021/22', club: 'open' },
    { season: '2022/23', club: 'open' },
  ])
})

test('missingRows skips 1943 and 1944 and seasons before the 15th year of age', () => {
  const warCareer: CareerRow[] = [
    { season: '1941/42', club: 'a' },
    { season: '1946/47', club: 'a' },
  ]
  const warRows: ParsedRow[] = [parsed(1940, null, true, 'Club')]
  assert.deepEqual(missingRows({ career: warCareer, rows: warRows, clubFor: () => 'club:club', born: 1920 }), [
    { season: '1942/43', club: 'club' },
    { season: '1945/46', club: 'club' },
  ])
  const ageCareer: CareerRow[] = [
    { season: '2003/04', club: 'a' },
    { season: '2007/08', club: 'a' },
  ]
  const ageRows: ParsedRow[] = [parsed(2000, null, true, 'Club')]
  assert.deepEqual(missingRows({ career: ageCareer, rows: ageRows, clubFor: () => 'club:club', born: 1990 }), [
    { season: '2005/06', club: 'club' },
    { season: '2006/07', club: 'club' },
  ])
})

test('missingRows uses a single-year entry only when exactly one adjacent season is missing and no range covers it', () => {
  const single = parsed(2009, null, false, 'Treviso', { apps: 10, goals: 1 })
  assert.deepEqual(
    missingRows({
      career: [
        { season: '2008/09', club: 'a' },
        { season: '2010/11', club: 'a' },
      ],
      rows: [single],
      clubFor: () => null,
      born: 1990,
    }),
    [{ season: '2009/10', clubName: 'Treviso', apps: 10, goals: 1 }],
  )
  assert.deepEqual(
    missingRows({
      career: [
        { season: '2007/08', club: 'a' },
        { season: '2009/10', club: 'a' },
      ],
      rows: [single],
      clubFor: () => null,
      born: 1990,
    }),
    [{ season: '2008/09', clubName: 'Treviso', apps: 10, goals: 1 }],
  )
  assert.deepEqual(
    missingRows({
      career: [
        { season: '2007/08', club: 'a' },
        { season: '2010/11', club: 'a' },
      ],
      rows: [single],
      clubFor: () => null,
      born: 1990,
    }),
    [],
  )
  assert.deepEqual(
    missingRows({
      career: [
        { season: '2008/09', club: 'a' },
        { season: '2010/11', club: 'a' },
      ],
      rows: [single, parsed(2009, 2010, false, 'Range Club')],
      clubFor: () => null,
      born: 1990,
    }),
    [{ season: '2009/10', clubName: 'Range Club' }],
  )
})

test('missingRows gives nothing for names that say no club, in any case', () => {
  const career: CareerRow[] = [
    { season: '2000/01', club: 'a' },
    { season: '2004/05', club: 'a' },
  ]
  const rows: ParsedRow[] = [
    parsed(2001, 2002, false, 'Inattivo'),
    parsed(2001, 2005, false, 'Svincolato'),
    parsed(2003, 2004, false, 'SQUALIFICATO'),
    parsed(2003, 2004, false, 'ritirato'),
  ]
  assert.deepEqual(missingRows({ career, rows, clubFor: () => null, born: 1980 }), [])
})

test('missingRows drops figures over 70 apps and keeps conceded for a one-season range', () => {
  const career: CareerRow[] = [
    { season: '2000/01', club: 'a' },
    { season: '2002/03', club: 'a' },
  ]
  assert.deepEqual(
    missingRows({
      career,
      rows: [parsed(2001, 2002, false, 'Club', { apps: 71, goals: 5 })],
      clubFor: () => null,
      born: 1980,
    }),
    [{ season: '2001/02', clubName: 'Club' }],
  )
  assert.deepEqual(
    missingRows({
      career,
      rows: [parsed(2001, 2002, false, 'Club', { apps: 34, conceded: 20 })],
      clubFor: () => null,
      born: 1980,
    }),
    [{ season: '2001/02', clubName: 'Club', apps: 34, conceded: 20 }],
  )
})

test('implausibleRows drops child rows unless the year has recorded games', () => {
  const career: CareerRow[] = [
    { season: '2004/05', club: 'a' },
    { season: '2005/06', club: 'a' },
  ]
  assert.deepEqual(
    implausibleRows({ career, born: 1990, rows: [], played: new Set(), clubFor: () => null }),
    [{ index: 0, reason: 'child' }],
  )
  assert.deepEqual(
    implausibleRows({ career, born: 1990, rows: [], played: new Set([2004]), clubFor: () => null }),
    [],
  )
})

test('implausibleRows drops over-fifty rows even when the year has recorded games', () => {
  const career: CareerRow[] = [{ season: '2040/41', club: 'a' }]
  assert.deepEqual(
    implausibleRows({ career, born: 1990, rows: [], played: new Set([2040]), clubFor: () => null }),
    [{ index: 0, reason: 'over-fifty' }],
  )
})

test('implausibleRows drops after-page rows only when every condition holds', () => {
  const tableRows: ParsedRow[] = [parsed(2000, 2004, false, 'Old Club')]
  const votes: ClubVotes = new Map([
    [
      'old club',
      [
        { target: 'club:old', year: 2001 },
        { target: 'club:old', year: 2002 },
      ],
    ],
    [
      'new club',
      [
        { target: 'club:new', year: 2006 },
        { target: 'club:new', year: 2007 },
      ],
    ],
  ])
  const lookup = (name: string, year: number) => clubFor(votes, name, year)
  const career: CareerRow[] = [{ season: '2006/07', club: 'new' }]
  assert.deepEqual(
    implausibleRows({ career, born: 1965, rows: tableRows, played: new Set(), clubFor: lookup }),
    [{ index: 0, reason: 'after-page' }],
  )
  assert.deepEqual(
    implausibleRows({
      career: [{ season: '2006/07', club: 'old' }],
      born: 1965,
      rows: tableRows,
      played: new Set(),
      clubFor: lookup,
    }),
    [],
  )
  assert.deepEqual(
    implausibleRows({ career, born: 1965, rows: [], played: new Set(), clubFor: lookup }),
    [],
  )
  assert.deepEqual(
    implausibleRows({
      career,
      born: 1965,
      rows: [parsed(2000, null, true, 'Old Club')],
      played: new Set(),
      clubFor: lookup,
    }),
    [],
  )
  assert.deepEqual(
    implausibleRows({ career, born: 1965, rows: tableRows, played: new Set([2006]), clubFor: lookup }),
    [],
  )
  assert.deepEqual(
    implausibleRows({
      career: [{ season: '2005/06', club: 'new' }],
      born: 1965,
      rows: tableRows,
      played: new Set(),
      clubFor: lookup,
    }),
    [],
  )
  assert.deepEqual(
    implausibleRows({
      career,
      born: 1970,
      rows: tableRows,
      played: new Set(),
      clubFor: lookup,
    }),
    [],
  )
})

test('implausibleRows compares against the last table entry under clubFor', () => {
  const tableRows: ParsedRow[] = [
    parsed(2000, 2004, false, 'Old Club'),
    parsed(2004, 2006, false, 'Newer Club'),
  ]
  const votes: ClubVotes = new Map([
    [
      'newer club',
      [
        { target: 'club:newer', year: 2004 },
        { target: 'club:newer', year: 2005 },
      ],
    ],
    [
      'old club',
      [
        { target: 'club:old', year: 2001 },
        { target: 'club:old', year: 2002 },
      ],
    ],
  ])
  const lookup = (name: string, year: number) => clubFor(votes, name, year)
  assert.deepEqual(
    implausibleRows({
      career: [{ season: '2008/09', club: 'newer' }],
      born: 1965,
      rows: tableRows,
      played: new Set(),
      clubFor: lookup,
    }),
    [],
  )
  assert.deepEqual(
    implausibleRows({
      career: [{ season: '2008/09', club: 'old' }],
      born: 1965,
      rows: tableRows,
      played: new Set(),
      clubFor: lookup,
    }),
    [{ index: 0, reason: 'after-page' }],
  )
})

test('parseCareerTable drops the flag before a club name', () => {
  const rows = parseCareerTable('|Squadre = {{Carriera sportivo\n |1990-1991 |{{Bandiera|?}} Gorghense |23 (12)\n}}')
  assert.deepEqual(rows.map((r) => r.club), ['Gorghense'])
})

test('missingRows joins two spells at one club in one season', () => {
  const career: CareerRow[] = [{ season: '2009/10', club: 'a' }, { season: '2011/12', club: 'a' }]
  const spell = (club: string, apps?: number) => parsed(2010, 2011, false, club, apps === undefined ? {} : { apps, goals: 1 })
  const fill = (rows: ParsedRow[]) => missingRows({ career, rows, clubFor: () => null, born: 1990 })
  assert.deepEqual(fill([spell('One', 8), spell('Two', 7), spell('One', 3)]), [
    { season: '2010/11', clubName: 'One', apps: 11, goals: 2 },
    { season: '2010/11', clubName: 'Two', apps: 7, goals: 1 },
  ])
  assert.deepEqual(fill([spell('One', 8), spell('One')]), [{ season: '2010/11', clubName: 'One' }])
})
