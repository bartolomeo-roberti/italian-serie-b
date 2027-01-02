# DEVPLAN

An almanac of the Italian Serie B, 1948-49 to 2025-26, in the Open Football Almanac format 1.2, playable in Football Reborn. Principles are in `PRINCIPLES.md`, decisions in `DECISIONS.md`, threats in `THREATS.md`.

## Objective

A playable almanac of the players and clubs of Serie B from 1948-49 to today, with ratings on a scale of its own, published as `bartolomeo-roberti/italian-serie-b` (named `serie-b-almanac` until v0.2.0, DEC-9) under CC-BY-SA-4.0.

## Approach

The same format and tooling as `all-time-legends`, in a separate repository, so the 713 players already there keep their ids and the official almanac stays untouched. Clubs and players come from Wikipedia and Wikidata through their APIs; appearances and goals missing there are filled as DEC-2 says. Ratings come from a model (OpenRouter, the `writing` key in `OPENROUTER_API_KEY`) against anchors declared in the manifest. The scripts of `all-time-legends` are copied and adapted, not rewritten.

## Risks

- A world of 2 leagues of 20 without second divisions needs 1,600 players at 4 stars or more (GK 194, DF 514, MF 514, FW 378; the game's own count for that world, read in M6, is GK 204, DF 528, MF 535, FW 387). With about 5,000 to 7,000 players the scale must place a quarter to a third of them there; M5 tests this on a pilot before the full run.
- The model's cost is unknown until the pilot; M5 prints it at list price.
- 5,444 roster rows of the 1980-2019 seasons have no page and cannot enter.
- Until format 1.2 (item G357 of the game's plan) every club falls in one area, and the game generates the other areas on the official scale; M7 checks what that looks like.
- The Centre has 19 clubs in 1980-2019 against the 20 an area needs; the 1970s should cover it and M1 measures it.

## Conventions

- Commits are authored `bartolomeo-roberti` and end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Ratings are integers on the grid 7, 23, 42, 61, 80, 99, 118, 137, 156, 175, 194, 213, 232, 250 (stars = (index + 1) / 2).
- A career row at a club of the almanac is `club`; a row at any other club is `clubName` (DEC-1).
- Ids are the name plus the birth or founding year, are never changed, and the 713 players already in `all-time-legends` keep theirs.
- Requests to Wikimedia pause at least 2 s and send the User-Agent `serie-b-almanac-research/1.0 (football almanac research)`.
- The key is never printed or written (THREAT-KEY).

## Phase A — Measure

### M1: Measure 1970-2026 and fix the club and player lists ✅

**Why:** The area split and the world size depend on how many clubs and players 56 seasons hold, and only 1980-2019 is measured.

**Approach:** Port the collection scripts (season pages, "Squadre partecipanti" rows, club-season rosters, Wikidata items, regions) to TypeScript in `scripts/`, with `lib/wikidata.ts` and `lib/wikipedia.ts` copied from `all-time-legends`. Fetch the 16 missing seasons, then write the derived tables to `research/` (identifiers and counts, no page text).

**Tasks:**
- [x] Create the private repository with `.gitignore` (`out/`, `node_modules/`), `LICENSE` and `README.md`
- [x] Port the collection scripts with a pacing helper (2 s, `Retry-After`) and the generic User-Agent
- [x] Fetch 1970-71 to 1979-80 and 2020-21 to 2025-26 and their club-season pages
- [x] Write `research/clubs.json`: club, Wikidata item, region, seasons in Serie B
- [x] Write `research/players.json`: Wikidata item, Serie B club-seasons, apps and goals where the page has a table
- [x] Print clubs and club-seasons per region and report them to the user
- [x] Test: unit — added `test/security/pacing.test.ts` verifies the pause, `Retry-After` and the User-Agent (THREAT-PACE)
- [x] Commit & push

**Done when:** both tables cover all 56 seasons and the counts per region are shown.

**Deviations:** All 56 seasons were fetched again with the TypeScript pipeline (the earlier python caches are not reused). `lib/wikipedia.ts` was not copied: `lib/itwiki.ts` (parsers) and `lib/wikimedia.ts` (paced client) replace it. A club's Wikidata item is found from its newest season page, and `research/club-overrides.json` settles nine clubs by hand (region of Cagliari, Südtirol, Gallipoli; item of six clubs whose season-page names are historical).
**Result:** 100 clubs (north 44, centre 21, south-islands 35), 1,151 club-seasons with a roster, 6,685 players (6,282 with a Wikidata item).

## Phase B — Clubs

### M2: Create the repository with its manifest, clubs and test runner ✅

**Why:** Every player file points at a club file, and the conformance and security flows must exist before the data does.

**Approach:** Write `manifest.json` (`year` 2026, `license` CC-BY-SA-4.0, `description` stating the world and, once M5 settles it, the scale) and one `clubs/<id>.json` per club of `research/clubs.json`: `country` ITA, `founded` from Wikidata, sources, colours only where a source states them, `extensions.serieB` with `region` and `area` (north, centre, south-islands). `run-tests.sh` takes `conformance`, `security` or `all` and runs `node --test` over `test/<flow>/`. Assumption to check: `ofa validate` accepts an almanac with clubs and no people.

**Tasks:**
- [x] Write the manifest and the club files through the format's canonical writer
- [x] Add `run-tests.sh` and `specs/INDEX.tsv`, and wire `test/security/pacing.test.ts` into the security flow
- [x] Test: conformance — added `CLB-001`, `CLB-002` in `specs/clubs.tsv` verify club id and country
- [x] Test: security — added `SEC-001` in `specs/sources.tsv` and `test/security/identity.test.ts` verify sources and author
- [x] Run `ofa validate` and `./run-tests.sh all`
- [x] Commit & push

**Done when:** `./run-tests.sh all` and `ofa validate` pass and the repository holds the manifest and every club.

**Deviations:** `run-tests.sh` also has a `unit` flow. `people/` does not exist yet: `ofa validate` refuses a `.gitkeep` in it, so `readAlmanac` accepts a missing folder. Four clubs that are successor items on Wikidata (Cesena, Nocerina, Torino, Virtus Lanciano) carry no founding year, and three names come from `research/club-overrides.json`.
**Result:** 100 club files (58 ids reused from `all-time-legends`, 42 new), `build/almanac.json` written.

## Phase C — Players

### M3: Build the player table with identity, careers and `mainClub` ✅

**Why:** A player file needs identity, role, career rows and a Serie B `mainClub` before it can be rated.

**Approach:** For each player of `research/players.json`, take name, birth, nationality, role, height and foot from Wikidata (as `add-person.ts` does). Career rows come from the player's Wikipedia season table (`wiki-career.ts`): a season at a club with a file is `club`, any other is `clubName` (DEC-1). `mainClub` is the Serie B club with most seasons, ties to the one with more league appearances. Write `research/persons.json`.

**Tasks:**
- [x] Copy and adapt `add-person.ts` and `wiki-career.ts` to read `research/players.json` and write `research/persons.json`
- [x] Build career rows with `club` or `clubName` and the apps and goals Wikipedia gives
- [x] Set `mainClub` by the rule and keep the ids of the 713 existing players
- [x] Print clubs by `mainClub` count per area, flagging clubs with one or two seasons in Serie B
- [x] Test: conformance — added `PLY-001` in `specs/players.tsv` verifies every `mainClub` is a club file and every `club` row exists
- [x] Commit & push

**Done when:** every player has a Serie B `mainClub`, and the user has seen which clubs would be playable.

**Deviations:** careers use no model: a player's Serie B roster rows (with the figures of the stats tables) plus his Wikidata club spells expanded to seasons, a spell season at a club with a file being `club` and any other `clubName`. A figure is kept only beside its appearances. Players without a Wikidata item (403), a birth year, a nationality the format knows or a footballer's role are left out and counted (481 in all).
**Result:** 6,204 persons (GK 501, DF 2,035, MF 2,179, FW 1,489), 836 ids reused from `all-time-legends`; all 100 clubs are some person's `mainClub` (north 44, centre 21, south-islands 35), 21 of them with fewer than 3 Serie B seasons (Juventus, Milan and Fiorentina among them, with 1 or 2).

### M4: Fill missing appearances and goals, with moderation ✅

**Why:** Only about half of the club-season pages have a statistics table, so many career rows would show no figures.

**Approach:** Fill the rows still without `apps` after M3 from complete season records, calibrated on rows that already have figures, one request at a time at a polite pace and stopping at the first refusal (DEC-2). A figure is applied only where club and season match a complete record, and `mainClub` is recomputed for every person whose figures changed.

**Tasks:**
- [x] Write the fetch and match scripts, one request at a time and stopping at the first refusal
- [x] Run calibrate on rows with known figures and report the agreement to the user
- [x] Apply figures to matching rows only, leaving a row empty when club or season differ, then recompute `mainClub` of every person whose figures changed
- [x] Test: security — the pacing test verifies a fixture server's 403 and 429 stop the client with nothing written after it
- [x] Test: conformance — added `CAR-001` in `specs/players.tsv` verifies figures sit only on valid career rows
- [x] Commit & push

**Done when:** the agreement rate is reported, the figures are applied to the matching rows, and no published file names the second source.

**Deviations:** the pacing test is a new file instead of an extension of `pacing.test.ts`; `apply` also recomputes `mainClub` (Immobile moved from Grosseto to Pescara); the client waits after each response, not between request starts.
**Result:** 5,925 players fetched in 2.7 hours with no refusal; on the 11,267 rows Wikipedia already had, appearances matched exactly in 89% (within 1: 94.9%) and goals in 93.8%; 37,353 rows were filled and 538 players changed `mainClub`; 13,966 club rows still have no appearances.

### M5: Calibrate the scale with a pilot ✅

**Why:** The scale decides how many players clear 4 stars, so which world sizes the almanac fills.

**Approach:** Propose about 14 anchor players across the range (the top of Serie B at 7 stars, a regular starter at 4, a bench player at 2.5) and show them to the user. Adapt `lib/rating.ts`, `lib/anchors.ts` and `rate-player.ts` to them and run a pilot of 12 to 20 players over every role and era. Print the distribution, the share at 4 stars or more, and the cost at list price.

**Tasks:**
- [x] Propose the anchors and the meaning of 1, 4 and 7 stars to the user
- [x] Adapt the rating scripts and write the scale into the manifest `description`
- [x] Run the pilot and print values, share at 4 stars or more, and cost
- [x] Test: security — added `test/security/injection.test.ts` verifies an excerpt ordering an off-grid value is rejected and writes no file (THREAT-INJECTION)
- [x] Test: conformance — added `RAT-001` in `specs/players.tsv` verifies every written value is on the grid
- [x] Commit & push

**Done when:** the user has approved the scale and the cost shown by the pilot.

**Deviations:** the model is `deepseek/deepseek-v4.1-flash-1214`, chosen by the user, which reasons and needs `LLM_TIMEOUT_MS=300000`; a batch that times out is retried by the next run. The user's instruction to go through to publication stands for the approval in "Done when". The scale text sits in `scripts/lib/anchors.ts` and in the manifest `description`.
**Result:** pilot of 18 players, $0.009 at list price (about $3.2 for all 6,204); 12 of 18 at 4 stars or more (deepseek-chat gave 11 of 17); a player with no recorded appearances is rated low (8 seasons, 0 apps: 1.5 stars), so the full run waits for the appearances of M4.

### M6: Rate every player and write the person files ✅

**Why:** Rated, validated person files are what make the almanac playable.

**Approach:** Run `rate-player.ts` over `research/persons.json` with resume; answers that fail a check go to `out/rate-rejects.jsonl` and are retried once. Person files are written through the canonical writer; the 713 existing players also get their `appearance` copied from `all-time-legends`, never their ratings or career rows.

**Tasks:**
- [x] Add `rate-player.ts --all` (resume, bounded workers, one retry pass, cost line every 500, `rate-failed.json`) and `write-people.ts`, tested with fakes
- [x] Run the batch with resume and log the cost every 500 players (6,204 rated, $3.38 at list price)
- [x] Retry rejected answers once and list the rest for the user (one answer was still rejected after the pass and was accepted on a second run)
- [x] Repair at their source the four persons the validator refused on the first write: two birth years Wikidata gives twice (28 persons carry two claims of equal rank, each read against Wikipedia), a loan Wikidata dates to year 19, and a legend id whose year is the sibling's error; then rate again every person whose id or birth year changed
- [x] Write the person files and copy `appearance` for the 713
- [x] Run `ofa validate` and read the size report
- [x] Test: conformance — added `PLY-002` in `specs/players.tsv` verifies the stature-128 counts per role against the game's need for two leagues without second divisions (204, 528, 535, 387)
- [x] Test: security — added `test/security/key-not-written.test.ts` verifies no written file holds `sk-or-` (THREAT-KEY)
- [x] Commit & push

**Done when:** `ofa validate` passes, and the game's size script reports have against need for each world size.

**Deviations:** the first write was refused for four persons, and the cause was in the build: Wikidata holds two birth claims of equal rank for 28 players and the first was read (8 are wrong against it.wikipedia and are now in `WIKIDATA_BIRTH_ERRORS`), one loan is dated to year 19 (spells before 1900 are ignored), and a legend id carries the sibling's wrong birth year (`legendOf` keeps the link, the id follows the birth year). The 9 persons whose id or birth year changed were rated again.
**Result:** 6,204 players rated for $3.38 at list price, 4,368 of them at 4 stars or more; `ofa validate` passes and the game's size report for two leagues without second divisions reads GK 341/204, DF 1,488/528, MF 1,584/535, FW 955/387, clubs 100/20; larger worlds are generated beyond what the 100 clubs fill.

## Phase D — Game

### M7: Test the almanac in Football Reborn ✅

**Why:** The format validates the files; only the game shows which clubs are drawn and how careers display.

**Approach:** Run `ofa build` and load `build/almanac.json` in the game with `cd ../football-reborn && LOCAL_ALMANAC_DIR=<this folder> PORT=2131 bash scripts/game.sh` (answered by the game's session; the game re-reads the file when it changes). The game's size script, `scratchpad/almanac-size.ts <folder>/build/almanac.json`, prints have and need per world size. Check heritage per area, that no `clubName` club is drawn, how a `clubName` row shows in the Clones view (unchecked by the game's session), and what the generated areas look like.

**Tasks:**
- [x] Build the almanac and load it in the game
- [x] Report heritage per area and each club drawn that has only one or two Serie B seasons
- [x] Check careers in the Almanac under Legends and in the Clones view for `clubName` rows
- [x] Correct any `mainClub` or club that makes an unwanted club playable
- [x] Test: conformance — added `GAM-001` in `specs/clubs.tsv` verifies every club that is some player's `mainClub` has `extensions.serieB.area`
- [x] Commit & push

**Done when:** a career starts in the game on this almanac and the report lists the clubs drawn per area.

**Deviations:** none to the almanac: no club or `mainClub` was changed, because the clubs with one or two Serie B seasons are Serie B clubs and the user asked for Serie B clubs only; DEC-5 stays open for the game's format 1.2.
**Result:** loaded with `LOCAL_ALMANAC_DIR` on port 2132 (2131 was in use); a career starts and plays to the home screen. All 100 clubs sit in the first region and carry 6,204 heritage; the other three regions hold none and are generated. Across six draws of the two-league world the first league held 20 of the 100 clubs, and four draws held at least one of the 21 clubs with one or two Serie B seasons (Casertana or Nocerina, Milan, Juventus or Carrarese or Pordenone, Alessandria or Cavese or Gallipoli or Gubbio). Careers show the clubs outside the almanac as plain names (Paris Saint-Germain, Inter, Dortmund) and the clones of a legend appear in the Almanac.

### M8: Publish v0.1.0 ✅

**Why:** The game and other users read an almanac from a published release.

**Approach:** Keep the working repository private as `serie-b-almanac-dev` with its full history, and publish from a new public repository `serie-b-almanac` whose single initial commit is the tree `scripts/export-public.ts` builds from the committed state. Write the `README.md` (what it holds, how to validate, licence, Wikidata and Wikipedia credits) and tag `v0.1.0` (the user asked for 0.1; the sibling almanac tags `vX.Y.Z`) with `build/almanac.json` committed and attached to the release.

**Tasks:**
- [x] Agree the publication with the user: a new public repository with a single initial commit
- [x] Write the README and build the public tree from the committed state, failing on any leftover trace (DEC-2)
- [x] Run gitleaks over the history of the working repository and over the public tree
- [x] Tag `v0.1.0` and publish the release with `build/almanac.json`
- [x] Report the pushed sha as `<sha> → <remote>/<branch>` and tell the user where the game can load it
- [x] Commit & push

**Done when:** the release `v0.1.0` exists on GitHub with `build/almanac.json` attached.

**Deviations:** the CI workflow (commit `a6e46e0`, kept on the local branch `ci-pending`) is not published, because the credentials used to push cannot create workflow files yet. Both repositories have no CI until M9; the gitleaks run was made by hand.

### M9: CI on both repositories

**Why:** A push should run the three test flows and gitleaks over the full history without anybody remembering to.

**Approach:** Push the workflow of `ci-pending` to the working repository and add it to the public one, as soon as the credentials can create workflow files.

**Tasks:**
- [ ] Give the pushing credentials the `workflow` scope (the owner runs `GH_CONFIG_DIR=$HOME/.config/gh-bartolomeo gh auth refresh -h github.com -s workflow`)
- [ ] Push `ci-pending` to the working repository and add `.github/workflows/ci.yml` and its test to the public repository
- [ ] Test: security — CI runs the security flow and gitleaks on the full history, and is green on both repositories
- [ ] Commit & push

**Done when:** CI is green on `main` of both repositories.

### M10: Release v0.1.1 with a short manifest description ✅

**Why:** The game shows the manifest `description` in full on the row of the chosen almanac, and the whole scale fills most of a phone's screen.

**Approach:** Cut the description to two sentences, move the full scale into the README (DEC-7), rebuild, and publish v0.1.1 from the public repository as a second commit on top of v0.1.0, with the same tests, scans and release steps as M8.

**Tasks:**
- [x] Write DEC-7, shorten the manifest `description`, put the whole scale in the README, rebuild and validate
- [x] Test: conformance and security flows green on both the working tree and the exported public tree; gitleaks clean
- [x] Commit & push the working repository
- [x] Add one commit to the public repository, tag `v0.1.1` and publish the release with `almanac.json`
- [x] Check the release as an anonymous download and in the game's size report

**Done when:** `v0.1.1` is the latest release, its manifest description is two sentences, and `build/almanac.json` at the tag loads.

**Result:** the manifest description went from 966 to 256 characters; the built file differs from v0.1.0 only in the manifest and the fingerprint.

### M11: Release v0.2.0 in format 1.2 with three leagues ✅

**Why:** Game 0.8.3 reads the areas of format 1.2, so a world of up to three leagues can be filled from this almanac's own clubs instead of one league and generated ones (DEC-5, DEC-8).

**Approach:** Declare three areas in the manifest (North, Centre, South and Islands), write each club's `area` from the existing `extensions.serieB.area` through `scripts/make-clubs.ts`, let `ofa migrate` raise `formatVersion` to 1.2, and rebuild. The checks read `club.area`, and `run-tests.sh` takes the format's repository from `OFA_DIR` because the checkout beside this one is still at 1.1. Publish `v0.2.0` from the public repository as one more commit, with the steps of M8.

**Tasks:**
- [x] Write DEC-8 and this plan
- [x] Source: `make-clubs.ts` writes `area`; CLB-002, GAM-001 and a manifest row read it; `run-tests.sh` honours `OFA_DIR`
- [x] Data: manifest `areas`, regenerate the club files, migrate to 1.2, rebuild
- [x] Test: the three flows green; the size report counts the clubs of each area; a new career in game 0.8.3 draws three leagues of this almanac's clubs
- [x] Update the README
- [x] Commit & push the working repository
- [x] Add one commit to the public repository, scan it, tag `v0.2.0` and publish the release with `almanac.json`

**Done when:** `v0.2.0` is the latest release and the game draws its leagues from the three areas.

**Result:** the manifest declares three areas and every one of the 100 clubs names one (44 north, 21 centre, 35 south-islands); `extensions.serieB` keeps only `region`. In game 0.8.3 a new career offers 3 leagues with one division, 60 clubs, no invented club or player, and draws the Northern, Central and Southern and Island League with 20 clubs each from their areas. A league with a second division is filled alone only by the north.

### M12: Release v0.3.0 from 1948-49, named Italian Serie B ✅

**Why:** 22 more seasons add about 2,250 players and 23 club names that have a page on the Italian Wikipedia, and the name should say the country (DEC-9).

**Approach:** Run the steps of M1 to M6 again over 1948-49 to 2025-26: the seasons, club-season pages and Wikidata items of 1948-1969 are already in the cache of `scripts/out/`. The existing players keep their ids and their files; a person whose career rows change is rated again, a new person is rated once, on the same scale and the same model. The figures of the second source are asked only for players without appearances and with an item that names a page, at the same pace (DEC-2). Rename the repositories when the build is done, then publish `v0.3.0` with the steps of M8.

**Tasks:**
- [x] Write DEC-9 and this plan
- [x] Source: `measure.ts` runs over 1948-2025 and reads the participants written as `{{calcio X|N}}`; the scale text says "since 1948-49"; persons born from 1900 are admitted; `rerate-changed.ts` finds the persons whose evidence changed
- [x] Measure: run `clubs` and `tables` over 1948-2025; print the new clubs with their area and seasons, and the new players
- [x] Persons: build the persons of 1948-2025; ids and legends of the existing 6,204 unchanged
- [x] Figures: list the new players with a page that can fill appearances, fetch them with moderation, apply to matching rows
- [x] Rate: the new persons and the existing ones whose career rows or `mainClub` changed
- [x] Write people and clubs; `ofa validate`; read the size report
- [x] Test: conformance — added `CAR-002` in `specs/players.tsv` verifies every person has a career row at his `mainClub` in a season from 1948 to 2025
- [x] Rename: manifest `name` and `description`, README, repository names, remotes
- [x] Test: the three flows green; a new career in game 0.8.3 draws three leagues of the almanac
- [x] Commit & push the working repository
- [x] Add one commit to the public repository, scan it, tag `v0.3.0` and publish the release with `almanac.json`

**Deviations:** the fetch of the 1,904 new pages of the second source was stopped after 14 because the source answered in about 13 s a page (a day's work at that pace, against 1.6 s when M4 ran); the figures applied are those of the 5,940 pages already cached, and the new persons keep the appearances of their Wikipedia tables, which cover 79-91% of the roster rows of 1948-1969. `persons.json` is rebuilt from scratch by `build-persons.ts`, so the figure-matching script's `apply` re-applies the cache after it.

**Result:** 116 clubs (north 53, centre 24, south-islands 39) and 8,155 players, 5,365 of them at stature 128 or higher (GK 424, DF 1,741, MF 1,910, FW 1,290); 110,276 career rows. The 1,951 new players and the 1,269 whose evidence changed were rated again at a list price of $0.87; the three flows pass, with `CAR-002` on the real data. In game 0.8.3 a three-league world takes each league from its own area (7 seeds, no console error) and needs no invented club. `vigevano-calcio-1921` has no player with it as main club and was never drawn in those seeds.

**Published:** public commit `48929d0` on `main` of `bartolomeo-roberti/italian-serie-b`, release `v0.3.0` with `almanac.json` (29,949,048 bytes, identical to `build/almanac.json` at the tag); the old address redirects, the topic `open-football-almanac` is kept, and the tags `v0.1.0` and `v0.2.0` are still reachable.

**Done when:** `v0.3.0` is the latest release of `bartolomeo-roberti/italian-serie-b`, the old URL redirects to it, and the game draws its leagues from it.

### M13: Release v0.3.1 with a description that only says what the almanac holds ✅

**Why:** The description still tells that the stars are relative to Serie B and what 7 and 4 mean, which the owner finds obvious (DEC-10).

**Approach:** Rewrite the manifest `description` in two sentences about the seasons, clubs, leagues, players and careers, rebuild and validate, and publish v0.3.1 as a second commit on top of v0.3.0 with the same tests, scans and release steps as M12.

**Tasks:**
- [x] Write DEC-10 and this plan, rewrite the manifest `description`, rebuild and validate
- [x] Test: the three flows green on the working tree and on the exported public tree; gitleaks clean
- [x] Commit & push the working repository
- [x] Add one commit to the public repository, tag `v0.3.1` and publish the release with `almanac.json`
- [x] Check the release as an anonymous download (the asset and `build/almanac.json` at the tag are identical, the manifest at the tag has the new description, the topic is kept)

**Done when:** `v0.3.1` is the latest release of `bartolomeo-roberti/italian-serie-b` and its manifest description says only what the almanac holds.

### M14: Release v0.4.0 with the head coaches ✅

**Why:** The owner asked for the coaches: the almanac holds none, and Scoglio, Cagni and Mutti, who are in every page they managed, are missing (DEC-11).

**Approach:** Read `allenatore1` of the 1,585 cached club-season pages with a pure parser, resolve the linked coaches on Wikidata with the machinery that resolves the players, build `research/coaches.json` with one spell per run of consecutive seasons at a club, rate each coach's stature with the same model and grid as the players, write the `coach` profiles (on the player's file when the person is also a player), add a conformance row, and publish v0.4.0 the way v0.3.1 was published.

**Tasks:**
- [x] Write DEC-11 and this plan
- [x] Test and write `parseCoaches` in `scripts/lib/itwiki.ts` (matchday ranges, `poi`, `a seguire`, notes, flags, piped and unlinked names)
- [x] `measure.ts coaches` resolves the linked coaches to Wikidata ids from the cache of the club-season pages; `build-coaches.ts` builds `research/coaches.json` with birth year, nationality and the spells
- [x] `rate-coach.ts` rates the stature of every coach (grid values, one line per coach in `scripts/out/coach-ratings.jsonl`)
- [x] `write-people.ts` writes the `coach` profiles; conformance row COA-001 with its spec rows and unit tests
- [x] README (coach counts, no more "no coaches") and manifest description, rebuild, `ofa validate`, the three flows green
- [x] Check in the game: a coach of the almanac can be chosen, and the world-size page no longer lists coaches among what the game invents
- [x] Commit & push the working repository; export, add one commit to the public repository, gitleaks, release `v0.4.0` with `almanac.json`, verify the anonymous download

**Result:** 784 head coaches, 469 of them also players (the `coach` profile sits on the player's file) and 315 with a file of their own, with 2,024 spells at clubs of the almanac; 40 names left out (33 with no page, 7 without a birth year, a nationality or a human item; listed in `research/coaches-excluded.json`). The stature came from `deepseek/deepseek-v4.1-flash-1214` for $0.07 at list price. The first scale put 46% of the coaches at 2 stars or less, against the game's own almanac, which keeps most coaches between 2.5 and 4.5; the floor of the scale was lifted to 2.5 and all 784 were rated again: 84% now sit between 2.5 and 4.5, 25 at 6.5 or more. In Football Reborn 0.8.3 Franco Scoglio (4.5 stars), Luigi Cagni (4.5) and Bortolo Mutti (4.5) can be chosen as the player's manager and a career started with Scoglio reaches the career screen without a console error.

**Published:** `v0.4.0` is `bc9c24f` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 30,222,355 bytes, identical to `build/almanac.json` at the tag; the topic and the tags `v0.1.0` to `v0.3.1` are kept.

**Deviations:** `parseCoaches` was first written for entries that start with a flag template and missed 4% of the entries, the ones with no flag, and the pairs written `A-B`; both are read now (2,601 entries over 1,585 pages, 806 linked coaches). Checks PLY-001, CAR-001, CAR-002 and GAM-001 now skip a person with no player profile, since a coach who never played has no main club.

**Done when:** `v0.4.0` is the latest release, Scoglio, Cagni and Mutti are coaches in it, and the three flows pass on the working tree and on the exported tree.

### M15: Check the ratings of the stars and of the regulars, release v0.4.1 ✅

**Why:** The owner doubts the stature given to the champions (Milito, Batistuta, Hagi) and to the regulars (Stroppa, Nappi, Francioso, Carparelli), and the game's balance run of v0.3.0 found goalkeepers too weak in their core skills, players with no recorded appearances rated low and the 1940s-1950s under-rated.

**Approach:** Measure first where the evidence the model reads misleads it (the evidence line adds goals and appearances of every level into one "Serie B" total and carries neither the level of the club nor the caps of the national team), fix the evidence and the prompt, compare a sample of at least 40 named players before and after, and only then re-rate the changed ones with `rerate-changed.ts`.

**Tasks:**
- [x] Measure: the stars of the named players against their evidence line, the share of players whose line counts lower-league goals, the players with no appearances and the 1940s-1950s
- [x] Fix the evidence line and the prompt (Serie B counts apart from the other clubs', a missing count marked as unknown, a bare Wikidata id as club name replaced); rate a sample of at least 40 named players into a separate folder and compare with the ratings in force
- [x] Re-rate the changed players (the 489 with no Serie B count and the 1,626 with other-club appearances at least 150 and at least their Serie B ones: 2,067 in all), rebuild, validate, three flows
- [x] Release `v0.4.1`

**Measured (v0.4.0, 8,155 players):** the stars range from 7 (50 players, 0.6%: Batistuta, Milito, Hagi among them, which is what the scale says of the world-class players who passed through Serie B) to 1; 13.7% rate 5.5 or more and 42% rate 4.5 or more. Francioso has 296 apps and 131 goals in Serie B rows (6 stars), Stroppa 164 apps in Serie B and four years of Serie A (5.5), Nappi 5, Carparelli 5. Three defects in what the model reads: the first figure of the line, labelled "Serie B", adds the appearances and goals of every level (2,757 players have 100 or more appearances below Serie B, mean stature 4.8, and 603 outfield players have 30 or more goals there, mean 5.3); 235 players have no count in any row, mean stature 1.8, 115 of them born before 1960; 127 career rows of 80 players name a club by a bare Wikidata id. Mean stature by birth decade: 3.7 for 1900-39, 4.2 for the 1940s, 4.4 for the 1950s and 1960s, 4.3 for the 1970s and 1980s, 3.8 for 1990 and later.

**Sample (66 players, rated twice with the new line, $0.03 at list price):** two answers on the same evidence differ by 0.26 stars on average and 94% are within half a star, so a half-star move is noise. For the 48 players who have counts the mean is 4.4 before and after. For the 18 with no count anywhere it goes from 1.8 to 3.4. Named players, old, then the two new answers: Batistuta 7, 7, 7; Hagi 7, 7, 7; Milito 7, 6.5, 6.5; Francioso 6, 5, 5; Stroppa 5.5, 5.5, 4.5; Nappi 5, 4.5, 5; Carparelli 5, 5, 5. The change is therefore applied to the two groups whose evidence was wrong, not to everyone.

**Result:** the 2,067 players were rated again ($0.61 at list price, 7.3 million tokens): the 489 with no Serie B count went from 2.8 to 3.2 stars on average, the 1,578 with other-club appearances from 4.95 to 4.82, and the other 6,088 were left as they were. The share at 5.5 stars or more is 13.6% (13.7% before) and at 4.5 or more 40.4% (42.1%). Named players, v0.4.0 then v0.4.1: Batistuta 7, 7; Hagi 7, 7; Milito 7, 7; Francioso 6, 6; Stroppa 5.5, 6; Nappi 5, 5; Carparelli 5, 5. Not done here: the goalkeepers' skills against the official almanac and the 1940s-1950s, which football's balance run raised and which this evidence fix does not touch (the players born before 1940 average 3.8 stars against 4.2 to 4.4 for the 1940s to 1970s).

**Published:** `v0.4.1` is `f9b92c5` of `bartolomeo-roberti/italian-serie-b`, latest release, asset identical to `build/almanac.json` at the tag.

**Done when:** the named players are checked against evidence and the result is written in the plan.

### M16: Level the goalkeepers' skills to the official almanac and check the players born before 1940, release v0.4.2 ✅

**Why:** The game's balance run of v0.3.0 found goalkeepers' core skills well under the official almanac's at the same stature (core mean minus stature, goalkeepers at 4 stars or more: 3 against 39), which lets shots through (2.99 goals a match against 2.73, hat-tricks 21.3 against 16.4 per 380 matches). The players born before 1940 average 3.8 stars against 4.2 to 4.4 for those born in the 1940s to 1970s; the owner asked for both after M15.

**Approach:** Measure first, on this almanac and on the official one with the same statistic: the goalkeepers' ten skills against stature, and the stars of the players born before 1940 against what the model reads (Serie B seasons, how many have a count, the era of the seasons). `levelKeeper` sets a keeper's six core skills on his stature, so the model's answers are not the cause and the fix goes in the levelling, with no model call. For the old players, fix the evidence or the prompt only where the measure shows the model misreads them, rate a sample, and re-rate only the players whose line changed.

**Tasks:**
- [x] Measure: the goalkeepers' skills against stature in both almanacs, and the stars of the players born before 1940 by Serie B seasons, counts and era
- [x] Level the keepers' core skills to the official almanac's relation of core skills to stature; rebuild, validate, three flows
- [x] Fix what the measure shows for the old players, compare a sample, re-rate the changed ones, rebuild, validate, three flows
- [x] Release `v0.4.2`

**Measured (keepers):** on v0.4.1 the mean of the six core skills minus stature, keepers at 4 stars or more, is 3 grid units here (420 keepers) and 39 in the official almanac (942), the figures football found; by stature the official core mean is 5.50 stars at 4, 5.70 at 4.5, 5.98 at 5, 6.23 at 5.5, 6.36 at 6, 6.71 at 6.5 and 6.92 at 7, and here it was 4.06, 4.61, 5.12, 5.61, 5.93, 6.43 and 6.87. The cause is `levelKeeper`, which put the core mean on the stature and ran only when a player was rated, so a stored rating kept the old level.

**Measured (born before 1940, v0.4.1):** 1,797 players, mean 3.8 stars (50% at 4 or more for those born before 1930, 54% for the 1930s, against 73% to 80% for the 1940s to 1960s). The gap is not in the count of appearances: they play 21 to 22 appearances a season in Serie B, against 22 to 24 for the 1940s to 1960s. At equal Serie B seasons and a count in every season the cohort born in the 1930s rates 0.2 to 0.3 stars under the 1940s: 4.03 against 4.27 at 4 to 6 seasons, 4.35 against 4.59 at 7 to 10. It is the same for every role (goalkeepers 3.6, defenders and midfielders 3.8, forwards 3.9 against 4.1 to 4.3). The scale text has no anchor older than 1950: its anchors are players of the 1970s to 2010s.

**Keepers:** `GK_KEEPING_KNOTS` gives the core mean by stature (DEC-13) and `personDoc` applies it when a file is written. At each stature from 4 to 7 stars the core mean is now 5.49, 5.69, 6.00, 6.16, 6.33, 6.70 and 6.87, within 0.07 of the official almanac's; each of the ten skills is within 12 grid units of the official mean offset (reflexes +59 against +53, handling +42 against +32, distribution -36 against -25). Three flows pass on the working tree (18, 27 and 157 tests).

**Old players (sample):** one bullet added to the prompt, "the scale is one for every era" (DEC-14). 120 players born before 1940 and 60 born in 1940 to 1969 were rated with it ($0.05 at list price): the 120 went from 3.82 to 4.04 stars (+0.22; 50 up, 54 the same, 16 down) and the 60 controls from 4.45 to 4.41 (-0.04, inside the 0.26 of the model's own noise), so the rule moves only the era it names.

**Result:** the 1,797 players born before 1940 were rated again, the 120 of the sample and 1,677 more ($0.49 at list price, 5.7 million tokens, none unrated): 3.79 to 3.98 stars on average (712 up, 859 the same, 226 down), 52% to 61% at four stars or more; goalkeepers 3.59 to 3.73, defenders 3.79 to 3.99, midfielders 3.79 to 4.02, forwards 3.86 to 4.02. The other 6,358 players are unchanged. Mean stars by birth decade are now 3.95 (before 1930), 4.02 (1930s), 4.18, 4.30, 4.41, 4.29, 4.24 and 3.80 (1990 and later). At equal seasons and a count in every season the 1930s cohort is 0.4 under the 1940s-1950s for a single Serie B season (3.83 against 4.20), 0.1 under for 2 to 3 (4.06 against 4.14), 0.2 for 4 to 6 (4.13 against 4.32) and 0.1 for 7 or more (4.47 against 4.59). Players at four stars or more: 5,416 of 8,155 (66.4%); 431 goalkeepers, 1,758 defenders, 1,917 midfielders, 1,310 forwards. Named, v0.4.1 then now: Guarneri 7, 7; Picchi 7, 7; Borel 7, 6.5; Nesti 6.5, 6; Anzolin 6.5, 6.5; Milani 6.5, 6; Pivatelli 6.5, 6.5; Fraschini 5, 5; Carminati 5, 5; Tonani 4.5, 4.5.

Not done: the injury rate (36.9 against 32.1) and the hat-tricks (21.3 against 16.4 per 380 matches) football found slightly high; the keepers are the one cause measured here, and football's harness can say how much of it they were.

**Published:** `v0.4.2` is `3f0b6ae` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 30,229,333 bytes, identical to `build/almanac.json` at the tag; the topic and the tags `v0.1.0` to `v0.4.1` are kept.

**Done when:** the keepers' skill means sit within a grid step of the official almanac's at 4 stars or more, the result for the players born before 1940 is written here, and `v0.4.2` is the latest release.

### M17: Fill the coaches' formations, release v0.4.3 ✅

**Why:** None of the 784 coaches has a `formation` or `otherFormations`, so the game gives each one the formations of his years instead of those his teams played; the owner asked for them to be filled, copying the ones that already exist in All-Time Legends and collecting the rest the way that almanac did.

**Approach:** 63 of the coaches are also coaches of All-Time Legends (same Wikidata item); where it has formations for one of them they are copied. The others follow its method (its M-COACH-3 to M-COACH-9): a search-grounded model (Sonar Pro) is asked for every formation each coach used over his career, then, for the coaches still under two formations, for the system of play and line-ups of the team at each club and spell; a judge model (Haiku) reads each answer into the format's 25 formations, and a coach's formations are ranked by the years of the spells they come from. Nothing is deduced from other coaches or from the era: a coach with no evidence keeps none, and the game gives him the formations of his years as it does today. The result lives in `research/coach-formations.json`, which `write-people.ts` reads, so rewriting the people files keeps it.

**Tasks:**
- [x] Measure: the coaches in both almanacs (63, of which 46 have formations there; none of the 784 has any here); a pilot of 40 coaches for the yield and the cost of a query comes with the career pass
- [x] `write-people.ts` reads `research/coach-formations.json` into the coach profile
- [x] `coach-forms.ts` and the Sonar call: copy, career queue, spell queue, answer, apply
- [x] Copy the formations from All-Time Legends
- [x] Career pass for the other coaches
- [x] Spell passes for the coaches still under two formations
- [x] Rebuild, validate, three flows, load in the game
- [x] Release `v0.4.3`

**Result:** 435 of the 784 coaches have at least one formation: 46 copied from All-Time Legends, 302 from the career pass, 58 from the line-ups of their spells and 80 from the system of play of their spells. By number of formations: none 349, one 141, two 141, three 61, four 50, five 42 (the five copied ones with six to eight keep them: the format sets no limit). The most common are 4-4-2 (241 coaches), 4-3-3 (174), 3-5-2 (140), 4-3-1-2 (78), 4-2-3-1 (66) and the pyramid 2-3-5 (55). The 349 without are mostly born before 1940 (247); the share without one falls from 9 in 13 for those born in the 1890s to 2 in 84 for the 1970s. The searches cost $18.3 at list price. The game gives these coaches the formations of the median year of their spells, as before. See `DECISIONS.md` DEC-15. Three new conformance rows read what M17 to M19 write: COA-003 (a coach's formations are formations of the format, without repeats), PLY-003 (the role is the line of the main position and the other positions are valid) and CAR-003 (no season after 2026-27, appearances from 0 to 70); the format sets no limit to the number of formations, so none is checked.

**Published:** `v0.4.3` is `4977e49` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 31,941,866 bytes, identical to `build/almanac.json` at the tag; the topic and the tags `v0.1.0` to `v0.4.2` are kept. M17, M18 and M19 are in the same release.

**Done when:** every coach with evidence has his formations in his file, the counts by number of formations and by source are written here, and `v0.4.3` is the latest release.

### M18: Compare the players' positions with All-Time Legends, released with M17 ✅

**Why:** The owner looked at the positions here against those of the players who are also in All-Time Legends and saw some players set as right or left attacking midfielders whom he would also have set as forwards; he asked for a comparison before anything is changed.

**Approach:** Match the players of both almanacs (same Wikidata item), compare the main position and the other positions with their levels, and list where they differ, wide attacking midfielders against wide forwards first. Then read how the rating prompt asks for positions and decide, from the numbers, whether the fix is a copy for the players in both, a rule in the prompt, or both; re-rate only the players whose positions change.

**Tasks:**
- [x] Measure: the players in both almanacs, how their main and other positions differ, and the share of wide attacking midfielders with no forward position here against there
- [x] Fix what the measure shows, rebuild, validate, three flows
- [x] Released in `v0.4.3` with M17

**Measure:** 869 players are in both almanacs. The main position is the same for 620 and differs for 249 (central defensive midfielder here and central midfielder there 48, attacking midfielder against central midfielder 31, left defender against central defender 24, right defender against central defender 21); the role differs for 71. All-Time Legends gave other positions to 555 of the 869; here none had any. Right and left attacking midfielders were 69 here (0.85%; 50 midfielders and 19 forwards by role) against 34 of 10,169 (0.33%) there; of the 18 that both hold, the other almanac sets 11 as wingers, 3 as attacking midfielders, 3 as flank midfielders and 1 as a defensive midfielder, which is the owner's observation.

**Result:** copied for 782 players (the 87 goalkeepers are left alone) and reviewed for 894 others (`research/position-fixes.json`, 1,614 entries): 503 changed main position, 1,304 gained other positions. The most frequent moves are attacking midfielder to central midfielder (36), right to left winger (33) and attacking midfielder to right winger (22). Right and left attacking midfielders are now 26 (0.3%), 20 of them also able as a winger. Roles follow the line of the main position, so an attacking midfielder with a forward role is now a midfielder. PLY-003 found three players whom the new ratings had moved to attacking midfield with a forward role; they were reviewed (one became a centre forward), and `write-people.ts` now takes the role from the main position when no fix names one. See `DECISIONS.md` DEC-16.

**Done when:** the differences are listed here with their count, the positions that change are written, and the result is in the plan. Released in `v0.4.3` (see M17).

### M19: Fill the gaps in the players' careers from the sources, released with M17 and M18 ✅

**Why:** The owner sees many gaps in the careers: 51,258 of the 110,276 career rows (46.5%) carry no appearances (13% in All-Time Legends), 3,071 players have seasons missing between their first and last row (7,398 seasons in all), and 235 players have no count in any row.

**Approach:** Measure where each kind of gap comes from, then fill with the sources in order of cost: what the Wikipedia pages and the caches in `scripts/out/` already hold and was not read, the second source within DEC-2 (it stops at the first 403 or 429 and nothing works around it), then a search-grounded query per player as All-Time Legends did in its M-CAREER-2 to M-CAREER-4, ordered by stature and limited by what the key can spend. A figure is written only on a row where a source states it for that club and season, and no file names the second source.

**Tasks:**
- [x] Measure: rows without appearances by season, club type and birth decade, the missing seasons by cause, what the caches hold and where the second source stopped
- [x] Fill what the Wikipedia pages and caches give, rebuild, validate, three flows
- [x] Search-grounded pass for the rest, ordered by stature, within the budget
- [x] Rate again the players whose rows changed
- [x] Released in `v0.4.3` with M17 and M18

**Result:** the second source was read to the end (7,830 players, no 403 or 429). Rows without appearances: 51,258 of 110,276 (46.5%) before, 38,824 of 123,733 (31.4%) after; players with seasons missing between the first and the last row: 3,071 before and 2,022 after (7,398 seasons before, 4,183 after); players with no count in any row: 235 before, 30 after. 13,457 rows were added to 3,204 players (8,709 with figures, none for 2026-27 or before the player's 15th year) and figures were written on 17,182 existing rows: 7,695 where the club matched, 7,624 by the season rule (the player's only row that year, one cached club with league games), 1,863 from search-grounded queries for the 700 players of the highest stature (`DECISIONS.md` DEC-17; $7.35 at list price). The rows that are left are mostly seasons the second source holds no league game for. Searching the other 6,752 players would take 6,753 queries, about $70 at list price.

**Done when:** the counts of rows without appearances and of missing seasons before and after are written here, with what is left and what it would take. Released in `v0.4.3` (see M17).

### M20: Extend the search-grounded career pass as far as the key allows, release v0.4.4 ✅

**Why:** M19 left 38,824 career rows without appearances; the search pass covered the 700 players of the highest stature, and the key's balance ($14.28 on 2026-12-26, with $10 kept back) pays for about 350 more queries. The other two keys are empty until 1 January.

**Approach:** The same queue as M19, ordered by stature, resumed past the 700 answered (`career-review.ts queue --max-players 1050`, then `coach-forms.ts answer`, which skips what is answered); apply, rate again the players whose rows changed, rebuild, validate, three flows, release. The rest of the queue (about 6,400 players, about $67 at list price) waits for a key with a balance.

**Tasks:**
- [x] Queue the next players by stature and run the answers within the balance
- [x] Apply, rate again the changed players, rebuild, validate, three flows
- [x] Release `v0.4.4`

**Result:** 400 queries for the next 399 players by stature ($4.25 at list price) filled 982 rows of 334 players; no row that already had a figure changed. Rows without appearances: 38,824 before, 37,842 of 123,733 (30.6%) after. The searches add no seasons, so 4,183 stay missing for 2,022 players. The 334 players were rated again. 6,353 players with such rows have not been searched: about $67 at list price. The key has $9.32 left, so the searches stop here.

**Published:** `v0.4.4` is `81129cbb` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 31,965,121 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the rows filled and the rows left are written here, and `v0.4.4` is the latest release.

### M21: Search the careers of the remaining 6,353 players ✅

**Why:** 37,842 of 123,733 career rows have no appearances (`v0.4.4`), and 6,353 players with such rows have not been searched.

**Approach:** The pass of M20 on the rest of the queue, by stature. It costs about $67 at list price; the `writing` key had $9.32 left on 2026-12-26 and the other two keys are empty until 1 January 2027. The 1,100 answers already paid for are in `scripts/out/career-answers.jsonl` (git-ignored, on this machine only): used as the output file, `coach-forms.ts answer` skips them.

**Interrupted once:** on 2026-12-26 the OpenRouter account ran out of credit after 2,092 of the 6,353 queries. The owner topped it up the same day and the run resumed from the saved answers. The run now stops on the account's credit as well as on the key's limit.

**Tasks:**
- [x] Choose with the owner the key and the amount to spend: `writing`, whose limit now leaves $100.28, for the whole queue
- [x] Queue the players by stature with `career-review.ts queue` and answer within that amount
- [x] Apply, rate again the changed players, rebuild, validate, three flows, game check
- [x] Release the next version

**Result:** all 6,353 queries answered (about $67 at list price); 12,562 rows of 4,841 players filled, no existing figure changed. Rows without appearances: 37,842 before, 25,280 of 123,733 (20.4%) after. 4,841 players rated again; the 413 whose stature moved by a star or more were rated twice more and keep the median, which changed 228 of them.

**Published:** `v0.4.5` is `fb3a430c` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 32,460,015 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the rows filled and the rows left are written here, and the release is the latest one.

### M22: Find the seasons still missing from the careers ✅

**Why:** 2,022 players have 4,183 seasons missing between their first and last career row. The searches of M20 and M21 fill rows that exist and add none.

**Approach:** Take a sample of missing seasons, search each one, and count how many were played at a club and how many were seasons without a league game. The sample gives the yield and the price of the full pass; the owner decides on those figures.

**Measured (2026-12-27):** 441 of the 4,183 seasons are 1943/44 and 1944/45, when Italy had no regular league. 50 of the other 3,742 were drawn at random and searched. The careers were built from Wikidata and the club-season pages; the players' own Italian Wikipedia pages were never read, so the 2,022 pages were then read for all the seasons.

| Seasons, war years left out | On the player's page |
|---|---|
| Club stated, range of that one season (511 with appearances) | 741 |
| Club stated, range of several seasons with one total | 932 |
| One calendar year only, season to be worked out | 250 |
| Next to a career row that the page's table does not cover | 562 |
| Not covered by the page either | 1,257 |

- Paid search on the sample: a club for 23 of 50, $0.78 at list price, about $31 for all 2,022 players. Against the pages it gave a wrong club for Fagni (1979/80), a club for Coubronne when he had none (2012/13) and wrong figures for Kargbo (2022/23).
- The pages give a club for 23 of the same 50, and one calendar year for 4 more, at no cost. The search adds two seasons the pages lack, both without a league game.
- 271 rows of 136 players lie two or more years outside the span of the page's table. Some are wrong (Martina, born 1920, at Treviso in 2006/07; Pasetti, born 1945, with rows up to 2011/12), some are youth clubs, and some are recent seasons the page has not reached.

**Proposed:** fill from the players' pages, check the 271 rows, and drop the paid search.

**Found while filling (2026-12-27):**
- 374 career rows of 291 players repeated the season and club of another row, so their totals counted twice. 304 pairs were identical, 53 had figures on one side only and 17 disagreed.
- 127 rows named their club with a Wikidata code (29 clubs).
- 326 players with a career had never been looked up in the second source.

**Result:** 1,576 seasons of 265 players from the second source and 1,927 seasons of 1,241 players from the pages; 198 rows of 65 players removed (158 before the age of 15, 20 at 50 or older, 20 after the end of the career on the page). The seasons missing between the first and last row are 1,969 of 1,075 players, against 4,183 of 2,022. 1,680 players were rated again ($2.91 at list price, plus $0.50 for the 142 whose stature moved by a star or more, rated twice more and kept at the median of three). After the spread, 128 players moved by a star or more; the largest are Edmar (137 to 232) and Jorge Casanova (137 to 213).

**Tasks:**
- [x] Search a sample of 50 missing seasons and write here the yield and the price of the full pass
- [x] The owner approves the fill from the pages (2026-12-27)
- [x] Add the seasons stated on the players' pages, with appearances only where the range is one season
- [x] Check the 271 rows outside the page's span and remove the wrong ones with `scripts/page-careers.ts`
- [x] Merge the 374 repeated rows (`scripts/career-twins.ts`) and name the 29 clubs (`scripts/club-labels.ts`)
- [x] Test: conformance, `CAR-004`: no repeated season and club, no club named by its code, no season at 50 or older
- [x] Look up the 326 players and fill their seasons
- [x] Remove Andrea Cisco (1951) and Giovanni Martina (1920): their only Serie B season belonged to a namesake
- [x] Rate again the changed players, rebuild, validate, three flows
- [x] Release `v0.4.7`, together with M27

**Published:** `v0.4.7` is `974a450c` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 33,164,900 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the yield of the sample is written here, and the rows are released or the pass is declined with its reason.

### M23: Read the game's balance run on v0.4.6

**Why:** On v0.3.0 the game measured more injuries (36.9 against 32.1) and more hat-tricks (21.3 against 16.4 per 380 matches) than on the official almanac. M16 changed the goalkeepers and M17 to M20 the coaches, positions and careers; no run has been read since. M26 changed the spread of stars and skills. The game's session was told of `v0.4.6` on 2026-12-27.

**Approach:** The run and any change to the game's rules belong to Football Reborn. This plan takes only what the run traces to the almanac's data.

**Tasks:**
- [ ] Write here the injuries, hat-tricks and goals a match of the run on `v0.4.6`
- [ ] Open a milestone for each difference that comes from the almanac's data

**Done when:** the figures are written here and each difference is assigned to the almanac or to the game.

### M24: Give every player a skin tone ✅

**Why:** 7,278 of 8,155 players have no `skinTone` (877 have one, copied from All-Time Legends). For them the game draws a tone from the clone's seed with worldwide weights and ignores the nationality: applied to the names of the 5,888 Italians without a tone, that draw makes 843 (14%) dark or very dark, against 3 of the 522 Italians with a tone. The owner saw it on Domenico Doardo.

**Approach:** Four steps, each player taking the first that answers: his tone in All-Time Legends, matched by Wikidata item (2 more players); his photo, from the second source or from Wikidata, read on contact sheets; a text model that answers only when it knows the player (needs OpenRouter credit); the commonest tone of his nation where nearly all its legends share one. A player none of them settles is listed for the owner. The photos are only looked at: they stay out of both repositories. `write-people.ts` writes the tone from `research/skin-tones.json`, which records the step that gave it.

**Tasks:**
- [x] The owner approves the approach, with All-Time Legends first and the photos
- [x] Download the photos, paced, foreign players first
- [x] Read the photos of 50 players with a known tone; write here how many agree
- [x] Run it on the 7,278 players and show the owner the dark and very dark Italians and the unsettled ones
- [x] Pirlo's positions follow All-Time Legends (corrected there on 2026-12-26): `CMF` 4, `CAM` 3, `CDF` 1, in `research/position-fixes.json`; the rebuild below writes them
- [x] Test: conformance — every player has a valid `skinTone`
- [x] Rebuild, validate, three flows, game check, release

**Result:** the 7,278 missing tones are in `research/skin-tones.json`: 2,664 from a photo read by two vision models, 131 from the text model or a known background, 4,483 from the commonest tone of the nation. On 137 photos of players with a known tone the first model matched 105 and was one step away on 29. The text model calls light players darker than they are (17 of 25 Brazilians it called dark are light in their photo), so its answer is not used where at least 80% of a nation's players are light, unless it says dark. 40 Italians are medium, dark or very dark; the 47 borderline ones were checked by eye.

**Published:** `v0.4.5` is `fb3a430c` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 32,460,015 bytes, identical to `build/almanac.json` at the tag.

**Done when:** no player's tone is drawn by the game, and the counts by step are written here.

### M25: Give every person a DNA code made from his name ✅

**Why:** no file gives a `dnaCode`, so the game invents one from the surname in the order of the ids, and once the surname's combinations are taken it draws random letters: 4,014 of 8,470 people hold a code with letters that are not in their name (Scoglio `HYD`, Cagni `KYX`, Zeman `ZXS`, Pirlo `SKV`).

**Approach:** a script assigns all the codes together, players and coaches with more stars weighing more: the All-Time Legends code when it reads as the name, else the first three letters of the surname, else other letters of the surname in order, else the initial of the first name with letters of the surname. No triple letters and no offensive words. The codes are kept in `research/dna-codes.json`, `write-people.ts` writes them under `extensions.footballReborn.dnaCode`, and the manifest names the member in `buildExtensions`. A prototype leaves about 550 people with a letter from outside their name, against 4,014.

**Tasks:**
- [x] Test: unit, the assignment gives unique codes of three capital letters, is the same at every run and keeps a code already in the file
- [x] Test: conformance, every person has a `dnaCode` that nobody else holds
- [x] Script `dna-codes.ts`, `write-people.ts` and manifest
- [x] Rebuild, validate, three flows, game check that the code shown for Scoglio is the file's
- [x] Release

**Result so far:** 706 of 8,470 codes have a letter from outside the name (4,014 before), 4,531 are made of the surname alone. Scoglio is `SCO`, Cagni `CGN`, Zeman `ZEM`, Pirlo `PIR`.

**Published:** `v0.4.6` is `d1e29ff8` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 32,838,522 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the game's reader reports no invented code, and the count of codes with letters from outside the name is written here.

### M26: Bring the spread of the ratings to that of All-Time Legends ✅

**Why:** requested by the owner on 2026-12-27. Measured on the two builds, in stars: an outfield player's best attribute is 1.8 to 1.9 above his overall stars here and 0.8 to 1.1 there; the median spread inside a player is 0.77 to 0.86 here and 0.49 to 0.74 there; overall stars run from 1.0 to 7.0 here and from 3.5 to 7.0 there; half of the coaches here have 2.5 stars, 41% there have 4.0.

**Approach:** the owner chose both levels on 2026-12-27: the overall stars and the attributes inside each player. The ratings of `scripts/out` stay as they are, and `write-people.ts` moves them to the reference when it writes the files, so a later rating run needs nothing else. `research/spread-target.json` holds the reference, measured on All-Time Legends: how many players of each role, and how many coaches, have each overall star level; and for each main position, overall star level and attribute, how often the attribute is each number of half stars above or below the overall stars. Every value moves by rank: the best player of a role here gets the highest level the role has there, and so on down, so the order of two players never turns over. Ties are ordered by the mean of the attributes, then by appearances, then by id. The champions are exceptions, asked for by the owner: the 54 players rated 7 stars stay at 7, and the 84 who have 6.5 stars or more in All-Time Legends take its attributes and never fall below its stars. This replaces the Serie B scale of the README, where a star level meant a standing in the league.

**Tasks:**
- [x] Test: unit, the move by rank keeps the order, gives the reference's shares and is the same at every run
- [x] Test: conformance, the shares of overall stars by role, and the mean and spread of the attributes, are within a tolerance of the reference
- [x] Script `spread-target.ts`, module and `write-people.ts`
- [x] Rebuild, validate, three flows, game check; write the measures before and after here
- [x] README scale and a decision entry
- [x] Release with M25

**Result:** in stars, All-Time Legends against this almanac before and after.

| Measure | All-Time Legends | Before | After |
|---|---|---|---|
| Overall stars, lowest to highest | 3.5 to 7.0 | 1.0 to 7.0 | 3.5 to 7.0 |
| Players at 4.0 / 5.0 / 6.0 / 6.5 / 7.0 stars, % | 24.9 / 16.0 / 11.5 / 11.4 / 0.5 | 23.4 / 11.1 / 3.4 / 4.0 / 0.7 | 24.9 / 16.0 / 11.5 / 11.2 / 0.7 |
| Best attribute above the overall stars, defender / midfielder / forward | 1.06 / 0.83 / 0.92 | 1.81 / 1.80 / 1.88 | 1.28 / 1.04 / 1.08 |
| Median spread inside a player, defender / midfielder / forward | 0.74 / 0.49 / 0.74 | 0.86 / 0.77 / 0.85 | 0.76 / 0.54 / 0.76 |
| Coaches at 2.5 / 4.0 stars, % | 0.1 / 40.7 | 49.9 / 3.7 | 0.1 / 40.7 |

No player who had 7 stars lost them, and the 84 champions hold the attributes of All-Time Legends. The game's reader takes all 8,470 codes from the file and invents none (Scoglio is `SCO`), and a career with Scoglio reaches the first draft. A club's heritage counts its players and not their stars, so it does not move.

**Published:** `v0.4.6` is `d1e29ff8` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 32,838,522 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the measures of the "Why" line, taken again on the build, are written here beside those of All-Time Legends.

### M27: Bring the active players up to today ✅

**Why:** requested by the owner on 2026-12-27. The careers stop at 2025-26: DEC-17 left out the season in progress, and 960 players have league games in 2025-26 or 2026-27 that their rows lack.

**Approach:** The games of 2025-26 and 2026-27 of every player with a row from 2024 on are read once, at the pace of DEC-2, and summed by club. A row that exists takes the new figures, a club with a league game and no row gets one, and nothing is deleted. The figures of 2026-27 are partial and are left out of the rating evidence, so the stars do not move because of them. It ships with the fill of M22 and amends DEC-17.

**Tasks:**
- [x] Read the games of the active players, paced
- [x] Test: unit, the update of an existing row, a transfer in the season, a calendar-year league and a season in progress
- [x] Test: unit, the rating evidence leaves out the season in progress
- [x] Read by hand the added rows that stand beside a row without a match
- [x] Apply; write here the rows changed and added
- [x] Rebuild, validate, three flows
- [x] Release `v0.4.7`

**Result:** 1,509 players read to 2026-12-27; 386 rows updated and 1,115 added. 22 rows were corrected by hand: 10 removed, because the player was at another club that season, and 12 given their season or count. 13 rows of 11 players named Al-Nasr of Dubai with the Arabic name of Sharjah. On 58 rows the almanac's figure is higher than the recorded games and stays; 5 reserve-team seasons are left out. The almanac has 127,754 rows, 26,520 without appearances. No player changed stars; 72 have one or more skills a step away, from ties that appearances decide.

**Published:** `v0.4.7` is `974a450c` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 33,164,900 bytes, identical to `build/almanac.json` at the tag.

**Done when:** no active player's 2026-27 row is behind the recorded games of the day of the reading, and the counts are written here.

### M28: Give every coach a playing style, release v0.4.8 ✅

**Why:** requested by the owner on 2026-12-27. None of the coaches has `characteristics`, so the game reads their sliders as the middle or draws them. The owner asked to copy the styles All-Time Legends holds, to judge the others from knowledge of the coach, and to fill every coach, with a random step of 1 where little is known.

**Approach:** `research/coach-styles.json` holds the ten characteristics of each coach and the method of each value. 37 coaches take the values of All-Time Legends unchanged. The others, and the values missing from those 37, are judged twice independently; the two are merged and the disagreements read by hand. A coach neither judge knows gets a base from his era, formations and results, moved by -1, 0 or +1 with a seed made from his id. Stars and formations do not change.

**Tasks:**
- [x] Judge the 37 copied coaches blind and write here the agreement with All-Time Legends
- [x] Two judgements of every coach, merged; disagreements read by hand
- [x] Test: unit, the merge, the copied values, the estimate (seeded, in range, stable) and the profile written
- [x] Test: conformance, every coach has the ten characteristics
- [x] `coach-styles.ts` and `write-people.ts`; decision entry, README
- [x] Take out Piero Ferrari, a namesake linked by mistake, and the wrong full names of Carlo Parola and Vilmos Wilheim, in `build-coaches.ts`
- [x] Rebuild, validate, three flows, check in the game
- [x] Release `v0.4.8`

**Result:** 783 coaches with ten values each: 169 values copied, 2,993 judged, 11 settled by hand, 4,657 estimated. 269 coaches have no estimated value, 125 have some and 389 have only estimates. Against the 37 coaches of All-Time Legends, judged blind, the two judges gave the same value on 72 of 165 and 71 of 169 and were within one step on 139 and 141; mentality was always within one step. Coaches are 783 and not 784 because the item linked for the Reggiana coach of 1948-49 is the owner of the car maker. Stars go by rank, so his removal moved four coaches by half a star: Chiappella and Senkey down with Zucchini, Donatelli up. The cards of the game show the styles, and a career with Scoglio starts.

**Published:** `v0.4.8` is `71ebd781` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 33,396,004 bytes, identical to `build/almanac.json` at the tag.

**Done when:** all the coaches have the ten characteristics, the counts by method are written here, and `v0.4.8` is the latest release.

### M29: Full-backs stored as centre-backs, release v0.4.9 ✅

**Why:** requested by the owner on 2026-12-30, from Cassetti's card: a right-back stored as `CDF`. His positions were copied from All-Time Legends, as were those of all the 69 players here whose main position is `CDF` with a full-back position at level 3 or 4.

**Approach:** All-Time Legends is corrected first (its M-POS-FB), against the games recorded per position and Wikipedia. The corrected positions are copied again into `research/position-fixes.json` for the entries whose only method is `legends`, and `write-people.ts` writes them. Stars do not change.

**Tasks:**
- [x] `position-review.ts copy` refreshes the entries copied from All-Time Legends; test: unit
- [x] Positions copied again, differences read by hand
- [x] Cassetti's career rows of 2003/04 and 2015/16
- [x] Rebuild, validate, three flows
- [x] Release `v0.4.9`

**Result:** 29 players move from `CDF` to `RDF` or `LDF`: Ampuero, Cassetti, Cervato, Comotto, D'Ambrosio, De Agostini, Fabio Moro, Falsini, Favalli, Feltscher, Foglio, Francini, Gonzalo Martínez, Helveg, Koźmiński, Longobucco, Maldera, Mogos, Mussi, Nappi (born 1951), Nela, Paramatti, Coly, Sabadini, Lanna, Spinosi, Tassotti, Tramezzani and Zenoni. Centre-back stays among their other positions where the games recorded support it. The other 40 stay `CDF`. Attributes are spread by position group, so the move shifts 2,292 single attributes in 1,109 other players, 2,267 of them by one step of half a star; no stature changes. Nappi, Gonzalo Martínez and Fabio Moro were rated as centre-backs and keep high heading and marking for a full-back. Cassetti: 2003/04 is Lecce (30 games, 5 goals), 2014/15 has its 10 games at Como.

**Published:** `v0.4.9` is `7a6923ba` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 33,396,542 bytes, identical to `build/almanac.json` at the tag.

**Done when:** Cassetti is `RDF` in both almanacs, the counts are written here, and `v0.4.9` is the latest release.

### M30: Speed checked against what is written about the players, release v0.4.10 ✅

**Why:** requested by the owner on 2027-01-01. 102 outfield players have `pace` 250, among them some known for being slow (Mario Corso) and centre-backs whose pages say nothing about speed; others described as very quick are below.

**Approach:** the same reading as M-PACE of All-Time Legends: English and Italian Wikipedia pages of the players with `pace` 213 or more or overall 194 or more, sentences about the player's own speed, the groups that disagree with the value read by hand. The values here stay relative to Serie B. The corrections are in `research/pace-fixes.json`, each with its ground, and `write-people.ts` applies them after the move by rank, so a later rating run keeps them. They touch `pace` and `acceleration` only; overall stars do not change. A legend shared with All-Time Legends follows the same direction there and here.

**Tasks:**
- [x] Groups listed and read by hand, `research/pace-fixes.json`
- [x] `write-people.ts` applies the file; test: unit
- [x] Rebuild, validate, three flows
- [x] Release `v0.4.10`

**Result:** 67 players change, 27 up and 40 down; 57 on a sentence of their pages and 10 on judgement (Diego Milito, La Gumina, Saurini, Caleb Okoli, Alessandro Bianco, Puricelli, Miglionico, Guarneri, Brio, Padalino). Corso goes from 250 to 156, Diego Milito from 250 to 213; Biabiany, Spinazzola and Abate go up to 250. The pages of about 360 players at 232 or 250 say nothing about speed, and their value stays. Nobody's overall stars change.

**Published:** `v0.4.10` is `7e1fd03f` of `bartolomeo-roberti/italian-serie-b`, latest release, asset 33,396,542 bytes, identical to `build/almanac.json` at the tag.

**Done when:** the counts are written here, no player's overall stars change, and `v0.4.10` is the latest release.

### M31: The 6.5 and 7 star speeds no page had confirmed, release v0.4.11 🔄

**Why:** requested by the owner on 2027-01-02. M30 left as they were the players at `pace` 232 or 250 whose English and Italian Wikipedia pages have no clear sentence on speed.

**Approach:** the Spanish, French, German, Portuguese and Dutch pages are read as well. A player confirmed by a page keeps his value; the others are judged on what is written of their game, position and height, and go down by half a star to a star and a half when nothing supports the value. The changes go to `research/pace-fixes.json`, each with its ground, a judgement marked as one. A player shared with All-Time Legends follows the same direction there and here. Overall stars do not change.

**Tasks:**
- [x] Pages read, unconfirmed players judged, `research/pace-fixes.json` extended
- [x] Rebuild, validate, three flows
- [~] Release `v0.4.11`

**Result:** of 379 players checked, a page confirms 31 and 348 have no confirmation. 208 change, all down and all on judgement, which the file says for each: 156 by role, build and record, among them Stefano Desideri, Virdis and Amarildo to 194, and 52 from 250 to 232 because no page names speed among their qualities. 140 keep their value: players known for speed, and players of whom little is written, most of them forwards and wingers of the 1940s to 1980s. Nine keep 250 with no page: Okereke, Keita Baldé, Muccinelli, Makinwa, Damiani, Laurienté, Nomvethe, Papa Waigo, Acosty. Nobody's overall stars change.

**Done when:** the counts are written here, no player's overall stars change, and `v0.4.11` is the latest release.

## Out of scope

- Estimated formations for the 349 coaches without evidence: the format already gives them the formations of their era.
- Prose, honours and trophies, referees, nations files, and hair, beard and build for players other than the legends (skin tone is M24).
- A file for any club that has not played Serie B.
- Moving the area to `club.area` (needs format 1.2; item G357 of the game's plan).
- Changes to `open-football-almanac` or to Football Reborn.
