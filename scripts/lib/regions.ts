// Maps an Italian region's English label to the almanac's macro-region: north, centre or south-islands.
// An unknown label is refused rather than guessed.
export type MacroRegion = 'north' | 'centre' | 'south-islands'

const NORTH = new Set([
  'piedmont', 'aosta valley', 'valle d\'aosta', 'lombardy', 'liguria', 'trentino-alto adige',
  'trentino-alto adige/südtirol', 'trentino-alto adige/south tyrol', 'trentino-south tyrol',
  'south tyrol', 'trentino', 'veneto', 'friuli venezia giulia', 'friuli-venezia giulia',
  'emilia-romagna', 'emilia romagna',
])
const CENTRE = new Set(['tuscany', 'umbria', 'marche', 'lazio'])
const SOUTH = new Set([
  'abruzzo', 'molise', 'campania', 'apulia', 'puglia', 'basilicata', 'calabria', 'sicily', 'sicilia',
  'sardinia', 'sardegna',
])

export function macroRegion(region: string): MacroRegion {
  const key = region.trim().toLowerCase().replace(/\s+/g, ' ')
  if (NORTH.has(key)) return 'north'
  if (CENTRE.has(key)) return 'centre'
  if (SOUTH.has(key)) return 'south-islands'
  throw new Error(`unknown Italian region: ${region}`)
}
