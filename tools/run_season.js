const { GameCore: G } = require('./core.cjs');
const R = (s, type, payload = {}) => G.gameReducer(s, { type, ...payload });
let sackings = 0, noOffers = 0;
function playSeason(s, maxDays = 400, check = null) {
  let guard = 0;
  while (!G.isSeasonOver(s) && guard++ < maxDays * 3) {
    if (s.manager && s.manager.sacked) {
      // autopilot manager: take the first job offered, otherwise (test only) carry on at the same club
      const offers = s.manager.sacked.offers || [];
      sackings++;
      if (offers.length) s = R(s, 'TAKE_JOB', { payload: { clubId: offers[0] } });
      if (s.manager.sacked) { s = JSON.parse(JSON.stringify(s)); s.manager.sacked = false; noOffers++; }
      continue;
    }
    const f = G.getTodayUserFixture(s);
    if (f) { s = R(s, 'QUICK_SIM_MATCH'); if (s.press && s.press.pending) s = R(s, 'CLOSE_PRESS', { skipped: true }); }
    const before = s.calendar.day;
    s = R(s, 'ADVANCE_DAY');
    if (check) check(s, `season ${s.calendar.season} day ${s.calendar.day}`);
    if (s.calendar.day === before && !G.getTodayUserFixture(s) && !G.isSeasonOver(s) && !(s.manager && s.manager.sacked)) return { s, stuck: true, day: before };
  }
  return { s };
}
module.exports = { G, R, playSeason, counts: () => ({ sackings, noOffers }) };
if (require.main === module) {
  const t0 = Date.now();
  let s = G.createNewGame(0);
  const out = playSeason(s);
  console.log('stuck', out.stuck, out.day, 'sacked', out.sacked, 'day', out.s.calendar.day, 'season over', G.isSeasonOver(out.s), ((Date.now() - t0) / 1000).toFixed(1) + 's');
  const t = G.computeTable(out.s, 1);
  console.log(t.slice(0, 3), t.length);
}
