// FM-Lite · ui/screens/NewGame.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { Crest } from '../graphics.jsx';
import { FolderOpen, Globe, Hourglass, Star, Trophy, Upload, UserCog } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { CONFIG, DIVISION_NAMES, LEAGUE_NATIONS, NATIONS, WORLDS, divNation, divTier, nationDivs } from '../../game/config.js';
import { Persistence } from '../../game/persistence.js';
import { DATABASE_ACCEPT, mergedSeeds, readDatabaseFile } from '../../game/systems/database.js';
import { clamp, formatMoney, round1k } from '../../game/utils.js';
import { Btn, Segmented } from '../primitives.jsx';



/* ---------- new game ---------- */

export function NewGameScreen({ dispatch, notify, cloud }) {
  const fileRef = useRef(null);
  const dbRef = useRef(null);
  const [db, setDb] = useState(null);
  const [world, setWorld] = useState('big');
  const [nation, setNation] = useState('RSA');
  const worldDivs = WORLDS[world].divisions;
  const nations = LEAGUE_NATIONS.filter((n) => nationDivs(n).some((div) => worldDivs.includes(div)));
  const shownNation = nations.includes(nation) ? nation : nations[0];
  const seeds = useMemo(() => mergedSeeds(db), [db]);
  const clubCount = seeds.filter((c) => c && worldDivs.includes(c.division)).length;
  const bigLeagues = seeds.some((c, i, all) => c && worldDivs.includes(c.division) && all.filter((x) => x && x.division === c.division).length > 10);
  const onDb = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    readDatabaseFile(file).then((parsed) => { setDb(parsed); notify(`Database loaded: ${parsed.clubs.length} clubs, ${parsed.clubs.reduce((t, c) => t + (c.players ? c.players.length : 0), 0)} players. Pick your club to start.`, 'success'); })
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
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-400"><Trophy className="h-6 w-6" /><span className="text-xs font-bold uppercase tracking-[0.3em]">FM-Lite</span></div>
            <h1 className="mt-2 text-3xl font-bold">Choose your club</h1>
            <p className="mt-1 text-sm text-slate-400">{nations.length} countries, {worldDivs.length} leagues and {clubCount} clubs. Bigger clubs have stronger squads and budgets, and higher expectations. {bigLeagues ? 'Between each pair of tiers, two or three go up and down every season (three between leagues of 16+ clubs), and big leagues play midweek rounds too.' : 'Between each pair of tiers, two go up and two go down every season.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {cloud && cloud.checking && (
              <span className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-400"><Hourglass className="h-4 w-4 animate-pulse" /> Checking for a cloud save…</span>
            )}
            {cloud && cloud.available && cloud.meta && (
              <Btn variant="primary" onClick={() => cloud.loadNow().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); notify('Cloud save loaded.', 'success'); } })}>
                <FolderOpen className="h-4 w-4" /> Continue cloud save ({cloud.meta.club}, S{cloud.meta.season} D{cloud.meta.day})
              </Btn>
            )}
            {cloud && cloud.available && cloud.backupMeta && (
              <Btn onClick={() => cloud.loadBackup().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); notify('Cloud backup loaded.', 'success'); } })}>
                <Hourglass className="h-4 w-4" /> Cloud backup ({cloud.backupMeta.club}, S{cloud.backupMeta.season} D{cloud.backupMeta.day})
              </Btn>
            )}
            {hasManual && (
              <Btn onClick={() => { const s = Persistence.load(CONFIG.SAVE_KEY_MANUAL); if (s) dispatch({ type: 'LOAD_STATE', payload: { state: s } }); }}>
                <FolderOpen className="h-4 w-4" /> Load save
              </Btn>
            )}
            <Btn onClick={() => fileRef.current && fileRef.current.click()}><Upload className="h-4 w-4" /> Import save</Btn>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
            <Btn onClick={() => dbRef.current && dbRef.current.click()} title="Start with your own club names, colours and squads"><UserCog className="h-4 w-4" /> {db ? 'Change database' : 'Load database'}</Btn>
            <input ref={dbRef} type="file" accept={DATABASE_ACCEPT} className="hidden" onChange={onDb} />
          </div>
        </div>
        {db && (
          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
            <UserCog className="h-4 w-4 text-emerald-300" />
            <span className="flex-1">Custom database loaded: {db.clubs.length} clubs, {db.clubs.reduce((t, c) => t + (c.players ? c.players.length : 0), 0)} players. Pick your club below.</span>
            <Btn size="sm" variant="ghost" onClick={() => setDb(null)}>Use default clubs</Btn>
          </div>
        )}
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
          <Globe className="h-4 w-4 text-emerald-400" />
          <span className="text-sm font-semibold">World</span>
          <Segmented options={['World', 'Big', 'Classic']} value={WORLDS[world].label} onChange={(v) => setWorld(v === 'World' ? 'world' : v === 'Big' ? 'big' : 'classic')} />
          <span className="text-xs text-slate-400">{world === 'world'
            ? `Everything: ${LEAGUE_NATIONS.length} countries, ${WORLDS.world.divisions.length} leagues, ${seeds.filter((c) => c && WORLDS.world.divisions.includes(c.division)).length} clubs, including League Two, Scotland, Belgium, Türkiye, MLS, Liga MX, Japan, Saudi Arabia, Egypt and Morocco (real club names, generated squads). The biggest world: days take longer to play.`
            : world === 'big'
            ? `The classic 10 countries: ${WORLDS.big.divisions.length} leagues, ${seeds.filter((c) => c && WORLDS.big.divisions.includes(c.division)).length} clubs. Leagues outside your country play Quick results (change it any time in League detail).`
            : 'The original world: South Africa and England, 4 leagues, 40 clubs.'}</span>
        </div>
        {nations.length > 1 && (
          <div className="mb-5 flex flex-wrap gap-1.5">
            {nations.map((n) => (
              <button key={n} type="button" onClick={() => setNation(n)}
                className={`rounded-full border px-3 py-1 text-sm transition ${n === shownNation ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                {NATIONS[n].flag} {NATIONS[n].name}
              </button>
            ))}
          </div>
        )}
        {nationDivs(shownNation).filter((div) => worldDivs.includes(div)).map((div) => (
        <div key={div} className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-400">{NATIONS[divNation(div)].name} · {DIVISION_NAMES[div]}{divTier(div) >= 2 ? ' · the tougher challenge' : ''}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {seeds.map((c, i) => ({ c, i })).filter(({ c }) => c && c.division === div).map(({ c, i }) => {
            const stars = clamp(Math.round((c.rep - 43) / 8), 1, 5);
            return (
              <button key={`${i}-${c.name}`} type="button" onClick={() => dispatch({ type: 'NEW_GAME', payload: { clubIndex: i, db, world } })}
                className="group rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left transition hover:border-emerald-500/60 hover:bg-slate-900">
                <div className="flex items-center gap-3">
                  <Crest club={c} className="h-10 w-10"><span className="flex h-10 w-10 items-center justify-center rounded-lg text-xs font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
                  <div>
                    <div className="font-semibold">{c.name}</div>
                    <div className="mt-0.5 flex">{Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-3.5 w-3.5 ${k < stars ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`} />)}</div>
                  </div>
                </div>
                <div className="mt-3 flex justify-between text-xs text-slate-400">
                  <span>Budget {formatMoney(round1k(c.rep * c.rep * 600))}</span>
                  <span className="text-emerald-400 opacity-0 transition group-hover:opacity-100">Manage →</span>
                </div>
              </button>
            );
          })}
        </div>
        </div>
        ))}
      </div>
    </div>
  );
}
