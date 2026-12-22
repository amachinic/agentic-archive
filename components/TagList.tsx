"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IconCheck, IconCopy, IconSearch } from "./icons";

/*
  The tag list: what Atlas shows when asked for the tags of the images on the
  field, instead of writing them into a reply.

  Asked for every tag of every image, the agent used to refuse. Nothing it
  could call returned tags, and the answer is the size of a short book: the
  public archive holds ~21,000 image–tag pairs. But the page already holds all
  of it, because every node on the field carries its tags. So the agent opens
  a VIEW of them (the list_tags tool) and writes one sentence, and the list
  draws itself here from the field data.

  It sits in the thread, under the reply (treatment A, tags sandbox): a card
  that scrolls inside itself, so scrolling back up the conversation still
  finds it. Two readings of the same data:

    By tag    grouped by kind in the Filters order, most-carried first, with
              how many images carry each. 14 a kind until asked for more.
    By image  each image with its own tags, 40 at a time as you scroll.

  Tapping a tag ticks it in the Filters menu, so the canvas narrows with it,
  by the same rule the menu uses: OR inside a kind, AND across kinds. Copy
  takes whichever reading is showing as tab-separated text, ready for a sheet.
*/

export type TagListNode = { id: number; label: string; hex: string; tags: string[] };
export type TagListTerm = { name: string; kind: string; count: number };

const SHOW_PER_GROUP = 14;
const IMG_CHUNK = 40;
const fmt = (n: number) => n.toLocaleString("en-GB");

/* the find box's match, underlined in place */
function Hl({ s, q }: { s: string; q: string }) {
  if (!q) return <>{s}</>;
  const i = s.toLowerCase().indexOf(q);
  if (i < 0) return <>{s}</>;
  return <>{s.slice(0, i)}<mark>{s.slice(i, i + q.length)}</mark>{s.slice(i + q.length)}</>;
}

export default function TagList({
  ids, nodes, terms, order, label, picked, onPick, onClear, onOpen,
}: {
  /** the images the list covers, in field order; null is the whole library */
  ids: number[] | null;
  /** the field's data: every image with its tags */
  nodes: TagListNode[];
  /** the vocabulary: a term's kind, and how many images carry it library-wide */
  terms: TagListTerm[];
  order: readonly string[];
  label: Record<string, string>;
  /** the keyterms ticked in the Filters menu */
  picked: string[];
  onPick: (name: string) => void;
  onClear: () => void;
  /** open an image in the image panel */
  onOpen: (id: number) => void;
}) {
  const [mode, setMode] = useState<"tag" | "image">("tag");
  const [q, setQ] = useState("");
  const [openKinds, setOpenKinds] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState(IMG_CHUNK);
  const [copied, setCopied] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  /* a kind outside the known order reads as Manual, as it does in Filters */
  const kindOf = useMemo(() => {
    const known = new Set(order);
    return new Map(terms.map((t) => [t.name, known.has(t.kind) ? t.kind : "tag"]));
  }, [terms, order]);
  const kindOfName = (name: string) => kindOf.get(name) ?? "tag";
  const libCount = useMemo(() => new Map(terms.map((t) => [t.name, t.count])), [terms]);
  const rank = useMemo(() => new Map(order.map((k, i) => [k, i])), [order]);

  const scope = useMemo(() => {
    if (!ids) return nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return ids.map((id) => byId.get(id)).filter((n): n is TagListNode => !!n);
  }, [ids, nodes]);

  /* how many images in scope carry each tag */
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const n of scope) for (const t of new Set(n.tags)) c.set(t, (c.get(t) ?? 0) + 1);
    return c;
  }, [scope]);

  const groups = useMemo(() => order
    .map((kind) => ({
      kind,
      names: [...counts.keys()]
        .filter((t) => (kindOf.get(t) ?? "tag") === kind)
        .sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b)),
    }))
    .filter((g) => g.names.length > 0), [counts, kindOf, order]);

  /* the Filters rule: OR inside a kind, AND across kinds */
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const onField = useMemo(() => {
    if (!picked.length) return scope;
    const by = new Map<string, string[]>();
    for (const t of picked) {
      const k = kindOf.get(t) ?? "tag";
      by.set(k, [...(by.get(k) ?? []), t]);
    }
    const sets = [...by.values()];
    return scope.filter((n) => sets.every((g) => g.some((t) => n.tags.includes(t))));
  }, [scope, picked, kindOf]);

  const ql = q.trim().toLowerCase();
  const rows = useMemo(() => (ql
    ? onField.filter((n) => n.label.toLowerCase().includes(ql) || n.tags.some((t) => t.toLowerCase().includes(ql)))
    : onField), [onField, ql]);

  /* an image's own tags in the list's order: by kind, then most-carried */
  const sortTags = (tags: string[]) => [...new Set(tags)].sort((a, b) =>
    (rank.get(kindOfName(a)) ?? 99) - (rank.get(kindOfName(b)) ?? 99)
    || (libCount.get(b) ?? 0) - (libCount.get(a) ?? 0)
    || a.localeCompare(b));

  /* the next forty arrive as the end of the list comes into view */
  useEffect(() => {
    const el = moreRef.current, root = scrollRef.current;
    if (mode !== "image" || !el || !root) return;
    const io = new IntersectionObserver((es) => {
      if (es[0]?.isIntersecting) setShown((s) => s + IMG_CHUNK);
    }, { root, rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [mode, rows, shown]);

  function switchMode(m: "tag" | "image") {
    if (m === mode) return;
    setMode(m);
    setShown(IMG_CHUNK);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }
  function pick(name: string) {
    onPick(name);
    /* by image, the rows change under you, so start them from the top; by tag
       the chips stay put, so the place is kept */
    if (mode === "image") {
      setShown(IMG_CHUNK);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
  }
  async function copy() {
    let text: string, what: string;
    if (mode === "tag") {
      const lines = ["kind\ttag\timages"];
      for (const g of groups) for (const t of g.names) lines.push((label[g.kind] ?? g.kind) + "\t" + t + "\t" + counts.get(t));
      text = lines.join("\n");
      what = fmt(lines.length - 1) + " tags";
    } else {
      text = onField.map((n) => n.label + "\t" + sortTags(n.tags).join(", ")).join("\n");
      what = fmt(onField.length) + " images";
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* clipboard blocked */ }
  }

  let body: ReactNode;
  if (!counts.size) {
    body = <div className="tl__none">No tags on these images yet.</div>;
  } else if (mode === "tag") {
    const sections = groups.map((g) => {
      const total = g.names.length;
      const names = ql ? g.names.filter((t) => t.toLowerCase().includes(ql)) : g.names;
      if (!names.length) return null;
      const open = !!ql || openKinds.has(g.kind);
      const vis = open ? names : names.slice(0, SHOW_PER_GROUP);
      return (
        <section key={g.kind} className="tl-grp">
          <h4><span>{label[g.kind] ?? g.kind}</span><i>{ql ? names.length + " of " + total : total}</i></h4>
          <div className="tl-chips">
            {vis.map((t) => (
              <button
                key={t}
                type="button"
                className={"tl-chip" + (pickedSet.has(t) ? " on" : "")}
                aria-pressed={pickedSet.has(t)}
                title={pickedSet.has(t) ? "Remove " + t + " from the filter" : "Narrow the field to " + t}
                onClick={() => pick(t)}
              >
                <span><Hl s={t} q={ql} /></span><i>{fmt(counts.get(t)!)}</i>
              </button>
            ))}
            {names.length > vis.length && (
              <button type="button" className="tl-more" onClick={() => setOpenKinds((s) => new Set(s).add(g.kind))}>
                +{names.length - vis.length} more
              </button>
            )}
            {!ql && open && total > SHOW_PER_GROUP && (
              <button
                type="button"
                className="tl-more"
                onClick={() => setOpenKinds((s) => { const n = new Set(s); n.delete(g.kind); return n; })}
              >
                show fewer
              </button>
            )}
          </div>
        </section>
      );
    }).filter(Boolean);
    body = sections.length ? sections : <div className="tl__none">No tag here matches “{q.trim()}”.</div>;
  } else {
    body = rows.length ? (
      <>
        {rows.slice(0, shown).map((n) => {
          const tags = sortTags(n.tags);
          return (
            <div key={n.id} className="tl-img">
              <button
                type="button"
                className="tl-img__pic"
                style={{ background: n.hex }}
                onClick={() => onOpen(n.id)}
                title="Open in the image panel"
                aria-label={"Open " + n.label}
              >
                <img
                  loading="lazy"
                  decoding="async"
                  alt=""
                  src={"/api/img/" + n.id + "?s=128"}
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              </button>
              <div className="tl-img__main">
                <div className="tl-img__t">
                  <button type="button" onClick={() => onOpen(n.id)} title="Open in the image panel"><Hl s={n.label} q={ql} /></button>
                  <i>{tags.length}</i>
                </div>
                <div className="tl-img__tags">
                  {tags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={"tl-tag" + (pickedSet.has(t) ? " on" : "")}
                      aria-pressed={pickedSet.has(t)}
                      onClick={() => pick(t)}
                    >
                      <Hl s={t} q={ql} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
        {rows.length > shown && (
          <button ref={moreRef} type="button" className="tl-loadmore" onClick={() => setShown((s) => s + IMG_CHUNK)}>
            Show {Math.min(IMG_CHUNK, rows.length - shown)} more · {fmt(shown)} of {fmt(rows.length)}
          </button>
        )}
      </>
    ) : (
      <div className="tl__none">{ql ? <>No image here matches “{q.trim()}”.</> : "No image on the field carries all of these."}</div>
    );
  }

  return (
    <div className="tl tl--card">
      <div className="tl__head">
        <div className="tl__seg" role="group" aria-label="List by">
          <button type="button" className={mode === "tag" ? "on" : ""} aria-pressed={mode === "tag"} onClick={() => switchMode("tag")}>By tag</button>
          <button type="button" className={mode === "image" ? "on" : ""} aria-pressed={mode === "image"} onClick={() => switchMode("image")}>By image</button>
        </div>
        <span className="tl__sum" aria-live="polite">
          {copied ? "copied " + copied : fmt(counts.size) + " tags · " + fmt(scope.length) + " images"}
        </span>
        <button
          type="button"
          className="tl__icon"
          onClick={() => void copy()}
          title={mode === "tag" ? "Copy the tags, by kind" : "Copy each image with its tags"}
          aria-label={mode === "tag" ? "Copy the tags, by kind" : "Copy each image with its tags"}
        >
          {copied ? <IconCheck width={16} height={16} /> : <IconCopy width={16} height={16} />}
        </button>
      </div>
      {counts.size > 0 && (
        <label className="tl__find">
          <IconSearch width={14} height={14} />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setShown(IMG_CHUNK); }}
            placeholder={mode === "tag" ? "Find a tag" : "Find an image or a tag"}
            aria-label="Find in the list"
          />
        </label>
      )}
      {picked.length > 0 && (
        <div className="tl__field">
          <span>Field · <b>{fmt(onField.length)}</b> of {fmt(scope.length)} · {picked.join(", ")}</span>
          <button type="button" onClick={onClear} title="Remove all selected keyterms">Clear</button>
        </div>
      )}
      <div className="tl__scroll" ref={scrollRef}>{body}</div>
    </div>
  );
}
