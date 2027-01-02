# Italian Serie B

The Italian Serie B from the 1948-49 season to 2025-26 as an almanac in the [Open Football Almanac](https://github.com/football-reborn/open-football-almanac) format 1.2, made to be played in Football Reborn.

- 116 clubs, every one of which played at least one Serie B season in that span. Vigevano is the one that no player has as his main club, so the game does not draw it.
- 8,153 players: everyone with a Wikidata item who appears in a Serie B squad of those 78 seasons. 8,148 of them rate four stars or more (stature 128 or higher), which is the level the game counts when it fills a world with players. 1,307 have other positions besides the main one.
- A skin tone for every player: 877 copied from All-Time Legends, 2,664 read from a photo, the others from what is known of the player or from the commonest tone of his nation.
- 127,754 career rows. 88,796 name a club of this almanac; the other 38,958 name a club outside it (Serie A, abroad, lower series) as plain text, and those clubs are not playable. 101,234 rows carry league appearances. For the players still active they reach 27 December 2026, so the figures of 2026-27 are partial.
- A three-letter DNA code for every person, unique in the almanac and made from the name where the letters allow it (Scoglio is `SCO`, Pirlo `PIR`). 704 of the 8,467 codes have a letter that is not in the name.
- 783 head coaches: everyone linked as the head coach of a Serie B club-season on the Italian Wikipedia, with a Wikidata item, a birth year and a nationality. 469 of them are also players of the almanac and hold both profiles. Each has a spell for every run of seasons at a club of this almanac; his work elsewhere is not recorded. 435 of them have preferred formations; for the others the game takes those of the years they worked. 41 more names on those pages are left out, 33 for having no page, 7 for lacking a birth year or nationality and 1 because the page links a namesake (`research/coaches-excluded.json`).
- A playing style for every coach: tempo, width, pressing, defensive line, passing, mentality, discipline, reading of the match, work with young players and motivation. 37 coaches have the values All-Time Legends gives them. For the others a language model judged the coaches it knows, twice, and 389 coaches it does not know, mostly from before 1980, have an estimate from their formations, years and results with a random step of one at most. 125 more have some values judged and the rest estimated. `research/coach-styles.json` says how each value was obtained.
- No referees or national teams.

## The scale

Stars are spread as in All-Time Legends: each level holds the same share of the players of a role as it does there, and a player's skills stand as far above and below his stars. The order of the players is that of Serie B, so a player of 6 stars is among the best the league has had and is not the equal of a 6-star player of All-Time Legends. Players by stars:

| Stars | Share of the players |
|---|---|
| 7 | 0.7% |
| 6.5 | 11.2% |
| 6 | 11.5% |
| 5.5 | 19.4% |
| 5 | 16.0% |
| 4.5 | 16.2% |
| 4 | 24.9% |
| 3.5 | 0.1% |

The 84 players who rate 6.5 stars or more in All-Time Legends have the same skills here as there and at least the same stars (Batistuta, Hagi, Milito).

The 783 coaches are spread in the same way against the coaches of All-Time Legends: 41% have 4 stars, 33% have fewer and 26% have more.

The ratings were given by a language model (`deepseek/deepseek-v4.1-flash-1214`) from each player's name, birth year, role, nationality and career rows, together with what the model knows of football, and every answer was checked against the grid the format allows. A coach's stature came from the same model, from his name, birth year, nationality and the seasons he held with the final league position of each. These answers give the order of the players and of the coaches, and a script then moves them to the shares above (`research/spread-target.json`). The speed of 275 players is corrected afterwards (`research/pace-fixes.json`), from what their Wikipedia pages say about it or, for most, on judgement. A rating is an estimate, not a measurement.

## Playing it

Each release carries `build/almanac.json`. To try a checkout in Football Reborn, run the game from its own folder:

```
LOCAL_ALMANAC_DIR=<this folder> bash scripts/game.sh
```

The game then offers it on the first page of a new career as a local DNA bank.

Football Reborn 0.8.3 or later draws one league from each of the three areas of this almanac: the Northern League (53 clubs), the Central League (24) and the Southern and Island League (39). A world of up to three leagues with one division each is filled from the almanac alone. A league with a second division needs 40 clubs and only the north holds that many, so the game invents the missing clubs and players in the others. A game that does not read format 1.2 ignores the areas, puts every club in one league and generates the others.

## Layout

- `manifest.json`: name, year, licence, authors, a two-sentence description and the three areas.
- `clubs/<id>.json`: one file a club. The id is the name followed by the founding year, and `area` names the league the club plays in.
- `people/<id>.json`: one file a player or a coach, or both. The id is the known name followed by the birth year.
- `build/almanac.json`: the file the game downloads, 33 MB. It is written by `build`, never by hand, and committed with the change that produced it.
- `research/`: the tables the almanac is built from, as identifiers, years and counts.
- `scripts/`: the scripts that built it. They keep their caches in `scripts/out/`, which git ignores, and the ones that call a model read `OPENROUTER_API_KEY` from your shell.
- `specs/` and `test/`: the rules every file must meet, and the tests that check them.
- `DEVPLAN.md`, `PRINCIPLES.md`, `DECISIONS.md`, `THREATS.md`: how it was planned and why it is the way it is.

## Validate and build

You need Node.js 22.18 or later and a clone of the format's repository, `football-reborn/open-football-almanac`, at format 1.2 or later, beside this folder (`run-tests.sh` and the scripts also accept `OFA_DIR`):

```
node ../open-football-almanac/src/cli.ts validate .
node ../open-football-almanac/src/cli.ts build .
./run-tests.sh all
```

`validate` lists every refusal with its code and file, and prints the size report: how many players of each role the almanac holds and which world sizes it fills alone. `run-tests.sh` runs the conformance rows of `specs/`, the security tests and the unit tests.

## Licence and credits

The data is published under CC-BY-SA-4.0 (see `LICENSE`). Club and player facts come from Wikidata (CC0) and from Wikipedia (CC BY-SA 4.0); the `sources` of each file name the Wikidata item and the Wikipedia page of that club or player.
