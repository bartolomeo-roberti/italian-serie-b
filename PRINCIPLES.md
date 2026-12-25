# Principles

Read by design before a plan is proposed and by the executor before every run.
A milestone that departs from one needs an approved exception in `DECISIONS.md`.

## P1: A value has a fetched page behind it, and a source entry names only a page that stated it
Traceability wins over completeness: a field no page states stays empty, and a `sources` entry is never written for a page that did not give the value.
Non-goal: estimated values, and a source named for a figure it did not give.

## P2: The world is Serie B
Fidelity to the game's draw wins over completeness of careers: every club with a file has played Serie B, and every other club of a career is a `clubName` row.
Non-goal: a club file for a club outside Serie B, made to show a transfer or a trophy.

## P3: Stars are relative to Serie B
A 7-star player is the best the league has had, not the best of all time, so ratings here are not comparable with `all-time-legends`.
Non-goal: a scale that keeps both almanacs comparable.

## Reviewers

| Criterion | Published source | Heuristic | Applicable scope |
|---|---|---|---|
| C-THREAT | [Adam Shostack, Threat Modeling](https://shostack.org/resources/threat-modeling) | Ask what is being built, what can go wrong, what mitigates it and how mitigation is verified. | `scripts/` that fetch pages or call the model, and the files they write |
| C-LANGUAGE | [Eric Evans, Domain-Driven Design Reference](https://www.domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf#page=10) | Use the domain's ubiquitous language within its bounded context. | The format's and the game's terms (heritage, area, `mainClub`, stature) in `scripts/`, `specs/` and `README.md` |
