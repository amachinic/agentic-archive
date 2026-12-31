"use client";

/*
  Draws what an ability made (lib/abilities/types.ts): its title, its blocks,
  and what can be done with it next. The same component is the card in the
  chat and the page behind a shared link; `wide` is the page.

  It knows nothing of the canvas. Whoever holds it says what a press does.
*/
import { useMemo, useState } from "react";
import type { Act, Block, Media, Piece as PieceData } from "@/lib/abilities/types";

export type Marks = { keep: number[]; pass: number[] };
type Props = {
  piece: PieceData; wide?: boolean;
  /** the public copy: it can’t save, so nothing here offers to */
  readOnly?: boolean; busy?: boolean;
  titleOf?: (id: number) => string;
  onOpen?: (id: number) => void;
  /** does it, and says what happened if there is something to say */
  onAct?: (a: Act) => Promise<string | void>;
  marks?: Marks; onMark?: (id: number, keep: boolean) => void;
};

const src = (id: number, s?: number) => "/api/img/" + id + (s ? "?s=" + s : "");
/** the first few, and a way to the rest */
function More<T>({ items, first, noun, children }: { items: T[]; first: number; noun: string; children: (x: T, i: number) => React.ReactNode }) {
  const [all, setAll] = useState(false), cut = !all && items.length > first + 1;
  return <>{(cut ? items.slice(0, first) : items).map(children)}{cut && <li className="pc-more"><button type="button" onClick={() => setAll(true)}>{"Show all " + items.length + " " + noun}</button></li>}</>;
}

/* people round a ring, a line for each recorded link: press a name to see only theirs */
function Ties({ people, ties }: { people: { name: string; here: number }[]; ties: { from: string; to: string; how: string }[] }) {
  const [on, setOn] = useState<string | null>(null);
  const R = 96, C = 210, at = useMemo(() => {
    /* neighbours on the ring are people who are linked, so the lines stay short */
    const near = new Map<string, string[]>(); for (const t of ties) { near.set(t.from, [...(near.get(t.from) ?? []), t.to]); near.set(t.to, [...(near.get(t.to) ?? []), t.from]); }
    const order: string[] = [], seen = new Set<string>();
    const visit = (n: string) => { if (seen.has(n)) return; seen.add(n); order.push(n); for (const m of (near.get(n) ?? []).slice().sort((a, b) => (near.get(a)?.length ?? 0) - (near.get(b)?.length ?? 0))) visit(m); };
    for (const p of [...people].sort((a, b) => (near.get(b.name)?.length ?? 0) - (near.get(a.name)?.length ?? 0))) visit(p.name);
    return new Map(order.map((n, i) => { const a = (i / order.length) * Math.PI * 2 - Math.PI / 2; return [n, { a, x: C + R * Math.cos(a), y: C + R * Math.sin(a) }]; }));
  }, [people, ties]);
  const mine = on ? ties.filter((t) => t.from === on || t.to === on) : [], lit = new Set(mine.flatMap((t) => [t.from, t.to]));
  const size = Math.min(10, Math.max(6.5, (Math.PI * 2 * R) / Math.max(1, people.length) / 1.25));
  return (
    <div className="pc-ties">
      <svg viewBox={"0 0 " + C * 2 + " " + C * 2} role="group" aria-label={people.length + " people and " + ties.length + " recorded links"}>
        {ties.map((t, i) => { const a = at.get(t.from), b = at.get(t.to); if (!a || !b) return null; return <path key={i} d={"M" + a.x.toFixed(1) + " " + a.y.toFixed(1) + "Q" + C + " " + C + " " + b.x.toFixed(1) + " " + b.y.toFixed(1)} className={on ? (t.from === on || t.to === on ? "is-on" : "is-off") : ""} />; })}
        {people.map((p) => {
          const q = at.get(p.name); if (!q) return null; const flip = Math.cos(q.a) < -0.001, deg = (q.a * 180) / Math.PI + (flip ? 180 : 0), x = C + (R + 7) * Math.cos(q.a), y = C + (R + 7) * Math.sin(q.a);
          const name = p.name.length > 21 ? p.name.slice(0, 20).trimEnd() + "…" : p.name, press = () => setOn(on === p.name ? null : p.name);
          return <g key={p.name} className={"pc-who" + (on ? (p.name === on || lit.has(p.name) ? " is-on" : " is-off") : "") + (p.here ? "" : " is-out")} role="button" tabIndex={0} aria-pressed={on === p.name} aria-label={p.name} onClick={press} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(); } }}>
            <circle cx={q.x} cy={q.y} r={p.here ? 2.6 : 1.7} /><text x={x} y={y} fontSize={size} textAnchor={flip ? "end" : "start"} dominantBaseline="central" transform={"rotate(" + deg.toFixed(1) + " " + x.toFixed(1) + " " + y.toFixed(1) + ")"}>{name}</text>
          </g>;
        })}
      </svg>
      <p className="pc-cap" aria-live="polite">{on ? on + ": " + mine.map((t) => (t.from === on ? t.how + " " + t.to : t.to === on && t.how === "looked to" ? "looked to by " + t.from : t.how + ", " + t.from)).join("; ") + "." : "Press a name to see only their links. Paler names aren’t in the archive."}</p>
    </div>
  );
}

function Player({ m }: { m: Media }) {
  const [on, setOn] = useState(false), can = !!m.embed && m.kind !== "text";
  return (
    <li className="pc-media">
      {on && m.embed && <iframe className={"pc-play is-" + m.kind} src={m.embed} title={m.title} allow="fullscreen" loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" />}
      <div className="pc-row"><div><b>{m.title}</b><span>{[m.by, m.year, m.licence].filter(Boolean).join(", ")}</span>{m.why && <span>{m.why}</span>}</div>
        {can ? <button type="button" className="pc-pill" onClick={() => setOn(!on)}>{on ? "Close" : m.kind === "sound" ? "Listen" : "Watch"}</button> : <a className="pc-pill" href={m.url} target="_blank" rel="noreferrer">Read</a>}</div>
    </li>
  );
}

function Wall({ walls, name, onOpen }: { walls: Extract<Block, { is: "wall" }>["walls"]; name: (id: number) => string; onOpen?: (id: number) => void }) {
  return <>{walls.map((w, i) => (
    <figure key={i} className="pc-wall">
      <svg viewBox={"0 0 " + w.width + " " + w.height} aria-label={"Wall " + (i + 1) + ", " + w.width / 100 + " metres wide"}>
        <rect className="pc-wall__bg" width={w.width} height={w.height} />
        {w.items.map((h) => <image key={h.id} className={onOpen ? "is-open" : ""} href={src(h.id, 320)} x={h.x} y={w.height - h.y - h.h} width={h.w} height={h.h} preserveAspectRatio="xMidYMid slice" onClick={onOpen ? () => onOpen(h.id) : undefined}><title>{name(h.id)}</title></image>)}
        <path className="pc-wall__m" d={"M8 " + (w.height - 8) + "h100"} />
      </svg>
      <figcaption>{(walls.length > 1 ? "Wall " + (i + 1) + ", " : "") + w.width / 100 + " m wide. The line is one metre."}</figcaption>
    </figure>
  ))}</>;
}

export default function Piece({ piece, wide, readOnly, busy, titleOf, onOpen, onAct, marks, onMark }: Props) {
  const [state, setState] = useState<Record<number, { busy?: boolean; say?: string; bad?: boolean }>>({});
  const name = (id: number) => titleOf?.(id) || "Image " + id;
  const pic = (id: number, s: number, label?: string, cls = "pc-pic") => onOpen
    ? <button type="button" className={cls} title={label ?? name(id)} aria-label={"Open " + (label ?? name(id))} onClick={() => onOpen(id)}><img src={src(id, s)} alt="" loading="lazy" decoding="async" /></button>
    : <span className={cls}><img src={src(id, s)} alt={label ?? name(id)} loading="lazy" decoding="async" /></span>;
  const acts = piece.acts.map((a, i) => ({ a, i })).filter(({ a }) => !(a.do === "save" && readOnly)), held = acts.length < piece.acts.length;
  async function press(a: Act, i: number) {
    if (!onAct || state[i]?.busy) return;
    setState((s) => ({ ...s, [i]: { busy: true } }));
    try { const say = await onAct(a); setState((s) => ({ ...s, [i]: say ? { say } : {} })); }
    catch (e) { setState((s) => ({ ...s, [i]: { say: (e instanceof Error ? e.message : "That didn’t work") + ".", bad: true } })); }
  }

  const draw = (b: Block, i: number) => {
    const head = b.head ? <h4>{b.head}</h4> : null, S = ({ children }: { children: React.ReactNode }) => <section key={i} className={"pc-b is-" + b.is}>{head}{children}</section>;
    switch (b.is) {
      case "text": return S({ children: b.text.split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>) });
      case "points": return S({ children: <ul><More items={b.items} first={wide ? 60 : 5} noun="">{(x, k) => (
        <li key={k}><div className="pc-row"><div>{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.text}</a> : <b>{x.text}</b>}{x.sub && <span>{x.sub}</span>}</div></div>
          {!!x.ids?.length && <div className="pc-strip">{x.ids.slice(0, wide ? 12 : 6).map((id) => <span key={id}>{pic(id, 128)}</span>)}</div>}</li>)}</More></ul> });
      case "works": return S({ children: <ol className={"pc-works" + (b.items.some((x) => x.text) ? " has-text" : "") + (b.items.length === 1 ? " is-one" : "")}><More items={b.items} first={wide ? 200 : b.items.some((x) => x.text) ? 4 : 9} noun="">{(x, k) => (
        <li key={x.id + "-" + k} className={x.big ? "is-big" : ""}>{pic(x.id, wide ? 512 : 320, x.label)}{(x.label || x.text) && <div>{x.label && <b>{x.label}</b>}{x.text && <span>{x.text}</span>}</div>}</li>)}</More></ol> });
      case "table": return S({ children: <Table cols={b.cols} rows={b.rows} first={wide ? 300 : 6} /> });
      case "refs": return S({ children: <ol className="pc-refs"><More items={b.items} first={wide ? 400 : 5} noun="">{(x, k) => <li key={k}>{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.text}</a> : x.text}</li>}</More></ol> });
      case "wall": return S({ children: <Wall walls={b.walls} name={name} onOpen={onOpen} /> });
      case "ties": return <section key={i} className="pc-b is-ties">{head}<Ties people={b.people} ties={b.ties} /></section>;
      case "media": return <section key={i} className="pc-b is-media">{head}<ul>{b.items.map((m) => <Player key={m.url} m={m} />)}</ul></section>;
      case "finds": return S({ children: <ul className="pc-finds"><More items={b.items} first={wide ? 40 : 6} noun="">{(c, k) => (
        <li key={k}><a className="pc-pic" href={c.pageUrl ?? undefined} target="_blank" rel="noreferrer" aria-label={"Open " + c.title + " at its source"}>{c.thumbUrl && <img src={c.thumbUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />}</a><div><b>{c.title}</b><span>{[c.creator, c.why ?? c.licence].filter(Boolean).join(", ")}</span></div></li>)}</More></ul> });
      case "choose": {
        const n = b.ids.filter((id) => marks?.keep.includes(id) || marks?.pass.includes(id)).length;
        return S({ children: <><ul className="pc-choose">{b.ids.map((id) => { const k = marks?.keep.includes(id), p = marks?.pass.includes(id); return (
          <li key={id} className={k ? "is-kept" : p ? "is-passed" : ""}>{pic(id, 320)}<div><button type="button" className="pc-pill" aria-pressed={!!k} onClick={() => onMark?.(id, true)}>Keep</button><button type="button" className="pc-pill" aria-pressed={!!p} onClick={() => onMark?.(id, false)}>Pass</button></div></li>); })}</ul>
          <div className="pc-acts"><button type="button" className="pc-pill is-main" disabled={busy || n < 4} onClick={() => void onAct?.({ do: "run", label: "Say what you learned", ability: b.ability })}>Say what you learned</button>{n < 4 && <span className="pc-cap">{"Choose " + (4 - n) + " more"}</span>}</div></> });
      }
    }
  };
  return (
    <article className={"pc" + (wide ? " is-wide" : "")} data-ability={piece.ability}>
      <header><h3>{piece.title}</h3>{piece.lead && <p>{piece.lead}</p>}</header>
      {piece.blocks.map(draw)}
      {piece.note && <p className="pc-note">{piece.note}</p>}
      {onAct && acts.length > 0 && <div className="pc-acts">{acts.map(({ a, i }) => state[i]?.say && !state[i].bad && a.do === "save"
        ? <span key={i} className="pc-done" role="status">{state[i].say}</span>
        : <button key={i} type="button" className={"pc-pill" + (a.do === "save" ? " is-main" : "")} disabled={state[i]?.busy || (busy && a.do === "run")} onClick={() => void press(a, i)}>{state[i]?.busy ? "Working…" : state[i]?.say && !state[i].bad ? state[i].say : a.label}</button>)}</div>}
      {Object.entries(state).filter(([, s]) => s.bad).map(([i, s]) => <p key={i} className="pc-note" role="alert">{s.say}</p>)}
      {held && onAct && <p className="pc-note">This is the public copy, so it can’t save. The full build can.</p>}
    </article>
  );
}

function Table({ cols, rows, first }: { cols: string[]; rows: string[][]; first: number }) {
  const [all, setAll] = useState(false), cut = !all && rows.length > first + 1;
  return <><div className="pc-scroll"><table><thead><tr>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{(cut ? rows.slice(0, first) : rows).map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
    {cut && <div className="pc-more"><button type="button" onClick={() => setAll(true)}>{"Show all " + rows.length}</button></div>}</>;
}
