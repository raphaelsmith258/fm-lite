# How FM-Lite 2.0 is organised

In 1.x the whole game was one 15,600-line file, `src/FootballManager.jsx`. In 2.0 it is split into about 30 files.
The code itself didn't change: each part was moved as it was. A 3-season test game, played with a fixed seed,
produces exactly the same result before and after the split (fingerprint `9336f7c6078c2cce`).

## The two halves

```
src/
  game/   the game: rules, match engine, AI, saves. Never draws anything.
  ui/     the screens. Reads the game state and sends actions to the reducer.
```

**Rule 1:** nothing in `game/` imports from `ui/`. That keeps the game runnable without a screen, which is how
the test tools (and, later, background simulation) work.

**Rule 2:** the UI changes the game only by dispatching actions to `game/reducer.js`. It never edits state directly.

## game/

| File | What it holds |
|---|---|
| `config.js` | `CONFIG` (every tuning number), positions, formations, mentalities |
| `utils.js` | random numbers, `clamp`, ids |
| `factories.js` | making players and prospects; market value and wages |
| `selectors.js` | read-only questions about the state (user club, squad, fixtures, wage bill) |
| `engine/tactics.js` | positions, roles and duties, how well a player fits a slot |
| `engine/match.js` | attributes and the match simulation |
| `engine/boxScore.js` | detailed player stats for a finished match (exact from events, estimated from attributes and possession, own seeded random numbers) |
| `engine/quickMatch.js` | Quick results for leagues on Quick detail, and which detail each fixture gets |
| `matchDirector.js` | turns a simulated match into the live pitch view (no drawing) |
| `systems/scouting.js` | inbox messages, moving players between clubs, scouting, AI youth intake |
| `systems/aiSquads.js` | AI squad audits, needs, selling and finances |
| `systems/competitions.js` | cups, draws, prize money, crowds, board mood |
| `systems/database.js` | spreadsheet and JSON import and export |
| `systems/career.js` | dressing room, international breaks, national teams |
| `systems/staff.js` | backroom staff: people, ratings, effects, the staff market and the staff year |
| `systems/fun.js` | rivals, derbies, manager personas and the other optional modules |
| `squadReport.js` | the assistant's squad report |
| `reducer.js` | `gameReducer`: every action (Continue, play match, transfers, new season) |
| `persistence.js` | saving, loading and old-save migrations |
| `core.js` | `GameCore`: the headless entry point the test tools use |
| `simWorker.js` | the background worker: runs the reducer for slow actions |

## ui/

| Folder | What it holds |
|---|---|
| `shell/` | `App.jsx` (the app, autosave, Tactical Effectiveness), `TopBar.jsx` (navigation, search, bookmarks) and `simClient.js` (sends slow actions to the worker) |
| `screens/` | one file per main screen: Home/inbox, Squad, Tactics, League, Club, Academy/scouting, Training, New game |
| `match/` | live match screen and the pitch canvas |
| `panels/` | the editor, League detail, Stats (`Stats.jsx`: player Stats tab, league Player stats, match box score), Staff (`Staff.jsx`: staff table, search, profiles), and the larger feature panels (staff, manager, dressing room, deals) |
| `primitives.jsx` | shared buttons, panels, modals, rating badges |

## Simulation (2.1)

- **Detail levels.** Each fixture is played either by the full engine (`simulateFullMatch`, minute by minute) or the
  Quick model (`simulateQuickMatch`). `fixtureDetail()` decides: your matches and cup ties are always full; otherwise
  the league's setting (`state.detail`, set in Game menu → League detail), defaulting to full in your nation and quick
  elsewhere. `CONFIG.MATCH_DETAIL` can force `'full'` or `'quick'` everywhere (the tests use this).
- **The Quick model** works out both teams' strength once with the engine's own `teamStrength`, draws the score from
  Poisson goals (with a Dixon–Coles draw adjustment), then fills in shots, xG, possession, scorers, assists, subs,
  injuries, fitness and ratings. Its numbers (`QUICK` in `quickMatch.js`) are fitted to 4,000 full-engine matches
  (`npm run calibrate:quick`). It returns a normal match object, so `applyMatchResult` and every module treat it the same.
- **Background worker.** `ADVANCE_DAY`, `ADVANCE_UNTIL_MATCH`, `QUICK_SIM_MATCH`, `COMMIT_MATCH` and
  `START_NEW_SEASON` run in `game/simWorker.js`. The screen shows "Processing…" and ignores clicks until the new state
  comes back (as `REPLACE_STATE`). If a worker can't start, the action runs on the screen thread as before.
- **No copies in the worker.** Each worker message already brings its own copy of the state, so the worker turns on
  `setProduceInPlace(true)` and actions change that copy directly. `npm run test:batch` proves the result is identical.
- **One copy per action.** On the screen thread every action copies the world once (`produce`). `ADVANCE_UNTIL_MATCH` runs all its days
  on one copy, and `deepClone` is a plain-data copier about twice as fast as `structuredClone`. This is why game state
  must stay plain data with no object stored in two places; `npm run test:fingerprint` checks that every day.

## Worlds and leagues (2.2)

- `DIVISIONS` in `config.js` lists every league (18): id, nation, tier, name. A nation can have any number of tiers;
  `divAbove(div)` / `divBelow(div)` give its neighbours, `nationDivs(nation)` its leagues from the top down.
- `ALL_CLUB_SEEDS` lists all 180 clubs; a club's id is `club_<index>` (its database Slot). The first 40 are the Classic world.
- `WORLDS` has `classic` (divisions 1–4) and `big` (all). A career's running leagues are `activeDivs(state)`:
  `state.world.divisions`, or the classic four when a save has no `world` (all 1.x–2.1 saves, and new Classic careers,
  which is why a Classic career is identical to 2.1). `ADD_LEAGUES` extends `state.world`; `ensureSecondDivision`
  creates the clubs at the next season start.
- Every league has 10 clubs, so all leagues share one calendar (18 rounds). End of season: each pair of neighbouring
  tiers swaps its bottom 2 and top 2 (all moves are worked out from the final tables before any are applied).
- The domestic cup is for the nation you manage in (10, 20 or 30 clubs all work). Other nations have no cup yet.

## Staff (2.3)

- `state.people` holds every member of staff (about 400 in Classic, 1,800 in the Big world); `club.staffIds` lists a
  club's staff. A person has 8 attributes (1–20), a `role`, wage, `contractEnd` (last season of the contract) and history.
- `STAFF_ROLES` (config.js) gives each role its posts (`slots`) and attribute `weights`; `roleRating(person, role)` is
  the weighted mix. `roleLevel` is what a club works at in a role (coaches: both posts; an empty post counts as 4/20).
- `staffEffectFor(state, clubId, key)` maps that level onto `STAFF_EFFECTS` (10/20 = the old 2 stars = neutral) and is
  used for every club: development (`coach`, `gk` for keepers), training injuries and recovery (`fitness…`), injury
  length (`physio`), prospect potential (`youth`) and tactics learning (`assistant`, your club).
- Scouting keeps its own `scouting.scouts` list; `syncScouts` rebuilds it from your club's scouts whenever staff change.
- `ensureStaff` (from `ensureModules`) creates the staff world for new games, converts pre-2.3 saves (your four old staff
  and scouts keep their names; scouts keep their ids) and staffs clubs in newly added leagues.
- Weekly, computer clubs fill empty posts; each season start, staff age, improve or decline, retire, contracts run out
  (yours leave unless renewed), and bigger clubs may poach your best staff.

## Player stats and transfers (2.4)

- `buildBoxScore(match)` runs on every finished match (full or Quick). Exact from events: minutes, goals, assists,
  shots, on target, xG, cards, saves, goals conceded, clean sheets. Estimated: passes and completion, key passes and xA,
  tackles, interceptions, dribbles, fouls, distance, using `BOX` targets per team per 90 (about 455 passes, 16 tackles,
  10 interceptions…), possession and each player's attributes. It uses its own seeded random numbers, so stats never
  change a result (a results-only hash over 3 seasons was identical for 2.3 and the stats build before the transfer changes).
- League matches add to `p.stats` (see `emptyStats`): goals, assists and the detailed stats are league only, so per-90
  numbers line up. Every fixture keeps team stats (`result.ts`); your matches keep the full box score (`result.box`).
  Season career rows also keep minutes, xG, xA, key passes, passes, tackles, interceptions and clean sheets.
- Transfers: computer clubs keep regulars and promising youngsters when contracts end and release others as free agents
  (`AI_FREE_TRANSFERS`, `aiKeepsPlayer`); squads are topped up from free agents before new players are generated
  (`FREE_AGENT_TOPUP_MAX`). A regular won't drop to a club more than `STEP_DOWN_TOLERANCE` reputation points smaller
  unless listed, unhappy, out of the side or 31+ (`playerWouldJoin`, used for computer clubs and your bids). Computer
  clubs weigh recent form when picking targets (`AI_FORM_WEIGHT`).

## Balance (2.5)

- `tools/test_balance.js` measures how goals and shots are shared inside teams (top scorer's share, forwards' share,
  league top scorer per game and shots per 90) and the OVR-by-age curve, against real-football ranges.
- Shot sharing: `ROLE_SHOT_WEIGHT` (config.js) was forwards 6 / midfielders 2.2 / defenders 0.5; now 3.2 / 2.2 / 0.55, and
  a player's quality counts with exponent `SHOOTER_QUALITY_EXP` (0.5) when picking the shooter.
- Ageing: decline from 30 (was 31), a little faster, and in-form veterans still decline (half / three quarters).
- Money and reputation: computer clubs far above their normal budget reinvest part of the excess each season
  (`AI_BUDGET_COMFORT`, `AI_REINVEST_SHARE`); end-of-season reputation changes are rebalanced per nation so the
  average doesn't drift up.
- Match knobs re-tuned with `tools/tune_real.js` (which now starts from the current settings).
- Player generation (`generatePlayer`): OVR follows `GEN_AGE_CURVE` around the club's level, young players' potential
  centres on the prime level (`GEN_PRIME`) with rare wonderkids (`GEN_WONDERKID_CHANCE`) and rare prime-age stars
  (`GEN_STAR_CHANCE`). Before, every age was generated at the same level and youngsters' potential averaged about 11
  above it, so a new world kept getting stronger for ten seasons before settling.
- The Quick model (`QUICK` in quickMatch.js) was refitted to the new engine.
- `test_real_world.js`, `test_balance.js` and `test_real_engine.js` accept `OVERRIDE='{"KEY":value}'` (CONFIG),
  `SHOTW='{"FWD":3.2}'` (shot weights) and `SEED_BASE=` / `SEED=` to try settings without editing code.

## Full-size leagues (2.6)

- A database can give any league 4–24 clubs (`MIN_LEAGUE_CLUBS`, `MAX_LEAGUE_CLUBS` in config.js). Slots 0–179 are
  the built-in clubs; slots from 180 (up to `MAX_CLUB_SLOTS`) add new clubs, which need a name and a Division;
  Division 0 leaves a club out. `checkLeagueSizes` (database.js) rejects a database with a league outside the limits.
  The old rule (divisions only change if every league stays at 10) is gone.
- **Calendar.** `buildSeasonCalendar` (factories.js) runs at every season start. If every league fits 18 rounds it
  returns null and nothing changes (Classic and the 10-club Big world use the exact 2.5 dates; the fingerprint is
  unchanged). Otherwise the career gets `state.world.calendar` = `{ last, rounds, cupDays, windows }`: league rounds
  at weekends (day % 7 = 3) and midweek (day % 7 = 6), skipping 8 cup dates; days 4–5 of each week stay free for
  international breaks; transfer windows stretch with the season. Every league spreads its rounds over the same
  days (`leagueDaysFor`), so all leagues end together. A small league in a long season plays its double round-robin
  twice (`leagueCycles`), so its clubs get as many matches and home gates as the big leagues.
- `applySeasonCalendar(state)` makes a career's calendar the active one for `isTransferWindow`, `nextWindowStart`,
  `seasonWindows`, `seasonCupDays` and `seasonWeekScale`. `gameReducer` calls it before and after every action and
  the app calls it on every render, so code without the state (and the worker) always sees the right dates.
- `seasonWeekScale()` (classic season length ÷ this season's length; 1 on the classic calendar) scales weekly
  training growth and training injuries, so a longer season doesn't mean more development per season.
- Odd-sized leagues get a bye each round. `promotionPlaces(topSize, lowSize)`: 2 as before, 3 once both leagues have
  16+ clubs, never more than a quarter of the smaller league. The board's targets and the league table zones use it.
- `npm run test:full -- <database.xlsx> [seasons]` (`tools/test_full_leagues.js`) loads a database through the real
  importer, plays a Big world headless and checks every fixture list, the calendar, promotion/relegation and league
  sizes; `BY_LEAGUE=1` adds budgets, debt and ratings per league.

## 3D match view (2.7, step 1)

- `src/ui/match/Pitch3D.jsx` draws the same match-director state as `PitchCanvas.jsx` (2D) with three.js, so the
  engine, results, highlights and timing are identical; it is only another way of drawing. The match screen has a
  2D/3D switch (remembered in localStorage as `fmlite.matchView`). `Match.jsx` keeps the director state in
  `visualRef`, shared by both views, so switching mid-match keeps any pending highlights.
- Loaded with `React.lazy`: three.js is in the Pitch3D chunk and only downloads the first time 3D is picked.
- World units are metres (x along the pitch, z across, y up; `wx`/`wz` convert the director's 0–1 positions).
  Players are simple figures built from primitives with swinging legs/arms driven by their speed; long passes and
  crosses lift the ball on an arc. One broadcast camera on the near touchline follows the ball.
- Text (status pill, flash, banners, shirt numbers, the ball carrier's name) is HTML over the canvas, placed by
  projecting 3D positions. Don't switch these to three.js sprites: sprite labels turned the whole frame white on
  the software (llvmpipe) driver, and some players' PCs may behave the same.
- No WebGL → `onFail` → the match screen falls back to 2D with a note.
- Check page: `npm run view3d` opens a real new game and a live match in the 3D view (`?view=2D`, `?speed=4`,
  `?tick=300`, `?play=0`). It sets `window.FM3D_CAPTURE`, which keeps the drawing buffer for screenshots and exposes
  the renderer as `window.__fm3d`.
- **Cameras (2.8):** `CAMERAS` = TV, Close, Tactical, Behind goal (buttons inside the 3D view, saved as
  `fmlite.camera3d`). `aim(mode, …)` sets where each camera wants to be; the rig eases towards it every frame, so
  switching glides. Behind goal uses the end being attacked (the highlight's side, else the half the ball is in).
- **Replays (2.8):** while a highlight plays, each frame's poses (figures, ball, carrier, name) are recorded in `rec`.
  When a goal's celebration ends, `replay` plays the last `REPLAY_BEFORE` s up to `REPLAY_AFTER` s after the goal at
  `REPLAY_RATE` (0.4×) from another camera, with a REPLAY tag and Skip. The director is frozen during the replay and
  `directorRef.highlight` stays true, so the match clock keeps its highlight pace and nothing is missed. No replay
  at 4× speed, at full time, or when "Replays off" (saved as `fmlite.replays3d`). `applyPose` is shared by live
  play and replays so both look the same.
- **Ball flight (2.9):** the director labels each flight (`v.flight.kind`: pass, loose, cross, shot, header,
  curler, pen; `outcome` for shots: goal, save, miss, post; set in `shotSteps` and `buildAttackScript`). Labels only:
  no random draws, so results don't change. The director still moves the ball in a straight line along the ground;
  `startFly` in Pitch3D adds height (arc from `startH` to `endH` plus `peak`), sideways curl (`curve`) and bounces,
  using view-only randomness. When a flight ends the ball falls under gravity and bounces (`ballSim`).
- **Keepers and headers (2.9):** a `dive` step marks its override `{ dive: true }`; when the shot is in flight the
  keeper rolls towards the dive point (`applyPose` roll), or raises his hands if it's within 0.35 m, then stays down
  ~1 s. The player meeting a cross jumps (`jumpT`). Roll, lift and arms are recorded for replays.
- **Nets (2.9):** each goal keeps its net's base vertices; `hitNet` pushes the back of the net out around the impact
  point with a decaying wobble (`updateNets`). Replays replay the bulge at the recorded impact time.
- **Players (2.10):** `makeFigure` builds a jointed body (hips → hip/knee/foot; spine → chest, head, shoulder/elbow)
  from capsules; `styleFigure` gives each player a stable look from `pidHash(pid)` (height and build, skin tone,
  hair style and colour, boots; keepers wear gloves). Shirt numbers on the back are canvas textures on a small plane
  (meshes are fine; only sprites misbehaved), cached per number and kit.
- **Poses (2.10):** `applyPose(f, P)` sets every joint from one array, `P = [x, z, rot, phase, run, opacity, roll,
  lift, arms, kick, mood, crouch]`, so replays only store that array. Running gait, keeper ready stance (`crouch`),
  kicks (started when a flight leaves last frame's carrier; negative = a shot), headers (`lift`), dives (`roll`),
  catches (`arms`) and celebrations (`mood`: 1 scorer with aeroplane arms, 2 teammates arms up, 3 the other team
  hands on heads). During a celebration the cameras follow the scorer and the GOAL! banner sits at the top.
- About 400 draw calls and 30k triangles for a full match scene.
- **Stadiums (2.11):** `ui/match/venue.js` `matchVenue(state, fixture)` (pure: no game random numbers) gives
  capacity (yours from Facilities; other clubs 5k–80k from reputation; 60k for neutral finals), attendance (the
  user gate formula without its random part), kits, kick-off (`evening`: midweek, cup ties, some weekends, more in
  winter) and `weather` (clear/cloudy/rain/snow by date and country). Kick-off time and weather are visual only.
  App computes it on Play Live and passes it via MatchScreen to Pitch3D.
- `ui/match/stadium3d.js` `buildStadium(scene, venue, keep, lights)`: four stands (stepped tiers extruded along
  each side, 1–3 tiers, rows from capacity; small grounds have one main stand and terraces; corners filled from
  30k; roofs from 12k/20k), back walls, floodlight pylons with glows in the evening, a sky gradient and fog, rain
  (line streaks) or snow (points) that follow the camera. The crowd is two instanced meshes (flat bodies and
  heads facing the pitch, up to 30,000), filled to the attendance, mostly dark/neutral clothing with home colours,
  away fans in a block at the left end; the scoring side's fans jump during a celebration. Draw calls stay ~400;
  triangles 45k–150k by ground size.
- The Close camera never goes past z = 43 (it would end up inside the near stand).
- Next steps (ideas): crowd noise, mascots and tunnels, club-specific stadium shapes.

## Look and feel (2.12)

- The whole game is styled with Tailwind classes, and almost every screen uses the `slate` colours. `src/index.css`
  redefines the slate scale in `@theme` (a deeper midnight blue-black), so changing those 11 values re-tones every
  screen at once. The font is Inter Variable, bundled offline through `@fontsource-variable/inter` (the desktop
  app's CSP blocks web fonts).
- Shared building blocks in `ui/primitives.jsx`: `Panel` is a glass card (hairline ring, soft gradient, icon chip
  in the header); `Btn` variants have gradients and a press effect; `Segmented` is a pill switch; `Modal` and
  `Toast` blur what's behind them; the rating and position badges are softer tinted chips.
- The desktop header (`FMNav` in `ui/shell/App.jsx`) keeps the FM27 layout (section tabs with drop-downs, sub-menu
  row, quick buttons, bookmarks). It is now dark glass with a soft wash and a thin top line in the club's colours.
  The active tab gets an underline in the club colour (CSS variable `--club-accent`). The section bar sits above
  the sub-menu row (`z-20` over `z-10`) so its drop-downs aren't hidden.
- New screens should use `Panel`/`Btn`/`Segmented` and the slate scale rather than hard-coded colours, so they
  follow the theme.

## Quality of life (2.13)

- **Continue until…** (`ContinueButton` in `ui/shell/App.jsx`): the arrow next to Continue offers next day, one
  week, next match and transfer window opens/closes. They run the `ADVANCE_UNTIL` action ({ until:
  'week' | 'match' | 'window', maxDays }) in the background worker. It calls `advanceOneDay` exactly like
  Continue, so results are identical to pressing Continue day by day (tested). It always stops early for matchday
  (`dayBlocked`), a new season, deadline day, or a new message that needs a reply.
- **Autosave slots** (`game/autosaves.js`): after each normal autosave, `runAutosaves(state)` writes a rolling slot
  every 7 in-game days (3 kept, oldest overwritten) and a pre-match slot once per fixture on matchday. Slots go
  to the desktop save database, or IndexedDB in a browser (browser storage is ~5 MB and the main autosave of a
  big world nearly fills it). The index of slots lives in IndexedDB. Game menu → Autosaves lists and loads them.
- **Pre-match checks** (`ui/match/prematchChecks.js`): pure read-only checks of your XI. Errors: no keeper in
  goal, keeper outfield, empty slots, injured. Warnings: out of position, tired (<75%), rusty, tactic under 50%
  familiar, empty bench. Info: no backup keeper. They show in the pre-match screen with "Fix with Auto pick", and
  as a red count on the Play Match button.

## Match day (2.14)

- **Touchline shouts** (`TOUCHLINE_SHOUTS`, `giveShout`, `shoutWait`, `previewShout` in `config.js`): Encourage,
  Demand More, Focus, Praise, Fire Up, Calm Down. One at a time, each lasting `SHOUT.MINUTES` (10), with a
  `SHOUT.COOLDOWN` (5) before the next. The effect depends only on the scoreline (cruising / ahead / level /
  behind / losing): [attack, defence, fouls] multipliers stored in `m.shout[side]`. The engine reads them through
  `shoutFx(m, side)` in `teamStrength` (attack/defence) and `maybeFoul` (foul rate). With no shout the
  multiplier is exactly 1, so quick sims and the fingerprint are unchanged. Over 250 test matches, constant Fire
  Up gave about +10% goals, +27% fouls and +41% yellow cards; Calm Down gave about -24% fouls.
- **Momentum graph** (`momentumSeries` / `MomentumGraph` in `ui/match/Match.jsx`): 3-minute bars from what the
  viewer has seen (shots weighted by xG, corners, free kicks, spells of play, fouls won), lightly smoothed, home
  up / away down, goals marked. Dark kit colours are lightened with `visibleOnDark`.
- **Full-time card** (`FullTimeCard`): Man of the Match with goals/assists, an xG verdict (deserved, against the
  run of play, fair draw), and each side's top 3 ratings and average. Ratings and MOTM come from the engine's
  existing live ratings.

## Transfer negotiations (2.15, step 1 of 3: club talks)

- `game/systems/negotiations.js` owns buying from other clubs. `MAKE_DEAL` (and the quick `MAKE_OFFER`) for a
  player at a club calls `sendBid`, and the club replies 1-3 days later (`processNegotiations`, run daily by the
  `negotiations` module in `fun.js`). Free agents still sign on the spot.
- The seller's valuation is `evaluateDeal` (moved here from reducer.js and re-exported there) times a hidden
  per-talk `mood` (0.93-1.10). Their first demand is that valuation. A package that meets the current demand is
  agreed and completes (`completeUserSigning`). Otherwise they counter: same structure, higher fee, sometimes a
  15% sell-on for players aged 23 or under. Bids under 60% of the demand are rejected flat; under 50% is an insult
  that also raises their manager's grudge. Each round costs patience (8-42, more for low bids and later rounds).
  At 0 they walk away and block talks for `NEG.BLOCK_DAYS`. Their demand comes down `NEG.CONCEDE` toward
  serious bids, never below `NEG.FLOOR` of the valuation. Below 35% patience the counter is a final offer.
  Counters stay open `NEG.RESPOND_DAYS`, and talks lapse at the end of the season.
- Actions: `ACCEPT_COUNTER` (completes now if we can pay), `WITHDRAW_TALKS`. Replies are inbox messages with
  `action.kind = 'negotiation'` (Accept / Improve / Walk away), and they stop Continue-until.
- UI: `DealModal` shows the talk history, their terms (Match / Accept), their patience, and a fuzzy "chief scout's
  read" (`bidOutlook`) instead of an exact acceptance chance. The Transfer Centre page (`ui/screens/
  TransferCentre.jsx`, Recruitment → Transfers) lists live and recent talks.
- Save data `d.negotiations = { deals, blocks }` is created on the first bid, so other games (and the
  determinism fingerprint) are unchanged.
- Step 3 (2.17) adds medicals and the transfer window; see below.

## Personal terms (2.16, step 2 of 3)

- When a club agrees (meets their demand, or `ACCEPT_COUNTER`), the deal moves to status `terms`
  (`startTerms`) instead of completing. You have `NEG.TERMS_DAYS` (5) to agree terms with the agent, or the deal
  is off. Free agents skip the club stage: `MAKE_DEAL` for a free agent calls `startFreeAgentTalks`.
- `expectedRole` comes from where he'd rank in our squad. The agent's opening demands (`openingDemands`) are: wage
  `termsWage` (the own-player `contractDemand` for that length and role, times a raise to move of 1.08, adjusted by
  the reputation gap and a hidden greed of 0.95-1.10), his preferred length, the expected role, a signing bonus
  (8 weeks' wages; 26 for a free agent) and an agent fee (5% of the fee, at least 4 weeks' wages; 12 for a free
  agent).
- `PROPOSE_TERMS` → `proposeTerms`: the agent answers at once, worked out from the numbers (no dice).
  `evaluateTerms`: a role 2+ steps below expected is refused; an agent fee under 60% of his is refused; otherwise
  the annual value (wage x 52 + (bonus + agent fee) / years) is compared with his need on the offered length and
  role. 100%+ accept; 85%+ a revised demand that moves 30% toward the offer; below that, rejected. Each round costs
  the agent patience (8-25). At 0 he walks away and the deal collapses. Below 35% the demand is final.
- On agreement `completeUserSigning(d, id, deal, terms)` sets wage, length and role, and charges bonus + agent fee
  on top of the fee.
- UI: `ui/panels/PersonalTerms.jsx` (`ui.openTerms(playerId)`) shows the demands, your proposal, a fuzzy read
  (`termsOutlook`), the agent's last reply and the cost to the club. The inbox, offer window and Transfer Centre
  link to it.
- Players in talks are protected from the weekly free-agent cleanup (`refreshMarket`), like shortlisted players.
  `formatWage` shows one decimal under 10K (used only in talks, so other games' inbox text is unchanged).

## Medicals and the transfer window (2.17, step 3 of 3)

- Agreed personal terms set the deal to `medical`, with `medicalDay` the next day (immediately on deadline day).
  `runMedical` checks: injured more than 28 days = failed (injury); otherwise a roll against `medicalRisk(p)`
  (0.04 + 0.025 per year over 29 + 0.06 for poor stamina/strength, capped at 0.45) = failed (chronic); a smaller
  knock or a roll under 2.2x the risk = passed with concerns; otherwise clear.
- Failed → status `medicalFail` (inbox, offer window and Transfer Centre buttons), with `NEG.DECIDE_DAYS` to choose
  via `MEDICAL_DECISION`: `sign` (go ahead; a chronic issue flares up on arrival for 14-35 days), `cut` (once; the
  club takes `NEG.FEE_CUT` off if their patience is still 30 or more), or `pull`.
- `finishDeal`: if the window is open (or he's a free agent) the signing completes, after checking budget for
  fee + bonus + agent fee and squad room. Outside a window it becomes `agreed` (pre-agreed) and completes on the
  first window day, surviving the season change.
- Window rules: club talks record `windowEnd` (the window they started in, or the first one they reach). When
  that window shuts, unfinished talks collapse. While a window is open, reply and response days are pulled in to
  its last day (`byDeadline`), and a bid on deadline day is answered at once, so a whole deal can be done on
  deadline day. Free agents ignore windows. `windowLine` shows the countdown in the offer window and Transfer
  Centre.

## Selling (2.18)

- `game/systems/sales.js`. AI bids still come from `aiSquads.maybeBidForUserPlayer` (unchanged, so games that
  never touch a bid play out exactly as before). Everything is stored on the bid message (`action.kind =
  'transferOffer'`: `fee`, hidden `maxFee`, `sellOnPct`, `addOn`, `patience`, `round`, `history`, `status`), so
  there's no new save data. The daily `sales` module runs `processSales`, which only acts on bids you've touched
  or on players with an asking price.
- `SALE_COUNTER` → `counterBid`: you ask for { fee, sellOnPct, addOn }. The buyer replies the next day (at once
  on deadline day). `buyerCost` = fee + sell-on (by age) + add-on (by likelihood). Within his maximum he agrees;
  otherwise he moves halfway (keeping your clauses only if they still fit), loses 12-32 patience, makes a final
  offer below 35, and walks away at 0.
- `RESPOND_OFFER` accept → `acceptBid` → `agreed` → `completeSale` the next day. The player must agree terms
  (`playerWouldJoin`, skipped if listed), the buyer can pull out after a medical (`medicalRisk` x 0.6), then the
  transfer goes through. Other bids for him lapse. Decline → `declineBid`: turning down a fair bid (at least his
  value) from a club 8+ reputation above you costs him 12 morale, unless he's listed.
- Asking price (`SET_TRANSFER_STATUS` listed + `askingPrice`): a pending bidder whose maximum covers it meets it.
  `INVITE_OFFERS` (window open, every 14 days per player): up to 2 clubs from `interestedClubs` (need in his
  position + money) bid. Bidding wars: each day the lowest pending bidder raises 5% over the top bid if he can.
- Add-ons we're owed are kept on the player as `saleAddOn` and paid weekly once he reaches the appearances for
  his new club.
- UI: `ui/panels/Sales.jsx`: `SaleCounterModal` (`ui.openSale(messageId)`), `SellingView` (Transfer Centre →
  Selling), `AskingPriceBox` (player profile when listed, and the transfer list).

## Loans (2.19)

- `game/systems/loans.js`. Terms everywhere: `{ wagePct (share the borrower pays), fee, playTime
  (Starter 60% of games started / Rotation 30% / Backup), recall, option, optionFee, length (season | half) }`.
  A half-season loan made before the second window ends when it opens (`halfSeasonDay`).
- Loans in: `REQUEST_LOAN_IN`. `canLoanIn`: an AI player, not a regular, aged 30 or under, window open, at most
  `LOANS.MAX_IN`, 3 attempts per player a season. `parentDemands` is worked out from the player
  (hash-varied). `evaluateLoanIn` scores the shortfalls: accept / counter (restates demands) / refuse. The player
  refuses a Backup promise if he's 25 or under, or a non-starter role at a much smaller club. On agreement he
  stays registered to his club (`p.clubId`) but joins our squad list with `p.loanIn`, and is removed from theirs.
  Guarded: AI targets, AI bids for our players, our contract review and final-year warnings skip him.
  `EXERCISE_OPTION` (window open) signs him; `END_LOAN_IN` sends him back.
- Loans out: `LEND_PLAYER` (the profile's destinations open `LoanModal`). `hostOffer` (how much better he is than
  their XI, how rich they are) caps their wage share and fee, and says whether they'll accept a recall clause or
  a starter promise. `RECALL_LOAN` respects `canRecall`: old loans, a recall clause, or a broken promise. At the
  season end (`seasonEndLoans`, before the normal returns) a club with an option buys him if he averaged 6.8+ or
  gained 2+ OVR.
- Weekly (`processLoans`, from the `loans` module; nothing happens without such loans): wage splits (we get the
  parent's share back for loanees in; we pay our share for loanees out); promise checks after 4+ games (a warning,
  then a recall if they hold the clause; a broken promise to us unlocks our recall).
- UI: `ui/panels/Loans.jsx`: `LoanModal` (`ui.openLoan({ playerId, dir: 'in' | 'out', clubId })`) and `LoansView`
  (Transfer Centre → Loans). Profile: "Ask about a loan" for players at other clubs, an "On loan from" banner with
  "Buy for" for borrowed players.

## Finances (2.20)

- `game/systems/money.js`, the `money` module (slice `d.money`, filled for old saves by `moneyDefaults`). User
  club only (AI finances unchanged), and dice-free: no Math.random, and its own message ids (`quietInbox`).
- Every user money movement is booked into the month's categories with `book(d, cat, amount)`: wages, staff,
  gate, prize money (league and cup), transfer fees in/out (in `transferPlayer` and sell-on payments), facilities
  and academy upkeep, plus the new ones. Each month (`MONEY.MONTH` = 28 days) TV money (`tvMonthly`: by division
  and reputation) and sponsors' monthly fees arrive. `closeMonth` adds anything unbooked as "Other", stores
  `history`, and sends a report. A pro-rata "final weeks" report closes each season.
- Weekly: merchandise (`merchWeekly`: reputation x form x a star player) and bank repayments. After each home
  match, matchday costs (18% of the gate). After a league win, any per-win sponsor bonus.
- Sponsors: two slots (shirt, kit), three offers each (`buildOffers`: Big money / Performance / Long term),
  `SIGN_SPONSOR`. Deals count down at season end (title bonus if champions); empty slots get new offers.
- Wage budget (`money.wageBudget`, set each season start from the bill and the bank's health). `wageCheck` blocks
  personal terms, renewals (`OFFER_CONTRACT`), loans in (our share) and instant buys that would break it.
  `SET_WAGE_BUDGET`: the board approves a rise if a year of it is no more than half the balance.
- Bank loans: `TAKE_BANK_LOAN { amount, weeks: 26|52|104 }` (limit: reputation x 40K minus what's owed; 8% a
  year, 12% while in the red; at most 2), `REPAY_BANK_LOAN` (pays what's left minus half the unused interest).
- UI: Club → Finances (`ui/screens/Finances.jsx`).
- `uid()` no longer uses Math.random (a crypto salt per session, a counter that `createNewGame` resets, and the
  clock). Before, every inbox message drew from the game's dice and shifted all later rolls.
  `tools/fingerprint.js` pins the salt and prints a second `RESULTS` hash (scores, AI clubs, players) next to the
  full-state one. Note that the user's balance legitimately feeds back into play (e.g. scouts' search range), so
  money changes move both hashes. With the three new flows switched off, RESULTS matched the pre-finance build
  exactly.


## 2.21 Training

- **Weekly plan** (`config.js`): `TRAINING_SESSIONS` (8 session types, each with growth per GK/DEF/MID/FWD, recovery, injury),
  `PRESET_PLANS` (the 5 old schedules as 5 sessions each), `INTENSITY` (Low / Normal / High) and `PREP_FOCI`.
  `planSchedule(training)` returns the old preset object exactly when the plan is an unchanged preset at Normal, so
  untouched games are bit-identical. Otherwise it averages the sessions and adds `practice` (2+ Match Practice keeps
  sharpness), `famMult` (tactics learning), `declineMult` (veterans), `prep`, `setPieces`, `morale`.
- **Used by**: daily recovery and sharpness (fun.js), tactic familiarity, weekly development and the High-intensity
  morale cost (aiSquads.js, floor 45), squad report advice, the training calendar.
- **Match preparation**: `matchPrepFor(training)` gives `{att, def, sp}` for the user's next match (needs Match Prep
  sessions). Applied in `createMatch` as `m.prep`; teamStrength multiplies att/def; set-piece headers and direct free
  kicks in `engine/tactics.js` add `sp` to the on-target chance. AI sides have no `m.prep`.
- **Unit coaches**: `training.coachUnits {personId: DEF|MID|FWD}` and `coachUnitEffect` in staff.js. The coach's unit
  gets his own level +6%, units without a coach -4%. Departed coaches are ignored.
- **Actions**: SET_TRAINING_PLAN {plan, intensity}, SET_PREP_FOCUS {focus}, ASSIGN_COACH {personId, unit}.
  SET_TRAINING_SCHEDULE resets to a preset. All new fields are created only when used.
- **UI**: `ui/panels/TrainingPlan.jsx` (presets, 5 day slots, intensity, live effects, match prep, coaches).


## 2.22 Youth academy

- **`systems/youth.js`** owns the user's academy. The academy module in fun.js calls `youthDay` / `youthSeasonStart`;
  new games and trials call `youthIntake` (the old `scouting.runYouthIntake` is no longer used by the user's club).
- **Own random stream**: `state.academy.rng` (mulberry32 via `yr(d)`), seeded once from Math.random when the academy
  first needs it. After that the academy never touches Math.random, so academy changes can't shift league results.
  This changed both reference hashes once: FINGERPRINT `0b1e554fa328a227`, RESULTS `302e8696d187dd8a` (the shared
  stream no longer feeds academy growth or intakes, and the U18 prize reaches the user's budget).
- **Personalities**: prospects carry `pers` ([prof, amb, loy, temp], as players) and keep it when promoted or sold.
  `growthFactors` = facilities × professionalism × ambition × mentor × U18 games × unsettled. `persKnown` hides or
  shows them according to the Head of Youth's rating and time in the academy.
- **Recruitment**: `academy.network` (Local/Regional/National/International: weekly cost, potential, extra prospects,
  share from abroad) and `academy.focus` (position). Both are only stored when not the default.
- **Crops**: `academy.crop {forDay, grade, shown}`. Grades Poor/Average/Good/Golden (Golden adds a ★ prospect).
  Previewed `YOUTH.PREVIEW_DAYS` before the intake, accurately in proportion to the Head of Youth's eye.
- **Capacity**: `academyCapacity(a)` = 8 + 2 per facilities level above 1.
- **U18 league**: `academy.league` (8 sides: user + top 7 of the user's division, 14 rounds spread over the season,
  circle-method pairings, Poisson goals). User games give prospects `yApps/yGoals/yRatSum/yLastDay`. The title pays
  `YOUTH.LEAGUE_PRIZE` (booked as prize money); `academy.u18Honours` keeps the finishes.
- **Approaches**: weekly, rivals of similar or higher reputation bid for prospects 16+ with potential 64+.
  `academy.approaches[]` status open → accepted / rejected / tribunal / closed. Rejecting a 17+ scholar (unless very
  unambitious) starts a tribunal: unless `OFFER_PRO_CONTRACT` within 14 days, he leaves for 35% of the bid.
  Pro contracts pay `proWage` weekly (booked as wages).
- **Mentors**: `prospect.mentorId` (a user player 24+, max 2 mentees). Growth bonus; every 28 days the mentor's
  professionalism rubs off, and a hothead's temper does too.
- **Graduates**: `academy.graduates[]` {id, name, position, season, how: promoted|sold|tribunal, fee, clubId}.
- **Actions**: SET_YOUTH_RECRUITMENT, ACCEPT_YOUTH_APPROACH, REJECT_YOUTH_APPROACH, OFFER_PRO_CONTRACT, SET_MENTOR.
- **UI**: `ui/panels/Youth.jsx` (Recruitment, Approaches, Prospects, ProspectModal, U18 league, Graduates).


## 2.23 Board and club vision

- **`systems/board.js`**. The board module in fun.js calls `ensureBoard` daily (creates what's missing, so old saves
  and a new club get an owner, objectives and a vision), `boardMeeting` every 56 days, `boardSeasonEnd` after the
  existing league review, and `boardSeasonStart` after the league target is set. Moving club resets the slice.
- **Own random stream**: `state.board.rng`, seeded once from the game's stream (like the academy). Used for owners
  and takeovers only. Requests are decided by rules, never by dice, so the UI can show the likely answer.
  Reference hashes: see 2.23.1.
- **Owner** `board.owner {type, name, wealth, patience, since}` from `OWNERS` (picked by club reputation).
  `ultimatumAt(d)` = 33 − patience (14–30) replaces the fixed 25 in the manager module.
  Takeovers: 6% each new season, new owner of another type, new philosophy, active vision goals dropped,
  confidence at least 55, money (booked as `owner`) if the new owner is clearly richer.
- **Philosophy** `board.philosophy` (two of youth, attack, stable, win, young): the owner's principle plus one from
  the club's character.
- **Season objectives** `board.objectives {season, list}` built by `buildObjectives`: league (existing target),
  cup (rounds to win), money (profit or a loss limit from owner wealth; `seasonTrading` excludes bank and owner
  money), and by philosophy youth (league apps for homegrown/≤21 players, relative to the current XI), goals
  (1.15–1.55 a game by standing) and squad age. `objectiveStatus` gives live and final status. Non-league
  objectives are graded at season end (exceeded +2w, met +w, missed −2w × impatience), capped at −18/+12.
- **Vision** `board.vision[]` {kind, label, deadline, status: active|achieved|failed|dropped}: top flight,
  top half, title, academy level, graduates in the squad, debt-free with cash, stadium, reputation, trophy.
  Achieved +6, failed at deadline −8 × impatience. Kinds closed in the last two seasons aren't repeated.
- **Requests** `REQUESTS` / `requestOutlook` / `makeRequest`: funds (wealth ≥ 8, confidence ≥ 60), half-funded
  upgrade of a facility or the academy (wealth ≥ 6, confidence ≥ 65), lower league target (first third of the
  season, confidence ≥ 45, −6), more time in an ultimatum (+3 games, once), change a vision goal (confidence ≥ 55,
  −8). Refusals cost 2. Once per season each (`board.requests`). Action BOARD_REQUEST {kind, facility, visionId};
  the answer is kept in `board.lastAnswer` for the UI.
- **History** `board.reviews[]` (season, finish, target, confidence before/after, graded objectives), `board.trophies`.
- **Money**: new category `owner` (Owner investment), counted as income.
- **UI**: `ui/screens/Board.jsx`, tab `board`, nav Club → Board; the Board cards on the Portal and Club pages go there.


## 2.23.1 Balance pass (from a scripted playtest)

Six clubs × three seasons, a scripted "active" manager using every system against a "passive" one (playtest scripts
are not part of the repo). Changes:
- **Morale death spiral** (pre-existing): defeats hurt less when morale is already low (`× morale/55`, floor 0.4),
  weekly drift back to 60 is 3 (not 2) below 35, and every club's players move halfway back to 60 at the start of
  each season (`contractsMorale.onSeasonStart`). Squads no longer end bad seasons at morale 3–15.
- **No pre-season sackings**: the confidence sack needs 4+ league games played this season, the ultimatum 3+
  (`board.leaguePlayed`). A new season starts at confidence 15 or more, with a "last chance" message.
- **Objectives**: non-league grading capped at −12/+10; cup target is one round (two for top-three clubs with the
  "win" philosophy); goals target is relative (top N scorers, N = league target); finance targets scale with the
  annual wage bill (profit of 25% of it, break even, or a loss limit for rich owners; exceeding needs 60% of it more);
  youth target = what young players would get anyway (XI 0.65, bench 0.2) + half a season of one more starter.
- **Money**: owner funds = wealth × €16K × (1 + rep/100); takeovers 4% a season.
- **Bookkeeping**: building work (facility and academy upgrades) is booked as `building` ("Building projects") and
  doesn't count against finance objectives. Staff compensation and payoffs, youth trials, loan fees and wage shares,
  signing bonuses and agent fees, and add-ons are now booked (they used to fall into "Other").
- Reference hashes: FINGERPRINT `43a74aad308524bd`, RESULTS `c9c13b1f4d02f28d`.


## 2.24 Economy

A season is about 17 weeks, so a weekly wage bill was small next to season-long income: a club whose manager did
nothing tripled its balance in three seasons. `CONFIG.ECONOMY` now scales income:
- `GATE` 0.7 (user gate in `computeUserGate` and AI gates), `TV` 0.5 (`tvMonthly`).
- `LEAGUE_PRIZE` {1: [60K, 45K per place above the bottom], 2: [25K, 20K]} (winner of a 10-club top division
  €465K; was 250K + 150K a place). `CUP_PRIZES` cut to about a third (winner €500K).
- `AI_COST` 0.3 scales `AI_RUNNING_COST`, so AI clubs stay roughly level (none go into the red over three seasons).
- Board finance objectives (2.23.1) now use the season's wage bill, not 52 weeks.
Playtest (6 clubs × 3 seasons): balances move about +€0.1–1.2M over three seasons from €2.6–4M; finance objectives
are missed about a quarter of the time; the active manager still outperforms the passive one.
Reference hashes: FINGERPRINT `2f78041d94e8d4c6`, RESULTS `8e1cd19ad1f76859`.


## 2.25 Scouting

- **Knowledge** (`systems/knowledge.js`): 0–100 per player. `knowledgeOf(s, p)` = stored `scouting.knowledge[pid]`
  + 25 if he plays in the user's division (+10 same country); own players and `scouting.knownPlayers` = 100.
  `isKnown` is now `knowledgeOf ≥ 100`. `rangeFor` / `estimateRange(p, key, k)` narrow with knowledge (OVR 8 wide at
  0, potential 14) and always contain the truth. Attributes are hidden below 60% (`KNOW.ATTRS_AT`), then ranges
  (`attrRange`); personality shows from 75%. `addKnowledge(d, pid, amount, cap)`; reaching 100 sets knownPlayers.
- **Sources**: user matches (+6 for everyone in the opposing matchday squad, up to 60), scout reports
  (`reportGain` = 35 + 10 × judging, ×0.6 outside the scout's region, ×1.2 youth specialist on 21-and-unders,
  ×1.1 first-team specialist on older players), region watches (+5 × judging/3 a week, up to 75). Signing,
  negotiating and loans still make a player fully known.
- **Scouts** (`scouting.js`): `region` (the staff person's nationality) and `spec` (Youth, First team, Bargains,
  from a hash of the id), filled by `syncScouts` or `scoutMeta` for older saves. `scoutFit`: home region (or 8+
  weeks' familiarity from watching) vs away (errors ×1.5). Youth specialists halve potential errors and weigh
  potential more in briefs; first-team specialists halve ability errors; bargain hunters weigh price heavily and
  read interest with `playerWouldJoin`.
- **Assignments**: ASSIGN_SCOUT now also takes `{playerId}` (one player: 7 days home, 10 away → one report) or
  `{region, days: 14|28|56}` (weekly `watchWeek`, then a "players who caught his eye" summary that shortlists the
  best). Briefs can re-find a player 60 days after his last report.
- **Reports** store `scoutId, spec, home, gain, confidence` and a hidden `truth` (rating, potential).
  `trackRecord(s, scoutId)` = average misses on players now fully known; reports on players the user signs go to
  `scouting.archive` at the new season so the record survives.
- **UI**: knowledge bar and "Scout him" on the player profile; scout cards show speciality, home regions, track
  record and "Watch a country"; report cards show confidence; RatingCell / AttrTile take `k`.
- Match results are unchanged (RESULTS hash the same); FINGERPRINT `15f5b016e9eb8fd1`.


## 2.26 Player interactions and the dressing room

- **`systems/talks.js`**, all rule-based (no dice). `p.trust` (0–100, default 50 via `trustOf`).
  `talkOptions(s, p)` / `talkTo(d, pid, kind)`: praise, criticise (judged against the squad's average form via
  `bar()`: in a strong side 6.8 can be poor), promise regular football (5 starts in the next 8 league games),
  promise a squad role (4 appearances in 8), promise a new contract (offer one within 30 days; pauses the
  contract complaint by setting status `promised`), reassure (works if trust ≥ 50), encourage (21 and under).
  Professionals respond to fair criticism; hotheads (temperament ≤ 6) sulk and drag their social group down.
  Players with trust < 30 don't believe promises. One talk per player every 14 days; `p.talkLog` keeps the last 6.
- **Promises** `p.promise`: `checkPromises` (daily, contractsMorale module) — kept: morale +6, trust +10;
  broken: morale −15, trust −20, and a transfer request if ambition ≥ 13 or trust < 25. Playing-time promises
  lapse at a new season; a contract promise is kept when his contract is extended or his wage rises.
- **Team meetings** `teamMeeting(d, kind)` every 14 days: praise (earned after 3+ wins in 5), demand (fair after
  ≤ 1 win in 5), calm (low morale lifts towards 60, very high comes down a touch), unity (works when morale is poor
  and the leaders' trust ≥ 45). `talks.lastMeeting`, `talks.last` (answer for the UI toast).
- **Wants a word** `wantsAWord` weekly: the unhappiest player (morale < 40) leaves a note, at most monthly each.
  Its message id is built (`msg_word_…`), not from `uid()`: a `uid()` call shifts every later id, which changes
  results. `pushInbox` now accepts `{ id }` for that.
- **Inbox trimming** `trimInbox` (used by `pushInbox` and finance's `quietInbox`): over the limit it drops the
  oldest messages that need nothing, never a live bid, offer, story or decision.
- **Actions**: TALK_TO_PLAYER {playerId, kind}, TEAM_MEETING {kind}.
- **UI**: `ui/panels/Talks.jsx` (TalkModal via `ui.openTalk`, TeamMeetingPanel, NeedsAWordPanel, TrustOverview);
  Squad → Dynamics shows them; leaders show their trust; "Talk" on your own players' profiles.
- Results unchanged (RESULTS `8e1cd19ad1f76859`); FINGERPRINT `6913a39b87f25e1e`.


## 2.27 Tactics depth

All in `engine/tactics.js`; nothing changes a match unless the user uses it (both hashes unchanged).
- **Styles** `STYLES` (Gegenpress, Tiki-taka, Counter-attack, Wing play, Route one, Park the bus): mentality,
  pressing and all six instructions. `styleOf(t)` names the style a tactic matches. Action APPLY_STYLE.
- **Tactic slots** `TACTIC_SLOTS` A/B/C in `tactics.slots[slot]` (name, formation, mentality, pressing, instr,
  roles, duties, pi, setPieces). SAVE_TACTIC_SLOT / LOAD_TACTIC_SLOT (familiarity is per part via famMap, so a
  known tactic costs nothing to switch back to; player instructions only for players still at the club).
- **Match plans** `tactics.plans` (up to 3: `{ when: losing|drawing|winning|winningBy1, from: minute, do:
  chase|allout|hold|keep }`), copied into the user lineup by `createMatch`; `userMatchPlans(m)` runs after
  `aiInGameTactics` in `advanceMinute`, fires each plan once. Works in quick sims and live. SET_MATCH_PLANS.
- **Opposition instructions** `tactics.oi {pid: press|tackle|double}` (`OI_DEFS`), one opponent's players at a
  time. In `applyPlayerInstructions` they lower the target's `mods.marked` (0.88 / 0.84 / 0.70) like tight
  marking; double up adds exposure, close down a little pressing, tackle hard ×1.12 foul rate in `maybeFoul`.
  SET_OPP_INSTRUCTION. Shown in the opposition report (pre-match and Tactics → Next opponent).
- **Free kicks** `setPieces.fk` (`FK_ROUTINES` Shoot 80% / Mixed 45% / Cross 10% direct) — the same random draw
  as before, so Mixed is identical.
- Measured over 300 matches: opposition instructions cut a danger man's goals from 0.54 to 0.47 / 0.44 / 0.37;
  "all-out when losing at 60'" raises late goals for (0.42 → 0.46) and against (0.85 → 1.00).
- **UI**: `ui/panels/TacticsExtras.jsx` (StylesPanel, TacticSlotsPanel, MatchPlansPanel, OppositionInstructions).


## 2.28 Media and fans

- **`systems/fans.js`** with a new `fans` module in fun.js (weekly headline, fan forum, rivalry after matches and
  at season end). State: `fans { rivalries: {clubId: {heat, history}}, reactions, forum }`, `media { rel, headlines }`,
  created lazily by `ensureFans` (the fixed derby rival starts at heat 10 and never drops below 8).
- **Fan views** `fanViews(s)`: results (table vs board target), transfers (this season's reactions), entertainment
  (goals a game vs the league; attacking clubs expect more), against rivals, the board/owner, ticket prices. The
  headline figure `fanScore` is the existing `board.fanMood` (−0.15…0.25) shown as 0–100.
- **Fan favourites** `favouriteScore` from all-time club records (apps, goals, MOTM, seasons) + 15 if homegrown.
- **Transfer reactions** `transferReaction` (called at the top of `transferPlayer` for the user's deals): selling a
  favourite −0.06 fan mood (×1.5 − 0.04 to a rival; a fee of 2.5× value softens it by 0.02), a statement signing
  (OVR 4+ above the team) +0.05, from a rival +0.02. Message ids are built, not from `uid()`.
- **Rivalry heat** `addHeat`: derby +1, red cards +1/+2, 3-goal margins +1, late winners +1, cup knockouts +2,
  title race within 3 points in the top 4 +3, transfers between the clubs +1/+2. ×0.75 each summer. Levels:
  Respect < 4 ≤ Tension < 8 ≤ Rivalry < 14 ≤ Bitter. Results against non-derby clubs at heat 8+ move fan mood ±0.02.
- **Media** `media.rel` (−50…50) from press-answer tones (`TONE_REL`: gracious/honest/witty +2, calm/respectful +1,
  evasive/blunt −1, shrug −2; skipping −2/−3). `weeklyHeadline` picks one story by situation (ultimatum, losing run,
  rivalry week, fan reaction, top of the table, winning run, pressure, or rotating features) with a kind/plain/harsh
  tone from the relationship. Headlines live on the Supporters page, not the inbox.
- **Fan forum** when fan score < 38 (at most every 60 days): listen (+0.02), promise a signing within 30 days (+0.05 if
  kept by a good signing, −0.06 if not), defend the club (−0.02, board +2). Inbox action `fanForum`; FAN_FORUM.
- **UI**: `ui/screens/Supporters.jsx` (tab `fans`, Club → Supporters); fan forum buttons in the inbox.
- RESULTS unchanged in the reference game (`8e1cd19ad1f76859`); FINGERPRINT `1e523004f32f6c81`.


### 2.29 Staff depth
- `systems/staffplus.js`: every staff member has a personality (hash-based, stable): Tactician (tactics learned 15% faster), Motivator (defeats hurt morale 15% less), Disciplinarian (7% fewer fouls), Youth developer (young players grow 8% faster, academy 10%), Old school (veterans decline 15% slower), Ambitious (wants 15% more, twice as likely to be poached), Loyal (8% cheaper, rarely poached).
- Assistant advice (`assistantAdvice`): line-up suggestions whose depth depends on the assistant's rating (injuries/positions always; fitness/sharpness from 7; form/promises from 11; poor assistants sometimes misjudge). Shown in Tactics and the pre-match modal with Apply / Apply all.
- Poaching: rivals now approach good staff (inbox `staffApproach`): release for compensation, offer a 25% raise, or refuse (non-Loyal staff become unsettled and want 20% more at renewal). Unanswered approaches lapse after 7 days.
- Fingerprint FINGERPRINT 102ce2c57c4e8fce, RESULTS cb4a49d9c1f36b68 (change comes only from trait effects).


### 2.30 Player lifecycles
- `systems/lifecycle.js`. Development curves (stable per player id): early peaker 20% (teen growth x1.15, growth stops ~24, decline a year early), standard 60%, late bloomer 20% (teen growth x0.85, growth to ~29, decline a year late). `vetStartAge` in aiSquads now uses the curve.
- Potential reassessments each summer for players aged 21 or under: about 5-14% break through (+3 to +8), more with 10+ apps and a 7.1+ average; about 2-9% stall (-3 to -6), more with no games. The user gets inbox notes; big breakthroughs elsewhere make the news.
- Retirement: `retireChance` by age (outfield 34+, forced 38; keepers 36+/40), curve, apps and long injuries. The user's veterans announce at the league halfway point (inbox `retirement`): persuade (trust, minutes, morale, age; may add a cheaper one-year extension), farewell (squad morale +2, fan mood +0.02) or coaching role (becomes a free-agent `stf_ex_<id>` staff member who joins the old club for 30% less). Unanswered means he retires. Notable retirements (user players, peak 75+, 3+ honours) are archived in `d.lifecycle.retired` and shown in Club > Overview.
- The profile Career tab has a career arc: curve, outlook and a 4-season projection calibrated against simulated seasons.
- Fingerprint FINGERPRINT 6dd5ff37b29c7009, RESULTS 95d2468e7ab77732.


### 2.31 International football
- `systems/intl.js`. The Nations League records every international break match in a season table (`d.intl.league`).
- The summer tournament (`runTournament`, season end) alternates Nations Cup (odd seasons) and World Cup (even). Format: 3 groups of 4 seeded by the Nations League, then world ranking; the top two plus the two best thirds go to the QF. Hash-based simulation, so it never touches Math.random. Real players get caps, goals and honours (winner, Golden Boot), and the user's players get morale. Stored in `d.intl.tournaments`, last 8.
- National team job: vacancies are hash-based (30% per nation per summer) and offered when manager reputation is 50+ and the nation's base is at most rep + 25 (inbox `natJob`). The coach picks 23 (`NAT_PICKS`, at least 2 GK; the assistant fills gaps and replaces injured players) used for breaks and the tournament. Each result moves reputation by (score - Elo expectation) x 2 (x1.5 at tournaments), plus tournament bonuses from -2 to +6. Sacked when the last 8 results total -2.2 or worse against expectation, or for a group exit as a top-4 seed. `NAT_RESIGN` resigns.
- UI: `ui/panels/Intl.jsx` (NationalJobPanel, SquadPicker, NationsLeaguePanel, TournamentPanel) in Competitions > International, plus natJob inbox buttons.
- Fix: `Modal` now renders through a portal on `<body>`. Pop-ups opened inside a page (e.g. Staff search) were partly hidden under the sticky header.
- Fingerprint FINGERPRINT 599bb77069260ff6, RESULTS 59d94b8059216b24. The RESULTS change comes only from tournament morale (verified: with the tournament off, RESULTS returns to 95d2468e7ab77732).


### 2.32 Manager career
- `systems/mgr.js` (all hash-based with fixed ids, so the club game's random stream is unchanged).
- Profile: name, nation and age (`SET_MANAGER_PROFILE`); age +1 each summer; `repHistory` per season.
- Licences: C → B (6 wk, €15K) → A (10 wk, €40K) → Pro (16 wk, €90K), paid from the club budget (`START_COURSE`). Each level speeds up tactic familiarity (x1.04 / 1.08 / 1.12) and adds reputation (+1/+2/+3). Clubs with rep 72+ need A and 82+ need Pro (`canManage`; used by `jobCandidates` and the Job Centre). Old saves get a licence to match their reputation.
- Traits (`MANAGER_TRAITS`) are earned from `manager.rec`: Tactician (60 wins, familiarity x1.1), Iron will (12 unbeaten, defeat morale x0.9), Youth champion (6 debuts aged 19 or under, U21 growth x1.05), Giant killer (5 wins vs clubs 8+ rep bigger, then +1 rep per such win), Serial winner (3 trophies, +10 board confidence on joining a club). Perks plug into `traitFx` in staffplus.
- Job Centre: AI clubs in the bottom three can sack their manager mid-season (3.5% a week after 8 games; a caretaker gets 4 weeks; about 3 a season), and summer appointments are listed as interim for 3 weeks. `APPLY_JOB`: up to 3 applications; the answer comes after 3 days (chance from the rep gap); 30% chance the own board finds out (-6 confidence). Accepted applications become ordinary `jobOffer` messages.
- `logNews` accepts a fixed `id` (no uid() call).
- UI: `ui/screens/Manager.jsx` (Portal > Manager); interim badge in ManagerLine.
- Fingerprint FINGERPRINT 6f1fd85f7dd07f34, RESULTS 59d94b8059216b24 (club results unchanged).


### 2.33 Player comparison & search
- `systems/search.js`. `playerView` shows exactly what the user can see (exact values when known; OVR/POT ranges otherwise; attributes hidden below KNOW.ATTRS_AT, ranges above, with the same seeds as AttrTile). `searchPlayers(s, filters)` searches every player in the world with filters for name, position or dpos, age, min ability, min potential, availability (market / free / contract ending / shortlist), nation, league, max value, max wage, up to 3 attribute minimums, fully scouted only, and include own players. Unknown players are judged on range midpoints; players whose attributes can't be checked are counted in `hidden`. Results sort by any column, capped at 400. About 22 ms for 3,600 players.
- Comparison: `compareRows` (attribute rows with the best value per row), `radarOf` (6 axes, outfield or GK), up to 4 players in `scouting.compare` (`COMPARE_TOGGLE` / `COMPARE_CLEAR`). Saved searches go in `scouting.savedSearches` (`SEARCH_SAVE` / `SEARCH_DELETE`, max 12).
- UI: `ui/screens/Search.jsx` (Recruitment > Player Database, and the top-bar button, now open this instead of the market list). `ui/panels/Compare.jsx` has a CompareTray (fixed, shown everywhere except live matches) and a CompareModal (cards, radar, key facts, season stats, all attributes). The profile has a "+ Comparison" button.
- No game-logic change: FINGERPRINT 6f1fd85f7dd07f34, RESULTS 59d94b8059216b24.


### 2.34 Season review
- `systems/review.js` builds the review in two steps inside START_NEW_SEASON. `beginReview` runs before the season-end hooks, while this season's player stats still exist: final position vs the board target, W/D/L, position after every league game (replayed from fixtures), month-by-month record, best win and worst defeat, runs, cup result, players of the season (POTS, top scorer, creator, young, signing, most improved, GK, ever-present) and transfers. `finishReview` runs after the hooks: season finances from `money.history`, board confidence, fan mood, manager and club reputation start → end, our league awards, a graded verdict and headlines.
- `d.reviewStart` (snapshot at season start, refreshed on a club change) supplies the "start" values and squad OVRs for "most improved". `transferPlayer` logs the user's moves in `d.seasonMoves`. Reviews are kept in `d.reviews` (newest first, 12); `d.reviewPending` shows the review once (`CLOSE_REVIEW`), and the awards ceremony waits for it.
- UI: `ui/screens/Review.jsx` (SeasonReviewModal at season end, ReviewTab archive in Portal > Season Review).
- No simulation change: FINGERPRINT 0053dc7b1ac3436b, RESULTS 59d94b8059216b24.


### 2.34.1 Real competition names
- `DIVISIONS` use the real league names. South Africa: Premiership, Motsepe Foundation Championship. England: Premier League, Championship, League One. Spain: LaLiga, Segunda División. Germany: Bundesliga, 2. Bundesliga. Italy: Serie A, Serie B. France: Ligue 1, Ligue 2. Also Eredivisie, Primeira Liga, Brasileirão Série A/B and Liga Profesional. Short names are updated too.
- `CUP_NAMES` / `cupNameFor(nation)` in config and `cupName(s)` in selectors (from `d.cup.nation`, set by `startCup`, falling back to the user's nation): Nedbank Cup, FA Cup, Copa del Rey, DFB-Pokal, Coppa Italia, Coupe de France, KNVB Cup, Taça de Portugal, Copa do Brasil, Copa Argentina. Used in inbox/news text, honours, board objectives, match reports, `fixtureLabel(f, s)`, the Cup page and draw titles, the nav item and `match.cupName` (set in createMatch for the live match header).
- The odd-season international tournament is now the Confederations Cup.
- Fix: the cup-final news line shows the winner's score first (it was home-away, e.g. "beating X 0-1").
- Text only: RESULTS 59d94b8059216b24 unchanged; FINGERPRINT 1d149646e7975043.


### 2.35 League cups and super cups
- `systems/comps.js`: a knockout engine for extra competitions, kept in `d.comps` ({ season, list, history, last }). Ties are ordinary fixtures (`competition` = comp id, `knockout: true`, `compName`); `selectors.compTies` adds them to `allFixtures`, so the match engine, quick sim, match day and results work unchanged.
- League cups run in the user's nation only, like the main cup: EFL Cup (ENG, every tier), Taça da Liga (POR, every tier), Carling Knockout (RSA, top flight). Seeded byes; ties on Tuesdays (day % 7 === 4).
- Super cups run in every active nation, seeded from `comps.last[nation]`, which is saved at season end (top-flight order plus main-cup finalists; reputation order in season 1).
  - Champion vs cup winner (or runner-up), early weekend: Community Shield (Wembley), DFL-Supercup (champion at home), Trophée des Champions, Johan Cruyff Shield, Supertaça, Supercopa do Brasil. Trofeo de Campeones is the same format at season end.
  - Four-team neutral SF + F mid-season (Riyadh): Supercopa de España, Supercoppa Italiana.
  - MTN8 (RSA): last season's top 8, QF/SF/F.
- Rounds take free days (weekends = day % 7 === 1/2, Tuesdays = 4) and avoid international breaks; `pickBreakDays` avoids every competition round day.
- Prize money (`COMP_PRIZES`), winner/runner-up news and inbox, player honours, manager stint honours (+2/+1 reputation), and a roll of honour (`comps.history`, 20 seasons).
- Generalised checks that meant "the cup": any `competition` tag now counts as a cup match (stats, gates, atmosphere, press, fans); `match.knockout` drives the knockout lines and rivalry heat; `fixtureLabel` and the match header use `compName`.
- UI: `ui/screens/Comps.jsx` (Competitions > Other Cups: brackets for the user's nation, super cups around the world, roll of honour).
- New matches change results: FINGERPRINT bc0cda012466c7e5, RESULTS 6e8b2aa15e29a5be (batch PASS; no club plays twice on a day in the classic or big worlds).


### 2.36 Continental competitions
- Added to `systems/comps.js` (kinds `continental` and `world`), in the same `d.comps.list` and fixture pipeline as 2.35.
  - UEFA (needs 2+ of ENG/ESP/GER/ITA/FRA/NED/POR active): Champions League, Europa League, Conference League. 16 clubs each: a 6-matchday league phase (circle method, retries to avoid same-nation games, 2–4 home games each), the top 8 to two-legged QF (1v8, 4v5, 2v7, 3v6) and SF, then a one-off neutral final.
  - CONMEBOL (BRA + ARG): Libertadores and Sudamericana. 8 clubs: two groups of four (home and away), top 2 to two-legged SFs, final.
  - FIFA Intercontinental Cup: created once the UCL and Libertadores winners are known (late-season Saturday, Lusail).
- Qualification (`SLOTS`) comes from last season's top-flight order (`comps.last`; reputation in season 1). Short competitions are filled from the strongest nations; under 8 clubs, the competition is skipped.
- Calendar: matchdays on Wednesdays (day % 7 === 5), finals on Saturdays, one date set per region, each round at least a week after the last. The first plan also avoids the days either side of league-cup ties; if the final wouldn't fit before the season ends, only exact clashes are avoided.
- Two-legged ties: leg 2 carries `agg` (leg-1 goals for its home/away side). The engine (`createMatch`/`advanceMinute`/`finishMatch`) goes to extra time and penalties on aggregate, sets `m.tieWinner`, and keeps `m.winner` as the night's result (so morale and stats see the real match).
- Money (`CONT_PRIZES`): entry fee, win/draw bonuses, exit and final prizes. Winners gain club reputation (+3/+2/+1), the manager gains reputation via `compWinners().mgr`, and players get honours. Roll of honour in `comps.history`.
- UI: `ui/screens/Continental.jsx` (Competitions > Continental): header and status, league-phase table or groups with the cut line, our matches, two-legged knockout cards with leg scores and aggregate, roll of honour. Inbox links to it.
- Classic world unchanged (no continental competitions): FINGERPRINT bc0cda012466c7e5, RESULTS 6e8b2aa15e29a5be. Big world: no clashes; identical repeat runs with a pinned clock; about 21 s a season.


### 2.37 The World: more real leagues
- `game/worldLeagues.js`: 13 new nations (SCO, BEL, TUR, AUT, SUI, GRE, DEN, USA, MEX, JPN, KSA, EGY, MAR) with name pools and cup names, and 17 new leagues (ids 19–35): League Two, Scottish Premiership and Championship, Eerste Divisie, Belgian Pro League, Süper Lig, Austrian Bundesliga, Swiss Super League, Greek Super League, Danish Superliga, MLS Eastern and Western Conferences (both tier 1, `conference: true`, no promotion), Liga MX, J1 League, Saudi Pro League, Egyptian Premier League, Botola Pro. 293 real club names (2025-26 memberships), generated squads.
- Slots: World clubs use `WORLD_SLOT_BASE` (700) and up, so database clubs from slot 180 never collide. `mergedSeeds` places them, and database rows can match them by name. `sheetsToDatabase` skips the block when numbering new clubs; `allSeedSlots()` is used to fill missing leagues.
- `WORLDS.world` (all 35 leagues) is the new default world option; `WORLDS.big` stays the 18 original leagues (ids ≤ 18), and Classic is unchanged. `NATION_CODES` is now the fixed list of 12 international teams.
- Competitions:
  - New league cups: Scottish League Cup, J.League Cup, Egyptian League Cup.
  - New super cups: Belgian, Turkish, Campeón de Campeones, Japanese, Saudi (four teams), Egyptian (four teams).
  - New regions: CAF (Champions League, Confederation Cup), AFC (Champions League Elite), CONCACAF (Champions Cup).
  - UEFA now has 14 nations. With 10+ active, the UCL/UEL/UECL have 32 clubs (`SLOTS32`; round of 16; at most 60% of a top flight). When there are more offers than places, picks are ranked by pick number + `NATION_RANK`.
  - Nations with two top-flight leagues use both (`topDivs`).
  - The Intercontinental Cup is now every continent's champions: the non-European champions play off (first round, Challenger Cup) for a final against the UCL winner.
- Speed: AI ties in the other competitions use the quick sim (shoot-out when level, on aggregate for second legs; no extra time). The main cup and every user game stay on the full engine; `comps.detail = 'full'` forces full.
- League page: MLS conferences are labelled by name.
- The quick competition ties change results: FINGERPRINT 6cf8d945795f0c3f, RESULTS 001bdab19014021d (batch PASS; World repeat runs identical). World season about 85 s in the 2-core sandbox (453 clubs; 595 with the real database).


### 2.38 The international calendar
- 59 national teams (`INTL_CODES` = keys of `CONFED`): the 12 originals, the World's 13, and 34 national-team-only nations (`INTL_NATIONS` and `INTL_NAME_POOLS` in worldLeagues.js). Confederations: UEFA 24, CONMEBOL 10, CONCACAF 6, CAF 10, AFC 8, OFC 1. `NATION_CODES` stays the original 12 (foreign nationalities of generated players, so squads are as before). `ensureIntl` adds rankings and hash-based phantom squads for any missing team (old saves upgrade on the next day).
- Breaks (`runInternationalBreak`): every team plays twice a break, within its confederation (OFC with AFC; odd ones out play cross-confederation friendlies). All randomness is hash-based (pairings, goals, scorers, minutes, injuries), so breaks no longer draw from the club game's stream. UEFA results feed the Nations League table (UEFA only).
- Tournaments (`playTournament`, `TOURNAMENTS`, `tournamentsFor(season)`):
  - Season ≡ 2 (mod 4): FIFA World Cup, 48 teams. Quotas UEFA 16, CAF 9, AFC 8, CONMEBOL 6, CONCACAF 6, OFC 1, plus the best-ranked 2. Format: 12 groups, top 2 + 8 best thirds, then R32 → final.
  - Season ≡ 0 (mod 4): Euros (24 teams: 6 groups, then R16) and Copa América (16 teams: CONMEBOL 10 + 6 Concacaf guests, 4 groups, then QF).
  - Odd seasons: AFCON (8), Gold Cup (6, groups of 3) and UEFA Nations League Finals (top 4 of the table). Season ≡ 3 (mod 4) also has the AFC Asian Cup (8).
  - Qualification by world ranking. Seeded snake groups, standard bracket seeding, Elo per match (k 40), winner ranking bonus, caps/goals/honours/Golden Boot, morale for our players. National-coach results and stage bonuses run from −2 to +6, with the sack for a top-seed group exit.
- UI: `SummerPanel` (this summer's tournaments and their qualifiers on current rankings; job nation in green, our players' nations in blue). `TournamentPanel` handles any size (12-group grids, 5 knockout columns) and lists recent tournaments by name. The Nations League panel is UEFA only. Break results show the 16 most relevant with "Show all". The Confederations Cup is retired.
- Hash-based breaks change results: FINGERPRINT 9571548f2e7516a6, RESULTS 9b75a60fa6efef65 (batch PASS; a 2.31 save upgrades and plays on).


### 2.39 Real player data
- Database players keep their real detailed position (Position accepts GK, CB, LB, RB, CDM, CM, CAM, LM, RM, LW, RW, ST, plus LWB/RWB/CF aliases via `DPOS_ALIASES`), an **Other positions** column (up to 3, → `p.dalt`) and a **Nation** column (country name or code, → `nationCode()`). Before, only the group (GK/DEF/MID/FWD) survived and `assignDpos` picked a random detailed position. With no Position detail given, the detailed position is read from the attributes.
- The database OVR is used exactly (`playerFromDb` no longer recalculates it from attributes). OVR only moves by ±1 steps afterwards, so it stays faithful.
- `nations.js`: `OTHER_NATIONS` (106 more nationalities, players only) and `NATION_ALIASES` (Holland, Korea Republic, Côte d'Ivoire…). NATIONS now has 165 entries; `NATION_CODES` (generated players) and `INTL_CODES` (national teams) are unchanged.
- `dposFamiliarity`: same position 1, other position 0.97, neighbouring position (DPOS_ADJ) 0.92, same unit 0.89, other unit 0.78. Before, another unit scored 0.97, above the same unit (0.93), so the assistant suggested wingers at full-back.
- `dposLabel`: AM shows as CAM everywhere. Database export writes the new columns.
- Familiarity changes AI selection: FINGERPRINT 6b5b5837053a508c, RESULTS 59235b37a93d34e9 (batch PASS).


### 2.40 Real-world money and real stadiums
- `moneyScale.js`: new careers store `meta.moneyScale = REAL_MONEY` (10); old saves have none (1) and play exactly as before. `gameReducer` and the screen call `setMoneyScale(state)` first. Every amount is scaled: `M(x)` for inline amounts; `scaled(table, { only, skip })` (a Proxy) for money tables (CUP/COMP/CONT prizes, LEAGUE_PRIZE, FACILITIES cost/upkeep, ACADEMY_LEVELS, STAFF_WAGES). Rounding steps (`round1k`, the €50 wage steps, `round5k`) follow the scale too. Text amounts are getters, so they're built after the scale is known.
- Check: with the wealth curve off, three seasons of Classic and Big played at scale 1 and 10 gave identical results, transfers, budgets, values and wages (÷10), day by day.
- Wealth: `clubBudgetFor(rep)` is the one budget curve (starting budget, and the level above which AI clubs reinvest). On real money it is multiplied by max(0.35, (rep/75)^4), e.g. Real Madrid €139M, Man Utd €82M, Celtic €24M, a League Two club €4M. A database Budget (real euros) wins.
- `stadium.js`: every club has `club.stadium { name, capacity }` (database Stadium/Capacity, else "<club> Stadium" sized by reputation: `defaultCapacity`). On a real ground, your stadium levels are expansions (+8/16/25/35%: `EXPANSION`), named after the ground (`facilityLevel`). Demand is a share of the ground that grows with reputation (`baseDemand`), and income per fan is halved (`REAL_GATE`) because real grounds are bigger than the old ladder. `clubGround` drives the gate, the 3D venue, board goals and the Club screen. Old saves keep the Community Ground → Elite Arena ladder.
- Database: Clubs sheet gains Stadium, Capacity and Budget; the World clubs without squads have rows for their grounds. All ~450 real clubs have their ground (capacities rounded).
- Results change (wealth curve): FINGERPRINT 12fd697ed7e0c283, RESULTS ada7539637d7a88a (batch PASS). Autopilot check, two seasons: Man Utd +€10–16M a season with Old Trafford sold out (€3.9M a game); Millwall breaks even; Walsall €4.1M → €2.8M in season 1.


### 2.41 More formations and tactics help
- 15 new formations in `FORMATION_DATA` (19 in all): 4-4-2 (Diamond), 4-4-1-1, 4-1-4-1, 4-5-1, 4-3-3 (Attack), 4-2-2-2, 4-3-2-1, 4-3-1-2, 4-2-4, 3-4-3, 3-4-1-2, 3-4-2-1, 5-3-2, 5-4-1, 5-2-3. In a back five, wing-backs are LWB/RWB with role DEF. AI clubs pick among all of them at season start (`aiChooseFormations`).
- `FORMATION_FX` (tactics.js, applied in `sideMods`): each new shape's character (chance / concede / cross / counter). The original four stay neutral. Check, 700 matches against a 4-4-2: 5-4-1 1.35 for / 1.26 against, 4-4-2 1.43 / 1.36, 4-2-4 1.60 / 1.45. No shape is broken or dominant (19-formation sweep).
- `tacticsHelp.js`: `FORMATION_HELP` (shown under the formation picker) and `TACTIC_HELP` (title, text, what each option does). The option texts quote the real effects, so keep them in step with MENTALITY / PRESSING / INSTRUCTIONS.
- `InfoTip` (primitives): an (i) that opens on hover or tap. It is drawn in a portal with fixed position, so no panel can cover it, and flips above near the bottom of the screen. It highlights the current option. `Panel` takes `info`. Marks on: formation, mentality, the six instructions, pressing, familiarity, role, duty, player instructions (each with every option's hint), set pieces, tactical style, saved tactics, in-game plans, opposition instructions.
- Results change (new formation choices and characters): FINGERPRINT 845a66eb6ace15e1, RESULTS d1b9f3e408056d47 (batch PASS).


### 2.42 1–100 attributes and a wider Training screen
- `game/attrScale.js` (re-exported by `ui/attrDisplay.js`): attributes are shown on 1–100 (Settings → Attribute scale switches back to 1–20; `prefs.attrScale`, set via `setAttrScale` in App). The game still uses 1–20, so nothing plays differently: FINGERPRINT/RESULTS are unchanged from 2.41. `attr100(p, i)`: a database player's exact value (`p.atx`, 1–100), kept within internal value ±2/5 (so training changes still show); others get a steady hash-based value inside the band. `showVal` converts plain 1–20 numbers (ranges, staff, aerial ability, set-piece skill); `attrLegend` gives the tier legend. Tone/tile colours still take the internal value.
- Databases: any attribute above 20 in a file means the file uses 1–100 (stored as round(v/5), plus `atx`). Exports write 1–100. The real database now carries the player list's own 1–100 values (same internal values as before).
- Converted: profile tiles and scouting ranges, both compare views, tactics player instructions, tight-marking, set-piece takers and aerial list, captain pickers, pre-match marking advice, scout notes, staff attributes, coach and youth-eye ratings, the Editor (edits keep the exact value) and the Search attribute filter.
- Training: Individual Development was squeezed into the 320px column because a scroll anchor sat first in the grid. It is now full width, with the focus guide and last report side by side below.


### 2.43 Second XI for rotation
- `systems/rotation.js`: a second team next to your first one, on the user's tactics. `second` { lineup, bench, formation } is the template; `teamRules` sets 'first' or 'second' per kind of match (`fixtureKind`: league, cup, leaguecup = comps kind 'league', super, continental = continental/world). Defaults: domestic cup and league cup use the second XI.
- Matchday: at the end of `advanceOneDay`, `prepareUserTeam` stores the first team (`firstSaved`) and puts out the second XI (`putOut`). Unavailable players are dropped and `tidyUserLineup` fills gaps with the best available; if the formation changed since saving, the same players are re-arranged with `autoSelectLineup`. `teamFor` marks the fixture. `restoreFirstTeam` runs after COMMIT_MATCH and QUICK_SIM_MATCH, and at the start of the next day as a safety.
- Editing: `EDIT_TEAM` { team } swaps the template onto the pitch (`editing: 'second'`, your team kept in `editStash`), so all existing lineup editing works on it. Switching back, leaving the Tactics screen (unmount effect), advancing a day or simming saves it (`finishEditingSecond`). `PICK_ROTATION_XI`: the best XI from players outside the first XI (`rotationXI`, borrows the weakest first-teamers if short of 11 or a keeper), with a bench from the whole squad. `SET_TEAM_RULE` { kind, team }. `SWAP_TODAY_TEAM` { team } switches today's match only.
- UI: `SecondTeamBar` above the Tactics pitch: First XI / Second XI switch, Pick a rotation XI, "Second XI plays in" chips named for this career (league, cup, league cup, super cup, continental), and today's match with a one-click swap.
- Nothing changes until a second XI exists: FINGERPRINT/RESULTS unchanged (batch PASS). Season test: every cup and league-cup tie used the second XI; league and super-cup games never did; the first team was back after every match.


### 2.44 Fixes: league matches as cups, wide midfielders, loans, assistant, scout reports
- League matches had `competition: 'league'` (createMatch, since the first version), and every check was `!!match.competition`. Since 2.35 (`isCup = !!match.competition` in applyMatchResult), league goals were counted as cup goals and league apps, assists, ratings, shots and xG weren't recorded. League reports were titled "<Cup> Round n"; per-win sponsor bonuses never paid; post-match morale and achievements treated league games as cups. Now league matches have `competition: null`. Gate factors keep their old effective value of 1.2 for league and cup (neutral 1.6), so the economy is unchanged.
- Wide midfield slots (LM/RM) rated players with the central-midfield weights, so wingers were far worse there (Rashford 78 at LW, 67 at LM). New `ROLE_WEIGHTS.WIDE` (crossing, pace, dribbling, passing, first touch...) used via `slotGroup(slot)` in `slotRatingFor`, the engine's role cache and scout briefs. Default LM/RM role is now Winger. Rashford is now 75 at LM, 78 at LW.
- Loans: `wouldStartOnLoan` (selectors) is the one test for the loan list's "Would start" and for `hostOffer.promiseOk`, which used a stricter average-rating rule before. `loanDestinations` lists your own country's clubs first, then by league tier and reputation (it sorted by division id, which put the South African clubs first), and shows up to 8.
- Assistant advice: uses `slotRatingFor` (the pitch's own rating) and never suggests first-team starters while the second XI is out or being edited (`firstSaved` / `editStash`).
- Scout reports: `addReports` replaces older reports on the same players; the Academy list shows the newest per player (old saves).
- CSS: buttons, inputs and selects inherit the text colour (`color-scheme: dark`, dark options). They were browser-default black on dark in the loan picker and loan form.
- Results change: FINGERPRINT 50778162995a20c9, RESULTS 6766da46e349ff29 (batch PASS). Check: league reports never titled as cup; player league goals = league table goals; cup goals = cup results.


### 2.45 Position training
- `systems/posTraining.js`: train your players in a new position (`SET_POS_TRAINING` { playerId, dpos | null }). `posTrainPlan` measures the move from his main position, or from another position (only mirror moves like RW→LW stay Easy from there). Easy = mirror or neighbour (base 6 weeks), Medium = same unit (12), Hard = next unit (22), Very hard = across the pitch (32). Times age ×0.8 (≤21) to ×1.5 (33+), −7% per other position he has, ÷ coaching effect. Goalkeepers can't switch either way.
- Progress: `posTrainingWeek` (end of `runWeeklyTraining`, not while injured over a week) adds 100/weeks; each start in that position (`posTrainingAfterMatch`, from `match.lineups`) adds half a week. Growth while learning is ×0.85. No randomness, so RESULTS are unchanged.
- While learning, `dposFamiliarity` rises from his old value towards 0.97 with progress, in matches too. At 100% the position joins `dalt` (up to 4) and `learned`, and he gets an inbox message. `posGames` counts starts by position; a learned position becomes his main one after 20 starts there and twice as many as in his main position (`maybeSwitchMain`; it also changes `p.position`).
- `positionSuggestions`: formation positions with fewer than two players who can play there, with the best Easy/Medium candidate (each player suggested once, up to three).
- UI: Training → Individual Development has a "New position" column (`PosTrainCell`: learnable positions with difficulty and weeks, or a progress bar with weeks left and a stop button) and the assistant's suggestions above it (`PosTrainSuggestions`). The position map shows the position being learned (pulsing blue) with its progress.
- FINGERPRINT 6fc43248fd1630a0 (`posGames` added), RESULTS unchanged (batch PASS).


### 2.46 Installer and automatic updates
- Code on GitHub: raphaelsmith258/fm-lite (public). `.github/workflows/release.yml` builds the Windows NSIS installer on `windows-latest` whenever the version in package.json changes on master (skipping versions already released), and publishes it as a GitHub Release (`build.publish`: github, `releaseType: release`, artifact `FM-Lite-Setup-${version}.exe`).
- `electron/main.cjs` `startAutoUpdates` (packaged app only): `electron-updater` checks the releases at start-up and every 3 hours, downloads in the background and offers "Restart and update" (or installs when you close the game). Saves are in Documents and untouched.
- Releasing: bump `version`, commit, push master. The release creates the tag.


### 2.46.1 Transfer window messages
- `processNegotiations` skipped no deals, so after a window shut the deadline check re-closed every deal, finished ones included. Completed signings were set to "collapsed" and a "Window shut" message arrived for each one every day. Now finished deals are skipped. `repairShutDeals` restores such deals in old saves: status collapsed, last note the window-shut text, and the player at our club means it was completed. It also removes the repeated notes and messages.


### 2.46.3 Second XI advice, refreshing player details
- Assistant advice in second-XI context (`firstSaved` on matchday, `editStash` while editing) rests the whole first-team matchday squad: starters and bench. Before, it rested only the starters, so first-team substitutes were suggested. `forSecond` puts a "Advice for your Second XI" note in the panel.
- `refreshPlayerDetails` / `REFRESH_PLAYER_DETAILS` (Editor → Database → Update player details only): for a running career, brings in the database's detailed and other positions (keeping positions learned in training), nationality and exact 1–100 values (`atx`). Matched by name at the same club, else by a name unique in the file. Rating, attributes, form, stats, contracts and progress are untouched. Repairs careers started before 2.39 (random detailed positions: e.g. a winger stored as ST is "outside his unit" at LM).

### 2.47 — your own graphics
- The desktop app reads images from `Documents\FM-Lite\Graphics\Badges|Faces|Competitions` (created on first start, with a README). Files are matched by name: club name or short name for badges, player name (or `Name (Club)`) for faces, competition name for logos. Accents, case, `&`/`and` and punctuation don't matter; subfolders are fine.
- Electron serves them through the `fmgfx://` scheme (read-only, image extensions only, never outside that folder); CSP `img-src` allows it. `fm:graphics-index` lists the files.
- `src/ui/graphics.jsx`: `loadGraphics`, `Crest`, `Face`, `CompLogo`, `logoIcon`. Each falls back to the old coloured badge / initials when there is no file or it fails to load. `ClubDot` takes an optional `club` for the same.
- FM menu → Graphics shows counts, Open folder and Reload. FM-Lite ships no logos or photos, and none go in the repo.

### 2.48 — matchday broadcast
- `ui/match/broadcast.js` (`broadcastInfo`): read-only facts for the presentation — competition, round, ground, attendance, kick-off, weather, form, league spot (after a game), top scorer, last meeting. Built in App when you press Play Live.
- `ui/match/Broadcast.jsx`: `BroadcastIntro` (title card, both XIs on a pitch with subs, tale of the tape; auto-advances, Skip / Kick off), `Scorebug`, `LowerThirds` (goal, red card, sub captions as events are revealed; none after Sim to end), `PeriodCard` (half-time / full-time). Colours follow `match.kits`.
- "TV intro on/off" by the 2D/3D switch (localStorage `fmlite.tvIntro`). The 3D replay bar moved down to make room for the scorebug. Display only: match results are unchanged (test:batch identical).

### 2.49 — commentary and sound
- `ui/match/commentary.js` (`commentaryFor`): one or two lines per event from a fictional pair (Tom Archer, play-by-play; Sipho Dlamini, co-commentary) that react to the situation — equalisers, late winners, braces and hat-tricks, penalties, derbies, against-the-run-of-play, big saves and misses, half-time and full-time verdicts. Picks use a hash of match + event id, never the game's RNG.
- `ui/match/sound.js` (`MatchAudio`): Web Audio synthesis, no recordings — crowd bed that follows the play (louder in highlights and derbies), goal roars (home end vs away end), groans, applause, boos, pea whistles (kick-off, fouls, cards, half/full-time), a limiter, and optional spoken commentary through the computer's speech voices. Starts on Kick off / Resume (browsers need a click).
- Match screen: commentary caption strip under the pitch, commentary lines in the Commentary panel, and a Sound panel (on/off, volume, crowd, whistles, spoken commentary, captions) saved in localStorage `fmlite.sound`. "Sim to end" plays no catch-up sounds or lines. Display only (test:batch identical).

### 2.50 — Data Hub
- Squad → Data Hub (`screens/DataHub.jsx`, tab `datahub`). Five views: Team (KPI tiles with league rank, analyst notes, 5-game xG for/against, points vs xPts, league position), League (xG vs xGA scatter for every club, sortable league numbers table with points − xPts), Players (pick any two per-90 metrics for a scatter; full sortable squad table, per 90 or totals), Shots (season shot map for and against, filters for big chances and goals, breakdown by chance type), Matches (score and xG for every game).
- `ui/data/hubData.js`: read-only numbers from stored results (`result.xg`, `xp`, `shots`, `possession`, `shotMap`) and `player.stats`. `ui/data/charts.jsx`: SVG `LineChart` (crosshair tooltip, legend) and `ScatterChart` (hover, label placement that never overlaps). Colours: validated dark-mode slots blue `#338ced` / orange `#e76624` / aqua `#00a888`, grey for context.
- `ShotMap` gained `dense` (smaller dots, goals on top) for whole-season maps.

### 2.51 — Social feed
- Portal → Social (`screens/Social.jsx`, tab `social`). Fans of each club, a reporter, a transfer insider, a news account, a stats account and a pundit (all fictional) react to the last four weeks: your results (mood follows the score, xG, derbies, thrashings; rival fans join in), shock results and big scorelines in your league, signings (biggest worldwide plus your league), transfer listings as rumours, your own signings judged against your squad, injuries, expiring contracts, board confidence / fan mood (#…ManagerOut or praise), the league leaders, and matchday hype. Score, player and table cards; likes/reposts scale with the club's reputation; Trending and Fan mood panels; filters For you / Your club / League / Transfers.
- `ui/social/feed.js` (`buildFeed`) derives everything from the save with hashes — nothing stored, no game RNG (test:batch identical). Likes you give are for that visit only.

### 2.52 — big moments
- `ui/moments/moments.js`: `momentsOf(state)` finds trophies (domestic cup, league/super cups, continental and world comps), the league title (as soon as nobody can catch you, or at the end), promotion / relegation (from the season review) and manager milestones (50/100/150… games, 50/100… wins). `matchStakes(state, fixture)`: final, "a point / win and you're champions", title decider, relegation six-pointer, fighting for survival, derby.
- `ui/moments/MomentScene.jsx`: full-screen scenes — trophy lift (original trophy drawing, confetti in club colours, "Lift the trophy" with crowd roar from `MatchAudio`), champions, promoted, relegated — and a milestone card. `MomentsHost` (in App) shows each new moment once; seen keys live in localStorage `fmlite.moments` per game id, and when a career is first opened on a computer everything that already happened counts as seen. Not shown during a live match or while processing.
- Stakes appear as a banner in the pre-match window and as a badge on the TV intro's title card.
- Persistence: `deserialize` turns the file's version into a whole number in range, so a hand-edited version like "2.52" can't loop forever in `migrateState`.

### 2.53 — front end
- `ui/front/TitleScreen.jsx`: `StadiumBackdrop` (night stadium: floodlight beams, pitch in perspective, drifting light), `Logo`, and `TitleScreen` (career card with club, date, position and next match; Continue / Enter, New career with a confirm step, Load game, Import save, cloud save, Quit on desktop, version from `__APP_VERSION__` defined in vite.config.js). App shows it when the game opens with a career (`titleOpen`), and moments wait behind it.
- `screens/NewGame.jsx` is now a flow: title → World (cards with counts; load / clear your database) → Club (country chips, search, cards, sticky preview: budget the career will really get, board expectation from reputation rank in the league, stadium, key players from the database; double-click to go on) → Manager (name, saved to `manager.profile.name`) → Building (NEW_GAME runs in the sim worker via `runInBackground(null, …)` and arrives as LOAD_STATE; rotating tips).
- Page fade on every screen change (`fm-page-in`, off with reduced motion). `Btn` passes `data-testid`. Social uses the manager's name in #…Out and praise posts.

### 2.54 — kit designer
- `game/kits.js`: kit = { pattern, shirt, alt, sleeves, trim, collar, shorts, socks }; 10 patterns (plain, stripes, pinstripes, hoops, halves, quarters, sash, chevron, chest band, fade), 3 collars. `defaultKits(club)` from the club colours, `kitsOf(club)`, `cleanKit` (validates), `designedMatchKits(home, away)`: home wears home; away wears home → away → third, the first that doesn't clash (colour distance ≥ 120), else white/dark. Match kits keep `primary` (shirt) and `secondary` (numbers/trim) and add shorts, socks, pattern, alt.
- `engine/match.js` `matchKits` uses `designedMatchKits` only when a club has `kits` (only yours can), so other matches are exactly as before. Reducer: `SET_KITS { kits }`, `RESET_KITS`. Display only (test:batch identical).
- Club → Kits (`screens/Kits.jsx`): home / away / third, pattern gallery, collar, colour swatches (club colours + common) and a colour picker per part, swap, reset, a next-match clash preview, Save. `ui/kits/KitArt.jsx`: SVG kit (shirt, or full with shorts and socks), `paintTokenPattern` for the 2D tokens, `shirtCanvas` for 3D shirt textures (cached CanvasTextures; shorts and socks colours too). The pre-match window shows both teams' match kits.

### 2.55 — achievements and Trophy Cabinet
- `systems/fun.js`: every achievement now has `tier` (bronze 10 / silver 25 / gold 50 / platinum 100 points) and `cat` (matches, seasons, trophies, transfers, squad, career). 22 new ones (51 in all): Magnificent Seven, Goal Fest, Super Sub, Unstoppable (10 league wins in a row), Iron Curtain (20 clean sheets), Goal Machine (90 league goals), Fortress (unbeaten at home), Golden Boot, Pride of the Academy (homegrown 80 OVR), League Cup / Super Cup / continental / world wins (checked after each match from `comps`), Treble, Back to Back, Dynasty (5 titles; `achievements.titles` keeps title seasons), Silverware Collector, Rocket Ride, In It for the Long Haul, Veteran (300), Legend (600), World Class (reputation 90).
- Portal → Trophy Cabinet (`screens/Trophies.jsx`): totals (trophies, promotions, achievements, points), a trophy shelf from the manager's stint honours (league trophies bigger, promotions as medals), achievements with tier colours, category and unlocked/locked filters, progress bars where they can be counted.
- `front/AchievementPopup.jsx`: tiered pop-up with a chime (follows Sound settings); click opens the cabinet. Replaces the plain toast. `TrophyArt` is exported from MomentScene.

### 2.56 — tutorial and help
- `ui/tutorial/tutorial.js`: content (TOUR steps pointing at `data-tour` targets: nav, continue, messages, budget, search, menu, help; the Getting started CHECKLIST, each step done from the save or screens visited; SCREEN_TIPS for 14 screens) and localStorage `fmlite.tutorial` (per game: tour, checklist, closed, visits; global: tips on/off, screens seen). `markFreshCareer` is called by the new-career flow, so only new careers get the tour and checklist automatically.
- `ui/tutorial/Tutorial.jsx` (`TutorialHost`, in App): spotlight tour (dim with a cut-out around the real control, keyboard arrows / Esc), Getting started panel (bottom left, collapsible, click a step to go there), screen tips the first time a screen opens (Got it / turn off), and a ? help button (bottom right) with tips for this screen, show/hide checklist, take the tour, tips on/off. Hidden during matches, the title screen, the pre-match window, press conferences and the season review.

### 2.56.1 — press conferences
- `buildPressQuestions` remembers what it asked (`press.asked`: topic, player, day; kept 120 days). Topics asked in the last 10 / 25 / 50 days are much rarer, one topic per conference, and player questions rotate among the top candidates while skipping anyone asked about in the last 35 days (before, the top player for each topic was picked every time).
- Form questions ("X games without a win", "X wins in a row") count all competitions this season, so a cup win breaks a winless run.
- New topics: a new signing settling in, a first-teamer left out, the captain, fixture congestion, a clean-sheet run, the rivals' league position, the board's target, and (pre-match) the opponent's best player.
- The press uses its own seeded random numbers (`pressRng`, from fixture, phase and day), never the game's, so conferences can't change results. Fingerprint baseline moved to RESULTS 91193b483f65e21d / FINGERPRINT 342a29d7dd89a9e9 for that reason.

### 2.57 — partnerships (chemistry)
- `game/chemistry.js`: neighbouring formation slots (distance < 0.45, depth weighted 1.6) form pairs in units def / mid / att (def+mid pairs count for both). A pair's link (0–100) = 0.12 per day as team-mates + 5 per game started side by side. Your club records games together (`state.chem = { clubId, g: { 'a|b': n } }`, counted when both play 60+ minutes, from `lu.startSlots`); other clubs estimate 0.85 games a week together. Players at a club before the career began count 300 days together. The first time counting starts (update, new career, new job) `seedChemistry` estimates the squad's games so far the same way. Weekly prune of players who left.
- Engine: `createMatch` caches `lu.linkVals` for the matchday squad; `sideMods` turns each unit's chemistry into a multiplier 0.975–1.02 on att / mid / def (with familiarity and captain), recomputed from the players on the pitch, so substitutions count. Applies to full and quick matches, every club.
- UI: the Tactics pitch lines now show real links (green strong ≥75, amber building, red new < 45) with a chemistry summary (team, units, % effect, newest partnerships); player profiles list best and still-building partnerships; pre-match checks note new partnerships in a unit. League stats unchanged in tests (goals ~2.9–3.0, home wins 43–45%).

### 2.58 — tactical identity
- `game/identity.js`: a style profile on four axes (possession, pressing, intent, width; 0–100) from mentality, pressing and instructions (`styleProfile`). Your identity (`state.identity = { clubId, prof, strength, history, noted }`) moves 8% towards the style you start each match with; strength +3 when that style is within 15 of your identity, −5 when 30+ away, +1 in between. Starts at 20 for a new manager (40/50 for older saves already mid-career). Style names (Tiki-taka, Gegenpressing, Counter-attacking, Park the bus, Wing play…).
- Engine: `createMatch` stores your `idProf` / `idStrength` and every side's `startStyle`; `sideMods` multiplies att/mid/def by `identityFactor(prof, strength, live style) / AI_IDENTITY_FACTOR` (other clubs sit at an established 55%, so their strength is unchanged): about −1.9% to +1.6%, fading as your live tactic (in-match changes too) drifts from your identity.
- After each of your matches the identity learns; inbox notes when a style takes hold (strength 65) or the squad gets confused (≤25); a style snapshot each season. Boards that want attacking football judge your intent every four weeks.
- Tactics → Identity (`screens/Identity.jsx`): style name, strength, effect now vs playing your style, identity vs current tactic on each axis, board view, season history, and the squad ranked by style fit (`styleFit`: style attributes against the player's own all-round level, plus a little for quality). Player profiles show "Fits your style" (scouted players only).


### 2.59 — 3D graphics step 1: lighting and grass
- `src/ui/match/graphics3d.js`: quality presets (Low / Medium / High, stored in `fmlite.gfx` with the FPS toggle), ACES tone mapping, real sun/floodlight shadows (Medium+), new procedural pitch (mowing stripes, grain, worn goalmouths, wet look in rain/snow), grass bump detail (Medium+), bloom on High.
- `Pitch3D.jsx` takes a `quality` prop; the pitch canvas is cached per quality/wet/ground. The FPS counter is drawn on the canvas host. `window.FM3D_VENUE` forces time of day or weather (tests only).
- Match screen: Graphics select + FPS button (3D only); Pitch3D remounts when they change. Graphics only, so match results are unchanged.


### 2.60 — 3D graphics step 2: players
- `src/ui/match/players3d.js`: lathed body parts (tapered torso, thighs, calves; rounded boots; taller head), collar and sock-top trims in the kit's second colour (Medium+), one shared face texture tinted by skin colour, and `torsoCanvas` (pattern + side panels, hem, a plain generic badge, fabric shading) used for every shirt.
- Gait: legs cycle with distance covered (stride grows with speed, so feet don't skate), walk vs sprint shapes, arm counter-swing, hip/shoulder twist, toe-point on the back swing, head kept level, idle breathing. Pose index 12 = `bank` (lean into turns); older replay frames without it read as 0. Keepers' gloves are bigger.


### 2.61 — 3D graphics step 3: stadiums and matchday
- `src/ui/match/matchday3d.js` (`buildMatchday`): scrolling LED boards (generic messages and club short names, no real sponsors), dugouts on the far touchline with seated subs/coaches, managers pacing the technical areas (they jump for goals), fourth official, ball boys, photographers with long lenses, waving corner flags. Static people are merged geometry drawn as instanced meshes.
- `stadium3d.js`: seat texture with stairways every 12 m, LED ribbons and hospitality windows between tiers, roof fascia in club colours plus a light strip and trusses, lamp-grid floodlight heads, shaped crowd cut-outs, restless fans (Medium+, more during attacks), crowd flags, a big screen (capacity 20k+) set via `setScreen` with the score and minute.
- Officials in `Pitch3D.jsx`: referee keeps a diagonal view of play; assistants hold the second-last defender's line on opposite touchlines (with flags); kit colour picked to clash least with both teams and keepers. Recorded in replay frames as `offs`.


### 2.62 — 3D graphics step 4: celebrations
- One celebration style per goal, fixed by scorer id + minute: knee slide, aeroplane, kiss the badge then point to the fans, leaping fist punches, arms to the sky, hand cupped to the ear. Teammates wrap the scorer up when within 2.6 m (pile-on bounce). Beaten side: hands on heads or on knees; their keeper sits on the grass.
- Pose indices 13/14 = `cel`/`ct` (see the comment above `applyPose`); older recordings read as -1/0 (old aeroplane celebration).
- TV camera cuts to the close framing during a celebration. Director: celebrate phase 2.2 → 3.6 s, and the 12 s highlight cap now applies only to build-up play, so a celebration is never cut short. Visual only (fingerprint unchanged).


### 2.63 — 3D graphics step 5: cameras
- Camera rig uses a critically damped spring (`smoothDamp`) for position, look-at and FOV; a change of camera mode is a cut (snap), not a fly-through.
- TV: fixed gantry on halfway (slight track) that pans and zooms (FOV from distance, ~52 m of pitch across, 42 m in the final third during attacks) with lead room ahead of play.
- New live cameras: Player (behind the ball carrier, looking the way they attack) and Skycam (cable cam above and behind play). Tactical/TV cut to Close for celebrations.
- Replay director: Skycam for the build-up (0.7× speed), then behind-the-net or far-touchline at 0.4× for the finish, then the scorer close up. Letterbox bars and a home-colour REPLAY wipe at start/end; small camera jolt when the ball hits the net (close angles), handheld drift on low cameras.


### 3.0 — 3D graphics step 6: weather and time of day (and the 3.0 release)
- `venue.js` adds `time` ('day' | 'dusk' | 'evening'), a 'fog' weather (autumn/winter) and `cold` (breath shows). Visual only.
- `stadium3d.js`: dusk and fog skies, low golden dusk sun (`SUN_POS`) with long shadows and floodlights half-on, fog distance by weather, bigger floodlight halos in damp air, snow on roofs and the surrounds, round soft snowflakes.
- `src/ui/match/weather3d.js` (`buildWeatherFx`): sun disc sprite along the light direction (sets behind roofs), rain splashes near play and drops on the camera lens (canvas overlay; heavier on low cameras), a snow layer that thickens with the minute, drifting mist sheets, breath puffs from every player on cold nights (small point shader). The ball turns orange in snow.
- `src/ui/front/Welcome3.jsx`: one-time "Welcome to FM-Lite 3.0" card (`fmlite.seen3`).


### 3.0.1 — bug hunt
- Players whose contract ran out at the user's club are now free agents (they were never listed, so the rollover deleted them).
- AI clubs keep at least two keepers (`topUpAISquads`); the user gets an emergency trialist keeper at season start if they have none.
- AI transfer cap scales with the world (`max(4, aiClubs/10)` a week in the window, `max(1, aiClubs/40)` outside); market value tapers past 33 (0.3 at 34, 0.2 at 35, 0.12 from 36) and AI targets lose 1.5 points a year past 32. New fingerprint baseline: FINGERPRINT fc7ffe25a6b4eb34, RESULTS d23b724c0e860a25.
- Continental league phase: clash-repair pass after the draw, so clubs from one nation no longer meet (the Manchester derby was in the Champions League).
- Teams change ends at half-time and for the second period of extra time: `ENDS_SWAPPED` in matchDirector follows the minute of the event shown; `attackDir(side)` for the 3D cameras and replays.
- Names: database players without a nationality take the club's country; no two team-mates share a full name (generated squads, and newcomers without a career in `addPlayerToClub`). Pre-match checks keep "de Ligt".
- Text: `src/game/plural.js` (`pl(n, word)`) on ~40 strings that can show 1; cup ties no longer talk about points (commentary, press, social); a shootout win isn't "honours even"; match messages for league games no longer show as the FA Cup (stored competition 'league' was read as a cup), and their button goes to the right competition.
- Default shorts: gold/yellow accent colours give white shorts (`defaultShorts` in kits.js), so Man Utd and Liverpool no longer play in yellow shorts.
- Small: talks "earlier today" instead of "0 days ago", portal league card says "not started" before the first game, unnamed managers get a "?" avatar and an Edit hint. `window.__fmNav` test hook when `window.FM_TEST` is set.


### 3.0.2 — bigger real squads
- `CONFIG.MAX_SQUAD` 28 → 36, so database squads keep their academy players (the importer slices at this number).
- `aiSurplus` no longer cuts or lists prospects (21 or under, potential 8+ above OVR); AI clubs trim veterans and fringe players down to `AI_MAX_SQUAD` instead.


### 3.0.3 — speed in big worlds
- The top strip's assistant advice called `buildSquadReport` on every render; `findTargets` priced every candidate with `askingPriceFor(s, p)`, which worked out the selling club's XI afresh per player (hundreds of `autoSelectLineup` runs per page change in a Big world). `askingPriceFor` now takes an optional XI cache, `findTargets` and the scouting loops pass one, and the UI uses `squadReportFor(state)` (one report per state, shared by the strip, Home and Squad).
- Autosave waits 1.2 s after the last change and then for an idle moment (a Big world save is ~12 MB of JSON); an unsaved state is written on `beforeunload`.


### 3.0.4 — quieter inbox
- AI signings no longer send one inbox message each. `sendTransferRoundup` (end of `runAiTransferWeek`) sends one "Transfer round-up" a week: deals in the user's league (68+ OVR) first, then 78+ OVR or big-fee deals elsewhere, six lines at most. Everything is still in League → Transfer News.
- Portal → Latest messages shows the last 60 messages in a scrolling list instead of 7.


### 3.0.5 — annoyance pass
- `produce` is copy-on-write: a top-level part is deep-copied when the recipe first reads it, and inside `players`/`clubs` each entry is copied on first read. Untouched parts are shared with the old state (MARK_READ in a Big world: ~100 ms → 0.1 ms). In-place mode (worker, tests) is unchanged; `test:batch` checks all three paths match.
- AI transfer pass: `isRegular`/`playerWouldJoin` take the pass cache (league games, best XI, listed set), players are grouped by position once, and `marketFloor` reuses per-club strengths until a squad changes. Transfer days in a Big world ~5–10 s → ~1.6 s, same results.
- `squadReportFor` is keyed on the state parts the report reads, not the whole state.
- `isKeyPlayer` needs Key Player rank, or First Team rank and 75+ (a whole real squad is 75+). Playing-time complaints: one message per match listing everyone, once a player a month; `wantsAWord` skips players who just complained.
- Post-match press only when `pressWorthy` (cups, derbies, 3+ goal margins, upsets, three defeats, every 4th league round). Rival managers react only after a dig, or sometimes in derbies. No Matchday note for league games. Match reports arrive read.
- Contract demands in one weekly review, and achievements on one day, share a message.
- Club Overview shows "Not started" before the first league game.


### 3.0.6 — sensible weak-spot advice
- `buildSquadReport` judges the user's own XI (when complete and fit; otherwise the auto pick) and rates each slot with `slotRatingFor` (real and second positions, roles), not OVR × DEF/MID/FWD factor.
- If a fit player outside the XI would rate 4+ higher in the weak slot, the advice is a "Selection" tip (play him there) instead of a signing.
- `findTargets` takes `dpos` (natural or second position must match the slot) and `maxAge` (default 33), and marks down players over 29.


### 3.0.7 — assistant respects your XI
- `buildSquadReport` takes the user's lineup slot by slot (only empty or unavailable slots use the auto pick). Before, one injured starter made it use the auto XI for everything, so real starters looked spare.
- Development/loan advice skips anyone in the user's lineup or starting half the games; surplus/sell advice skips anyone picked in the XI or on the bench.


### 3.0.8 — later, gentler ageing
- `CONFIG.DEV`: decline starts at 31 (keepers 34) instead of 30/33, and per season is (5 + 4 × years past the start) × 0.17 OVR instead of (9 + 5 ×) — about 1, 1.5, 2, 3, 3.5, 4.5 from 31 to 36. Form, Physical Conditioning, Fitness & Recovery and facilities still soften it.
- Real-player world over 4 seasons: 80+ players 442 → 418 (was → 364); 33+ average 66 (was 61); top 100 steady.


### 3.0.9 — later retirement
- `retireAges`: outfield 35–40 (was 34–38), keepers 37–42 (was 36–40). Yearly chance past the minimum 15/30/45/65/85% (was 20/35/55/85), ×0.8 for players still 75+. Persuasion penalty starts at 35.


### 3.1.0 — press, scouting, sorting
- Press (`systems/pressPack.js`): six regular reporters per club (local paper, local radio, tabloid, broadsheet, data, TV; names fixed by club id), each with a beat; `buildPressQuestions` tags every question with `reporter`. 3.1 topics via `addPressTopics`: old club, last meeting, opponent form, home/away runs, fitness doubts, weather (from `matchVenue`), fan unrest, debt, tactics, academy; post-match late winners/equalisers, comebacks, lost leads, red cards, xG, possession, set pieces, debut and old-club goals, keeper heroics, attendance. Bold answers carry `follow` (promise, outspoken, firm/critical, firing back); `ANSWER_PRESS` asks one per conference. `lastTransfer.from` records the selling club. Press still uses its own RNG (results unchanged).
- Scouting: single-player watch 3 days home / 5 abroad (was 7/10); report knowledge (50 + 10×judging)% at home (was 35 + 10×), ×0.75 abroad (was 0.6).
- `ui/playerSort.jsx`: `usePlayerSort`, `sortPlayers` (row picker, estimate getters, list-specific keys), `SortTh`, `SortPicker`. Used by Transfer Market (buy/sell), Shortlist, Scout Reports, Training, Academy prospects, Graduates and Loans (Squad, Search, Data Hub, Stats already sorted).


### 3.1.1 — What's new
- `ui/changelog.js` holds player-facing notes per version (newest first). **Every release adds an entry at the top.** `ui/front/WhatsNew.jsx` shows, once per computer, every entry newer than `localStorage['fmlite.lastVersion']` (up to 6); a player upgrading from before 3.1.1 sees the latest two; a brand-new player (no tutorial or 3.0 card seen) sees nothing. Waits for the 3.0 card, live matches, the title screen and pre-match. Game menu › What's new reopens it (`fmlite:whatsnew` event).


### 3.2.0–3.2.2 — Gaffer
- Renamed FM-Lite → Gaffer for everything visible (productName, window, installer `Gaffer-Setup-x.y.z.exe`, shortcut, title wordmark, texts). Kept on purpose: package name `fm-lite`, appId `com.rafi.fmlite`, `win.executableName` `FM-Lite` (the updater relaunches the same exe), install folder, Documents\FM-Lite (saves, graphics), save/DB formats, `fmlite.*` storage keys, GitHub repo. `main.cjs` sets userData to %APPDATA%\FM-Lite before the single-instance lock so settings survive. Silent updates don't add the new "Gaffer" shortcut; a fresh install does.
- 3.2.1: new icon (`build/icon.png`, italic gradient "G" on a dark pitch tile), also `public/favicon.png`.
- 3.2.2: icon is now a neon blue "G" on a pitch (centre circle, vertical halfway line). Windows uses `build/icon.ico`, whose 16–48 px sizes are drawn bolder without the pitch lines; `build/icon.png`, `icon-256.png` and `public/favicon.png` match.


### 3.2.3 — contracts, woodwork, medical, staff
- `isFreshDeal` (contract `signedSeason` this season, or joined this season): no final-year anxiety, demands, underpaid complaints, assistant renewal advice or press question. Assistant and press also skip 33+ on rolling deals. `preferredYears` is 1 from 34.
- Woodwork (`matchDirector`, display only): 6% of big-chance misses, 2.5% of others (was 35% of all misses).
- "Fit again" messages carry `ref.days`/`back` (tracked in `p.injuredFor`); the medical panel shows time out and sharpness and never "? days".
- Staff approaches: suitors are 6–22 reputation above you and must improve on their own staff in that role; the offer is at least +15% on his current wage.

## Saves

- **Browser version:** saves go in the browser's localStorage, as before.
- **Desktop app:** saves go in a SQLite database, `Documents\FM-Lite\Saves\fm-lite-saves.db`, managed by
  `electron/storage.cjs`. It uses Node's built-in SQLite (in Electron 38), so nothing needs compiling.
  Each save is gzip-compressed (about 8–10× smaller) and written in a transaction. There is no size limit; a
  40,000-player save writes in well under a second. Old 1.x JSON save files are imported the first time
  they're needed.
- The game talks to the database only through `window.fmDesktop` (`readSaveSync`, `hasSaveSync`, `writeSave`,
  `listSaves`), set up in `electron/preload.cjs`.

## Checks to run after any change

```
npm run test:fingerprint   # must print 71f33bd01d0185b9 unless you meant to change gameplay
npm run test:storage       # save database
npm run test:batch         # multi-day continue = day-by-day continue
npm run test:staff         # staff system
npm run test:engine        # match realism
npm run test:world         # 20-season world health
npm run test:full -- <db>  # full-size leagues from a database (2.6)
```

The fingerprint runs with every league on full detail, so it checks the full engine. History: `9336f7c6078c2cce` from
2.0 to 2.2; `5c44ecf66818d8b9` in 2.3 (staff at every club); `31bd07dbc42b3a9c` in 2.4 (free transfers, player willingness, stats); `71f33bd01d0185b9` from 2.5 (rebalance). If you change gameplay on purpose, the fingerprint will change: check the engine and world tests, then note the new
fingerprint here.

## Adding something new

- New game rules go in a `game/systems/` file (or a new one), with an action in `reducer.js`.
- New screens go in `ui/screens/`, using `ui/primitives.jsx`.
- New tuning numbers go in `CONFIG`, so the tuning tools can reach them.
- Code that runs when a file loads (not inside a function) must not use things from other game files: the files
  import each other in a circle, so they might not be ready yet. Put it inside a function, as `headerMap()` in
  `systems/database.js` does.
