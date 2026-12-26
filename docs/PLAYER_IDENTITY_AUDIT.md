# Player identity audit (26 December 2026)

Every player record we hold (16,594) was compared with every player on the source's list (16,661), and with the source player id recorded on each scraped scorecard row.

## What can go wrong, and what decides it now

| Case | How many | What happens |
|---|---|---|
| The same person under a new record for another side (franchise, U19, A team) | about 800 | 207 merged: both records carry one source id on their scorecards, names and gender agree and they never share a match. 625 rest on a name match only and are left for review. |
| Namesakes: several source players with one name (321 names are shared) | 732 source players | The scorecard id decides. Without one, no link is made by name. |
| A link the scorecards contradict | 91 | The scorecard wins, unless it is a minority of a long history or the old player fits the initials better. |
| Not linked although the scorecards name the player | 496 | Linked when one source id and one record agree. |
| One record carrying two source ids (namesakes mixed together, or a source duplicate) | 29 | Nothing is decided from the scorecards. Review. |
| Names agree across records but genders differ | 6 | Never merged. |
| Names disagree on one source id (shared surname and initial) | 55 | Never merged. |
| Spelling variants and aliases | 346 links | Kept; a hand line in `data/mappings/player_identity.csv` overrides. |
| Initials and surname fit more than one source player | 403 linked, 593 not | Scorecard id where there is one, otherwise unproven. |
| Never seen by the source | about 5,600 | Mostly older history. Left unlinked. |

## The rule that stops new cases

The site build reads the source id on every scraped scorecard (`card_links` in `src/cricket_site/identity.py`) before it tries any name match, so a new player or a new side links itself on the next build.
Merging the history of two records still takes a line in the hand-checked file.

## Limits

- A link with no scorecard behind it still rests on names. It is not proven.
- The source's list carries no gender, team or birth date, so those cannot break a tie from the list alone.

## Review pass against the source's player pages (same day)

2,261 pages were read by script for 1,758 open cases; one page had no usable data.
A second record was accepted when it carried the source id on its scorecards and the page's gender and team list confirmed the other record.
An unlinked record was accepted when it was the only candidate whose page listed its team.
About 600 lines were added to the hand-checked file. The page's team list is often incomplete, so a missing team proves nothing: those cases stay open, about 600 unlinked and about 390 possible duplicates.
