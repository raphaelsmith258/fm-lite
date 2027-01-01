// FM-Lite · ui/screens/NewGame.jsx — title screen and the new-career flow (2.53: world → club → manager →
// building the world in the background). See ARCHITECTURE.md.
import { ArrowLeft, Building2, Check, ChevronRight, Globe, Star, Target, Trophy, UserCog, Users, Wallet } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG, DIVISION_NAMES, LEAGUE_NATIONS, NATIONS, WORLDS, divNation, divTier, nationDivs } from '../../game/config.js';
import { Persistence } from '../../game/persistence.js';
import { DATABASE_ACCEPT, mergedSeeds, readDatabaseFile } from '../../game/systems/database.js';
import { clamp, formatMoney, round1k } from '../../game/utils.js';
import { Logo, StadiumBackdrop, TitleScreen } from '../front/TitleScreen.jsx';
import { Crest } from '../graphics.jsx';
import { Btn } from '../primitives.jsx';
import { runInBackground } from '../shell/simClient.js';
import { markFreshCareer } from '../tutorial/tutorial.js';

const TIPS = [
  'Press the Continue button (or Space) to move to the next event. The game stops for anything that needs you.',
  'The Data Hub (Squad → Data Hub) shows whether your results match your performances.',
  'Use the second XI for cup games: set it once on the Tactics screen and the assistant picks it for you.',
  'Players train into new positions in Training. Mirror moves (LW ↔ RW) are the quickest to learn.',
  'Scout before you buy: a player\'s attributes are only exact once your scouts know him well.',
  'Fan mood rises with wins, derbies and good signings, and the board listens to the fans.',
  'Give a half-time team talk that suits the score. The assistant suggests one each match.',
  'Put your own badges and player photos in Documents\\FM-Lite\\Graphics (Game menu → Graphics).',
  'Loan out young players to get them games. They grow faster when they play.',
  'Big moments get their own scene. Win something and lift the trophy yourself.',
];

/** The budget a new career will give this club (database Budget, otherwise the game's curve at real-world money). */
const budgetOf = (c) => (c.budget ? round1k(c.budget) : round1k(c.rep * c.rep * 600 * 10 * Math.max(0.35, (c.rep / 75) ** 4)));
const starsOf = (c) => clamp(Math.round((c.rep - 43) / 8), 1, 5);

function StepBar({ step }) {
  const steps = ['World', 'Club', 'Manager'];
  const i = steps.indexOf(step);
  return (
    <div className="flex items-center gap-2 text-[12px]">
      {steps.map((s, k) => (
        <React.Fragment key={s}>
          {k > 0 && <span className={`h-px w-6 ${k <= i ? 'bg-emerald-400' : 'bg-white/15'}`} />}
          <span className={`flex items-center gap-1.5 ${k === i ? 'font-bold text-white' : k < i ? 'text-emerald-300' : 'text-slate-500'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${k < i ? 'bg-emerald-400 text-emerald-950' : k === i ? 'bg-white text-slate-950' : 'bg-white/10 text-slate-400'}`}>{k < i ? <Check className="h-3 w-3" /> : k + 1}</span>
            {s}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
}

function Shell({ step, onBack, children, right }) {
  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-100">
      <StadiumBackdrop />
      <div className="relative mx-auto max-w-6xl px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            {onBack && <button type="button" onClick={onBack} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.06] text-slate-200 ring-1 ring-white/10 hover:bg-white/[0.12]" aria-label="Back"><ArrowLeft className="h-4 w-4" /></button>}
            <Logo size="sm" />
            <StepBar step={step} />
          </div>
          {right}
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- step 1: world ---------- */

function WorldStep({ world, setWorld, seeds, db, onDb, clearDb, onNext, onBack }) {
  const cards = ['world', 'big', 'classic'].map((id) => {
    const divs = WORLDS[id].divisions;
    const clubs = seeds.filter((c) => c && divs.includes(c.division)).length;
    const nations = LEAGUE_NATIONS.filter((n) => nationDivs(n).some((d) => divs.includes(d))).length;
    const blurb = id === 'world' ? 'Every league in the game, from Europe to the Americas, Japan, Saudi Arabia and North Africa. The biggest world: days take longer to play.'
      : id === 'big' ? 'The ten classic football countries. Leagues outside your own play quick results to keep things fast.'
        : 'The original small world: South Africa and England, four leagues. Quick and focused.';
    return { id, label: WORLDS[id].label, divs: divs.length, clubs, nations, blurb };
  });
  return (
    <Shell step="World" onBack={onBack}>
      <h1 className="fmt-in text-3xl font-black text-white sm:text-4xl">Choose your world</h1>
      <p className="fmt-in mt-1 text-sm text-slate-300">How big should the football world around you be?</p>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {cards.map((c, i) => (
          <button key={c.id} type="button" onClick={() => setWorld(c.id)} data-testid={`world-${c.id}`}
            className={`fmt-in rounded-2xl p-5 text-left transition ${world === c.id ? 'bg-emerald-500/15 ring-2 ring-emerald-400' : 'bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.08]'}`} style={{ animationDelay: `${0.05 * i}s` }}>
            <div className="flex items-center justify-between"><span className="text-xl font-black text-white">{c.label}</span>{world === c.id && <Check className="h-5 w-5 text-emerald-300" />}</div>
            <div className="mt-3 flex gap-4 text-[13px] text-slate-300"><span><b className="text-white">{c.nations}</b> countries</span><span><b className="text-white">{c.divs}</b> leagues</span><span><b className="text-white">{c.clubs}</b> clubs</span></div>
            <p className="mt-2 text-[12.5px] leading-snug text-slate-400">{c.blurb}</p>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
        <UserCog className="h-5 w-5 text-emerald-300" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-white">{db ? 'Your database is loaded' : 'Using the built-in clubs'}</div>
          <div className="text-[12.5px] text-slate-400">{db ? `${db.clubs.length} clubs and ${db.clubs.reduce((t, c) => t + (c.players ? c.players.length : 0), 0)} players with real squads, stadiums and budgets.` : 'Load your FM-Lite database (.xlsx) for real squads, stadiums and budgets.'}</div>
        </div>
        <Btn onClick={onDb}>{db ? 'Change database' : 'Load database'}</Btn>
        {db && <Btn variant="ghost" onClick={clearDb}>Use built-in clubs</Btn>}
      </div>
      <div className="mt-6 flex justify-end"><Btn variant="primary" onClick={onNext} data-testid="world-next">Choose your club <ChevronRight className="h-4 w-4" /></Btn></div>
    </Shell>
  );
}

/* ---------- step 2: club ---------- */

function expectationFor(c, seeds) {
  const league = seeds.filter((x) => x && x.division === c.division).sort((a, b) => b.rep - a.rep);
  const rank = league.findIndex((x) => x.name === c.name) + 1;
  const n = league.length || 1;
  if (rank <= Math.max(1, Math.round(n * 0.12))) return { text: 'Win the league', tone: 'text-amber-300' };
  if (rank <= Math.round(n * 0.35)) return { text: 'Push for the top places', tone: 'text-emerald-300' };
  if (rank <= Math.round(n * 0.7)) return { text: 'A solid mid-table finish', tone: 'text-sky-300' };
  return { text: 'Stay up', tone: 'text-rose-300' };
}

function ClubPreview({ c, seeds, db, onNext }) {
  if (!c) return <div className="rounded-2xl bg-white/[0.03] p-6 text-center text-sm text-slate-400 ring-1 ring-white/10">Pick a club to see the details.</div>;
  const exp = expectationFor(c, seeds);
  const dbClub = db && db.clubs.find((x) => x.name === c.name);
  const stars = (dbClub && dbClub.players ? dbClub.players : []).slice().sort((a, b) => b.ovr - a.ovr).slice(0, 5);
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-white/10" data-testid="club-preview">
      <div className="relative p-5" style={{ background: `linear-gradient(140deg, ${c.primary}, ${c.primary}aa 45%, rgba(2,6,23,0.9))` }}>
        <div className="flex items-center gap-4">
          <Crest club={c} className="h-20 w-20"><span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-black/20 text-2xl font-black ring-2 ring-white/30" style={{ color: c.secondary }}>{c.short}</span></Crest>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">{NATIONS[divNation(c.division)].flag} {DIVISION_NAMES[c.division]}</div>
            <div className="text-2xl font-black leading-tight text-white">{c.name}</div>
            <div className="mt-1 flex">{Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-4 w-4 ${k < starsOf(c) ? 'fill-amber-300 text-amber-300' : 'text-white/30'}`} />)}</div>
          </div>
        </div>
      </div>
      <div className="space-y-3 bg-slate-950/80 p-5">
        <div className="grid grid-cols-2 gap-2 text-[13px]">
          <div className="rounded-xl bg-white/[0.04] p-3"><div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400"><Wallet className="h-3.5 w-3.5" />Budget</div><div className="mt-0.5 font-bold text-white">{formatMoney(budgetOf(c))}</div></div>
          <div className="rounded-xl bg-white/[0.04] p-3"><div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400"><Target className="h-3.5 w-3.5" />Board wants</div><div className={`mt-0.5 font-bold ${exp.tone}`}>{exp.text}</div></div>
          {c.stadium && <div className="col-span-2 rounded-xl bg-white/[0.04] p-3"><div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400"><Building2 className="h-3.5 w-3.5" />Stadium</div><div className="mt-0.5 font-bold text-white">{c.stadium}{c.capacity ? <span className="font-normal text-slate-400"> · {c.capacity.toLocaleString()}</span> : ''}</div></div>}
        </div>
        {stars.length > 0 && (
          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Users className="h-3.5 w-3.5" />Key players</div>
            <ul className="space-y-1">{stars.map((p) => <li key={p.name} className="flex items-center gap-2 text-[13px]"><span className="w-7 rounded bg-white/[0.06] text-center font-bold tabular-nums text-white">{p.ovr}</span><span className="flex-1 truncate text-slate-100">{p.name}</span><span className="text-slate-500">{p.position}{p.age ? ` · ${p.age}` : ''}</span></li>)}</ul>
          </div>
        )}
        <p className="text-[12px] text-slate-400">{divTier(c.division) >= 2 ? 'A lower-league job: smaller budget, and the chance to build something.' : starsOf(c) >= 4 ? 'A big club: the money to compete, and pressure to win now.' : 'A real test: make the most of what you have.'}</p>
        <Btn variant="primary" className="w-full" onClick={onNext} data-testid="club-next">Manage {c.name} <ChevronRight className="h-4 w-4" /></Btn>
      </div>
    </div>
  );
}

function ClubStep({ world, seeds, db, pick, setPick, onNext, onBack }) {
  const worldDivs = WORLDS[world].divisions;
  const nations = LEAGUE_NATIONS.filter((n) => nationDivs(n).some((div) => worldDivs.includes(div)));
  const [nation, setNation] = useState(() => (pick !== null && seeds[pick] ? divNation(seeds[pick].division) : nations.includes('ENG') ? 'ENG' : nations[0]));
  const shown = nations.includes(nation) ? nation : nations[0];
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const sel = pick !== null ? seeds[pick] : null;
  return (
    <Shell step="Club" onBack={onBack}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-black text-white sm:text-4xl">Choose your club</h1>
              <p className="mt-1 text-sm text-slate-300">Bigger clubs have more money, and higher expectations.</p>
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clubs…" className="w-48 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-1.5 text-sm text-slate-100 placeholder-slate-500" />
          </div>
          {!query && nations.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {nations.map((n) => (
                <button key={n} type="button" onClick={() => setNation(n)} className={`rounded-full px-3 py-1 text-sm transition ${n === shown ? 'bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400' : 'bg-white/[0.04] text-slate-300 ring-1 ring-white/10 hover:bg-white/[0.08]'}`}>{NATIONS[n].flag} {NATIONS[n].name}</button>
              ))}
            </div>
          )}
          {(query ? worldDivs : nationDivs(shown).filter((d) => worldDivs.includes(d))).map((div) => {
            const list = seeds.map((c, i) => ({ c, i })).filter(({ c }) => c && c.division === div && (!query || c.name.toLowerCase().includes(query)));
            if (!list.length) return null;
            return (
              <div key={div} className="mt-5">
                <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{NATIONS[divNation(div)].flag} {DIVISION_NAMES[div]}{divTier(div) >= 2 ? ' · the tougher challenge' : ''}</h2>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map(({ c, i }) => (
                    <button key={`${i}-${c.name}`} type="button" onClick={() => setPick(i)} onDoubleClick={() => { setPick(i); onNext(true); }}
                      className={`flex items-center gap-3 rounded-xl p-3 text-left transition ${pick === i ? 'bg-emerald-500/15 ring-2 ring-emerald-400' : 'bg-white/[0.04] ring-1 ring-white/[0.08] hover:bg-white/[0.08]'}`}>
                      <Crest club={c} className="h-10 w-10"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-white">{c.name}</span>
                        <span className="mt-0.5 flex">{Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-3 w-3 ${k < starsOf(c) ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`} />)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start"><ClubPreview c={sel} seeds={seeds} db={db} onNext={onNext} /></div>
      </div>
    </Shell>
  );
}

/* ---------- step 3: manager ---------- */

function ManagerStep({ club, world, name, setName, onStart, onBack }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  return (
    <Shell step="Manager" onBack={onBack}>
      <div className="mx-auto max-w-lg">
        <h1 className="fmt-in text-3xl font-black text-white sm:text-4xl">Who's the new manager?</h1>
        <p className="fmt-in mt-1 text-sm text-slate-300">Your name is used by the press, the fans and the board.</p>
        <input ref={ref} value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} onKeyDown={(e) => { if (e.key === 'Enter') onStart(); }} placeholder="Your name" data-testid="manager-name"
          className="mt-5 w-full rounded-xl border border-white/15 bg-slate-950/70 px-4 py-3 text-lg font-semibold text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none" />
        <div className="mt-5 overflow-hidden rounded-2xl ring-1 ring-white/10" style={{ background: `linear-gradient(120deg, ${club.primary}77, rgba(2,6,23,0.85) 60%)` }}>
          <div className="flex items-center gap-4 p-4">
            <Crest club={club} className="h-14 w-14"><span className="flex h-14 w-14 items-center justify-center rounded-xl text-base font-black" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
            <div className="min-w-0 text-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">Your first job</div>
              <div className="text-lg font-black text-white">{club.name}</div>
              <div className="text-white/70">{DIVISION_NAMES[club.division]} · {WORLDS[world].label} world · {formatMoney(budgetOf(club))} budget</div>
            </div>
          </div>
        </div>
        <Btn variant="primary" className="mt-5 w-full py-3 text-base" onClick={onStart} data-testid="start-career"><Trophy className="h-5 w-5" /> Start career</Btn>
      </div>
    </Shell>
  );
}

/* ---------- building the world ---------- */

function BuildingScreen({ club, error }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => { const t = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 4500); return () => clearInterval(t); }, []);
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 text-slate-100" data-testid="building">
      <StadiumBackdrop tint={club.primary} />
      <div className="relative w-full max-w-md px-6 text-center">
        <Crest club={club} className="mx-auto h-20 w-20"><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl text-xl font-black shadow-2xl ring-2 ring-white/20" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
        <h1 className="mt-5 text-2xl font-black text-white">Welcome to {club.name}</h1>
        <p className="mt-1 text-sm text-slate-400">{error ? 'Something went wrong while building the world.' : 'Building the world: clubs, squads, fixtures and finances…'}</p>
        {!error && (
          <div className="mx-auto mt-6 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/3 animate-[fmproc_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-emerald-400 to-teal-300" />
          </div>
        )}
        {error && <p className="mt-4 text-xs text-rose-300">{error}</p>}
        <div key={tip} className="fmt-in mx-auto mt-8 max-w-sm rounded-xl bg-white/[0.04] px-4 py-3 text-[13px] text-slate-300 ring-1 ring-white/10"><span className="font-bold text-emerald-300">Tip · </span>{TIPS[tip]}</div>
      </div>
    </div>
  );
}

/* ---------- the flow ---------- */

export function NewGameScreen({ dispatch, notify, cloud }) {
  const fileRef = useRef(null);
  const dbRef = useRef(null);
  const [step, setStep] = useState('title');
  const [db, setDb] = useState(null);
  const [world, setWorld] = useState('big');
  const [pick, setPick] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const seeds = useMemo(() => mergedSeeds(db), [db]);
  const onDb = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    readDatabaseFile(file).then((parsed) => { setDb(parsed); setPick(null); notify(`Database loaded: ${parsed.clubs.length} clubs, ${parsed.clubs.reduce((t, c) => t + (c.players ? c.players.length : 0), 0)} players.`, 'success'); })
      .catch((err) => notify(err.message || 'Could not read that file.', 'error'));
  };
  const hasManual = Persistence.has(CONFIG.SAVE_KEY_MANUAL);
  const onImport = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    Persistence.readFile(file)
      .then((state) => { dispatch({ type: 'LOAD_STATE', payload: { state } }); notify('Save imported.', 'success'); })
      .catch((err) => notify(err.message || 'Could not read that file.', 'error'));
    e.target.value = '';
  };
  // The chosen club must exist in the chosen world.
  useEffect(() => { if (pick !== null && (!seeds[pick] || !WORLDS[world].divisions.includes(seeds[pick].division))) setPick(null); }, [world, seeds, pick]);
  const start = () => {
    if (pick === null) return;
    setStep('building');
    setError('');
    const action = { type: 'NEW_GAME', payload: { clubIndex: pick, db, world } };
    // Built in the background worker so the screen keeps moving; the same reducer, so the same world.
    setTimeout(() => {
      runInBackground(null, action)
        .then((s) => {
          if (!s) throw new Error('No world was created.');
          if (name.trim()) s.manager = { ...(s.manager || {}), profile: { ...((s.manager && s.manager.profile) || { nation: null, age: 38 }), name: name.trim() } };
          if (s.meta && s.meta.gameId) markFreshCareer(s.meta.gameId); // 2.56: tour + Getting started for new careers
          dispatch({ type: 'LOAD_STATE', payload: { state: s } });
        })
        .catch((err) => { console.error(err); setError(String(err && err.message ? err.message : err)); setTimeout(() => setStep('manager'), 2500); });
    }, 60);
  };
  const inputs = (
    <>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
      <input ref={dbRef} type="file" accept={DATABASE_ACCEPT} className="hidden" onChange={onDb} />
    </>
  );
  if (step === 'title') {
    return (
      <>
        {inputs}
        <TitleScreen
          cloud={cloud}
          onCloud={cloud && cloud.available && cloud.meta ? () => cloud.loadNow().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); notify('Cloud save loaded.', 'success'); } }) : null}
          onNew={() => setStep('world')}
          onLoad={hasManual ? () => { const s = Persistence.load(CONFIG.SAVE_KEY_MANUAL); if (s) dispatch({ type: 'LOAD_STATE', payload: { state: s } }); } : null}
          onImport={() => fileRef.current && fileRef.current.click()}
        />
      </>
    );
  }
  if (step === 'world') return <>{inputs}<WorldStep world={world} setWorld={setWorld} seeds={seeds} db={db} onDb={() => dbRef.current && dbRef.current.click()} clearDb={() => { setDb(null); setPick(null); }} onNext={() => setStep('club')} onBack={() => setStep('title')} /></>;
  if (step === 'club') return <>{inputs}<ClubStep world={world} seeds={seeds} db={db} pick={pick} setPick={setPick} onNext={(force) => (force || pick !== null) && setStep('manager')} onBack={() => setStep('world')} /></>;
  if (step === 'manager' && pick !== null) return <ManagerStep club={seeds[pick]} world={world} name={name} setName={setName} onStart={start} onBack={() => setStep('club')} />;
  if (step === 'building' && pick !== null) return <BuildingScreen club={seeds[pick]} error={error} />;
  return null;
}
