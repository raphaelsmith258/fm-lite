// FM-Lite · ui/panels/Editor.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { Crest } from '../graphics.jsx';
import { attrScale100, showAttr } from '../attrDisplay.js';
import { Check, Download, Upload, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CONFIG, NATIONS, POSITIONS, divShort } from '../../game/config.js';
import { ATTRS, ATTR_GROUPS, ROLE_WEIGHTS, attrTone, ovrFromAttrs } from '../../game/engine/match.js';
import { Persistence } from '../../game/persistence.js';
import { getSquad } from '../../game/selectors.js';
import { DATABASE_ACCEPT, exportDatabase, exportDatabaseXlsx, readDatabaseFile } from '../../game/systems/database.js';
import { clamp } from '../../game/utils.js';
import { Btn, Modal, PosBadge, Segmented } from '../primitives.jsx';



/* ---------- editor ---------- */

export function EditorModal({ state, dispatch, ui, onClose }) {
  const [tab, setTab] = useState('Players');
  const [clubId, setClubId] = useState(state.userClubId);
  const [playerId, setPlayerId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [clubDraft, setClubDraft] = useState(null);
  const [squads, setSquads] = useState(false);
  const [pendingDb, setPendingDb] = useState(null);
  const [newPos, setNewPos] = useState('MID');
  const fileRef = useRef(null);
  const clubs = Object.values(state.clubs).sort((a, b) => (a.division || 1) - (b.division || 1) || a.name.localeCompare(b.name));
  const club = state.clubs[clubId];
  const squad = getSquad(state, clubId).slice().sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || b.ovr - a.ovr);
  const pl = playerId ? state.players[playerId] : null;
  const lastAdded = useRef(state.editorLastAdded);
  useEffect(() => {
    if (state.editorLastAdded && state.editorLastAdded !== lastAdded.current && state.players[state.editorLastAdded]) {
      lastAdded.current = state.editorLastAdded;
      const np = state.players[state.editorLastAdded];
      setPlayerId(np.id);
      setDraft({ id: np.id, name: np.name, age: np.age, position: np.position, potential: np.potential, at: np.at.slice(), atx: np.atx ? np.atx.slice() : null });
    }
  }, [state.editorLastAdded, state.players]);
  const selectPlayer = (p) => { setPlayerId(p.id); setDraft({ id: p.id, name: p.name, age: p.age, position: p.position, potential: p.potential, at: p.at.slice(), atx: p.atx ? p.atx.slice() : null }); };
  const selectClub = (c) => { setClubId(c.id); setClubDraft({ name: c.name, short: c.short, primary: c.primary, secondary: c.secondary, reputation: c.reputation }); setPlayerId(null); setDraft(null); };
  const draftOvr = draft ? ovrFromAttrs(draft.at, draft.position) : 0;
  const min = clubId === state.userClubId ? CONFIG.MIN_SQUAD : CONFIG.AI_MIN_SQUAD;
  const input = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm';
  const onFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    readDatabaseFile(file).then((db) => setPendingDb(db)).catch((err) => ui.notify(err.message || 'Could not read that file.', 'error'));
  };
  return (
    <Modal title="Editor" onClose={onClose} wide>
      <div className="space-y-3">
        <Segmented size="sm" options={['Players', 'Clubs', 'Database']} value={tab} onChange={setTab} />

        {tab === 'Players' && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
            <div className="space-y-2">
              <select value={clubId} onChange={(e) => { setClubId(e.target.value); setPlayerId(null); setDraft(null); }} className={input}>
                {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}{c.id === state.userClubId ? ' (you)' : ''}</option>)}
              </select>
              <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-800 lg:max-h-[460px]">
                {squad.map((p) => (
                  <button key={p.id} type="button" onClick={() => selectPlayer(p)}
                    className={`flex w-full items-center gap-2 border-b border-slate-800/60 px-2 py-1.5 text-left text-sm hover:bg-slate-800/50 ${p.id === playerId ? 'bg-emerald-500/10' : ''}`}>
                    <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-xs text-slate-400">{p.age}</span><span className="w-6 text-right text-xs font-bold tabular-nums">{p.ovr}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <select value={newPos} onChange={(e) => setNewPos(e.target.value)} className={`${input} w-24`}>{POSITIONS.map((x) => <option key={x}>{x}</option>)}</select>
                <Btn size="sm" disabled={club.playerIds.length >= CONFIG.MAX_SQUAD} onClick={() => dispatch({ type: 'ADD_PLAYER', payload: { clubId, position: newPos } })}><UserPlus className="h-4 w-4" /> Add player</Btn>
              </div>
            </div>

            {draft && pl ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="col-span-2"><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Name</span><input value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={input} /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Age</span><input type="number" min={15} max={42} value={draft.age} onChange={(e) => setDraft({ ...draft, age: e.target.value })} className={input} /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Position</span><select value={draft.position} onChange={(e) => setDraft({ ...draft, position: e.target.value })} className={input}>{POSITIONS.map((x) => <option key={x}>{x}</option>)}</select></label>
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-sm">
                  <span>OVR <span className="text-lg font-black tabular-nums text-emerald-300">{draftOvr}</span></span>
                  <span className="text-xs text-slate-400">(worked out from the attributes)</span>
                  <label className="ml-auto flex items-center gap-2">Potential <input type="number" min={draftOvr} max={99} value={draft.potential} onChange={(e) => setDraft({ ...draft, potential: e.target.value })} className="w-16 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm" /></label>
                </div>
                <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
                  {Object.keys(ATTR_GROUPS).map((g) => (
                    <div key={g}>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{ATTR_GROUPS[g]}</div>
                      {ATTRS.map(([key, label, grp], i) => (grp !== g ? null : (
                        <label key={key} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                          <span className={`truncate ${ROLE_WEIGHTS[draft.position][key] ? 'text-slate-100' : 'text-slate-400'}`}>{label}</span>
                          <input type="number" min={1} max={attrScale100() ? 99 : 20} value={showAttr(draft, i)}
                            onChange={(e) => {
                              // 2.42: on the 1–100 scale the exact value is kept (atx); the game uses value / 5.
                              const at = draft.at.slice();
                              const atx = draft.atx ? draft.atx.slice() : draft.at.map((_, k) => showAttr(draft, k));
                              if (attrScale100()) { const n = clamp(Math.round(Number(e.target.value) || 1), 1, 99); atx[i] = n; at[i] = clamp(Math.round(n / 5), 1, 20); }
                              else { at[i] = clamp(Math.round(Number(e.target.value) || 1), 1, 20); atx[i] = null; }
                              setDraft({ ...draft, at, atx });
                            }}
                            className={`w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right text-sm font-bold tabular-nums ${attrTone(draft.at[i])}`} />
                        </label>
                      )))}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
                  <Btn variant="danger" disabled={club.playerIds.length <= min || !!pl.loan} title={club.playerIds.length <= min ? `Squad can't go below ${min}` : ''}
                    onClick={() => { dispatch({ type: 'DELETE_PLAYER', payload: { playerId: pl.id } }); setPlayerId(null); setDraft(null); ui.notify(`${pl.name} removed.`); }}>Delete</Btn>
                  <Btn variant="primary" onClick={() => { dispatch({ type: 'EDIT_PLAYER', payload: { playerId: pl.id, patch: draft } }); ui.notify(`${draft.name} saved (OVR ${draftOvr}).`, 'success'); }}><Check className="h-4 w-4" /> Save player</Btn>
                </div>
              </div>
            ) : <p className="self-center text-sm text-slate-400">Pick a player to edit his name, age, position and attributes, or add a new one.</p>}
          </div>
        )}

        {tab === 'Clubs' && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-800 lg:max-h-[460px]">
              {clubs.map((c) => (
                <button key={c.id} type="button" onClick={() => selectClub(c)}
                  className={`flex w-full items-center gap-2 border-b border-slate-800/60 px-2 py-1.5 text-left text-sm hover:bg-slate-800/50 ${c.id === clubId && clubDraft ? 'bg-emerald-500/10' : ''}`}>
                  <Crest club={c} className="h-6 w-8"><span className="flex h-6 w-8 items-center justify-center rounded text-[10px] font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span><span className="text-[11px] text-slate-500">{divShort(c.division || 1)}</span>
                </button>
              ))}
            </div>
            {clubDraft ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-14 items-center justify-center rounded-lg text-sm font-black" style={{ backgroundColor: clubDraft.primary, color: clubDraft.secondary }}>{clubDraft.short || '—'}</span>
                  <span className="text-lg font-semibold">{clubDraft.name}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="col-span-2"><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Club name</span><input value={clubDraft.name} maxLength={40} onChange={(e) => setClubDraft({ ...clubDraft, name: e.target.value })} className={input} /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Short name</span><input value={clubDraft.short} maxLength={4} onChange={(e) => setClubDraft({ ...clubDraft, short: e.target.value.toUpperCase() })} className={input} /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Reputation</span><input type="number" min={40} max={95} value={clubDraft.reputation} onChange={(e) => setClubDraft({ ...clubDraft, reputation: e.target.value })} className={input} /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Main colour</span><input type="color" value={clubDraft.primary} onChange={(e) => setClubDraft({ ...clubDraft, primary: e.target.value })} className="h-9 w-full rounded-md border border-slate-700 bg-slate-950" /></label>
                  <label><span className="mb-0.5 block text-[11px] uppercase tracking-wider text-slate-400">Second colour</span><input type="color" value={clubDraft.secondary} onChange={(e) => setClubDraft({ ...clubDraft, secondary: e.target.value })} className="h-9 w-full rounded-md border border-slate-700 bg-slate-950" /></label>
                </div>
                <p className="text-xs text-slate-500">Reputation affects crowds, the board's expectations and which players want to join. Divisions can only be changed when starting a new game from a database file.</p>
                <div className="flex justify-end"><Btn variant="primary" onClick={() => { dispatch({ type: 'EDIT_CLUB', payload: { clubId, patch: clubDraft } }); ui.notify(`${clubDraft.name} saved.`, 'success'); }}><Check className="h-4 w-4" /> Save club</Btn></div>
              </div>
            ) : <p className="self-center text-sm text-slate-400">Pick a club to rename it and change its colours.</p>}
          </div>
        )}

        {tab === 'Database' && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-slate-800 p-3">
              <div className="font-semibold">Export database</div>
              <p className="mt-0.5 text-xs text-slate-400">Downloads every club and player (with attributes) as a file you can edit in any text editor, keep, or share with friends.</p>
              <Btn className="mt-2" onClick={() => Persistence.download('fm-lite-database.json', JSON.stringify(exportDatabase(state), null, 1)).then((r) => { if (r === 'failed') ui.notify('Downloads are not available here.', 'error'); })}><Download className="h-4 w-4" /> Export database</Btn>
              <Btn className="mt-2 ml-2" onClick={() => exportDatabaseXlsx(state).then((blob) => Persistence.downloadBlob('fm-lite-database.xlsx', blob)).then((r) => { if (r === 'failed') ui.notify('Downloads are not available here.', 'error'); }).catch(() => ui.notify('Could not create the spreadsheet.', 'error'))}><Download className="h-4 w-4" /> Export as spreadsheet (.xlsx)</Btn>
            </div>
            <div className="rounded-lg border border-slate-800 p-3">
              <div className="font-semibold">Import database into this game</div>
              <p className="mt-0.5 text-xs text-slate-400">Applies club names, short names, colours and reputation. Tick the box to also replace squads with the file's players: this resets those players' stats and history. Or use <span className="text-slate-200">Update player details only</span> to bring in real positions, nationalities and exact attributes for the players you already have, keeping all their progress.</p>
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={squads} onChange={(e) => setSquads(e.target.checked)} /> Also replace squads</label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Btn onClick={() => fileRef.current && fileRef.current.click()}><Upload className="h-4 w-4" /> Choose file</Btn>
                <input ref={fileRef} type="file" accept={DATABASE_ACCEPT} className="hidden" onChange={onFile} />
                {pendingDb && (
                  <>
                    <span className="text-xs text-slate-300">{pendingDb.clubs.length} clubs, {pendingDb.clubs.reduce((t, c) => t + (c.players ? c.players.length : 0), 0)} players found.</span>
                    <Btn variant="primary" onClick={() => { dispatch({ type: 'IMPORT_DATABASE', payload: { db: pendingDb, squads } }); setPendingDb(null); ui.notify('Database imported.', 'success'); }}>Apply</Btn>
                    <Btn onClick={() => { dispatch({ type: 'REFRESH_PLAYER_DETAILS', payload: { db: pendingDb } }); setPendingDb(null); ui.notify('Player details updated: see your inbox.', 'success'); }}>Update player details only</Btn>
                  </>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500">To start a whole new career with your database (including which clubs are in which division), use <span className="text-slate-300">Load database</span> on the club selection screen.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}


export const NATION_COLOURS = { RSA: ['#007a4d', '#ffb612'], ENG: ['#f8fafc', '#cf142b'], NGA: ['#008751', '#f8fafc'], GHA: ['#006b3f', '#fcd116'], BRA: ['#009c3b', '#ffdf00'], ARG: ['#74acdf', '#f8fafc'], ESP: ['#aa151b', '#f1bf00'], FRA: ['#0055a4', '#f8fafc'], GER: ['#000000', '#ffce00'], POR: ['#006600', '#ffffff'], NED: ['#ae1c28', '#f8fafc'], ITA: ['#008c45', '#f8fafc'] };
/** Small nation badge (flag emojis don't display on Windows). */
export function NationTag({ code }) {
  const [bg, fg] = NATION_COLOURS[code] || ['#334155', '#f8fafc'];
  return <span className="inline-flex shrink-0 items-center rounded px-1 text-[10px] font-black leading-4 tracking-wide" style={{ backgroundColor: bg, color: fg }} title={NATIONS[code] ? NATIONS[code].name : code}>{code}</span>;
}
