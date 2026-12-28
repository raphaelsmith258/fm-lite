// FM-Lite · ui/screens/Social.jsx — the social media feed (2.51). See ARCHITECTURE.md and ui/social/feed.js.
import { BadgeCheck, Heart, Hash, MessageCircle, Repeat2, Smile, TrendingUp } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { fanLabel } from '../../game/systems/fans.js';
import { Crest } from '../graphics.jsx';
import { Panel, Segmented } from '../primitives.jsx';
import { buildFeed } from '../social/feed.js';

const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));
const initials = (name) => name.split(/[\s·]+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('');

function Avatar({ author }) {
  if (author.kind === 'fan' && author.club) {
    return (
      <Crest club={author.club} className="h-10 w-10">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[11px] font-black ring-1 ring-white/15" style={{ backgroundColor: author.color, color: author.text }}>{author.club.short}</span>
      </Crest>
    );
  }
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black ring-1 ring-white/15" style={{ backgroundColor: author.color, color: author.text }}>{initials(author.name)}</span>;
}

function RichText({ text }) {
  return <>{text.split(/(#[A-Za-z0-9_]+)/g).map((part, i) => (part.startsWith('#') ? <span key={i} className="text-sky-300">{part}</span> : <React.Fragment key={i}>{part}</React.Fragment>))}</>;
}

function ScoreCard({ c }) {
  return (
    <div className="mt-2 overflow-hidden rounded-xl ring-1 ring-white/10">
      <div className="bg-white/[0.04] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{c.comp} · {c.round} · Full-time</div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2.5">
        <span className="flex min-w-0 items-center justify-end gap-2"><span className="truncate text-right text-sm font-semibold text-white">{c.home.name}</span><Crest club={c.home} className="h-7 w-7"><span className="h-6 w-6 shrink-0 rounded-md ring-1 ring-white/20" style={{ backgroundColor: c.home.primary }} /></Crest></span>
        <span className="rounded-md bg-slate-950 px-2.5 py-1 text-lg font-black tabular-nums text-white">{c.hs}–{c.as}</span>
        <span className="flex min-w-0 items-center gap-2"><Crest club={c.away} className="h-7 w-7"><span className="h-6 w-6 shrink-0 rounded-md ring-1 ring-white/20" style={{ backgroundColor: c.away.primary }} /></Crest><span className="truncate text-sm font-semibold text-white">{c.away.name}</span></span>
      </div>
      {c.pens && <div className="pb-2 text-center text-[11px] text-amber-300">Penalties {c.pens.home}–{c.pens.away}</div>}
    </div>
  );
}

function PlayerCard({ c, ui }) {
  const p = c.player;
  return (
    <button type="button" onClick={() => ui.openPlayer(p.id)} className="mt-2 flex w-full items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-left ring-1 ring-white/10 hover:bg-white/[0.03]" style={{ background: `linear-gradient(100deg, ${c.club.primary}55, transparent 60%)` }}>
      <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-950/70 text-lg font-black text-white">{p.ovr}</span>
      <span className="min-w-0">
        <span className="block text-[10.5px] font-bold uppercase tracking-wider text-amber-300">New signing</span>
        <span className="block truncate text-sm font-bold text-white">{p.name}</span>
        <span className="block text-[11.5px] text-slate-300">{p.dpos || p.position} · {p.age} · {c.fee}</span>
      </span>
    </button>
  );
}

function TableCard({ c }) {
  return (
    <div className="mt-2 overflow-hidden rounded-xl ring-1 ring-white/10">
      {c.rows.map((r, i) => (
        <div key={r.clubId} className={`flex items-center gap-2 px-3 py-1 text-[12.5px] ${r.clubId === c.userId ? 'bg-sky-500/10 font-semibold text-sky-100' : 'text-slate-200'} ${i ? 'border-t border-white/[0.05]' : ''}`}>
          <span className="w-4 text-right tabular-nums text-slate-400">{i + 1}</span>
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
          <span className="flex-1 truncate">{r.name}</span>
          <span className="tabular-nums text-slate-400">{r.p}</span>
          <span className="w-7 text-right font-bold tabular-nums text-white">{r.pts}</span>
        </div>
      ))}
    </div>
  );
}

function Post({ post, ui, liked, onLike }) {
  const a = post.author;
  return (
    <article className="border-b border-white/[0.06] px-3 py-3 sm:px-4" data-testid="post">
      <div className="flex gap-3">
        <Avatar author={a} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 text-[13px]">
            <span className="font-bold text-white">{a.name}</span>
            {a.kind !== 'fan' && <BadgeCheck className="h-3.5 w-3.5 text-sky-400" />}
            <span className="text-slate-500">{a.handle}</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-500">{post.ago}</span>
          </div>
          {a.role && <div className="text-[11px] text-slate-500">{a.role}</div>}
          <p className="mt-1 whitespace-pre-line text-[14px] leading-snug text-slate-100"><RichText text={post.text} /></p>
          {post.card && post.card.type === 'score' && <ScoreCard c={post.card} />}
          {post.card && post.card.type === 'player' && <PlayerCard c={post.card} ui={ui} />}
          {post.card && post.card.type === 'table' && <TableCard c={post.card} />}
          <div className="mt-2 flex max-w-sm items-center justify-between text-[12px] text-slate-500">
            <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />{k(post.replyCount)}</span>
            <span className="flex items-center gap-1.5"><Repeat2 className="h-4 w-4" />{k(post.reposts)}</span>
            <button type="button" onClick={onLike} className={`flex items-center gap-1.5 ${liked ? 'text-rose-400' : 'hover:text-rose-300'}`} aria-label="Like">
              <Heart className={`h-4 w-4 ${liked ? 'fill-rose-400' : ''}`} />{k(post.likes + (liked ? 1 : 0))}
            </button>
          </div>
          {post.replies && post.replies.map((r, i) => (
            <div key={i} className="mt-2 flex gap-2 border-l-2 border-white/10 pl-3">
              <Avatar author={{ ...r.author, kind: 'reply' }} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-1.5 text-[12px]"><span className="font-semibold text-slate-200">{r.author.name}</span><span className="text-slate-500">{r.author.handle}</span></div>
                <p className="text-[13px] text-slate-300">{r.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

const FILTERS = { 'For you': null, 'Your club': 'club', League: 'league', Transfers: 'transfers' };

export function SocialTab({ state, ui }) {
  const feed = useMemo(() => buildFeed(state), [state]);
  const [filter, setFilter] = useState('For you');
  const [likes, setLikes] = useState({});
  const [limit, setLimit] = useState(30);
  const tag = FILTERS[filter];
  const posts = feed.posts.filter((p) => !tag || (p.tags || []).includes(tag));
  const mood = feed.mood;
  const moodTone = mood >= 65 ? 'bg-emerald-400' : mood >= 40 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <div className="grid justify-center gap-3 lg:grid-cols-[minmax(0,680px)_300px]">
      <section className="overflow-hidden rounded-2xl bg-white/[0.02] ring-1 ring-white/[0.06]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5 sm:px-4">
          <div>
            <h2 className="text-lg font-bold text-white">Social</h2>
            <p className="text-[11px] text-slate-500">What fans, journalists and pundits are saying · last 4 weeks</p>
          </div>
          <Segmented size="sm" options={Object.keys(FILTERS)} value={filter} onChange={(v) => { setFilter(v); setLimit(30); }} />
        </header>
        {posts.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-400">Quiet out there. Play some matches and the internet will have opinions.</p>}
        {posts.slice(0, limit).map((p) => <Post key={p.id} post={p} ui={ui} liked={!!likes[p.id]} onLike={() => setLikes((l) => ({ ...l, [p.id]: !l[p.id] }))} />)}
        {posts.length > limit && <button type="button" onClick={() => setLimit((n) => n + 30)} className="w-full py-3 text-sm font-medium text-sky-300 hover:bg-white/[0.03]">Show more posts</button>}
      </section>
      <aside className="space-y-3">
        <Panel title="Fan mood" icon={Smile}>
          <div className="flex items-end justify-between"><span className="text-2xl font-bold tabular-nums text-white">{mood}<span className="text-sm text-slate-500">/100</span></span><span className="text-sm text-slate-300">{fanLabel(mood)}</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full rounded-full ${moodTone}`} style={{ width: `${mood}%` }} /></div>
          <p className="mt-2 text-[11.5px] text-slate-400">Results, signings and derby days move this. Low mood brings louder criticism, and the board notices.</p>
        </Panel>
        <Panel title="Trending" icon={TrendingUp}>
          {feed.trending.length ? (
            <ol className="space-y-2">
              {feed.trending.map((t, i) => (
                <li key={t.tag} className="flex items-center gap-2">
                  <span className="w-4 text-right text-xs tabular-nums text-slate-500">{i + 1}</span>
                  <Hash className="h-3.5 w-3.5 text-slate-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-100">{t.tag.replace(/^#/, '')}</span>
                    <span className="block text-[11px] text-slate-500">{k(t.posts)} posts</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-400">Nothing trending yet.</p>}
        </Panel>
      </aside>
    </div>
  );
}
