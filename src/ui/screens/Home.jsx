// FM-Lite · ui/screens/Home.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { Crest, Face } from '../graphics.jsx';
import { Activity, ArrowUpRight, BookmarkPlus, Briefcase, Calendar, Check, ChevronRight, ClipboardList, Crosshair, Dumbbell, FileSignature, GraduationCap, HandCoins, Handshake, HeartPulse, Landmark, Layers, Lightbulb, Mail, Medal, Play, Repeat, Shield, SkipForward, Smile, Sparkles, Telescope, Trophy, Users, Wallet, X } from 'lucide-react';
import { MatchBoxScore } from '../panels/Stats.jsx';
import { useMemo, useRef, useState } from 'react';
import { DIVISION_NAMES, NATIONS, SQUAD_ROLES, divShort, sharpOf, sharpTier } from '../../game/config.js';
import { boardExpectation } from '../../game/factories.js';
import { instantSaleFee, sellOnPctFor } from '../../game/reducer.js';
import { allFixtures, clubDivision, computeTable, fixtureLabel, getNextUserFixture, getRecentResults, getSquad, getTodayUserFixture, getUserClub, getWageBill, isKnown, isSeasonOver, resultLetter, cupName } from '../../game/selectors.js';
import { squadReportFor } from '../../game/squadReport.js';
import { boardMood } from '../../game/systems/competitions.js';
import { isDerby } from '../../game/systems/fun.js';
import { clubRoles, contractDemand, fairWage, preferredYears, round50 } from '../../game/systems/scouting.js';
import { formatMoney, gameDate, ordinal, round1k, surname } from '../../game/utils.js';
import { ShotMap, XgTimeline, normaliseShots } from '../match/Match.jsx';
import { NationTag } from '../panels/Editor.jsx';
import { CATEGORY_ICON, DerbyTag, MatchRating, PlayerName } from '../panels/Features.jsx';
import { Btn, CONTRACT_STATUS_BADGE, FormChip, Modal, MoraleBadge, Panel, PlayerStars, PosBadge, RatingBadge, Segmented, useMediaQuery } from '../primitives.jsx';
import { runReportAction } from './Squad.jsx';
import { messageSender } from '../shell/App.jsx';



/* ---------- home ---------- */

/* ---------- inbox: categories & rich news cards ---------- */

/** Colour groups for inbox categories: Emerald = transfers/contracts, Cyan = scouting/recruitment, Amber = tactics/medical, Purple = board/media. */
export const INBOX_GROUPS = {
  transfers: { label: 'Transfers', border: 'border-l-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30', icon: 'text-emerald-400', soft: 'bg-emerald-500/10', top: 'border-t-emerald-400', dot: 'bg-emerald-400', chip: 'bg-emerald-500 text-slate-950' },
  scouting: { label: 'Scouting', border: 'border-l-cyan-400', badge: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/30', icon: 'text-cyan-400', soft: 'bg-cyan-500/10', top: 'border-t-cyan-400', dot: 'bg-cyan-400', chip: 'bg-cyan-400 text-slate-950' },
  tactics: { label: 'Tactics & Medical', border: 'border-l-amber-400', badge: 'bg-amber-500/15 text-amber-300 ring-amber-500/30', icon: 'text-amber-400', soft: 'bg-amber-500/10', top: 'border-t-amber-400', dot: 'bg-amber-400', chip: 'bg-amber-400 text-slate-950' },
  board: { label: 'Board & Media', border: 'border-l-violet-400', badge: 'bg-violet-500/15 text-violet-300 ring-violet-500/30', icon: 'text-violet-400', soft: 'bg-violet-500/10', top: 'border-t-violet-400', dot: 'bg-violet-400', chip: 'bg-violet-400 text-slate-950' },
  general: { label: 'General', border: 'border-l-slate-500', badge: 'bg-slate-700/60 text-slate-300 ring-slate-600/40', icon: 'text-slate-400', soft: 'bg-slate-800', top: 'border-t-slate-500', dot: 'bg-slate-500', chip: 'bg-slate-300 text-slate-950' },
};
export const INBOX_CATEGORY = {
  transfer: ['transfers', 'Transfer'], contract: ['transfers', 'Contract'], finance: ['transfers', 'Finance'],
  scouting: ['scouting', 'Scouting'], academy: ['scouting', 'Academy'],
  match: ['tactics', 'Match'], cup: ['tactics', 'Cup'], training: ['tactics', 'Training'], medical: ['tactics', 'Medical'],
  board: ['board', 'Board'], press: ['board', 'Media'], news: ['board', 'News'], facilities: ['board', 'Facilities'],
  general: ['general', 'General'],
  achievement: ['board', 'Achievement'],
};
export const inboxCat = (msg) => {
  const [group, label] = INBOX_CATEGORY[msg.category] || INBOX_CATEGORY.general;
  return { group, label, style: INBOX_GROUPS[group] };
};
export const INBOX_FILTERS = ['all', 'transfers', 'scouting', 'tactics', 'board'];

/** The coloured category tag shown in the inbox list and on news cards. */
export function InboxTag({ msg, className = '' }) {
  const c = inboxCat(msg);
  return <span className={`inline-flex shrink-0 items-center rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wider ring-1 ${c.style.badge} ${className}`}>{c.label}</span>;
}

/**
 * Who and what a message is about: a player, a club and (for results) the scoreline.
 * Newer messages carry ids in msg.ref; older ones are matched by the names in the text.
 */
export function messageEntities(state, msg) {
  const ref = msg.ref || {};
  const a = msg.action || {};
  let player = state.players[ref.playerId || a.playerId] || null;
  if (!player && ['transfer', 'contract', 'medical', 'scouting', 'academy', 'training', 'news', 'press', 'finance'].includes(msg.category)) {
    const findIn = (text) => {
      let best = null;
      Object.values(state.players).forEach((p) => {
        if (p.name && p.name.length > 4 && text.includes(p.name) && (!best || p.name.length > best.name.length || (p.name.length === best.name.length && p.clubId === state.userClubId))) best = p;
      });
      return best;
    };
    player = findIn(msg.title) || (msg.category !== 'news' ? findIn(msg.body.split('\n')[0]) : null);
  }
  let club = state.clubs[ref.clubId || a.clubId] || null;
  if (!club) {
    let best = null;
    Object.values(state.clubs).forEach((c) => {
      const at = msg.title.indexOf(c.name);
      if (c.id !== state.userClubId && at >= 0 && (!best || at < best.at || (at === best.at && c.name.length > best.c.name.length))) best = { c, at };
    });
    best = best && best.c;
    club = best;
  }
  // Scoreline: from the stored ref, or the first line of an older match report ("Home 2-1 Away").
  let score = null;
  if (ref.score && ref.homeId) {
    // 3.0.1: league games are stored as competition 'league' (every league result used to show as the FA Cup).
    const isCup = !!ref.competition && ref.competition !== 'league';
    score = { home: state.clubs[ref.homeId], away: state.clubs[ref.awayId], hg: ref.score.home, ag: ref.score.away, pens: ref.pens, cup: isCup, compLabel: isCup && msg.title.includes(':') ? msg.title.split(':')[0] : null };
  } else if (msg.category === 'match') {
    const m = /^(.+?) (\d+)-(\d+) (.+)$/.exec(msg.body.split('\n')[0] || '');
    if (m) {
      const byName = (n) => Object.values(state.clubs).find((c) => c.name === n.trim());
      const home = byName(m[1]);
      const away = byName(m[4]);
      if (home && away) score = { home, away, hg: Number(m[2]), ag: Number(m[3]), cup: msg.title.startsWith('Cup') || msg.title.includes(cupName(state)), pens: null };
    }
  }
  if (score && !club) club = score.home && score.home.id !== state.userClubId ? score.home : score.away;
  return { player, club, score };
}

/** Splits a message body into "Label: value" facts (shown as a table) and plain paragraphs. */
export function splitBody(body, skipFirst) {
  const facts = [];
  const text = [];
  const FACT = /^([A-Z][A-Za-z0-9 '’&/-]{1,30}):\s+(.+)$/;
  body.split('\n').forEach((line, i) => {
    if (skipFirst && i === 0) return;
    const parts = line.trim().split(' · ');
    const ms = parts.map((x) => FACT.exec(x));
    if (ms.every(Boolean)) ms.forEach((m) => facts.push([m[1], m[2]]));
    else text.push(line);
  });
  return { facts, text: text.join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n') };
}

/** A club "badge": short name in club colours. */
export function ClubBadge({ club, size = 'h-10 w-10 text-xs', ui }) {
  if (!club) return null;
  const inner = <Crest club={club} className={size}><span className={`flex shrink-0 items-center justify-center rounded-lg font-black shadow ${size}`} style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>; // 2.47: your badge if you have one
  return ui && ui.openClub ? <button type="button" title={club.name} onClick={() => ui.openClub(club.id)}>{inner}</button> : inner;
}

/** Scoreline header for match reports. */
export function ScorelineCard({ score, state, ui }) {
  const us = state.userClubId;
  const ourGoals = score.home && score.home.id === us ? score.hg : score.ag;
  const theirGoals = score.home && score.home.id === us ? score.ag : score.hg;
  const tone = ourGoals > theirGoals ? 'text-emerald-300' : ourGoals < theirGoals ? 'text-rose-300' : 'text-slate-200';
  return (
    <div className="rounded-lg border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 p-3">
      <div className="mb-1 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500">{score.cup ? (score.compLabel || cupName(state)) : 'League'}</div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex min-w-0 flex-col items-center gap-1">
          <ClubBadge club={score.home} ui={ui} />
          <span className={`max-w-full truncate text-center text-xs font-semibold ${score.home && score.home.id === us ? 'text-slate-100' : 'text-slate-400'}`}>{score.home ? score.home.name : ''}</span>
        </div>
        <div className={`whitespace-nowrap rounded-lg bg-slate-950 px-3 py-1 text-2xl font-black tabular-nums ring-1 ring-slate-700 ${tone}`}>{score.hg} – {score.ag}</div>
        <div className="flex min-w-0 flex-col items-center gap-1">
          <ClubBadge club={score.away} ui={ui} />
          <span className={`max-w-full truncate text-center text-xs font-semibold ${score.away && score.away.id === us ? 'text-slate-100' : 'text-slate-400'}`}>{score.away ? score.away.name : ''}</span>
        </div>
      </div>
      {score.pens && <div className="mt-1 text-center text-xs text-slate-400">Penalties {score.pens.home}–{score.pens.away}</div>}
    </div>
  );
}

/** Player card with face/badge avatar, stars and key numbers. */
export function NewsPlayerCard({ p, state, ui }) {
  const club = p.clubId ? state.clubs[p.clubId] : null;
  const known = isKnown(state, p);
  const initials = p.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
<Face p={p} club={club} className="h-12 w-12 ring-2 ring-white/10">
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-black ring-2 ring-white/10"
        style={club ? { backgroundColor: club.primary, color: club.secondary } : { backgroundColor: '#334155', color: '#e2e8f0' }}>
        {initials}
        {p.number ? <span className="absolute -bottom-1 -right-1 rounded bg-slate-950 px-1 text-[9px] font-bold text-slate-200 ring-1 ring-slate-700">{p.number}</span> : null}
      </span>
      </Face>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-100">
          <PlayerName p={p} ui={ui} />
          <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
          {p.nation && NATIONS[p.nation] && <NationTag code={p.nation} />}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
          <span>Age {p.age}</span>
          <span>· {club ? club.name : 'Free agent'}</span>
          {p.injuryDays > 0 && <span className="rounded bg-rose-500/20 px-1 font-bold text-rose-300">INJ {p.injuryDays}d</span>}
          {p.clubId === state.userClubId && <MoraleBadge value={p.morale} />}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <PlayerStars state={state} p={p} ui={ui} />
        <span className="text-[11px] text-slate-500">{known ? `OVR ${p.ovr} · POT ${p.potential}` : 'Not scouted'}</span>
      </div>
    </div>
  );
}

/** Two-column table of figures. */
export function BreakdownTable({ title, rows }) {
  const shown = rows.filter((r) => r && r[1] !== null && r[1] !== undefined && r[1] !== '');
  if (!shown.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800">
      {title && <div className="border-b border-slate-800 bg-slate-900/80 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</div>}
      <table className="w-full text-sm">
        <tbody>
          {shown.map(([k, v, tone], i) => (
            <tr key={i} className="border-b border-slate-800/60 last:border-0">
              <td className="px-3 py-1.5 text-slate-400">{k}</td>
              <td className={`px-3 py-1.5 text-right font-semibold tabular-nums ${tone || 'text-slate-100'}`}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Context buttons for a message (view player, adjust budget, scout a replacement…), so you can act without leaving Home. */
export function newsQuickActions(state, msg, ents, ui, dispatch) {
  const out = [];
  const { player: p, club, score } = ents;
  const own = p && p.clubId === state.userClubId;
  const add = (key, label, Icon, onClick, variant) => { if (!out.some((x) => x.key === key)) out.push({ key, label, Icon, onClick, variant }); };
  if (p) add('player', 'View player', Users, () => ui.openPlayer(p.id));
  if (p && own && ['contract', 'transfer'].includes(msg.category) && !(msg.action && msg.action.kind)) add('talks', 'Contract talks', FileSignature, () => ui.openNegotiation(p.id));
  if (p && !own && ['transfer', 'scouting', 'news'].includes(msg.category)) {
    const listed = state.market.listings.some((l) => l.playerId === p.id);
    if ((p.clubId || listed) && !p.loan && ui.openDeal) add('offer', 'Make offer', Handshake, () => ui.openDeal(p.id));
    if (!state.scouting.shortlist.includes(p.id)) add('shortlist', 'Shortlist', BookmarkPlus, () => { dispatch({ type: 'SHORTLIST_ADD', payload: { playerId: p.id } }); ui.notify(`${p.name} added to your shortlist.`); });
  }
  const lostPlayer = msg.category === 'medical' || (msg.category === 'transfer' && /^Sold|^Bid for|leaves|retires/i.test(msg.title)) || (msg.action && msg.action.kind === 'transferOffer');
  if (lostPlayer) add('replace', 'Scout replacement', Telescope, () => ui.jump('scouting'));
  if (msg.category === 'medical') add('tactics', 'Adjust tactics', Shield, () => ui.goTo('tactics'));
  if (['finance', 'board', 'facilities'].includes(msg.category) || (msg.category === 'transfer' && /budget/i.test(msg.body))) add('budget', 'Adjust budget', Wallet, () => ui.jump('finances'));
  if (msg.category === 'match') {
    if (msg.title.startsWith('Matchday') && getTodayUserFixture(state)) add('play', 'Go to matchday', Play, ui.openPreMatch, 'warn');
    if (msg.title.startsWith('Matchday')) add('tactics', 'Set tactics', Shield, () => ui.goTo('tactics'));
    else {
      const comp = msg.ref && msg.ref.competition;
      const tab = !(score && score.cup) ? 'league' : comp === 'cup' ? 'cup' : /^(super_|lcup_)/.test(comp || '') ? 'comps' : comp ? 'continental' : 'cup';
      add('table', score && score.cup ? 'Competition' : 'League table', score && score.cup ? Medal : Trophy, () => ui.goTo(tab));
    }
  }
  if (msg.category === 'cup') { if (/^msg_comp\w*_(ucl|uel|uecl|lib|sud)_|^msg_icc/.test(String(msg.id)) || /Champions League|Europa|Conference|Libertadores|Sudamericana|Intercontinental/.test(msg.title)) add('continental', 'Continental', Medal, () => ui.goTo('continental')); else if (String(msg.id).startsWith('msg_comp')) add('comps', 'Other cups', Medal, () => ui.goTo('comps')); else add('cup', cupName(state), Medal, () => ui.goTo('cup')); }
  if (msg.category === 'training') add('training', 'Training', Dumbbell, () => ui.goTo('training'));
  if (msg.category === 'scouting') add('shortlistView', 'Open shortlist', BookmarkPlus, () => ui.jump('shortlist'));
  if (msg.category === 'academy') add('youth', 'Youth academy', GraduationCap, () => ui.jump('youth'));
  if (msg.category === 'press') add('dressing', 'Dressing room', HeartPulse, () => ui.jump('dressing'));
  if (club && ui.openClub) add('club', club.short ? `View ${club.short}` : 'View club', Landmark, () => ui.openClub(club.id));
  return out.slice(0, 5);
}

/** The reading pane: a structured FM-style news card for the selected message. */
export function MessageDetail({ msg, state, dispatch, ui }) {
  const Icon = CATEGORY_ICON[msg.category] || Mail;
  const a = msg.action;
  const cat = inboxCat(msg);
  const ents = useMemo(() => messageEntities(state, msg), [state, msg]);
  const player = a && a.kind === 'transferOffer' ? state.players[a.playerId] : null;
  const [confirmSell, setConfirmSell] = useState(false);
  const { facts, text } = splitBody(msg.body, !!ents.score);
  const p = ents.player;
  const quick = newsQuickActions(state, msg, ents, ui, dispatch);

  // Contract / offer breakdowns.
  let breakdown = null;
  if (a && a.kind === 'transferOffer' && player) {
    const bidder = state.clubs[a.clubId];
    const pct = player.value ? Math.round((a.fee / player.value) * 100) : 0;
    breakdown = (
      <BreakdownTable title="Offer breakdown" rows={[
        ['Bidding club', bidder ? bidder.name : '—'],
        ['Fee offered', formatMoney(a.fee), 'text-emerald-300'],
        ['Market value', formatMoney(player.value)],
        ['Fee vs value', `${pct}%`, pct >= 100 ? 'text-emerald-300' : 'text-amber-300'],
        player.clubId === state.userClubId ? ['With sell-on clause', `${formatMoney(round1k(a.fee * 0.9))} + ${sellOnPctFor(player)}%`] : null,
        ['Wages saved', `${formatMoney(player.wage)}/wk`],
        ['Contract left', `${player.contractYears} yr`],
        a.status === 'pending' ? ['Expires', gameDate(state.calendar.season, a.expiresDay)] : null,
      ]} />
    );
  } else if (a && a.kind === 'contractDemand' && p) {
    breakdown = (
      <BreakdownTable title="Contract breakdown" rows={[
        ['Current wage', `${formatMoney(p.wage)}/wk`],
        p.contract && p.contract.demandWage > 0 ? ['Agent is asking', `${formatMoney(p.contract.demandWage)}/wk`, 'text-amber-300'] : ['Market rate', `${formatMoney(round50(fairWage(p) * 0.9))}–${formatMoney(round50(fairWage(p) * 1.1))}/wk`],
        ['Contract left', `${p.contractYears} yr`, p.contractYears <= 1 ? 'text-amber-300' : ''],
        ['Squad role', clubRoles(state, state.userClubId)[p.id] || '—'],
        ['Status', CONTRACT_STATUS_BADGE[p.contract.status] ? CONTRACT_STATUS_BADGE[p.contract.status][1] : 'Content'],
      ]} />
    );
  } else if (a && a.kind === 'jobOffer' && state.clubs[a.clubId]) {
    const c = state.clubs[a.clubId];
    breakdown = (
      <BreakdownTable title="Job offer" rows={[
        ['Club', c.name], ['Division', DIVISION_NAMES[c.division || 1]], ['Budget', formatMoney(c.budget)], ['Squad size', String(c.playerIds.length)],
      ]} />
    );
  } else if (msg.category === 'medical' && p) {
    // 3.2.3: a "fit again" note shows how long he was out and his sharpness; an injury note the expected time out (only when known)
    const days = (msg.ref && msg.ref.days) || Number((/(\d+) days?/.exec(msg.body) || [])[1]) || null;
    const back = (msg.ref && msg.ref.back) || /fit again/i.test(msg.title);
    const rows = [];
    if (days) rows.push(back ? ['Time out', `${days} ${days === 1 ? 'day' : 'days'}`] : ['Expected time out', `${days} ${days === 1 ? 'day' : 'days'}`, 'text-rose-300']);
    rows.push(['Currently', p.injuryDays > 0 ? `Injured (${p.injuryDays}d left)` : 'Fit', p.injuryDays > 0 ? 'text-rose-300' : 'text-emerald-300']);
    rows.push(['Fitness', `${Math.round(p.fitness)}%`]);
    if (back) { const sh = sharpOf(p); const [lab, , tone] = sharpTier(sh); rows.push(['Match sharpness', `${Math.round(sh)}% · ${lab}`, tone]); }
    breakdown = <BreakdownTable title="Medical" rows={rows} />;
  }

  return (
    <article className={`h-full overflow-hidden rounded-lg border border-slate-800 border-t-2 ${cat.style.top} bg-slate-950/50`}>
      <header className="flex items-start gap-3 border-b border-slate-800 p-4">
        <span className={`rounded-lg p-2 ${cat.style.soft}`}><Icon className={`h-4 w-4 ${cat.style.icon}`} /></span>
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex flex-wrap items-center gap-2">
            <InboxTag msg={msg} />
            <span className="text-[11px] text-slate-500">{gameDate(msg.season || state.calendar.season, msg.day)}</span>
          </div>
          <h4 className="font-semibold leading-snug text-slate-100">{msg.title}</h4>
        </div>
      </header>

      <div className="space-y-3 p-4">
        {ents.score && <ScorelineCard score={ents.score} state={state} ui={ui} />}
        {ents.score && msg.ref && msg.ref.fixtureId && (() => {
          const fx = allFixtures(state).find((f) => f.id === msg.ref.fixtureId);
          if (!fx || !fx.result || !fx.result.shotMap) return null;
          const shots = normaliseShots({ shotMap: fx.result.shotMap });
          const h = state.clubs[fx.homeId];
          const aw = state.clubs[fx.awayId];
          const colors = { home: h.primary, away: h.primary === aw.primary ? aw.secondary : aw.primary };
          return (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <ShotMap shots={shots} colors={colors} names={{ home: h.short, away: aw.short }} nameOf={(pid) => (state.players[pid] ? surname(state.players[pid].name) : '')} />
              <XgTimeline shots={shots} colors={colors} endMinute={fx.result.aet ? 120 : 90} />
              {fx.result.xp && <p className="text-[11px] text-slate-400">On the chances created, this was worth <span className="font-semibold text-slate-200">{(fx.homeId === state.userClubId ? fx.result.xp.home : fx.result.xp.away).toFixed(2)}</span> expected points to us.</p>}
              {fx.result.ts && <MatchBoxScore state={state} fx={fx} ui={ui} />}
            </div>
          );
        })()}
        {!ents.score && ents.club && !p && (
          <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
            <ClubBadge club={ents.club} ui={ui} />
            <div className="min-w-0 text-sm"><div className="font-semibold text-slate-100">{ents.club.name}</div><div className="text-xs text-slate-400">{DIVISION_NAMES[ents.club.division || 1]}</div></div>
          </div>
        )}
        {p && <NewsPlayerCard p={p} state={state} ui={ui} />}
        {breakdown}
        {facts.length > 0 && <BreakdownTable title={ents.score ? 'Match facts' : 'Details'} rows={facts} />}
        {text && <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{text}</p>}

        {a && a.kind === 'story' && (
          <div className="space-y-1.5 border-t border-slate-800 pt-3">
            {a.status === 'pending' ? a.options.map((o) => (
              <button key={o.id} type="button" onClick={() => dispatch({ type: 'STORY_CHOICE', payload: { messageId: msg.id, choice: o.id } })}
                className="flex w-full items-center gap-3 rounded-lg border border-slate-700 px-3 py-2 text-left text-sm hover:border-violet-400 hover:bg-violet-500/10">
                <span className="min-w-0 flex-1"><span className="font-semibold text-slate-100">{o.label}</span><span className="block text-[11px] text-slate-400">{o.hint}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            )) : (
              <div className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-slate-300">
                {a.status === 'expired' ? 'You didn\'t respond in time, so it was handled without you: ' : 'You chose: '}
                <span className="font-semibold text-violet-200">{(a.options.find((o) => o.id === a.chosen) || {}).label}</span>
                <span className="block text-[11px] text-slate-500">You'll hear how it turned out in two or three weeks.</span>
              </div>
            )}
          </div>
        )}
        {a && a.kind === 'natJob' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3" data-testid="natjob-choice">
            {a.status === 'pending' ? (
              <>
                <Btn variant="primary" onClick={() => dispatch({ type: 'NAT_JOB', payload: { messageId: msg.id, accept: true } })}>Accept the job</Btn>
                <Btn variant="ghost" onClick={() => dispatch({ type: 'NAT_JOB', payload: { messageId: msg.id, accept: false } })}>Decline</Btn>
              </>
            ) : <span className="text-sm text-slate-400">{a.status === 'accepted' ? 'Accepted: manage the squad in Competitions → International.' : a.status === 'expired' ? 'The offer has lapsed.' : 'Declined.'}</span>}
          </div>
        )}
        {a && a.kind === 'retirement' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3" data-testid="retirement-choice">
            {a.status === 'pending' && state.players[a.playerId] ? (
              <>
                {!a.forced && <Btn variant="primary" onClick={() => dispatch({ type: 'RETIREMENT_CHOICE', payload: { messageId: msg.id, choice: 'persuade' } })}>Persuade him to play on</Btn>}
                <Btn onClick={() => dispatch({ type: 'RETIREMENT_CHOICE', payload: { messageId: msg.id, choice: 'farewell' } })}>Plan a farewell</Btn>
                <Btn onClick={() => dispatch({ type: 'RETIREMENT_CHOICE', payload: { messageId: msg.id, choice: 'coach' } })}>Offer a coaching role</Btn>
              </>
            ) : <span className="text-sm text-slate-400">{a.status === 'lapsed' ? 'Season over: he retired without a send-off.' : a.result === 'stayed' ? 'He is playing on.' : 'Decided.'}</span>}
          </div>
        )}
        {a && a.kind === 'staffApproach' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3" data-testid="staff-approach">
            {a.status === 'pending' ? (
              <>
                <Btn variant="primary" onClick={() => dispatch({ type: 'STAFF_APPROACH', payload: { messageId: msg.id, choice: 'raise' } })}>Offer him a 25% raise</Btn>
                <Btn onClick={() => dispatch({ type: 'STAFF_APPROACH', payload: { messageId: msg.id, choice: 'release' } })}>Let him go ({formatMoney(a.fee)})</Btn>
                <Btn variant="ghost" onClick={() => dispatch({ type: 'STAFF_APPROACH', payload: { messageId: msg.id, choice: 'refuse' } })}>Refuse</Btn>
              </>
            ) : <span className="text-sm text-slate-400">{a.status === 'expired' ? 'You didn\'t answer: the approach was turned down.' : 'Answered.'}</span>}
          </div>
        )}
        {a && a.kind === 'fanForum' && (
          <div className="space-y-1.5 border-t border-slate-800 pt-3" data-testid="fan-forum">
            {a.status === 'pending' ? a.options.map((o) => (
              <button key={o.id} type="button" onClick={() => dispatch({ type: 'FAN_FORUM', payload: { messageId: msg.id, choice: o.id } })}
                className="flex w-full items-center gap-3 rounded-lg border border-slate-700 px-3 py-2 text-left text-sm hover:border-sky-400 hover:bg-sky-500/10">
                <span className="min-w-0 flex-1"><span className="font-semibold text-slate-100">{o.label}</span><span className="block text-[11px] text-slate-400">{o.hint}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            )) : <div className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-slate-300">{a.status === 'expired' ? 'You never met them. The forum went ahead without you.' : 'You met the supporters.'}</div>}
          </div>
        )}
        {a && a.kind === 'jobOffer' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
            {a.status === 'pending' ? (
              <>
                <Btn variant="primary" onClick={() => dispatch({ type: 'TAKE_JOB', payload: { clubId: a.clubId, messageId: msg.id } })}><Briefcase className="h-4 w-4" /> Accept: join {state.clubs[a.clubId] ? state.clubs[a.clubId].name : 'them'}</Btn>
                <Btn variant="ghost" onClick={() => dispatch({ type: 'DECLINE_JOB', payload: { messageId: msg.id } })}>Stay at {getUserClub(state).name}</Btn>
                <span className="text-xs text-slate-500">Expires {gameDate(state.calendar.season, a.expiresDay)}</span>
              </>
            ) : <span className="rounded bg-slate-700 px-2 py-1 text-xs font-semibold uppercase text-slate-200">{a.status}</span>}
          </div>
        )}
        {a && a.kind === 'transferOffer' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
            {a.status === 'pending' ? (
              <>
                <Btn variant="primary" onClick={() => dispatch({ type: 'RESPOND_OFFER', payload: { messageId: msg.id, accept: true } })} disabled={!player || player.clubId !== state.userClubId}>
                  <Check className="h-4 w-4" /> Accept {formatMoney(a.fee)}
                </Btn>
                {player && player.clubId === state.userClubId && (
                  <Btn onClick={() => dispatch({ type: 'RESPOND_OFFER', payload: { messageId: msg.id, accept: true, sellOn: true } })} title="Take 10% less now for a share of any future sale">
                    <HandCoins className="h-4 w-4" /> Accept {formatMoney(round1k(a.fee * 0.9))} + {sellOnPctFor(player)}% sell-on
                  </Btn>
                )}
                {player && player.clubId === state.userClubId && (
                  <Btn onClick={() => ui.openSale(msg.id)} title="Name your fee, sell-on clause and add-on">
                    <Handshake className="h-4 w-4" /> Counter-offer
                  </Btn>
                )}
                <Btn variant="danger" onClick={() => dispatch({ type: 'RESPOND_OFFER', payload: { messageId: msg.id, accept: false } })}><X className="h-4 w-4" /> Reject</Btn>
              </>
            ) : (
              <>
                <span className={`rounded px-2 py-1 text-xs font-semibold uppercase ${a.status === 'accepted' || a.status === 'agreed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>
                  {a.status === 'blocked' ? 'Blocked: squad too small' : a.status === 'awaiting' ? 'Awaiting their reply' : a.status === 'agreed' ? 'Agreed: completing' : a.status}
                </span>
                {(a.status === 'awaiting' || a.history) && <Btn size="sm" variant="ghost" onClick={() => ui.openSale(msg.id)}>View talks</Btn>}
              </>
            )}
          </div>
        )}
        {a && a.kind === 'negotiation' && (() => {
          const neg = state.negotiations && state.negotiations.deals.find((n) => n.id === a.negId);
          const live = neg && neg.status === 'open' && a.status === 'pending';
          if (neg && neg.status === 'medicalFail' && a.status === 'pending') {
            return (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3" data-testid="negotiation-actions">
                <Btn variant="primary" onClick={() => { dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'sign' } }); ui.notify('Going ahead despite the medical.'); }}><Check className="h-4 w-4" /> Sign him anyway</Btn>
                {neg.sellerId && !neg.cutAsked && <Btn onClick={() => dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'cut' } })}><HandCoins className="h-4 w-4" /> Ask for 20% off</Btn>}
                <Btn variant="ghost" onClick={() => dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'pull' } })}><X className="h-4 w-4" /> Pull out</Btn>
                <span className="text-xs text-slate-500">{neg.cutAsked ? (neg.cutAgreed ? `Fee reduced to ${formatMoney(neg.offer.fee)}. ` : 'They refused to cut the fee. ') : ''}Decide by {gameDate(state.calendar.season, neg.respondBy)}</span>
              </div>
            );
          }
          if (neg && neg.status === 'terms' && a.status === 'pending') {
            return (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3" data-testid="negotiation-actions">
                <Btn variant="primary" onClick={() => ui.openTerms(neg.playerId)}><FileSignature className="h-4 w-4" /> Agree personal terms</Btn>
                <Btn variant="ghost" onClick={() => dispatch({ type: 'WITHDRAW_TALKS', payload: { negId: neg.id } })}><X className="h-4 w-4" /> Walk away</Btn>
                <span className="text-xs text-slate-500">Agree by {gameDate(state.calendar.season, neg.respondBy)} · agent's patience {neg.terms.patience}%</span>
              </div>
            );
          }
          return (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3" data-testid="negotiation-actions">
              {live ? (
                <>
                  {neg.counter && <Btn variant="primary" disabled={neg.counter.fee > getUserClub(state).budget} onClick={() => { dispatch({ type: 'ACCEPT_COUNTER', payload: { negId: neg.id } }); ui.notify('Fee agreed. Now agree personal terms.', 'success'); ui.openTerms(neg.playerId); }}><Check className="h-4 w-4" /> Accept {formatMoney(neg.counter.fee)}{neg.counter.sellOnPct ? ` + ${neg.counter.sellOnPct}% sell-on` : ''}</Btn>}
                  <Btn onClick={() => ui.openDeal(neg.playerId)}><Handshake className="h-4 w-4" /> {neg.counter ? 'Improve offer' : 'Make a new offer'}</Btn>
                  <Btn variant="ghost" onClick={() => dispatch({ type: 'WITHDRAW_TALKS', payload: { negId: neg.id } })}><X className="h-4 w-4" /> Walk away</Btn>
                  <span className="text-xs text-slate-500">Reply by {gameDate(state.calendar.season, neg.respondBy)} · their patience {neg.patience}%</span>
                </>
              ) : (
                <span className={`rounded-md px-2 py-1 text-xs font-semibold uppercase ${a.status === 'accepted' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.06] text-slate-300'}`}>{a.status === 'superseded' ? 'New offer sent' : a.status === 'pending' ? (neg ? neg.status : 'closed') : a.status}</span>
              )}
            </div>
          );
        })()}
        {a && a.kind === 'contractDemand' && (() => {
          const pl = state.players[a.playerId];
          const open = pl && pl.clubId === state.userClubId && pl.contract.status !== 'content';
          return (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
              {open ? (
                <>
                  <Btn variant="primary" onClick={() => ui.openNegotiation(pl.id)}><FileSignature className="h-4 w-4" /> Open contract talks</Btn>
                  {pl.contract.status === 'transferRequest' && (confirmSell ? (
                    <>
                      <Btn variant="danger" onClick={() => { setConfirmSell(false); runReportAction({ kind: 'sell', payload: pl.id }, dispatch, ui, state); }}>Confirm sale</Btn>
                      <Btn variant="ghost" onClick={() => setConfirmSell(false)}>Cancel</Btn>
                    </>
                  ) : (
                    <Btn onClick={() => setConfirmSell(true)} title="Instant sale to the richest club">Sell now ({formatMoney(instantSaleFee(pl))})</Btn>
                  ))}
                </>
              ) : (
                <span className="rounded bg-slate-700 px-2 py-1 text-xs font-semibold uppercase text-slate-300">{pl && pl.clubId === state.userClubId ? 'Resolved' : 'Player has left'}</span>
              )}
            </div>
          );
        })()}

        {quick.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
            {quick.map((q) => (
              <Btn key={q.key} size="sm" variant={q.variant || 'default'} onClick={q.onClick}><q.Icon className="h-3.5 w-3.5" /> {q.label}</Btn>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export function NegotiationModal({ state, playerId, dispatch, onClose }) {
  const p = state.players[playerId];
  const roles = clubRoles(state, state.userClubId);
  const fair = p ? fairWage(p) : 0;
  const [wage, setWage] = useState(p ? Math.max(p.wage, fair) : 0);
  const [years, setYears] = useState(p ? preferredYears(p) : 3);
  const [role, setRole] = useState(p ? roles[p.id] || 'First Team' : 'First Team');
  const resultAtOpen = useRef(state.contracts.lastResult ? state.contracts.lastResult.id : null);
  if (!p || p.clubId !== state.userClubId) {
    return <Modal title="Contract talks" onClose={onClose}><p className="text-sm text-slate-400">This player is no longer at the club.</p></Modal>;
  }
  const last = state.contracts.lastResult;
  const result = last && last.id !== resultAtOpen.current && last.playerId === p.id ? last : null;
  const signed = result && result.outcome === 'accepted';
  const required = contractDemand(p, years, role);
  const ratio = wage / required;
  const mood = ratio >= 1 ? ['Agent seems positive', 'text-emerald-300'] : ratio >= 0.85 ? ['Agent sounds hesitant', 'text-amber-300'] : ['Agent is unimpressed', 'text-rose-300'];
  const billChange = wage - p.wage;
  const rating = p.ratingCount ? p.avgRating : 0;
  const status = CONTRACT_STATUS_BADGE[p.contract.status];

  return (
    <Modal title={`Contract talks · ${p.name}`} onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4 text-sm">
          <div className="flex items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><RatingBadge value={p.ovr} /><span className="text-slate-400">POT</span><RatingBadge value={p.potential} /><span className="text-slate-400">Age {p.age}</span></div>
          <dl className="grid grid-cols-2 gap-y-1.5">
            <dt className="text-slate-400">Current wage</dt><dd className="text-right font-semibold">{formatMoney(p.wage)}/wk</dd>
            <dt className="text-slate-400">Contract left</dt><dd className={`text-right font-semibold ${p.contractYears <= 1 ? 'text-amber-300' : ''}`}>{p.contractYears} yr</dd>
            <dt className="text-slate-400">Season rating</dt><dd className="text-right"><MatchRating value={rating} /></dd>
            <dt className="text-slate-400">Morale</dt><dd className="text-right"><MoraleBadge value={p.morale} /></dd>
            <dt className="text-slate-400">Current role</dt><dd className="text-right font-semibold">{roles[p.id]}</dd>
            <dt className="text-slate-400">Market rate</dt><dd className="text-right font-semibold">{formatMoney(round50(fair * 0.9))}–{formatMoney(round50(fair * 1.1))}/wk</dd>
          </dl>
          {status && <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${status[0]}`}>{status[1]}</span>}
          {p.contract.demandWage > 0 && <p className="text-xs text-slate-400">Last asking figure from his agent: <span className="font-semibold text-slate-200">{formatMoney(p.contract.demandWage)}/wk</span> (depends on length and role).</p>}
          <p className="text-[11px] text-slate-500">He prefers a {preferredYears(p)}-year deal. Promising a bigger role lowers his demands but raises his playing-time expectations.</p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400" htmlFor="neg-wage">Weekly wage offer</label>
            <div className="flex items-center gap-2">
              <input id="neg-wage" type="number" min={0} step={50} value={wage} disabled={signed}
                onChange={(e) => setWage(Math.max(0, Number(e.target.value) || 0))}
                className="w-36 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm tabular-nums" />
              <input type="range" min={round50(p.wage * 0.5)} max={round50(Math.max(fair, p.wage) * 2)} step={50} value={wage} disabled={signed}
                onChange={(e) => setWage(Number(e.target.value))} className="flex-1 accent-emerald-500" />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Wage bill change: <span className={billChange > 0 ? 'text-amber-300' : 'text-emerald-300'}>{billChange >= 0 ? '+' : ''}{formatMoney(billChange)}/wk</span></p>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Contract length</div>
            <Segmented options={['1', '2', '3', '4', '5']} value={String(years)} onChange={(v) => setYears(Number(v))} />
            <span className="ml-2 text-xs text-slate-500">years</span>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Promised squad role</div>
            <Segmented size="sm" options={SQUAD_ROLES.filter((r) => r !== 'Youth' || p.age <= 21)} value={role} onChange={setRole} />
          </div>
          <p className={`text-sm font-medium ${mood[1]}`}>{mood[0]}</p>
          {result && (
            <div className={`rounded-lg border p-3 text-sm ${signed ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100' : 'border-rose-500/40 bg-rose-500/10 text-rose-100'}`}>{result.text}</div>
          )}
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={onClose}>{signed ? 'Close' : 'Cancel'}</Btn>
            {!signed && (
              <Btn variant="primary" disabled={!(wage > 0)} onClick={() => dispatch({ type: 'OFFER_CONTRACT', payload: { playerId: p.id, wage, years, role } })}>
                <FileSignature className="h-4 w-4" /> Submit offer
              </Btn>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function HomeTab({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const table = useMemo(() => computeTable(state), [state]);
  const position = table.findIndex((r) => r.clubId === club.id) + 1;
  const next = getNextUserFixture(state);
  const today = getTodayUserFixture(state);
  const recent = getRecentResults(state, club.id, 5);
  const seasonOver = isSeasonOver(state);
  const records = state.modules.records || {};
  const [selectedId, setSelectedId] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [inboxFilter, setInboxFilter] = useState('all');
  const isPhone = useMediaQuery('(max-width: 767px)');
  const shownInbox = inboxFilter === 'all' ? state.inbox : state.inbox.filter((m) => inboxCat(m).group === inboxFilter);
  const selected = state.inbox.find((m) => m.id === selectedId) || shownInbox[0] || null;
  const unread = state.inbox.filter((m) => !m.read).length;
  const openMessage = (msg) => {
    setSelectedId(msg.id);
    setSheetOpen(true);
    if (!msg.read) dispatch({ type: 'MARK_READ', payload: { messageId: msg.id } });
  };
  const opponent = next ? state.clubs[next.homeId === club.id ? next.awayId : next.homeId] : null;
  const oppDiv = opponent ? clubDivision(state, opponent.id) : 1;
  const oppPos = opponent ? computeTable(state, oppDiv).findIndex((r) => r.clubId === opponent.id) + 1 : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4">
        {seasonOver && (
          <Panel title="Season Complete" icon={Trophy}>
            <p className="text-sm text-slate-300"><span className="font-semibold text-amber-300">{table[0].name}</span> are champions. You finished <span className="font-semibold text-emerald-300">{ordinal(position)}</span> with {table[position - 1].pts} points.</p>
            <Btn variant="primary" className="mt-3 w-full" onClick={() => dispatch({ type: 'START_NEW_SEASON' })}><Repeat className="h-4 w-4" /> Start Season {state.calendar.season + 1}</Btn>
          </Panel>
        )}
        <Panel title="Next Match" icon={Calendar}>
          {next && opponent ? (
            <div>
              <div className="flex items-center gap-3">
                <Crest club={opponent} className="h-12 w-12"><span className="flex h-12 w-12 items-center justify-center rounded-lg text-sm font-black" style={{ backgroundColor: opponent.primary, color: opponent.secondary }}>{opponent.short}</span></Crest>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-lg font-semibold">{next.homeId === club.id ? 'vs' : '@'} {opponent.name}{isDerby(state, club.id, opponent.id) && <DerbyTag />}</div>
                  <div className="text-xs text-slate-400">{fixtureLabel(next, state)} · {gameDate(state.calendar.season, next.day)} · Opponent {ordinal(oppPos)}{oppDiv !== (club.division || 1) ? ` in ${DIVISION_NAMES[oppDiv]}` : ''}</div>
                </div>
              </div>
              <div className="mt-4">
                {today ? (
                  <Btn variant="warn" className="w-full" onClick={ui.openPreMatch}><Play className="h-4 w-4" /> Matchday — Play now</Btn>
                ) : (
                  <Btn className="w-full" onClick={() => dispatch({ type: 'ADVANCE_UNTIL_MATCH' })}>
                    <SkipForward className="h-4 w-4" /> Skip to matchday ({next.day - state.calendar.day} day{next.day - state.calendar.day === 1 ? '' : 's'})
                  </Btn>
                )}
              </div>
            </div>
          ) : <p className="text-sm text-slate-400">No fixtures remaining this season.</p>}
        </Panel>
        <AdvicePanel state={state} dispatch={dispatch} ui={ui} />
        <Panel title="Club Overview" icon={Activity}>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <dt className="text-slate-400">League position</dt><dd className="text-right font-semibold">{table.some((r) => r.p > 0) ? ordinal(position) : 'Not started'} <span className="text-xs font-normal text-slate-400">· {DIVISION_NAMES[club.division || 1]}</span></dd>
            <dt className="text-slate-400">Board confidence</dt>
            <dd className="text-right">
              {(() => { const [m, tone] = boardMood(state.board.confidence); return <span className={`font-semibold ${tone}`}>{m} ({state.board.confidence})</span>; })()}
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-emerald-400" style={{ width: `${state.board.confidence}%` }} /></div>
            </dd>
            <dt className="text-slate-400">Board target</dt><dd className="text-right text-xs text-slate-300">{boardExpectation(state).text}</dd>
            {state.manager && state.manager.ultimatum && <><dt className="text-rose-300">⚠️ Ultimatum</dt><dd className="text-right text-xs text-rose-200">Win {state.manager.ultimatum.needWins - state.manager.ultimatum.wins} of the next {state.manager.ultimatum.games - state.manager.ultimatum.played}</dd></>}
            <dt className="text-slate-400">Budget</dt><dd className={`text-right font-semibold ${club.budget < 0 ? 'text-rose-400' : ''}`}>{formatMoney(club.budget)}</dd>
            <dt className="text-slate-400">Weekly wages</dt><dd className="text-right font-semibold">{formatMoney(getWageBill(state, club.id))}</dd>
            <dt className="text-slate-400">Squad size</dt><dd className="text-right font-semibold">{club.playerIds.length}</dd>
            <dt className="text-slate-400">Unhappy players</dt>
            <dd className="text-right font-semibold">{(() => {
              const squad = getSquad(state, club.id);
              const unhappy = squad.filter((p) => p.morale < 45).length;
              const requests = squad.filter((p) => p.contract.status === 'transferRequest').length;
              return <span className={unhappy ? 'text-amber-300' : ''}>{unhappy}{requests ? ` (${requests} transfer req.)` : ''}</span>;
            })()}</dd>
            <dt className="text-slate-400">Biggest win</dt><dd className="text-right font-semibold">{records.biggestWin ? `${records.biggestWin.gf}-${records.biggestWin.ga} v ${records.biggestWin.opponent}` : '—'}</dd>
            <dt className="text-slate-400">Unbeaten run</dt><dd className="text-right font-semibold">{records.unbeatenRun || 0} (best {records.bestUnbeatenRun || 0})</dd>
            <dt className="text-slate-400">Form</dt>
            <dd className="flex justify-end gap-1">{recent.length ? recent.slice().reverse().map((f) => <FormChip key={f.id} r={resultLetter(f, club.id)} />) : <span className="text-slate-500">—</span>}</dd>
          </dl>
        </Panel>
        {state.history.length > 0 && (
          <Panel title="Club History" icon={Trophy}>
            <ul className="space-y-1.5 text-sm">
              {state.history.slice().reverse().map((h) => (
                <li key={h.season} className="flex justify-between gap-2"><span className="text-slate-400">Season {h.season}{h.division ? ` · ${divShort(h.division)}` : ''}</span><span>{ordinal(h.userPosition)} · {h.userPoints} pts{h.movement === 'promoted' ? ' ⬆️' : h.movement === 'relegated' ? ' ⬇️' : ''}</span></li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <div className="space-y-4 lg:col-span-2">
        <Panel title={`Latest messages · ${unread} unread`} icon={Mail} bodyClass="p-0"
          right={<Btn size="sm" variant="ghost" onClick={() => ui.navigate('portal.messages')}>All messages <ChevronRight className="h-3.5 w-3.5" /></Btn>}>
          {/* 3.0.4: the last 60 messages, scrolling inside the panel (about 7 rows tall) */}
          <ul className="max-h-[22rem] divide-y divide-white/5 overflow-y-auto overscroll-contain">
            {state.inbox.slice(0, 60).map((m) => {
              const cat = inboxCat(m);
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => { if (!m.read) dispatch({ type: 'MARK_READ', payload: { messageId: m.id } }); ui.openMessage(m.id); }}
                    className={`flex w-full items-center gap-3 border-l-[3px] px-4 py-2 text-left transition hover:bg-white/[0.04] ${cat.style.border}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] text-slate-400">{messageSender(state, m).name}</span>
                      <span className={`block truncate text-[13.5px] ${m.read ? 'text-slate-400' : 'font-semibold text-white'}`}>{m.title}</span>
                    </span>
                    {m.action && m.action.status === 'pending' && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">Task</span>}
                    <InboxTag msg={m} className={m.read ? 'opacity-60' : ''} />
                    <span className="w-20 shrink-0 text-right text-[11px] text-slate-500">{gameDate(m.season || state.calendar.season, m.day)}</span>
                  </button>
                </li>
              );
            })}
            {!state.inbox.length && <li className="px-4 py-4 text-sm text-slate-500">No messages yet.</li>}
          </ul>
        </Panel>
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title={DIVISION_NAMES[club.division || 1]} icon={Trophy} bodyClass="p-0"
            right={<Btn size="sm" variant="ghost" onClick={() => ui.navigate('comp.league')}>Full table <ChevronRight className="h-3.5 w-3.5" /></Btn>}>
            <table className="w-full text-[13px]">
              <thead><tr className="text-[11px] text-slate-500"><th className="px-3 py-1.5 text-left">Pos</th><th className="text-left">Club</th><th className="text-right">Pld</th><th className="text-right">GD</th><th className="px-3 text-right">Pts</th></tr></thead>
              <tbody>
                {table.map((r, i) => (
                  <tr key={r.clubId} className={`border-t border-white/5 ${r.clubId === club.id ? 'bg-fuchsia-500/10 font-semibold text-white' : 'text-slate-300'}`}>
                    <td className="px-3 py-1 tabular-nums">{i + 1}</td>
                    <td className="truncate">{r.name}</td>
                    <td className="text-right tabular-nums">{r.p}</td>
                    <td className="text-right tabular-nums">{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</td>
                    <td className="px-3 text-right font-bold tabular-nums">{r.pts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="Recent results" icon={Activity}>
            {recent.length ? (
              <ul className="space-y-1.5">
                {recent.map((f) => {
                  const home = state.clubs[f.homeId]; const away = state.clubs[f.awayId];
                  const r = resultLetter(f, club.id);
                  return (
                    <li key={f.id} className="flex items-center gap-2 text-[13px]">
                      <FormChip r={r} />
                      <span className="min-w-0 flex-1 truncate">{home.name} <span className="font-bold tabular-nums text-white">{f.result.home}-{f.result.away}</span> {away.name}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">{f.competition === 'cup' ? cupName(state) : f.competition ? (f.compName || 'Cup') : `R${f.round}`}</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-slate-500">No matches played yet.</p>}
          </Panel>
        </div>
      </div>
      {isPhone && sheetOpen && selected && (
        <Modal title="Message" onClose={() => setSheetOpen(false)}>
          <MessageDetail key={selected.id} msg={selected} state={state} dispatch={dispatch} ui={ui} />
        </Modal>
      )}
    </div>
  );
}


/* ---------- Assistant's Advice (Portal) ---------- */

/** Urgency → dot/tint colours and label (same levels as the full Assistant Report). */
const ADVICE_LEVEL = {
  high: { dot: 'bg-rose-400', tint: 'bg-rose-500/10 text-rose-300 ring-rose-500/20', label: 'Priority' },
  medium: { dot: 'bg-amber-400', tint: 'bg-amber-500/10 text-amber-300 ring-amber-500/20', label: 'Important' },
  low: { dot: 'bg-sky-400', tint: 'bg-sky-500/10 text-sky-300 ring-sky-500/20', label: 'Suggestion' },
};
const ADVICE_ICON = { 'Weak spot': Crosshair, Depth: Layers, Contracts: FileSignature, Fitness: HeartPulse, Morale: Smile };

/** The Portal's slim advice list: the top three recommendations, each one row with small actions. */
function AdvicePanel({ state, dispatch, ui }) {
  const recs = useMemo(() => squadReportFor(state).recommendations, [state]);
  const top = recs.slice(0, 3);
  const openReport = () => { ui.setSquadView('Assistant Report'); ui.goTo('squad'); };
  return (
    <Panel title="Assistant's Advice" icon={ClipboardList} bodyClass="p-0"
      right={(
        <div className="flex items-center gap-2">
          {recs.length > 0 && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-300">{recs.length} insight{recs.length === 1 ? '' : 's'}</span>}
          <Btn size="sm" variant="ghost" onClick={openReport}>Full report <ChevronRight className="h-3.5 w-3.5" /></Btn>
        </div>
      )}>
      {top.length ? (
        <ul className="divide-y divide-white/5">
          {top.map((r) => {
            const level = ADVICE_LEVEL[r.severity] || ADVICE_LEVEL.low;
            const Icon = ADVICE_ICON[r.category] || Lightbulb;
            return (
              <li key={r.id} className="group flex gap-3 px-3 py-3 transition-colors hover:bg-white/[0.02] sm:px-4">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${level.tint}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium leading-snug text-slate-100">{r.title}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${level.dot}`} />
                    <span className="text-slate-400">{level.label}</span>
                    <span>·</span>
                    <span>{r.category}</span>
                  </p>
                  {r.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.actions.slice(0, 2).map((a, i) => (
                        <button key={a.label} type="button" onClick={() => runReportAction(a, dispatch, ui, state)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${a.kind === 'sell'
                            ? 'bg-rose-500/10 text-rose-300 ring-1 ring-inset ring-rose-500/20 hover:bg-rose-500/20'
                            : i === 0
                              ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-500/20 hover:bg-emerald-500/20'
                              : 'text-slate-400 ring-1 ring-inset ring-slate-700 hover:bg-slate-800 hover:text-slate-200'}`}>
                          {a.label}
                          {i === 0 && <ArrowUpRight className="h-3 w-3" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
          {recs.length > top.length && (
            <li>
              <button type="button" onClick={openReport}
                className="flex w-full items-center justify-between px-3 py-2.5 text-xs text-slate-400 transition-colors hover:bg-white/[0.02] hover:text-slate-200 sm:px-4">
                <span>+{recs.length - top.length} more in the full report</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </li>
          )}
        </ul>
      ) : (
        <div className="flex items-center gap-3 px-3 py-4 text-sm text-slate-400 sm:px-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-500/20"><Sparkles className="h-4 w-4" /></span>
          No concerns. The squad looks in good shape.
        </div>
      )}
    </Panel>
  );
}
