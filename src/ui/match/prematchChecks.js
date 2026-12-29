// FM-Lite · ui/match/prematchChecks.js (2.13)
// Checks your matchday team before kick-off. Pure reads of the state: it never changes anything, and uses no
// game random numbers, so it can't affect results.
import { FORMATIONS, sharpOf } from '../../game/config.js';
import { getUserClub } from '../../game/selectors.js';
import { clubChemistry } from '../../game/chemistry.js';

const surname = (name) => { const parts = (name || '').split(' '); return parts.length > 1 ? parts.slice(1).join(' ') : parts[0]; }; // 3.0.1: "de Ligt", not "Ligt"
const list = (ps, extra = () => '') => ps.map((p) => `${surname(p.name)}${extra(p)}`).join(', ');

/**
 * Returns [{ id, level: 'error' | 'warn' | 'info', text }], most serious first.
 * error: will hurt badly (no keeper in goal, injured or missing players). warn: will cost you (tired, rusty,
 * out of position, unfamiliar tactic). info: worth knowing (no backup keeper on the bench).
 */
export function prematchChecks(state) {
  const club = getUserClub(state);
  const t = club.tactics;
  const slots = FORMATIONS[t.formation] || [];
  const xi = slots.map((slot, i) => ({ slot, p: state.players[t.lineup[i]] || null }));
  const out = [];

  const gk = xi.find((x) => x.slot.role === 'GK');
  if (gk && gk.p && gk.p.position !== 'GK') out.push({ id: 'gk', level: 'error', text: `No goalkeeper in goal: ${gk.p.name} is a ${gk.p.position === 'DEF' ? 'defender' : gk.p.position === 'MID' ? 'midfielder' : 'forward'}.` });

  const empty = xi.filter((x) => !x.p).length;
  if (empty) out.push({ id: 'empty', level: 'error', text: `${empty} empty slot${empty === 1 ? '' : 's'} in your XI.` });

  const injured = xi.filter((x) => x.p && x.p.injuryDays > 0).map((x) => x.p);
  if (injured.length) out.push({ id: 'injured', level: 'error', text: `Injured in your XI: ${list(injured, (p) => ` (${p.injuryDays}d)`)}.` });

  const offPos = xi.filter((x) => x.p && x.slot.role !== 'GK' && x.p.position !== 'GK' && x.p.position !== x.slot.role).map((x) => ({ ...x.p, slotLabel: x.slot.label }));
  const outfieldGk = xi.filter((x) => x.p && x.slot.role !== 'GK' && x.p.position === 'GK').map((x) => ({ ...x.p, slotLabel: x.slot.label }));
  if (outfieldGk.length) out.push({ id: 'gk-outfield', level: 'error', text: `Goalkeeper playing outfield: ${list(outfieldGk, (p) => ` at ${p.slotLabel}`)}.` });
  if (offPos.length) out.push({ id: 'position', level: 'warn', text: `Out of position: ${list(offPos, (p) => ` (${p.position} at ${p.slotLabel})`)}.` });

  const tired = xi.filter((x) => x.p && x.p.injuryDays <= 0 && x.p.fitness < 75).map((x) => x.p);
  if (tired.length) out.push({ id: 'tired', level: 'warn', text: `Tired: ${list(tired, (p) => ` (${Math.round(p.fitness)}%)`)}. Expect them to fade.` });

  const rusty = xi.filter((x) => x.p && x.p.injuryDays <= 0 && sharpOf(x.p) < 55).map((x) => x.p);
  if (rusty.length) out.push({ id: 'rusty', level: 'warn', text: `Lacking match sharpness: ${list(rusty, (p) => ` (${Math.round(sharpOf(p))}%)`)}.` });

  // 2.57: partnerships
  const ch = clubChemistry(state, club.id, t.formation, slots.map((_, i) => t.lineup[i] || null));
  const weakUnit = [['defence', ch.def], ['midfield', ch.mid], ['attack', ch.att]].filter(([, v]) => v < 50).map(([u]) => u);
  if (weakUnit.length) out.push({ id: 'chem', level: 'info', text: `New partnerships in ${weakUnit.join(' and ')}: these players haven't played much together yet (chemistry ${Math.round(Math.min(ch.def, ch.mid, ch.att))}).` });
  if (typeof t.fam === 'number' && t.fam < 50) out.push({ id: 'fam', level: 'warn', text: `The squad barely knows this tactic (${Math.round(t.fam)}% familiar).` });

  const bench = (t.bench || []).map((id) => state.players[id]).filter(Boolean);
  if (bench.length === 0) out.push({ id: 'bench', level: 'warn', text: 'Your bench is empty, so you can\'t make substitutions.' });
  else if (!bench.some((p) => p.position === 'GK')) out.push({ id: 'bench-gk', level: 'info', text: 'No backup goalkeeper on the bench.' });

  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Problems that a fresh Auto pick would usually fix. */
export const autoPickHelps = (checks) => checks.some((c) => ['gk', 'empty', 'injured', 'gk-outfield', 'position', 'tired', 'bench', 'bench-gk'].includes(c.id));
