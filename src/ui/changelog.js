// FM-Lite · ui/changelog.js — what changed in each version, in players' words. Newest first.
// Add an entry at the top with every release: the "What's new" pop-up (ui/front/WhatsNew.jsx)
// shows every entry newer than the version this computer last saw.
// icon: one of the keys in ICONS in WhatsNew.jsx.

export const CHANGELOG = [
  {
    version: '3.2.3',
    title: 'Contracts, woodwork and staff fixes',
    items: [
      ['clipboard', 'No contract nagging after a new deal', "Sign or renew someone on a short deal and nobody asks about it running out that season. Players 34+ are happy with one-year deals, and the assistant no longer chases veterans' renewals."],
      ['gauge', 'Realistic woodwork', 'Shots hit the post about as often as in real football (under once a game), instead of on 35% of misses.'],
      ['list', 'Clearer "fit again" messages', 'They show how long the player was out and his match sharpness, instead of "? days".'],
      ['users', 'Sensible staff moves', 'Only clubs a realistic step up come for your staff, and they always offer a pay rise.'],
    ],
  },
  {
    version: '3.2.2',
    title: 'Glowing blue icon',
    items: [
      ['sparkles', 'A new look', 'The Gaffer "G" is now glowing blue, drawn as the centre circle with the halfway line running through it.'],
    ],
  },
  {
    version: '3.2.1',
    title: 'New Gaffer icon',
    items: [
      ['sparkles', 'A new icon', 'The app, taskbar and shortcuts now show the Gaffer "G" instead of the old pitch icon.'],
    ],
  },
  {
    version: '3.2.0',
    title: 'FM-Lite is now Gaffer',
    items: [
      ['sparkles', 'A new name', 'The game is now called Gaffer: the boss in the dugout. New title screen, window name and desktop shortcut.'],
      ['clipboard', 'Nothing lost', 'Your careers, saves, settings and custom graphics are exactly where they were, in Documents › FM-Lite.'],
    ],
  },
  {
    version: '3.1.1',
    title: "What's new pop-up",
    items: [
      ['sparkles', "What's new", 'This pop-up appears once after each update. Open it any time from the Game menu.'],
    ],
  },
  {
    version: '3.1.0',
    title: 'Press, scouting and sorting',
    items: [
      ['mic', 'A real press pack', 'Six regular reporters cover your club, each with their own beat: local paper, radio, tabloid, broadsheet, data and TV.'],
      ['mic', '25 new press topics', 'Late winners, comebacks, red cards, xG, facing old clubs, last meetings, form, weather, fan unrest and more.'],
      ['message', 'Follow-up questions', 'Guarantee a win or slam the referee and the reporter will press you on it.'],
      ['telescope', 'Faster scouting', 'A player report takes 3 days at home (5 abroad) and reveals much more each time.'],
      ['sort', 'Sort every player list', 'Click column headers or use "Sort by" on the market, shortlist, scout reports, training, academy and loans.'],
    ],
  },
  {
    version: '3.0.9',
    title: 'Veterans play on',
    items: [
      ['clock', 'Later retirement', 'Outfield players now retire between 35 and 40, keepers between 37 and 42. Players still rated 75+ are more likely to carry on.'],
    ],
  },
  {
    version: '3.0.8',
    title: 'Gentler ageing',
    items: [
      ['trending', 'Later, slower decline', 'Players start declining at 31 (keepers 34) instead of 30, and lose about 1 a season at first instead of 2–3.'],
    ],
  },
  {
    version: '3.0.7',
    title: 'Assistant respects your XI',
    items: [
      ['clipboard', 'No more loaning your starters', 'The assistant follows your lineup slot by slot and never suggests loaning or selling players you pick.'],
    ],
  },
  {
    version: '3.0.6',
    title: 'Smarter weak-spot advice',
    items: [
      ['clipboard', 'Real positions', 'Advice rates your XI the way the Tactics screen does, so second positions count.'],
      ['users', 'Better suggestions', 'It tells you when someone in your squad would do the job better, and only suggests targets who play that position and are 33 or under.'],
    ],
  },
  {
    version: '3.0.5',
    title: 'A calmer inbox',
    items: [
      ['mail', 'Fewer messages', 'Playing-time complaints, contract demands and achievements are bundled. Match reports arrive already read.'],
      ['mic', 'Fewer press conferences', 'They now follow the games that matter: cup ties, derbies, big results, upsets and bad runs.'],
      ['gauge', 'Faster days and clicks', 'Transfer days and everyday clicks are much quicker in big worlds.'],
    ],
  },
  {
    version: '3.0.4',
    title: 'Transfer round-up',
    items: [
      ['mail', 'One weekly round-up', "AI transfers come in one weekly message instead of one per deal."],
      ['list', 'Scrolling Portal messages', 'The Latest messages box holds your last 60 messages.'],
    ],
  },
  {
    version: '3.0.3',
    title: 'Speed fix',
    items: [
      ['gauge', 'No more lag', 'Changing pages is 3–10 times faster in big worlds, and autosave waits until you stop clicking.'],
    ],
  },
  {
    version: '3.0.2',
    title: 'Bigger squads',
    items: [
      ['users', '36-player squads', 'Academy players from the real database (like Shea Lacey) are back, and AI clubs keep their prospects.'],
    ],
  },
  {
    version: '3.0.0',
    title: 'FM-Lite 3.0',
    items: [
      ['sparkles', 'New 3D match engine', 'Lighting, players, stadiums, celebrations, TV cameras and weather: all brand new.'],
    ],
  },
];

const parts = (v) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
/** -1, 0 or 1, comparing version strings like "3.0.10" and "3.1.0". */
export function compareVersions(a, b) {
  const x = parts(a); const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Entries newer than `since` and no newer than `current`, newest first. */
export function entriesBetween(since, current) {
  return CHANGELOG.filter((e) => compareVersions(e.version, since) > 0 && compareVersions(e.version, current) <= 0);
}
