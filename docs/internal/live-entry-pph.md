# Live-entry contests — points per hole

Executive summary. Golf contests that stay open through Sunday afternoon, scored on points per hole. Current paid contests still lock at the first tee and rank raw Stableford totals. This format is not live.

## Goal

A player can add a lineup to a contest at any time from the open until the field can no longer fill a legal roster. Each new lineup is a new entry and a new buy-in. A user may enter up to **5** lineups in one contest. Early and late entries share one field, one leaderboard, and one prize pool.

The contest is the same game on Thursday morning and Sunday morning: pick up to four golfers, lock, watch holes, highest form wins.

The first ship includes paid contests.

## Scoring

Each lineup scores **only holes its golfers finish after that lineup locks**. A golfer still on the tee has the rest of the round ahead. A golfer already through 12 has six holes left that day. A golfer marked `CUT` or `WD` adds no further holes.

A golfer with **fewer than 10 holes left** cannot be picked. That is the late cutoff: new lineups stay available while at least four eligible golfers remain.

Hole values stay Modified Stableford (birdie `+2`, par `0`, bogey `−1`, and the rest of the current table). Holes are the only source of points: made-cut and position bonuses are off in this format.

The board ranks **points per hole**, pulled toward the field so a short card and a full card sit on one scale:

```
raw_pph     = points / holes
ranked_pph  = (points + prior × k) / (holes + k)
```

| Term | Source |
|------|--------|
| `points` | Sum of Stableford on holes finished after lock. Live scorecard. |
| `holes` | Count of those holes. Live scorecard. |
| `prior` | Hardcoded `0.25`. |
| `k` | Format constant. `72`. |

Higher `ranked_pph` wins. Ties use the current contest order: prediction distance to the winning FORM, then earlier entry. See [lineup-tie-breaker.md](../platform/lineup-tie-breaker.md).

## Tunable constants

These values are format settings. Rank always uses unrounded `ranked_pph`. Changing a display constant does not change who wins. Changing `prior`, `k`, the pick floor, or the lineup cap does.

| Constant | Value | Role |
|----------|------:|------|
| `prior` | `0.25` | Field Stableford per hole. Shrink target and FORM baseline. |
| `k` | `72` | Imaginary holes scored at `prior`. Late-entry balance. |
| FORM field mark | `50` | Displayed FORM of a field-rate card. |
| FORM multiplier | `200` | `50 / prior`. Display only: `form = round(200 × ranked_pph)`. |
| Pick floor | `10` holes | Minimum holes left for a golfer to be pickable. |
| Lineup cap | `5` | Max lineups per user per contest. |

### `prior = 0.25`

**Rationale.** `prior` is the ordinary Stableford rate of the field. The 2026 completed-event sample is **175,470 holes**, mean **0.259**. `0.25` is that rate, rounded and frozen so every event uses the same number.

It is hardcoded. It is not read from the live leaderboard, and it does not move when the cut falls.

**Tweak later.** Raise `prior` if the live field is scoring hotter than `0.25` and FORM sits high all week. Lower it if FORM sits low. A new season sample can replace `0.25` with a new frozen mean. If `prior` changes, the FORM multiplier changes with it: `multiplier = 50 / prior`.

### `k = 72`

**Rationale.** `k` is a pile of imaginary holes scored at `prior`. `72` is one full round across a four-pick (`4 × 18`). On the 2026 cards it keeps a Thursday skill lock as the strongest ticket and leaves a Sunday skill lock as a live, smaller shot.

| Card | Typical holes | Weight of `prior` at `k = 72` |
|------|--------------:|------------------------------:|
| Thursday lock, four golfers, full week | ~288 | ~20% |
| Saturday lock, four golfers, weekend | ~144 | ~33% |
| Sunday lock, four golfers, final round | ~72 | 50% |
| Sunday afternoon lock, four golfers | ~40 | ~64% |

**Tweak later.** Higher `k` trusts a short card less: Sunday FORM stays closer to 50, heaters need more holes to climb. Lower `k` trusts a short card more: Sunday variance and late skill tickets win more often. Replay markers: `k = 36` let Sunday sides win too often; `k = 144` pushed late skill tickets too far down.

### FORM field mark `50` and multiplier `200`

**Rationale.** Players see an integer. Field rate should print as a round number. `50` is that mark. Because `prior` is `0.25`, `50 / 0.25 = 200`, so `form = round(200 × ranked_pph)`. A `0.38` card prints **76**. A `0.41` card prints **82**.

**Tweak later.** The field mark is display-only. `100` would make field form 100 and the multiplier `100 / prior`. Rank stays on `ranked_pph`. If `prior` changes and the field mark stays 50, recompute the multiplier.

### Pick floor `10` holes

**Rationale.** A golfer needs enough holes left for the lock to be a real card. Ten holes is a bit more than half a round. That floor is also the late cutoff: new lineups stay available while at least four eligible golfers remain.

**Tweak later.** Raise the floor to close entry earlier in the day. Lower it to allow later Sunday adds. The floor is per golfer, by holes remaining, not by clock time.

### Lineup cap `5`

**Rationale.** A user can add another card when the board moves, and the cap stops one account from buying every remaining heater.

**Tweak later.** Raise the cap for more live adds. Lower it to keep the contest closer to one or two cards per player.

The lineup card still shows raw Stableford and holes counted since lock. The leaderboard shows **FORM**.

## User-facing score

The board ranks on full `ranked_pph`. Players see an integer **FORM**, normalized so a field-rate card is **50**:

```
form = round(200 × ranked_pph)
```

| Card | `ranked_pph` | FORM |
|------|-------------:|-----:|
| Field rate | 0.25 | 50 |
| Strong | 0.38 | 76 |
| Hot | 0.41 | 82 |

Rank uses the unrounded `ranked_pph`, so two lineups that both display `76` still have a true order.

FORM can print above **100** on a heater and below **50** on a cold card. The scale has no cap.

### Label

The column label is **FORM**.

**FORM** is how the lineup is playing since lock, on a scale where the field is 50. Highest form wins.

**PTS** stays on the golf scorecard and on the lineup’s raw Stableford since lock.

### Surfaces

| Surface | What the player sees |
|---------|----------------------|
| Leaderboard / entry header | Integer FORM, label **FORM** |
| Lineup card | Each golfer’s Stableford since lock, plus holes counted |
| Scorecard | Full tournament card, unchanged |
| Timeline | FORM over time |
| Picker | Golfers with fewer than 10 holes left are unavailable |

### Copy

Three lines on the contest, next to Enter:

1. Enter anytime. A golfer needs at least 10 holes left.
2. Your golfers score holes they finish after you lock.
3. Highest form wins. 50 is an average day, 75 is strong, 100 is exceptional.

Lock confirm: **This lineup starts scoring on the next hole each golfer finishes.**

Live pick row: `thru 7 · +3 since lock`

FAQ ranking line: **Form** — higher form wins. Form is the lineup’s points per hole since lock. 50 is an average day, 75 is strong, 100 is exceptional. Ties use the same tie-breaker as other contests.

FAQ bonus line: **Bonuses** — every point comes from a hole. There are no bonuses for making the cut or finishing in the top three.

The cut needs no extra rule. After Friday the picker offers the weekend field. A Thursday slot that misses the cut shows `CUT` and stops.

Players see raw Stableford on the card and FORM on the board. The pull toward the field stays inside the FORM number.

## Areas of change

| Area | Work |
|------|------|
| **Scoring** | Per-lineup lock snapshot; hole credit after lock; made-cut and position bonuses off for this contest type; hardcoded `prior = 0.25`; format constant `k = 72`; ranking on `ranked_pph`; existing prediction tie-break against winning FORM. Hole Stableford is already on the live scorecard. |
| **Contest lifecycle** | Join and add-lineup stay open while a legal roster can still be built. Contest statuses change so paid primary entry stays allowed through that live window. A user may enter up to 5 lineups in one contest. |
| **UI** | Contest lobby, picker (10-hole floor), lock confirm, lineup card (`since lock` holes and Stableford), leaderboard **FORM** integer with field = 50, FAQ and how-to-play. One board for every lock time. Tie-break slider stays. |
| **Live pipeline** | Five-minute score pass writes per-lineup holes, raw points, `ranked_pph`, and FORM. Timeline uses FORM. |
| **Paid entry** | First ship includes money. On-chain join is `OPEN` only today. Contest statuses change so primary entries can land through the live window. |
| **Agents** | Scout, join, and contest copy follow the live window, the 5-lineup cap, and FORM. |

## Decisions

| Item | Decision |
|------|----------|
| Pick floor | A golfer with fewer than 10 holes left cannot be picked. |
| `prior` | Hardcoded `0.25`. |
| Lineup cap | 5 lineups per user per contest. |
| First ship | Paid contests included. |
| Paid window | Contest statuses change so entry stays open through live play. |
| Tie-break | Same as current contests: prediction distance to the winning score, then earlier entry. Winning score is FORM. |
| Bonuses | Made-cut and position bonuses are off. A position bonus adds points without holes, which favors a late lineup built from the current leaders. |
