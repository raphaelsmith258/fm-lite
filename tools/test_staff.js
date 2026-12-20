// Staff system checks (2.3): every club staffed, effects in range, contracts, hiring rules, old-save conversion.
//   node tools/test_staff.js
const { G, R, playSeason } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
const S = G.Staff;
G.setProduceInPlace(true);
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!ok) fails++; };
seedRandom(9);

// New Classic and Big games.
for (const world of ['classic', 'big']) {
  const s = G.createNewGame(3, null, { world });
  const clubs = Object.values(s.clubs);
  const full = clubs.every((c) => S.staffOf(s, c.id).length === 9);
  const people = Object.keys(s.people).length;
  const free = Object.values(s.people).filter((p) => !p.clubId).length;
  check(`${world}: every club has 9 staff`, full, `${clubs.length} clubs, ${people} staff, ${free} free agents`);
  const lv = clubs.map((c) => ({ rep: c.reputation, coach: S.roleLevel(s, c.id, 'coach') }));
  const big = lv.filter((x) => x.rep >= 75), small = lv.filter((x) => x.rep < 55);
  const avg = (a) => a.reduce((t, x) => t + x.coach, 0) / a.length;
  check(`${world}: bigger clubs have better coaches`, avg(big) > avg(small), `rep 75+: ${avg(big).toFixed(1)}, rep <55: ${avg(small).toFixed(1)}`);
  const devs = clubs.map((c) => S.staffEffectFor(s, c.id, 'coach'));
  const mean = devs.reduce((a, b) => a + b, 0) / devs.length;
  check(`${world}: average development effect near neutral`, mean > 0.97 && mean < 1.05, `mean ×${mean.toFixed(3)}, range ×${Math.min(...devs).toFixed(2)}–×${Math.max(...devs).toFixed(2)}`);
  check(`${world}: scouting uses your 2 scouts`, s.scouting.scouts.length === 2 && s.scouting.scouts.every((x) => s.people[x.id] && x.judging >= 1 && x.judging <= 5), s.scouting.scouts.map((x) => `${x.name} ${x.judging}`).join(', '));
}

// Hiring, renewing, releasing.
let s = G.createNewGame(0); // biggest club
const user = () => s.clubs[s.userClubId];
const physio = S.staffInRole(s, s.userClubId, 'physio')[0];
const b0 = user().budget;
s = R(s, 'RELEASE_STAFF', { payload: { personId: physio.id } });
check('release frees the post and pays compensation', S.staffInRole(s, s.userClubId, 'physio').length === 0 && user().budget < b0, `paid ${b0 - user().budget}`);
const freeAgents = Object.values(s.people).filter((p) => !p.clubId && p.role === 'physio').sort((a, b) => S.roleRating(b, 'physio') - S.roleRating(a, 'physio'));
s = R(s, 'HIRE_STAFF', { payload: { personId: freeAgents[0].id, role: 'physio', years: 3 } });
const hired = S.staffInRole(s, s.userClubId, 'physio')[0];
check('hire a free agent into the empty post', hired && hired.id === freeAgents[0].id && hired.contractEnd === s.calendar.season + 2, s.inbox[0].title);
const coach = S.staffInRole(s, s.userClubId, 'coach')[0];
const other = Object.values(s.people).find((p) => p.clubId && p.clubId !== s.userClubId && p.role === 'coach');
s = R(s, 'HIRE_STAFF', { payload: { personId: other.id, role: 'coach' } });
check('a full role refuses a new hire', S.staffInRole(s, s.userClubId, 'coach').length === 2 && /won't join/.test(s.inbox[0].title), s.inbox[0].body.slice(0, 60));
s = R(s, 'RENEW_STAFF', { payload: { personId: coach.id, years: 3 } });
check('renew extends the contract', s.people[coach.id].contractEnd === s.calendar.season + 3);
s = R(s, 'RELEASE_STAFF', { payload: { personId: S.staffInRole(s, s.userClubId, 'scout')[0].id } });
check('releasing a scout updates the scouting network', s.scouting.scouts.length === 1);

// Seasons: ageing, contracts, AI clubs staying staffed.
seedRandom(10);
s = G.createNewGame(5);
const ages = Object.fromEntries(Object.values(s.people).map((p) => [p.id, p.age]));
for (let k = 0; k < 3; k++) { s = playSeason(s).s; s = R(s, 'START_NEW_SEASON'); }
const aiFull = Object.values(s.clubs).filter((c) => c.id !== s.userClubId).every((c) => S.staffOf(s, c.id).length === 9);
const stayed = Object.values(s.people).filter((p) => ages[p.id] !== undefined);
check('after 3 seasons computer clubs are fully staffed', aiFull, `${Object.keys(s.people).length} staff, ${stayed.length} from the start (others retired or new)`);
check('staff age each season', stayed.every((p) => p.age === ages[p.id] + 3));
const titles = s.inbox.map((m) => m.title).filter((t) => /contract|left|retires|poached|appointed/i.test(t));
console.log('   staff messages:', titles.slice(0, 6).join(' | ') || 'none');

// Old save conversion (a 2.1-era save with the four old staff and two scouts).
const old = JSON.parse(require('fs').readFileSync('/home/claude/fm27ui/save.json')).state;
const oldScouts = old.scouting.scouts.map((x) => x.id);
const conv = G.migrateState(old, old.meta.version || 6);
const uc = conv.userClubId;
check('old save: staff converted, names kept', ['coach', 'fitness', 'physio', 'youth'].every((r) => S.staffInRole(conv, uc, r).length >= 1) && S.staffInRole(conv, uc, 'coach').some((p) => p.name === old.staff.coach.name), (() => { const c = S.staffInRole(conv, uc, 'coach').find((p) => p.name === old.staff.coach.name); return `${c.name}: ${S.ratingStars(S.roleRating(c, 'coach'))}★ now (was ${old.staff.coach.stars}★ of 5 on the old scale)`; })());
check('old save: scouts keep their ids (assignments still work)', oldScouts.every((id) => conv.people[id] && conv.people[id].clubId === uc));
check('old save: every club staffed, old staff slice gone', Object.values(conv.clubs).every((c) => S.staffOf(conv, c.id).length >= 9) && conv.staff === undefined);
process.exit(fails ? 1 : 0);
