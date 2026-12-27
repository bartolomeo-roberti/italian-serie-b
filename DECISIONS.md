# Decisions

## DEC-1: Only clubs that played Serie B have a file
**Status:** Active
**Context:** the game draws its leagues from clubs that are some player's `mainClub`, and a career row may name a club the almanac does not hold.
**Decision:** a club file exists for every club that played at least one Serie B season in the range of the almanac (1970-71 to 2025-26 until DEC-9, 1948-49 to 2025-26 since). Every other club (Serie A clubs never in B, foreign clubs, lower series) appears in careers as a `clubName` row and has no file.
**Consequence:** such clubs can never be drawn into the game. A club that did play B, such as one that spent a single season there, becomes playable only if a player has it as `mainClub`, which M3 reports and the user can review.
**Principle:** P2

## DEC-2: Appearances and goals fill only rows with a complete record
**Status:** Active
**Context:** only about half of the club-season pages on Wikipedia carry a statistics table.
**Decision:** league appearances and goals are filled for existing career rows that Wikipedia gives no figures for, only where club and season match a complete season record, and nothing else is filled this way (no identity, position, rating, honour or club). The raw pages stay in the ignored `out/` folder, and no `sources` entry, `README.md` or manifest field names where a figure came from.
**Consequence:** a figure cannot be traced to its page from the published files alone.
**Principle:** P1

## DEC-3: Licence CC-BY-SA-4.0
**Status:** Active
**Context:** the descriptions and structure come from Wikipedia (CC BY-SA 4.0) and Wikidata (CC0).
**Decision:** the almanac's data is published under CC-BY-SA-4.0.
**Consequence:** anyone who reuses the data must share it alike and credit the almanac.

## DEC-4: The scale is declared in the manifest description
**Status:** Superseded by DEC-7
**Context:** the format holds no scale field and the game reads stature as an absolute value; football-reborn does not read the description.
**Decision:** the manifest `description` states what each star level means in Serie B, and the almanac holds the players its world needs, because generated players copy official-scale profiles. DEC-6 narrows what "its world" is.
**Consequence:** a game cannot adjust for the scale, so a player who is not in this almanac is rated on another one.
**Principle:** P3

## DEC-5: The area lives in `extensions.serieB.area` until format 1.2
**Status:** Superseded by DEC-8
**Context:** the game assigns an area from the club's country by a fixed table, so every Italian club falls in one area; an optional `club.area` and manifest `areas` are item G357 of the game's plan, waiting for the owner's approval there, with no date.
**Decision:** each club's intended area is kept under `extensions.serieB`, and nothing in `open-football-almanac` is edited. When format 1.2 exists, a new milestone moves it to `club.area`.
**Consequence:** until then the game puts every club of this almanac in one area and generates the others.

## DEC-6: The target is the game's need for two leagues, and the second league is generated
**Status:** Active
**Context:** the game's session confirmed on 2026-12-25 that areas come from a fixed table of countries, so every Italian club falls in one area; the smallest world has two leagues, one takes 20 of these clubs and the other is generated with invented clubs. Players are drawn into both leagues as clones. The game needs, at stature 128 or more, 204 goalkeepers, 528 defenders, 535 midfielders and 387 forwards for that world, and refuses the whole almanac if one person lacks a sub-attribute.
**Decision:** the almanac aims at those four counts, and the manifest does not claim that it fills a world alone.
**Consequence:** a new career on this almanac plays one Serie B league against a generated one until format 1.2 lets an author define areas (DEC-5).
**Principle:** P3

## DEC-7: The manifest description is two sentences and the whole scale is in the README
**Status:** Superseded by DEC-10
**Context:** DEC-4 put the whole scale in the manifest `description`, on the belief that the game does not read it. Game 0.8.2 shows it in full on the row of the chosen almanac, where it fills most of a phone's screen.
**Decision:** the `description` says in two sentences what the almanac is and that its stars are relative to Serie B, with the two levels a player needs most (7 the best the league has had, 4 a regular starter); the whole ladder, for a player and for a skill, is in the README.
**Consequence:** a reader of the built file alone no longer finds the whole ladder; the README of the tag carries it. DEC-4's rule that a game cannot adjust for the scale still holds.
**Principle:** P3

## DEC-8: Three areas of the format 1.2, one league each
**Status:** Active
**Context:** format 1.2 lets an almanac declare 2 to 4 areas and name one on each club, and Football Reborn 0.8.3 draws one league from each area. The clubs fall in north 44, centre 21 and south-islands 35 by their `mainClub` count, so each area holds the 20 clubs of a league with one division.
**Decision:** the manifest declares the areas `north` (Northern League), `centre` (Central League) and `south-islands` (Southern and Island League), every club names its area in `club.area`, and `extensions.serieB.area` goes. Every club stays playable. DEC-5 and the consequence of DEC-6 about one league and generated ones end with this.
**Consequence:** a world of up to three leagues with one division each is filled from this almanac; a league with a second division needs more clubs than the centre (21) and the south-islands (35) hold, so only the north fills one and the game invents the missing clubs elsewhere.
**Principle:** P3

## DEC-9: The almanac starts at 1948-49 and is called Italian Serie B
**Status:** Active
**Context:** the Italian Wikipedia has a single-table page, a roster page for every club-season and a statistics table on 404 of 434 of them for the 22 seasons from 1948-49 to 1969-70, which holds about 2,250 more players and 23 more club names. The seasons of 1946-47 and 1947-48 were played in groups and have no such table. The name "Serie B Almanac" does not say which country's league it is, and the user asked for "Italian Serie B".
**Decision:** the range is 1948-49 to 2025-26, built by the same pipeline, the same scale and the same sources as 1970-71 onwards; the manifest `name` is "Italian Serie B", the public repository `bartolomeo-roberti/italian-serie-b`, the working repository `bartolomeo-roberti/italian-serie-b-dev`. The release is v0.3.0.
**Consequence:** the old repository name is never created again, so GitHub's redirects keep careers of the games that stored it working (the game's advice, 2026-12-25); the commits and tags of v0.1.0 to v0.2.0 stay reachable; the topic `open-football-almanac` stays. A career begun on v0.2.0 keeps showing "Serie B Almanac"; a new one shows the new name from v0.3.0. Players of the 1950s and 1960s are rated on the scale of the 1970s onwards, so "the best the league has had" now includes them.
**Principle:** P3

## DEC-10: The manifest description says only what the almanac holds
**Status:** Active
**Context:** DEC-7 kept in the `description` that the stars are relative to Serie B and what 7 and 4 mean; the owner finds that obvious for an almanac of one league, and the game shows the description in full on the row of the chosen almanac.
**Decision:** the `description` says in two sentences which seasons, clubs, leagues and players the almanac holds and how careers name clubs outside it, and says nothing about the stars; the whole scale stays in the README.
**Consequence:** a reader of the built file alone no longer learns that its stars are relative to Serie B, so DEC-4's rule that a game cannot adjust for the scale rests on the README of the tag alone.
**Principle:** P3

## DEC-11: Head coaches of the club-seasons are in the almanac
**Status:** Active
**Context:** the almanac held no coaches, so the game invents 165 of them for a world of three leagues with one division, and a career cannot meet Scoglio, Cagni or Mutti. The infobox of 1,584 of the 1,585 club-season pages on the Italian Wikipedia names the head coaches of the season in `allenatore1`, with the matchdays each held when there were several: 2,732 entries, 812 distinct linked coaches, 464 of whom are already players of the almanac.
**Decision:** every head coach linked in `allenatore1` of a club-season of the almanac becomes a `coach` profile with a stature on the same grid as the players', and a spell for each run of consecutive seasons at one club. A coach who is also a player of the almanac gets the profile on that person's file; the others get a file of their own. A coach needs a Wikidata item, a birth year and a nationality, as a player does, and the ones that fail are counted in the README. Assistant coaches (`allenatore2`) and unlinked names are left out, and a spell that was not the whole season is not marked as a caretaker spell, because the page does not say which were.
**Consequence:** the world-size page of the game stops inventing the coaches the almanac holds; stature is the only rating, because the sources say nothing about tempo, pressing or mentality, and the game measures `developing` and `motivating` from the spells; the README no longer says "no coaches" and the manifest description names the head coaches (DEC-10 still holds: it says only what the almanac holds).
**Principle:** P3


## DEC-12: A rating reads Serie B figures apart from the other clubs', and a missing count is unknown
**Status:** Active
**Context:** the evidence line of v0.4.0 opened with "Serie B: N seasons, X apps recorded, Y goals", and X and Y added the rows of every level, so a player with 100 or more appearances below Serie B (2,757 of the 8,155) read as a Serie B veteran. A season with no count printed nothing, and a player with no count in any row (235) was rated 1.8 stars on average. 127 career rows of 80 players named a club by a bare Wikidata id.
**Decision:** the line opens with the Serie B figures of the rows that are Serie B seasons and says for how many seasons a count exists (`no count recorded` when none), lists the other clubs' appearances and goals apart, and names an unidentified club "a club not identified". The prompt says that a club not marked B is at another level, that the national team's caps are not in the line, and that a missing count is not a zero. The 2,067 players whose line changed in substance (no Serie B count, or other-club appearances at least 150 and at least their Serie B ones) were rated again; the other 6,088 keep their ratings.
**Consequence:** two answers on the same evidence differ by 0.26 stars on average, so a half-star difference between two builds is noise; the 489 players with no Serie B count moved from 2.8 to 3.2 stars on average and the rest of the population did not move.
**Principle:** P3


## DEC-13: A keeper's core skills sit where the official almanac puts a keeper of his stature
**Status:** Active
**Context:** the game's balance run of v0.3.0 found the mean of a keeper's six core skills (reflexes, shotStopping, handling, aerialCommand, gkPositioning, oneOnOnes) 3 grid units over his stature in this almanac against 39 in the official one (keepers at 4 stars or more), because the rating step set the core mean equal to the stature. In the official almanac the core mean is 5.50 stars for a keeper of 4 stars, 5.70 for 4.5, 5.98 for 5, 6.23 for 5.5, 6.36 for 6, 6.71 for 6.5 and 6.92 for 7, with a spread of 0.15 to 0.24 within a stature. Outfield players' key skills already matched the official ones (finishing +24 against +21).
**Decision:** the core mean of a keeper follows a table through these official means (`GK_KEEPING_KNOTS` in `scripts/lib/anchors.ts`), run down to a core of 1 at stature 1 because the official almanac has no keeper below 3.5 stars, and the ten goalkeeping skills move together to put it there. The levelling is applied again when a person file is written, so a change of the table reaches every stored rating without a model call. Stature is not touched.
**Consequence:** at each stature from 4 to 7 stars the core mean of the keepers here is within 0.07 stars of the official almanac's; each of the ten skills is within 12 grid units of the official mean offset.
**Principle:** P3


## DEC-14: The scale is one for every era, and the prompt says so
**Status:** Active
**Context:** the 1,797 players born before 1940 averaged 3.8 stars against 4.2 to 4.4 for those born in 1940 to 1979. At equal Serie B seasons and a count in every season the cohort of the 1930s rated 0.2 to 0.3 stars under the 1940s, for every role, although they play as many appearances a season (21 to 22 against 22 to 24). The anchors named in the scale text are players of the 1970s to the 2010s, and the prompt did not say that a player of 1955 is judged against his own years.
**Decision:** the prompt says that the scale is one for every era: a player is judged against the Serie B players of his own years, and is not rated lower because he played before the 1970s, because little is written about him or because only part of his career is in Serie B. The 1,797 players born before 1940 were rated again with it; the other 6,358 keep their ratings because a control of 60 players born in 1940 to 1969 did not move (-0.04).
**Consequence:** the players born before 1940 average 3.98 stars (3.79 before) and 61% of them rate four stars or more (52% before). At equal seasons and a count in every season the cohort of the 1930s is 0.1 to 0.2 under the 1940s to 1950s for 2 or more seasons, and 0.4 under for a single season. No anchor of the scale text is older than 1950; none was added, so the scale text and the manifest are unchanged.
**Principle:** P3

## DEC-15: A coach's formations are copied from All-Time Legends and collected in three passes, with nothing deduced
**Status:** Active
**Context:** none of the 784 head coaches had a formation, so the game gave every one of them the formations of his era, and the owner asked for the preferred formations of the coaches (2026-12-26): copy those that All-Time Legends already holds and use the same collection methods for the others.
**Decision:** the 63 coaches that are also coaches of All-Time Legends (same Wikidata item) take its formations when it has them (46 of the 63). The others are asked in the three passes of that almanac: a search-grounded model (Sonar Pro) over the whole career, read by a judge model (Haiku) into the format's 25 formations; for the coaches still under two formations and with three or more seasons at Serie B clubs, the line-ups of each spell (born from 1940) or the system of play of each spell (born before 1940, where the pyramid 2-3-5 and the WM 3-2-2-3 are named). A coach's list is ranked by the years of the spells it comes from and holds five at most. Nothing is deduced from other coaches or from the era: a coach with no evidence keeps none and the game gives him the formations of his years, as it did for all of them before. `research/coach-formations.json` holds the result and `write-people.ts` reads it, so rewriting the people files keeps it.
**Consequence:** the file keeps the method of each coach's list and, for the copied ones, the legends id; it does not keep a source for each formation, because the judge reads a model's search result and not a page we fetched. 435 of the 784 coaches have at least one formation; the 349 without are mostly born before 1940 (247 of them), for whom little is written about the systems of their teams, and 55 of them have 3 or more seasons at Serie B clubs (the passes by spell ran for the coaches of that length with fewer than two formations; those born before 1940 got only the system of play, not the line-ups).
**Principle:** P3

## DEC-16: A player's positions follow All-Time Legends where it holds him, and the same criteria where it does not
**Status:** Active
**Context:** the rating run asked only for a main position inside the role Wikidata gave, so no player had other positions and 69 players (0.85%) were right or left attacking midfielders, 50 of them with a midfielder role and 19 with a forward role, against 34 of 10,169 (0.33%) in All-Time Legends. Of the 18 that both almanacs hold, the other had 11 as wingers, 3 as attacking midfielders and 3 as flank midfielders. The owner pointed at those players on 2026-12-26 and asked for a comparison with the other almanac.
**Decision:** for the 869 players that are in both almanacs (same Wikidata item) main position, role and other positions are copied from All-Time Legends; its goalkeepers (87) are left as they are. For the 894 other players whose main position was a wide attacking midfielder, a winger, a flank midfielder or an attacking midfielder, a search-grounded model (Sonar Pro) read by a judge (Haiku) gives the main position with a confidence and how often he played each of 13 outfield positions, with the criteria of All-Time Legends (winger of a front three who finishes is RFW/LFW; the wide playmaker who drifts inside RAM/LAM; the flank of a flat midfield four RMF/LMF; a second striker is CAM or a flank; a flank wins over the centre when the evidence is split). The main position changes only on high confidence with the new main at level 4; every other position judged 2 or more becomes an other position at level 3 or 2, the old main at 3 when it changed, five at most. The role follows the line of the main position, as in All-Time Legends. Players are not rated again: the ratings of the 60 attributes were asked whatever the position, and only a keeper's differ by role. `research/position-fixes.json` holds the result and `write-people.ts` applies it.
**Consequence:** 1,614 players have an entry (782 copied, 832 reviewed), 503 changed main position and 1,304 have other positions. Attacking midfielders on the wing are 26 (0.3%); 20 of them can also play as a winger. The 6,300 players outside both groups keep their main position and have no other positions, so the game takes the fallbacks of the format for the slots they do not list.
**Principle:** P3

## DEC-17: Missing seasons and missing figures come from the same sources, limited to completed league seasons
**Status:** Active
**Context:** 46.5% of the career rows had no appearances (13% in All-Time Legends), 3,071 players had seasons missing between their first and last row, and 235 players had no count in any row. The owner asked on 2026-12-26 for the gaps to be fixed with the various sources. DEC-2 limited the second source to figures on rows that already existed.
**Decision:** the second source also supplies season rows that a career lacks, under the same pace and the same stop (the first 403 or 429). A row is added for a league season (the four league tiers, no cup) of a player with at least one appearance, when no row of the career starts in that year; it carries figures only when the season is fully recorded for the player's club (the rule of DEC-2: at least 95% of the longest fixture list of the competition, at least 10 games, at most 70 appearances); it names a club file when the club is one of the almanac's and a plain club name otherwise; seasons before the player's 15th year are dropped. A season that starts after 2025 (2025-26 is the last the almanac covers; the next is being played) gets neither a row nor figures from this source or from the searches. A row with no figure left is filled, in this order, from the cached season when the row is the player's only one that year and the cache holds one club with league games that year, fully recorded (it agreed on 96.9% of the 16,234 rows whose club name differed and whose figure was already known); then, for the 700 players of the highest stature, from a search-grounded query per chunk of 40 rows (Sonar Pro read by Haiku), where a row is written only when the answer gives an integer from 1 to 70. No file names the second source, and no row carries a `sources` entry for a figure it supplied.
**Consequence:** 13,457 rows were added to 3,204 players, 8,709 of them with figures; figures were written on 17,182 existing rows (7,695 where the club matched, 7,624 by the season rule, 1,863 from the searches). Rows without appearances fell from 51,258 of 110,276 (46.5%) to 38,824 of 123,733 (31.4%), players with missing seasons from 3,071 to 2,022 (7,398 seasons to 4,183) and players with no count from 235 to 30. The seasons that remain are mostly seasons the source holds no league game for (a lower division or a country it does not cover, a season on loan, an injury). Searching for the other 6,752 players would take 6,753 more queries, about $70 at list price, and the figures that come back are the ones the pages state, so it was not run. The persons whose rows changed were rated again, because the rating reads the career rows. The same searches were then run for the next 399 players by stature (M20, `v0.4.4`): 982 more rows have figures, and rows without appearances are 37,842 of 123,733 (30.6%). The remaining 6,353 players were searched next (M21): 12,562 more rows of 4,841 players have figures, and rows without appearances are 25,280 of 123,733 (20.4%). A player whose new rating moved by a star or more was rated twice more and keeps the median of the three.

## DEC-18: Every player has a skin tone, from the first of four steps that answers
**Status:** Active
**Context:** 7,278 of 8,155 players had no `skinTone`, and the game then draws one from worldwide weights without looking at the nationality: 843 Italians (14%) came out dark or very dark, against 3 of the 522 whose tone was known. The owner asked on 2026-12-26 for All-Time Legends to be copied first and for photos to be used.
**Decision:** the tone comes from All-Time Legends when it holds the player; else from a photo read by two vision models, taking the darker answer when the first reads medium or darker; else from a text model or a known family background; else from the commonest tone of the nation. The text model is not followed where at least 80% of a nation's players are light, unless it says dark. The photos are in neither repository. `research/skin-tones.json` keeps the tone and the step of each player, and an entry with step `owner` wins over the copied tone.
**Consequence:** 2,664 tones come from a photo, 131 from the text model or the background, 4,483 from the nation. On 137 players with a known tone the photo reading matched 105 and was one step away on 29. 40 of the 6,410 Italians are medium, dark or very dark. A conformance check fails when a player has no valid tone.
**Principle:** P3

## DEC-19: Every person has a DNA code made from his name
**Status:** Active
**Context:** no file gave a `dnaCode`, so the game invented one from the surname in the order of the ids and drew random letters once the surname's combinations were taken: 4,014 of 8,470 people had a letter that is not in their name (Scoglio `HYD`).
**Decision:** a script assigns all the codes together, the people with more stars first: the All-Time Legends code when it reads as the name, else the first three letters of the surname, else other letters of the surname in order, else the initial of the first name with letters of the surname. No triple letters and no offensive words. `research/dna-codes.json` keeps the codes, a code already in it does not change, and `buildExtensions` in the manifest carries them into the build.
**Consequence:** 706 codes have a letter from outside the name, held mostly by people with few stars. A person added later takes what is free.
**Principle:** P3

## DEC-20: Stars and skills are spread as in All-Time Legends
**Status:** Active
**Context:** overall stars ran from 1.0 to 7.0 against 3.5 to 7.0 in All-Time Legends, an outfield player's best skill was 1.8 to 1.9 stars above his overall stars against 0.8 to 1.1, and half of the coaches had 2.5 stars. The owner asked on 2026-12-27 for the minimum, maximum and distribution of All-Time Legends, and chose to apply them both to the overall stars and to the skills inside each player, with the champions as exceptions.
**Decision:** the model's ratings give the order, and `write-people.ts` gives each player of a role, by rank, the star level that rank has in All-Time Legends; each skill moves the same way among the players of the same position and new level. Coaches move by rank on their stars. A player the model rates 7 stars stays at 7, and a player with 6.5 stars or more in All-Time Legends takes its skills and never falls below its stars. `research/spread-target.json` and `research/champions.json` hold the reference.
**Consequence:** the values have the same shares as in All-Time Legends without being on the same scale of ability. 8,150 of 8,155 players rate four stars or more (5,561 before), and 914 have 6.5 stars (326 before). A player's stars change when players are added, because they depend on his rank.
**Principle:** P3
**Exception:** P3 says a star level is judged against Serie B; that holds for the order of the players and no longer for the share of players at each level.

## DEC-21: Careers are completed from the players' pages and kept up to the season in progress
**Status:** Active. Amends DEC-2 and DEC-17.
**Context:** 4,183 seasons were missing inside the careers, and the owner asked on 2026-12-27 for the active players to have their figures up to the day. DEC-17 gave the season in progress neither rows nor figures.
**Decision:** a season missing inside a career is added when the career table of the player's Italian Wikipedia page states the club; it carries figures only when the stated range is that one season. Rows before the age of 15 with no recorded game, at 50 or older, or after the end of the career on the page are removed, and so is a player left without a Serie B season. From 2025-26 on, the second source supplies the league figures and the clubs of the players still active, the season in progress included; a figure never goes down, except on the rows read by hand and found with a wrong club, season or count. A calendar-year season is written as the split season that ends in it. The season in progress is no evidence for the rating.
**Consequence:** the figures of 2026-27 are those of the day they were read and age from then on; the stars do not change with them.
**Principle:** P1

## DEC-22: Every coach has a playing style, judged where he is known and estimated elsewhere
**Status:** Active. Amends DEC-11.
**Context:** no coach had `characteristics`, because DEC-11 found nothing about style in the pages it read, so the game read the middle or drew a value. The owner asked on 2026-12-27 for the styles of All-Time Legends to be copied, for the others to be judged from knowledge of the coach, and for every coach to be filled, with a random step of one where little is known.
**Decision:** a value All-Time Legends holds is copied. Otherwise it comes from two independent judgements by a language model that leave blank what they do not know: a gap of one takes the judge who knows the coach better, a gap of two or more is settled by hand in `research/coach-style-fixes.json`. A value neither gives is estimated from the first formation, the years of work, the birth year, the promotions less the relegations and the stars, plus a step of one at most drawn from the coach's id, so a rebuild gives the same value. `research/coach-styles.json` keeps the method of every value.
**Consequence:** the game no longer draws or measures any of the ten for these coaches. An estimated value says little about the man; the file tells it from a judged one.
**Principle:** P3
**Exception:** the estimated values rest on no source about the coach; the owner chose a filled profile over a blank one.
