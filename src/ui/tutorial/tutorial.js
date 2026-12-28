// FM-Lite · ui/tutorial/tutorial.js — tutorial content and what's been seen (2.56). See ARCHITECTURE.md.
// Kept on this computer (localStorage), never in the save: per game (tour, checklist, screens visited) and
// global (screen tips on/off, which screens' tips you've seen).

const KEY = 'fmlite.tutorial';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage off */ } };

export function tutorialFor(gameId) { const t = read(); return { tour: false, checklist: false, closed: false, visits: {}, ...(t.games && t.games[gameId]) }; }
export function updateTutorial(gameId, patch) {
  const t = read();
  t.games = t.games || {};
  t.games[gameId] = { ...tutorialFor(gameId), ...patch };
  const ids = Object.keys(t.games); if (ids.length > 30) delete t.games[ids[0]];
  write(t);
  return t.games[gameId];
}
/** A brand-new career started from the new-career flow: tour and checklist switch on. */
export function markFreshCareer(gameId) { updateTutorial(gameId, { tour: true, checklist: true, closed: false, visits: {} }); }

export function tipsSettings() { const t = read(); return { on: t.tips !== false, seen: t.seen || {} }; }
export function setTipsOn(on) { const t = read(); t.tips = !!on; write(t); }
export function markTipSeen(tab) { const t = read(); t.seen = { ...(t.seen || {}), [tab]: true }; write(t); }
export function resetTips() { const t = read(); t.seen = {}; t.tips = true; write(t); }

/** The guided tour: each step points at an element with data-tour="…". */
export const TOUR = [
  { target: null, title: 'Welcome to FM-Lite', text: 'You\'re the manager now. This quick tour shows where everything is. It takes under a minute, and you can replay it any time from the ? button.' },
  { target: 'nav', title: 'Six sections', text: 'Portal, Squad, Tactics, Recruitment, Training and Club. Hover or click one to see its pages. The bar underneath lists the pages of the section you\'re in.' },
  { target: 'continue', title: 'Continue', text: 'This moves the game on. Days pass until something needs you: a match, a message that needs a reply, or a transfer deadline. On matchday it becomes Play Match.' },
  { target: 'messages', title: 'Your inbox', text: 'The board, your staff, agents and the press all write here. Messages marked "needs a reply" wait for your decision.' },
  { target: 'budget', title: 'Money', text: 'Your transfer budget. Wages come out every week, so keep an eye on it before you sign anyone.' },
  { target: 'search', title: 'Search', text: 'Find any player, club or page. Press Ctrl+K from anywhere.' },
  { target: 'menu', title: 'The FM menu', text: 'Save and load, export your career, settings like the attribute scale, and your own graphics.' },
  { target: 'help', title: 'Help is here', text: 'Tips for the screen you\'re on, the Getting started checklist and this tour. That\'s it. Good luck, gaffer!' },
];

/** Getting started: each step is done when the save or your visits show it. visits: { tab: true }. */
export const CHECKLIST = [
  { id: 'board', title: 'Read the board\'s welcome', hint: 'Portal → Messages', page: 'portal.messages', done: (s) => s.inbox.some((m) => m.read && /appoint|welcome/i.test(`${m.title} ${m.body || ''}`)) },
  { id: 'squad', title: 'Look over your squad', hint: 'Squad → Overview', page: 'squad.overview', done: (s, v) => !!v.squad },
  { id: 'tactics', title: 'Pick a formation and tactics', hint: 'Tactics → Overview', page: 'tactics.overview', done: (s, v) => !!v.tactics },
  { id: 'training', title: 'Set your training', hint: 'Training → Overview', page: 'training.overview', done: (s, v) => !!v.training },
  { id: 'scout', title: 'Browse the transfer market', hint: 'Recruitment → Transfer Market', page: 'rec.buy', done: (s, v) => !!(v.transfers || v.search || v.recruitment) },
  { id: 'match', title: 'Play your first match', hint: 'Press Continue until matchday, then Play Live', page: null, done: (s) => (s.achievements && s.achievements.games > 0) || s.fixtures.some((f) => f.result && (f.homeId === s.userClubId || f.awayId === s.userClubId)) },
  { id: 'data', title: 'Check how you played in the Data Hub', hint: 'Squad → Data Hub', page: 'squad.data', done: (s, v) => !!v.datahub },
  { id: 'social', title: 'See what the fans are saying', hint: 'Portal → Social', page: 'portal.social', done: (s, v) => !!v.social },
];

/** Short tips the first time you open a screen. */
export const SCREEN_TIPS = {
  home: { title: 'The Portal', tips: ['Your next match, latest messages and the league at a glance.', 'The Assistant\'s Advice lists what needs doing; click an item to go straight there.', 'Press Continue (top right) to move the game on.'] },
  squad: { title: 'Your squad', tips: ['Click a player to open his profile: attributes, positions, contract and history.', 'Role fit shows how well each player suits his best role.', 'Use Dynamics to see who\'s happy, and who has influence in the dressing room.'] },
  tactics: { title: 'Tactics', tips: ['Pick a formation, then drag players into the slots (or use Auto pick).', 'Hover the ⓘ marks to see what each instruction does.', 'Set a second XI for cups and easy games; the assistant uses it for rotation.'] },
  training: { title: 'Training', tips: ['The weekly focus improves those attributes for the whole squad.', 'Individual training lets a player work on one area, or learn a new position.', 'Hard training improves players faster but tires them; watch fitness before matches.'] },
  transfers: { title: 'Transfer market', tips: ['Filter by position, age and price. Scouted players show exact attributes.', 'Make an offer, agree a fee with the club, then personal terms with the player\'s agent.', 'Deals only go through while the transfer window is open.'] },
  recruitment: { title: 'Recruitment', tips: ['Shortlist players you like; the scouts keep an eye on them.', 'Send scouts to a country or give them a focus to find hidden gems.'] },
  messages: { title: 'Messages', tips: ['Anything marked "needs a reply" waits for you.', 'Match reports, board updates, scout reports and offers all arrive here.'] },
  datahub: { title: 'Data Hub', tips: ['xG measures the quality of chances. Compare it with your goals to see if results match performances.', 'Hover any chart to see exact numbers. Click a player on the scatter chart to open him.'] },
  social: { title: 'Social', tips: ['Fans, reporters and pundits react to your results and signings.', 'Fan mood on the right moves with results, and the board notices it.'] },
  league: { title: 'League table', tips: ['The xG table shows who deserves to be where.', 'Switch tiers and countries with the buttons at the top.'] },
  finances: { title: 'Finances', tips: ['Income comes from gates, TV, prizes and sponsors; wages are the biggest cost.', 'The board sets your budget and wage limits. Stay inside them.'] },
  kits: { title: 'Kit designer', tips: ['Pick a pattern, collar and colours for each kit, then Save.', 'Away from home you wear the first kit that doesn\'t clash with the other team.'] },
  trophies: { title: 'Trophy Cabinet', tips: ['Every trophy you win as a manager lands on the shelf.', 'Locked achievements show your progress where it can be counted.'] },
  manager: { title: 'Your manager profile', tips: ['Your reputation decides which jobs you\'re offered.', 'Edit your name and nationality here.'] },
};
