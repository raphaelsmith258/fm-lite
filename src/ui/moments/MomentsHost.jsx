// FM-Lite · ui/moments/MomentsHost.jsx — shows each new big moment once (2.52). See moments.js.
import React, { useEffect, useMemo, useState } from 'react';
import { markSeen, momentsOf, seenFor } from './moments.js';
import { MilestoneCard, MomentScene } from './MomentScene.jsx';

const ORDER = { trophy: 0, title: 1, promoted: 2, relegated: 3, milestone: 4 };

export function MomentsHost({ state, blocked, ui }) {
  const gameId = (state.meta && state.meta.gameId) || 'game';
  const all = useMemo(() => momentsOf(state), [state]);
  const [seen, setSeen] = useState(() => seenFor(gameId));
  useEffect(() => {
    // First time this career is opened on this computer: what has already happened counts as seen.
    const s = seenFor(gameId);
    if (!s) { markSeen(gameId, all.map((m) => m.key)); setSeen(seenFor(gameId) || []); } else setSeen(s);
  }, [gameId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!seen || blocked) return null;
  const next = all.filter((m) => !seen.includes(m.key)).sort((a, b) => ORDER[a.type] - ORDER[b.type])[0];
  if (!next) return null;
  const close = () => { markSeen(gameId, [next.key]); setSeen((s) => [...(s || []), next.key]); };
  return next.type === 'milestone' ? <MilestoneCard key={next.key} moment={next} onClose={close} /> : <MomentScene key={next.key} moment={next} onClose={close} ui={ui} />;
}
