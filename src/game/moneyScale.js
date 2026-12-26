// FM-Lite · game/moneyScale.js
// 2.40: real-world money. New careers keep every amount (fees, wages, values, prizes, costs) 10x bigger than before,
// which puts players at real-world prices without changing the balance of the economy. Old saves keep scale 1.
// The scale lives in state.meta.moneyScale; the reducer (and the screen) set it before using any amount.

/** The scale new careers use. */
export const REAL_MONEY = (typeof process !== 'undefined' && process.env && process.env.FM_MONEY) ? +process.env.FM_MONEY : 10;
let scale = 1;
/** Sets the current scale from a state (old saves: 1). */
export const setMoneyScale = (s) => { scale = (s && s.meta && s.meta.moneyScale) || 1; };
export const moneyScale = () => scale;
/** An amount in the current scale. */
export const M = (x) => x * scale;
/**
 * A table whose numbers are amounts of money: reading a number gives it in the current scale. `only` limits it to
 * those keys (anything under them counts), `skip` leaves those keys alone (reputation bumps, capacities, rates).
 */
export function scaled(obj, { only = null, skip = null } = {}) {
  return new Proxy(obj, {
    get(t, k) {
      const v = t[k];
      if (typeof k === 'symbol') return v;
      if (skip && skip.includes(k)) return v;
      if (typeof v === 'number') return only && !only.includes(k) ? v : v * scale;
      if (v && typeof v === 'object') return scaled(v, { only: only && only.includes(k) ? null : only, skip });
      return v;
    },
  });
}
