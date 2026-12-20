# Testing and tuning FM-Lite

FM-Lite's game logic can run without the UI through `GameCore` (at the bottom of `src/FootballManager.jsx`). The tools in `tools/` use it to play thousands of matches or whole 20-season worlds in a few minutes. You can then check the results against real football instead of guessing.

## Commands

Run `npm install` once (it adds `esbuild`), then:

| Command | What it does | Time |
|---|---|---|
| `npm run test:engine` | 4,000 matches: goals, results, cards, corners, xG, scorelines, plus a tactic exploit hunt | ~2 min |
| `npm run test:world` | 3 worlds x 20 seasons: title variety, promotion, ratings, budgets, wonderkids, ages | ~6 min |
| `npm run tune:engine` | Searches for the best match-engine `CONFIG` values automatically | ~5 min |

You can also run a tool directly with your own numbers, for example `node tools/test_real_engine.js realism 10000`.

To try settings without editing the game, put them in a JSON file and set `CFG`:

```
# PowerShell
$env:CFG="my-settings.json"; node tools/test_real_world.js 20 3
```

## Tuning settings added in 1.13.0 (all in `CONFIG`)

| Setting | Was | Now | Why |
|---|---|---|---|
| `BASE_CHANCE` | 0.14 | 0.165 | Only 1.97 goals a game, and 0-0 was the most common score (15%) |
| `HOME_CHANCE` | (new) | 1.33 | Home sides only won 36% of games, which is too low |
| `LATE_CHANCE` | (new) | 0.45 | Too few late goals (17% vs ~22%) |
| `CORNER_RATE` | 0.06 (hard-coded) | 0.085 | 7.5 corners a game vs ~10 |
| `FOUL_RATE` | 0.12 (hard-coded) | 0.17 | Too few fouls and cards |
| `YELLOW_SHARE` | 0.156 (hard-coded) | 0.21 | 2.0 yellows a game vs ~3.8 |
| `RED_SHARE` | 0.004 (hard-coded) | 0.001 | Keeps reds realistic once yellows went up |
| `BOOKED_CAUTION` | (new) | 0.15 | Booked players now tackle more carefully. Without this, more yellows meant far too many second-yellow reds |
| `AI_YOUTH_PER_SEASON` | (new) | 1 | AI clubs had no academies, so the world ran out of young talent (wonderkids 23 → 6 over 20 seasons) |
| `AI_YOUTH_HEADROOM` | (new) | [6, 18] | Potential range for those youngsters |
| `AI_RUNNING_COST` | (new) | 1.0 | AI clubs got steadily richer every season because income beat wages |
| `DEV.LATE_GROWTH_AGE` / `DEV.LATE_BASE` | (new) | 26 / 1.2 | Players stopped improving at 23, so ability peaked at 22-24 instead of 26-29 |

## Bug fixed

**A manager sacked from their first job always got zero offers and had to retire.** A new manager has reputation 45. Being sacked drops that to 37 *before* the job search, which only looks at clubs with reputation 43 or lower, but the lowest club in the game is 45. Now, if no club qualifies, the lowest-reputation clubs always make an offer.

## Results (before → after)

### Match engine (4,000+ matches)
| | Before | After | Real football |
|---|---|---|---|
| Goals per game | 1.97 | 2.74 | ~2.75 |
| Home wins | 36% | 41% | ~45% |
| Draws | 31% | 26% | ~26% |
| 0-0 draws | 15% | 7.7% | ~7.5% |
| Shots per game | 18 | 26 | ~25 |
| Yellows / reds | 2.0 / 0.16 | 3.9 / 0.09 | ~3.8 / 0.12 |
| Corners | 7.5 | 10.1 | ~10 |
| Penalties | 0.19 | 0.27 | ~0.28 |
| Late goals (after 75') | 17% | 21% | ~22% |

Tactics: no exploits before or after. Against the game's AI, every preset stays within about ±0.1 pts/game of the default (best: short-passing "tiki-taka" at +0.07).

### 20-season world
| | Before | After | Healthy |
|---|---|---|---|
| Promoted clubs staying up | 21% | 53% | 40-65% |
| Different SA champions | 2.7 | 4.0 | 4-8 |
| Wonderkids after 20 seasons | 23 → 6 | 23 → 12.5 | stable |
| Lower-division ratings (start → end) | +4.7 | +0 to +2.6 | ±3 |
| Clubs in debt | 0 | 1 of 40 | 0-3 |

## Still to fix (found by the tests)
1. **One club can dominate.** It was already there before these changes: one club can win 9-11 of 20 titles. The likely cause is rich clubs getting richer and buying the best players. Ideas to test: a wage cap per division, stars asking to leave a dominant club, or better youth luck for small clubs.
2. **Top-flight ratings creep up** by about +5 over 20 seasons, while the lower divisions stay level.
3. **Home win rate** tops out around 41%, not 45%. Part of it is the AI's own home/away planning.
4. **In-match injuries** are a little high: 0.33 a game against ~0.25. Not yet a setting.
5. **Using the default tactic is a slight disadvantage against the AI** (about 1.2 pts/game against equal sides), because AI managers adapt their plan to the opponent. That's probably good design, since it rewards you for setting tactics.

Test numbers vary a little between runs because matches are random. Treat a difference under about 0.05 pts/game, or 1-2 percentage points, as noise.

## Added in 2.0.0

- `npm run test:fingerprint` plays 3 seasons with a fixed seed and prints one number. It was `9336f7c6078c2cce` both
  before and after the 2.0 file split, which proves the split changed nothing. It must stay the same unless you change
  gameplay on purpose.
- `npm run test:storage` checks the desktop save database: importing old JSON saves, the autosave backup and a
  40,000-player save.

## Added in 2.1.0: Quick detail and speed

**Quick model vs full engine** (4,000 random computer-vs-computer matches each, `npm run calibrate:quick`):

| | Full engine | Quick |
|---|---|---|
| Home win / draw / away | 43.9 / 22.4 / 33.8% | 43.8 / 22.3 / 33.9% |
| Goals per team per game | 1.48 | 1.49 |
| xG per shot · on target | 0.113 · 35% | 0.123 · 35% |
| Home possession | 48% | 48% |
| Injuries per team per game | 0.16 | 0.17 |
| Fitness lost per 90 min | 24.2 | 24.5 |
| Goals by forwards / midfielders / defenders | 67 / 21 / 10% | 66 / 22 / 9% |
| Assist rate | 68% | 69% |
| Avg rating after win / draw / loss | 7.21 / 6.61 / 5.98 | 7.31 / 6.59 / 5.94 |
| Keeper rating (with clean sheet) | 7.19 (8.06) | 7.18 (8.18) |

Points per game for the home side, grouped by strength gap, match within sampling noise in every group, so strong
teams beat weak ones at the same rate. 10-season worlds with every league on Quick stayed as healthy as with every
league on Full (player levels, ages, squad sizes, finances).

**Season time** (same world, best of 3):

| | Time |
|---|---|
| 1.16 | 4.1 s |
| 2.1, every league full | 3.4 s |
| 2.1, default (your nation full) | 2.5 s |
| 2.1, every league quick | 1.9 s |

The fingerprint (every league on full detail) is still `9336f7c6078c2cce`, so the full engine is unchanged.
`npm run test:batch` proves continuing several days at once gives exactly the same game as day by day.

## Added in 2.2.0: the Big world

- The Classic world is unchanged: the fingerprint is still `9336f7c6078c2cce` (until 2.3, see below).
- `npm run test:big` plays Big-world seasons (180 clubs, about 3,700 players) headless, like the background worker:
  about **5 seconds per season** (14.6 s before the worker's no-copy mode and the cached AI market check). Every season
  32 clubs move between tiers, in all 16 tier pairs, and every league stays at 10 clubs.
- 8 Big-world seasons, average first-XI OVR by tier: tier 1 65.7 → 69.3, tier 2 56.6 → 61.5, tier 3 53.0 → 57.3 (the
  tiers keep their gaps; the same gentle rise as the Classic world). Budgets stay steady; 1 club of 180 in debt; average age 25.9.
- Desktop app, Big world: Continue takes 0.13 s on average; the autosave is 3.8 MB (0.4 MB compressed in the database).
- `npm run test:batch` (also with `WORLD=big`): day by day, several days at once and the worker's no-copy mode give
  identical games.
- Cup checked with 10, 20 and 30 clubs.

## Added in 2.3.0: staff at every club

`npm run test:staff` checks (all pass):
- New games: every club has 9 staff (Classic: 405 staff with 45 free agents; Big world: about 1,800 with 196 free agents).
- Bigger clubs have better coaches (Big world: 13.8/20 at reputation 75+, 7.9 below 55), while the average
  development effect across all clubs stays neutral (×1.01), so the world doesn't inflate.
- Your scouting network is your two scouts; hiring, the full-post rule, renewing and releasing (with pay-off) work.
- After 3 seasons, computer clubs are still fully staffed and staff have aged correctly.
- A pre-2.3 save converts: your four old staff keep their names (old 2★ ≈ 2.5★ now), scouts keep their ids so
  scouting assignments carry on, and every club gets staff.

10-season Classic worlds (2 worlds), 2.1 → 2.3: Div 1 XI 69.8 → 70.7, Div 3 69.9 → 70.8, gap best–worst 15.8 → 16.1,
age 25.7 → 25.6, no clubs in debt, wonderkids at the end 8 → 16.5 (good heads of youth lift computer clubs' intakes too;
the world starts with 23). Big world speed is unchanged (about 5 s a season in the worker).

The fingerprint changed on purpose to `5c44ecf66818d8b9` (staff change development and injuries at every club).

## Added in 2.4.0: detailed stats, free transfers, player willingness

**Stats never change results.** With only the stats added, every result over 3 seasons (scores, scorers, minutes,
assists, transfers, player OVRs) hashed identically to 2.3: the box score uses its own seeded random numbers.

**Realism of the stats** (one season, per team per match, full engine / Quick):
possession 50% · shots 13.6 / 13.1 · on target 4.6 / 4.5 · xG 1.52 / 1.54 · passes 456 / 454 at 79% · tackles 16 ·
interceptions 10 · dribbles 9 · fouls 11.5 · yellow cards 1.8 / 1.9 · corners 5 · distance 111 km.
Per 90 by position (GK/DEF/MID/FWD): passes 15/41/56/29, tackles 0/2.1/1.7/0.5, key passes 0/0.5/1.6/0.8, km 5.3/10.1/11.6/9.8.

**Transfers** (Classic world, 4 seasons): 12–25 free-agent signings a season (2.3: 1–3) on top of the same number of
paid transfers. 10-season health over 6 worlds (seeds 300), 2.3 → 2.4: different champions SA 2.3 → 2.5, England
2.3 → 3.2; gap best–worst XI 18.6 → 17.0; tier-1 XI at the end 70.4 → 72.0; squads 21.4 → 20.6; clubs in debt 0.2 → 1.2.
Earlier 3-world runs suggested more dominance; more worlds showed that was noise (2.3 itself swings from 3.0 to 5.3 on
"longest SA title streak" between seed sets). `OVERRIDE='{...}'` and `SEED_BASE=` let `test_real_world.js` try settings and seeds.

Fingerprint from 2.4: `31bd07dbc42b3a9c`.

## 2.5.0: rebalance

Three problems the tests found, and what fixed them:

1. **Star strikers scored too much** (34 goals in 18 games in one test season). Forwards' shot weight 6 → 3.2,
   defenders 0.5 → 0.55, and a player's quality counts with exponent 0.5 when picking who shoots. Tiki-taka's short
   passing bonuses were trimmed (possession 1.05 → 1.03, accuracy 0.03 → 0.015; slower tempo possession 1.03 → 1.02).
   Match knobs re-tuned with `tools/tune_real.js` (2.72 goals, 43% home wins, 25% draws, 7.5% 0-0). Quick model refitted.
2. **Leagues kept getting stronger for ten seasons** (top-tier XI 64.7 → 72). Cause: the player generator gave every
   age the same level and youngsters potential ~11 above it. It now follows an age curve (`GEN_AGE_CURVE`) with
   potential centred on the prime level, rare wonderkids and rare prime-age stars. Decline now starts at 30.
3. **Top clubs' money and reputation kept climbing** once players stopped inflating. Computer clubs reinvest part of a
   big surplus; reputation changes are rebalanced per nation.

`npm run test:balance` (new):

### Inside teams (2 seasons, 18-game leagues, full detail)
| Metric | FM-Lite | Real |
|---|---|---|
| Top scorer's share of team league goals | 35% (max 60%) | 25–30% (rarely 40%) |
| Top shooter's share of team shots | 26% (max 40%) | 20–25% (rarely 35%) |
| Forwards' share of goals | 53% | 50–60% |
| League top scorer: goals per game | 0.90 (16.1 in 18) | 0.65–0.85 |
| League top scorer: shots per 90 | 4.3 | 3.5–4.5 |
Top shooter's share by formation: 4-2-3-1 29% (11), 4-4-2 26% (39), 3-5-2 27% (3), 4-3-3 24% (27)

20 seasons (2 worlds, quick detail), average XI by division, start → season 10 → season 20: 64.6 → 64.5 → 66.6,
56.3 → 56.4 → 56.3, 66.2 → 65.0 → 66.1, 57.1 → 56.3 → 54.5; top-tier budgets level off around €5m.

10 seasons, 6 worlds (seeds 300–305, full detail):

| Metric | 2.3 | 2.4 | 2.5 | Healthy range |
| SA top flight: different champions | 2.3 | 2.5 | 2.6 | 4-8 in 20 yrs |
| SA top flight: most titles by one club | 7.0 | 7.2 | 7.2 | 5-9 |
| SA top flight: longest title streak | 5.2 | 6.3 | 5.2 | 2-4 |
| England top flight: different champions | 2.3 | 3.2 | 3.1 | 4-8 in 20 yrs |
| England top flight: most titles by one club | 7.0 | 6.0 | 6.2 | 5-9 |
| England top flight: longest title streak | 4.7 | 4.5 | 3.6 | 2-4 |
| Promoted clubs that stay up | 60% | 54% | 56% | 40-65% (only 2 of 10 go down here) |
| Div 1 avg XI OVR: start → end | 64.7 → 70.4 | 64.7 → 72.0 | 64.8 → 64.2 | stable (±3) |
| Div 2 avg XI OVR: start → end | 56.8 → 61.8 | 56.8 → 62.1 | 56.8 → 56.2 | stable (±3) |
| Div 3 avg XI OVR: start → end | 66.0 → 70.4 | 66.0 → 72.3 | 65.7 → 64.4 | stable (±3) |
| Div 4 avg XI OVR: start → end | 56.9 → 61.4 | 56.9 → 61.5 | 56.9 → 56.4 | stable (±3) |
| Div 1 gap best-worst XI: start → end | 11.4 → 18.6 | 11.4 → 17.0 | 13.1 → 14.5 | stable |
| Avg player age: start → end | 25.4 → 25.8 | 25.4 → 25.0 | 25.5 → 25.1 | 25-27 |
| Avg squad size: start → end | 20.0 → 21.4 | 20.0 → 20.6 | 20.0 → 20.4 | 22-28 |
| Clubs in debt at the end | 0.2 of 40 | 1.2 of 40 | 0.0 | 0-3 |
| Div 1 avg budget: start → end (€m) | 2.8 → 6.2 | 2.8 → 7.0 | 2.8 → 4.7 | no runaway growth |
| Div 2 avg budget: start → end (€m) | 1.6 → 3.6 | 1.6 → 2.5 | 1.6 → 2.6 | no runaway growth |
| Div 3 avg budget: start → end (€m) | 3.0 → 6.4 | 3.0 → 6.5 | 3.0 → 4.8 | no runaway growth |
| Div 4 avg budget: start → end (€m) | 1.6 → 2.4 | 1.6 → 1.3 | 1.6 → 2.0 | no runaway growth |
| Wonderkids (≤19, POT 80+): start → end | 24.0 → 14.2 | 24.0 → 15.0 | 5.2 → 4.2 | stable |
| Players at clubs: start → end | 800 → 855 | 800 → 824 | 800.0 → 815.5 | stable |
| Age with highest avg OVR (end) | 30 | 29 | 30.0 | 26-29 |

The title-race numbers swing a lot between seed sets (2.3 itself gave a longest SA streak of 3.0 on one set and 5.3 on
another), so read them as noise; the quality and budget lines are the reliable signal. Squads (~20.5) are a little
below the old "22–28" guide, as in every earlier version.

Big world, 3 seasons: tier XIs 65.3 → 64.7, 56.4 → 56.6, 52.5 → 51.8; no clubs in debt; about 6 s a season.

Fingerprint from 2.5: `71f33bd01d0185b9`.
