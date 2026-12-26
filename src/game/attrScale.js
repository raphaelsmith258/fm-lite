// FM-Lite · game/attrScale.js
// 2.42: attributes on screen use a 1–100 scale (Settings can switch back to 1–20). The game itself still works in
// 1–20, so nothing about the balance changes. A database player keeps his exact real values (p.atx, 1–100); others
// get a steady value inside the right band (internal 16 shows as 78–82), so numbers look natural, not 80, 85, 90.
import { clamp } from './utils.js';

let hundred = true;
/** Called by the screen with the player's preferences. */
export const setAttrScale = (prefs) => { hundred = !prefs || prefs.attrScale !== '20'; };
export const attrScale100 = () => hundred;

const offset = (id, i) => {
  let h = 2166136261;
  const str = `${id}:${i}`;
  for (let k = 0; k < str.length; k += 1) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 5) - 2;
};

/** The value to show for attribute `i` of player `p` (null if he has no attributes). */
export function showAttr(p, i) {
  if (!p || !p.at) return null;
  return hundred ? attr100(p, i) : p.at[i];
}
/** Attribute `i` of `p` on the 1–100 scale whatever the screen shows (database export, scout notes). */
export function attr100(p, i) {
  if (!p || !p.at) return null;
  const v = p.at[i];
  const lo = Math.max(1, 5 * v - 2);
  const hi = Math.min(99, 5 * v + 2);
  const x = p.atx && Number.isFinite(p.atx[i]) ? p.atx[i] : 5 * v + offset(p.id || '', i);
  return clamp(Math.round(x), lo, hi);
}
/** A plain 1–20 number (a scouting range end, a staff attribute, an average) on the current scale. */
export const showVal = (v) => (v == null ? v : hundred ? clamp(Math.round(v * 5), 1, 99) : v);
/** The colour-tier legend for the current scale: [label, a 1–20 value in that tier]. */
export const attrLegend = () => (hundred
  ? [['1–27', 1], ['28–52', 8], ['53–77', 13], ['78–87', 16], ['88–99', 19]]
  : [['1–5', 1], ['6–10', 8], ['11–15', 13], ['16–17', 16], ['18–20', 19]]);
export const scaleLabel = () => (hundred ? '1–100' : '1–20');
