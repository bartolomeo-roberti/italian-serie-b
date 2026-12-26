# Italian Serie B

The Italian Serie B from the 1948-49 season to 2025-26 as an almanac in the [Open Football Almanac](https://github.com/football-reborn/open-football-almanac) format 1.2, made to be played in Football Reborn.

- 116 clubs, every one of which played at least one Serie B season in that span. Vigevano is the one that no player has as his main club, so the game does not draw it.
- 8,155 players: everyone with a Wikidata item who appears in a Serie B squad of those 78 seasons. 5,561 of them rate four stars or more (stature 128 or higher), which is the level the game counts when it fills a world with players. 1,307 have other positions besides the main one.
- A skin tone for every player: 877 copied from All-Time Legends, 2,664 read from a photo, the others from what is known of the player or from the commonest tone of his nation.
- 123,733 career rows. 87,331 name a club of this almanac; the other 36,402 name a club outside it (Serie A, abroad, lower series) as plain text, and those clubs are not playable. 98,453 rows carry league appearances.
- 784 head coaches: everyone linked as the head coach of a Serie B club-season on the Italian Wikipedia, with a Wikidata item, a birth year and a nationality. 469 of them are also players of the almanac and hold both profiles. Each has a spell for every run of seasons at a club of this almanac; his work elsewhere is not recorded. 435 of them have preferred formations; for the others the game takes those of the years they worked. 40 more names on those pages are left out, 33 for having no page and 7 for lacking a birth year or nationality (`research/coaches-excluded.json`).
- No referees or national teams.

## The scale

Ratings are on a scale of this almanac's own: a star level means what it means in Serie B, so the values are not comparable with those of another almanac. A player's stars:

- 7: the best the league has had, the world-class players who passed through it (Buffon, Del Piero and Nedvěd with Juventus in 2006-07).
- 6: the best player of a promotion side, or the season's top scorer.
- 5: a leading starter of a good Serie B side for years.
- 4: a regular starter over several seasons.
- 3: a rotation player.
- 2.5: a bench player with a few appearances a season.
- 1: one or two appearances.

A skill's stars use the same ladder: 4 is the level of an average Serie B starter at it, 7 the best the league has had at it.

A coach's stars, on the same grid and judged against the head coaches of Serie B:

- 7: the greatest names of the game, winners of the European Cup or the World Cup.
- 6 to 6.5: won a Serie A title or a European trophy, or built a top club for years.
- 5 to 5.5: a first-division coach of standing, with years in Serie A.
- 4 to 4.5: a successful Serie B coach: several promotions, or ten or more seasons with good results.
- 3 to 3.5: a regular Serie B coach.
- 2.5: a short or unremarkable career of one or two seasons.

The ratings were given by a language model (`deepseek/deepseek-v4.1-flash-1214`) from each player's name, birth year, role, nationality and career rows, together with what the model knows of football, and every answer was checked against the grid the format allows. A coach's stature came from the same model, from his name, birth year, nationality and the seasons he held with the final league position of each. A rating is an estimate, not a measurement.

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
- `build/almanac.json`: the file the game downloads, 30 MB. It is written by `build`, never by hand, and committed with the change that produced it.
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
