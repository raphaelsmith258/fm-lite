// FM-Lite · game/kits.js — club kits (2.54). See ARCHITECTURE.md.
// A kit: { pattern, shirt, alt, sleeves, trim, collar, shorts, socks }. Clubs without designed kits get defaults
// from their colours. Kits are display only: they never change a result.

export const KIT_PATTERNS = [
  { id: 'plain', label: 'Plain' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'pinstripes', label: 'Pinstripes' },
  { id: 'hoops', label: 'Hoops' },
  { id: 'halves', label: 'Halves' },
  { id: 'quarters', label: 'Quarters' },
  { id: 'sash', label: 'Sash' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'band', label: 'Chest band' },
  { id: 'fade', label: 'Fade' },
];
export const KIT_COLLARS = [{ id: 'crew', label: 'Crew' }, { id: 'v', label: 'V-neck' }, { id: 'polo', label: 'Polo' }];
export const KIT_SLOTS = ['home', 'away', 'third'];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);

/** Distance between two colours (0 = same); 120+ reads as different on the pitch. */
export function colorDistance(a, b) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(String(h || '#000000').slice(i, i + 2), 16) || 0);
  const [r1, g1, b1] = p(a); const [r2, g2, b2] = p(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}
const light = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };

/** Default kits from a club's colours (the same colours the game always used). */
/** Is this a gold / yellow accent colour (a badge colour, rarely a kit's shorts)? */
const goldAccent = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b);
  if (mx - mn < 0.35 || mx < 0.55) return false;
  let hue = mx === r ? ((g - b) / (mx - mn)) * 60 : mx === g ? (2 + (b - r) / (mx - mn)) * 60 : (4 + (r - g) / (mx - mn)) * 60;
  if (hue < 0) hue += 360;
  return hue >= 35 && hue <= 65;
};
/** Default shorts for a shirt colour and an accent colour (3.0.1: gold accents gave Man Utd yellow shorts). */
export function defaultShorts(primary, secondary) {
  const p = hex(primary, '#334155'); const s = hex(secondary, '#f8fafc');
  if (goldAccent(s) && !goldAccent(p)) return light(p) ? p : '#f8fafc';
  return s;
}

export function defaultKits(club) {
  const p = hex(club.primary, '#334155'); const s = hex(club.secondary, '#f8fafc');
  return {
    home: { pattern: 'plain', shirt: p, alt: s, sleeves: p, trim: s, collar: 'crew', shorts: defaultShorts(p, s), socks: p },
    away: { pattern: 'plain', shirt: s, alt: p, sleeves: s, trim: p, collar: 'crew', shorts: p, socks: s },
    third: { pattern: 'plain', shirt: light(p) && light(s) ? '#0f172a' : '#f8fafc', alt: p, sleeves: light(p) && light(s) ? '#0f172a' : '#f8fafc', trim: p, collar: 'v', shorts: light(p) && light(s) ? '#0f172a' : '#f8fafc', socks: light(p) && light(s) ? '#0f172a' : '#f8fafc' },
  };
}

/** A clean kit (unknown fields dropped, colours checked). */
export function cleanKit(k, fallback) {
  const f = fallback;
  return {
    pattern: KIT_PATTERNS.some((x) => x.id === (k && k.pattern)) ? k.pattern : f.pattern,
    shirt: hex(k && k.shirt, f.shirt), alt: hex(k && k.alt, f.alt), sleeves: hex(k && k.sleeves, f.sleeves), trim: hex(k && k.trim, f.trim),
    collar: KIT_COLLARS.some((x) => x.id === (k && k.collar)) ? k.collar : f.collar,
    shorts: hex(k && k.shorts, f.shorts), socks: hex(k && k.socks, f.socks),
  };
}

/** The club's three kits: designed ones where set, defaults otherwise. */
export function kitsOf(club) {
  const d = defaultKits(club);
  const k = club.kits || {};
  return { home: cleanKit(k.home, d.home), away: cleanKit(k.away, d.away), third: cleanKit(k.third, d.third) };
}

/** What a match uses: primary = shirt, secondary = numbers and trim (as before), plus the design. */
export const toMatchKit = (k, slot) => ({ primary: k.shirt, secondary: k.trim, shorts: k.shorts, socks: k.socks, pattern: k.pattern, alt: k.alt, sleeves: k.sleeves, collar: k.collar, slot });

/** Kits for a match where at least one club has designed kits. Home wears home; away wears whichever kit doesn't clash. */
export function designedMatchKits(home, away) {
  const h = kitsOf(home).home;
  const ak = kitsOf(away);
  const clash = (k) => colorDistance(h.shirt, k.shirt) < 120;
  const slot = ['home', 'away', 'third'].find((s) => !clash(ak[s]));
  let a = slot ? toMatchKit(ak[slot], slot) : null;
  if (!a) {
    a = { primary: '#f8fafc', secondary: '#0f172a', shorts: '#0f172a', socks: '#f8fafc', pattern: 'plain', alt: '#0f172a', sleeves: '#f8fafc', collar: 'crew', slot: 'neutral' };
    if (colorDistance(h.shirt, a.primary) < 120) a = { primary: '#0f172a', secondary: '#f8fafc', shorts: '#f8fafc', socks: '#0f172a', pattern: 'plain', alt: '#f8fafc', sleeves: '#0f172a', collar: 'crew', slot: 'neutral' };
  }
  return { home: toMatchKit(h, 'home'), away: a };
}
