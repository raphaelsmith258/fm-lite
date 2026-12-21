# FM-Lite (Desktop)

A football management game for Windows.

## Playing

Double-click **FM-Lite-Portable.exe**. You don't need to install anything.

- Saves are kept in one database file, **Documents\FM-Lite\Saves\fm-lite-saves.db**. It holds the autosave, the manual save (**Save** button) and a backup of the autosave (at most 10 minutes behind). Saves are compressed and have no size limit.
- Upgrading from 1.x: your old `autosave.json` / `manual-save.json` are imported automatically the first time, and left in place untouched.
- To back up your careers, copy `fm-lite-saves.db` (with the game closed).
- Exports and database files go to **Documents\FM-Lite** by default.
- **F11** toggles full screen. Press **Alt** to show the menu (File, View, Help).
- **Ctrl +** and **Ctrl -** make text bigger or smaller.
- **New career → World:** **Big** has 10 countries, 18 leagues and 180 clubs (about 3,600 players): South Africa, England (3 tiers), Spain, Germany, Italy, France, Brazil (2 tiers each), the Netherlands, Portugal and Argentina. **Classic** is the original 40 clubs. All clubs are fictional.
- **Existing careers:** Game menu → League detail → **Add leagues** adds countries. Their clubs start at the beginning of next season.
- **Staff** (Club → Staff): every club has an assistant manager, two first-team coaches, a goalkeeping coach, a fitness coach, a head physio, a head of youth development and two scouts, each with 1–20 attributes. Hire from **Staff search** (free agents, or approach other clubs' staff for compensation), renew contracts before they run out, release with a pay-off. Click any name for their profile.
- **Stats:** every player has a **Stats** tab (per 90, with percentiles against players in his position worldwide). The League screen has a sortable **Player stats** table (attacking, creating, passing, defending, goalkeeping; per 90; any league or all of them). Your match reports show team stats and every player's line.
- **Transfers:** players whose contracts run out can leave on a free and join the market; good players won't drop to a much smaller club unless they're out of the side, listed or near the end of their careers.
- **Game menu → League detail** chooses, for each league, between **Full** (every minute of every match simulated) and **Quick** (instant results from a model tuned on thousands of full matches). By default your nation's leagues are Full and the rest are Quick. Your own matches and cup ties are always Full.
- While days are being simulated you'll see **Processing…** at the top. It runs in the background, so the window never freezes.

Windows may warn "Windows protected your PC" the first time, because the app isn't signed with a paid certificate. Click **More info**, then **Run anyway**.

## Working on the code (VS Code)

You need Node.js installed (same as before).

```
npm install
npm run dev     # quick preview in the browser while editing
npm run start   # build and open it as the desktop app
npm run dist    # build Windows files into the "release" folder
```

On Windows, `npm run dist` makes:
- **FM-Lite Setup 2.0.0.exe**: a normal installer, with Start menu and desktop shortcuts.
- **FM-Lite-Portable.exe**: the no-install version.

If PowerShell blocks `npm`, use `npm.cmd` instead, for example `npm.cmd run start`.

### Testing the game engine

```
npm run test:engine   # thousands of matches checked against real football stats
npm run test:world    # 20 simulated seasons to check the game world stays healthy
npm run test:fingerprint  # plays 3 seasons with a fixed seed; the number must not change unless you meant to change gameplay
npm run test:storage      # checks the save database, including a 40,000-player save
npm run test:batch        # continuing several days at once must match continuing day by day
npm run test:big          # 3 Big-world seasons: speed, league sizes, promotion and relegation everywhere
npm run test:staff        # staff at every club, hiring rules, contracts, old-save conversion
npm run test:balance      # how goals and shots are shared in teams, and the OVR-by-age curve
npm run calibrate:quick   # 4,000 full-engine matches: the numbers the Quick model is tuned to
```

See **TESTING.md** for what the tests check and how to tune the settings.

## Files

- `src/game/`: the game itself (rules, match engine, AI, saves). No screens.
- `src/ui/`: the screens and panels.
- `src/FootballManager.jsx`: now just points to `ui/shell/App.jsx`.
- `electron/main.cjs`: the desktop window and menu.
- `electron/storage.cjs`: the save database.
- `electron/preload.cjs`: the safe link between the game and your PC (saves and exports only).
- `build/icon.png`: the app icon.
- `tools/`: headless test and tuning tools (see TESTING.md).

See **ARCHITECTURE.md** for where each part of the game lives and the rules for adding new code.

### 3D match view

On the match screen, switch between **2D** and **3D** next to the Pause button; the game remembers your choice. The
3D view shows the same match as 2D (same events and highlights). Pick a camera in the bottom-right of the view (TV,
Close, Tactical, Behind goal); every goal gets a slow-motion replay (Skip to move on, or turn Replays off). Crosses, headers, curling free kicks and
shots fly at real heights, keepers dive and the net bulges. Players run, kick, jump for headers and celebrate, and
each has their own look (height, skin, hair, boots). Every ground is built to its capacity, the crowd fills to the
attendance, evening games are under floodlights, and some matches are played in rain or snow (visual only). It needs
WebGL; if your PC doesn't have it, the match is shown in 2D.

### Custom database (players, clubs)

Make your own players and clubs in Excel, then load them:

- **New career:** club selection screen → **Load database** → pick your `.xlsx`, `.csv` or `.json` file.
- **Running game:** Game menu → **Editor → Database → Import**.
- **Template:** Editor → Database → **Export as spreadsheet (.xlsx)** gives you every current club and player to edit. **FM-Lite Database Template.xlsx** (included) has all 180 Big-world clubs and 3,600 players.

A workbook has a **Leagues** sheet (division numbers, for reference), a **Clubs** sheet (Slot 0–179, Club, Short, Primary colour, Secondary colour, Reputation, Division) and a **Players** sheet (Club, Name, Age, Position, OVR, Potential, then any attributes 1–20). Empty cells are filled in by the game. A CSV can hold either sheet on its own.

**Full-size leagues (2.6):** a league can have 4–24 clubs. Give clubs a Division to move them, use Slot 180 and up
(or leave Slot empty) for extra clubs, and Division 0 to leave a club out. Leagues bigger than 10 clubs play weekend
and midweek rounds (the season runs to about day 190 instead of 122), leagues still at 10 clubs in such a world play
each other four times, and 3 go up and down between leagues of 16+ clubs. Worlds where every league has 10 clubs are
exactly as before.


### Browser version and big worlds

Browsers only allow about 5 MB of storage per site. A Big world starts at about 3.5 MB and grows each season, so in the
browser version autosave can eventually fail (the game tells you; use Game menu → Export). A world with full-size
leagues (about 320 clubs and 8,000 players) starts at about 10 MB, so play it in the desktop app. The desktop app saves to its
database with no size limit.
