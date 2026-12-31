"use client";

/*
  A folder (or a keyterm, or a search), three ways:

  GRID      the masonry, every image at its own shape
  LIST      one row per image with its brief details: title and a line of
            description, artist, palette, size, kind, when it was added
  CAROUSEL  one image at a time, large, with a filmstrip to walk the folder

  The switch sits in the top bar and is the site's segmented switch (the
  one behind Prompt / Search). In every view a click opens the same image
  panel, and the choice is kept per browser; ?view= opens one directly.
*/

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ImageRow } from "@/lib/queries";
import Inspector from "./Inspector";
import Select from "./Select";
import { useDragScroll } from "./useDragScroll";
import { IconCaret, IconSearch, IconX } from "./icons";

type Filter = { c: string; tag: string; q: string; sort: string };
type Coll = { id: number; name: string; depth: number };

const VIEWS = [
  { key: "grid", label: "Grid" },
  { key: "list", label: "List" },
  { key: "carousel", label: "Carousel" },
] as const;
type ViewKey = typeof VIEWS[number]["key"];
const VIEW_STORE = "atlas-folder-view";
const isView = (v: string | null): v is ViewKey => VIEWS.some((x) => x.key === v);

const fmtDate = (ms: number | null) =>
  ms ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
const nameOf = (img: ImageRow) => img.ai_title || img.filename;
const artistOf = (img: ImageRow) => img.artist || img.artist_terms || null;
const kindOf = (img: ImageRow) => (img.format ?? "image").toUpperCase();
const sizeOf = (img: ImageRow) => (img.width && img.height ? `${img.width} × ${img.height}` : "—");

export default function LibraryView({
  initialRows, total, filter, collections, readOnly = false,
}: {
  initialRows: ImageRow[]; total: number; filter: Filter; collections: Coll[]; readOnly?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<ImageRow[]>(initialRows);
  const [selected, setSelected] = useState<number | null>(null);
  // Breadcrumb of inspector hops: following a similar image pushes the one you
  // came from, so Back retraces the chain image by image.
  const [trail, setTrail] = useState<number[]>([]);
  const [compareSet, setCompareSet] = useState<number[]>([]);
  const [q, setQ] = useState(filter.q);
  const [loadingMore, setLoadingMore] = useState(false);
  const [view, setView] = useState<ViewKey>("grid");
  const [cursor, setCursor] = useState(0); // the carousel's image
  const paneRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const stripDrag = useDragScroll();

  // Server sends a fresh page on navigation; drop stale client state with it.
  useEffect(() => { setRows(initialRows); setCursor(0); }, [initialRows]);

  /* ?view= wins for this load; otherwise the last choice this browser made */
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("view");
    if (isView(asked)) { setView(asked); return; }
    try {
      const kept = localStorage.getItem(VIEW_STORE);
      if (isView(kept)) setView(kept);
    } catch { /* first visit */ }
  }, []);

  const nav = useCallback((patch: Partial<Filter>) => {
    const next = { ...filter, ...patch };
    const p = new URLSearchParams();
    if (next.c) p.set("c", next.c);
    if (next.tag) p.set("tag", next.tag);
    if (next.q) p.set("q", next.q);
    if (next.sort && next.sort !== "newest") p.set("sort", next.sort);
    router.push("/library?" + p.toString());
  }, [filter, router]);

  // Debounced search
  useEffect(() => {
    if (q === filter.q) return;
    const t = setTimeout(() => nav({ q }), 350);
    return () => clearTimeout(t);
  }, [q, filter.q, nav]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || rows.length >= total) return; // observer can fire in bursts
    loadingRef.current = true;
    setLoadingMore(true);
    try {
      const p = new URLSearchParams({ offset: String(rows.length), limit: "120" });
      if (filter.c) p.set("c", filter.c);
      if (filter.tag) p.set("tag", filter.tag);
      if (filter.q) p.set("q", filter.q);
      if (filter.sort) p.set("sort", filter.sort);
      const res = await fetch("/api/list?" + p.toString());
      const data = await res.json();
      setRows((r) => [...r, ...data.rows]);
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, [rows.length, total, filter.c, filter.tag, filter.q, filter.sort]);

  // Infinite scroll (grid and list): the spinner row at the foot is a
  // sentinel; when it drifts within ~700px of the viewport the next page
  // fetches itself. Recreated per page so each grown set gets a fresh look.
  useEffect(() => {
    const pane = paneRef.current, sentinel = moreRef.current;
    if (!pane || !sentinel || rows.length >= total || view === "carousel") return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); },
      { root: pane, rootMargin: "700px 0px" },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [rows.length, total, view, loadMore]);

  function pickView(k: ViewKey) {
    setView(k);
    try { localStorage.setItem(VIEW_STORE, k); } catch { /* fine */ }
    // the carousel opens on the image already chosen, if there is one
    if (k === "carousel" && selected !== null) {
      const i = rows.findIndex((r) => r.id === selected);
      if (i >= 0) setCursor(i);
    }
  }

  function openImage(id: number) { setSelected(id); setTrail([]); }

  function toggleCompare(id: number) {
    setCompareSet((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));
  }

  function patchRow(id: number, patch: Partial<ImageRow>) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  /* ---- the carousel's walk ----
     The panel, when open, walks with it: the stage and the panel always show
     the same image. Near the end of what is loaded, the next page is fetched
     so the walk does not stop at 120. */
  const walk = useCallback((d: number) => {
    const n = Math.max(0, Math.min(rows.length - 1, cursor + d));
    if (n === cursor || !rows[n]) return;
    setCursor(n);
    if (selected !== null) { setSelected(rows[n].id); setTrail([]); }
  }, [rows, cursor, selected]);

  useEffect(() => {
    if (view === "carousel" && cursor >= rows.length - 8) loadMore();
  }, [view, cursor, rows.length, loadMore]);

  useEffect(() => {
    if (view !== "carousel") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true']")) return; // typing, not walking
      if (e.key === "ArrowRight") { e.preventDefault(); walk(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); walk(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, walk]);

  /* a hop inside the panel (a similar image) moves the stage too, when that
     image is in the folder */
  useEffect(() => {
    if (view !== "carousel" || selected === null) return;
    const i = rows.findIndex((r) => r.id === selected);
    if (i >= 0) setCursor(i);
  }, [selected, view, rows]);

  /* keep the active filmstrip cell in sight as the cursor walks */
  useEffect(() => {
    if (view !== "carousel") return;
    stripRef.current?.querySelector(".gal-strip__cell.is-on")
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [cursor, view]);

  const current = rows[Math.min(cursor, rows.length - 1)] ?? null;
  const atEnd = cursor >= rows.length - 1 && rows.length >= total;

  const title =
    filter.tag ? "#" + filter.tag
    : filter.c ? (collections.find((c) => String(c.id) === filter.c)?.name ?? "Folder")
    : "Library";

  const viewSwitch = (
    <div className="viewswitch folder-switch" role="group" aria-label="Show the folder as">
      {VIEWS.map((v) => (
        <button
          key={v.key}
          className={view === v.key ? "is-active" : ""}
          aria-pressed={view === v.key}
          onClick={() => pickView(v.key)}
        >{v.label}</button>
      ))}
    </div>
  );

  const more = rows.length < total ? (
    <div className="load-more" ref={moreRef} aria-live="polite">
      <span className="spin" style={{ width: 20, height: 20 }} />
      <span className="mono-xs">
        {loadingMore ? "loading" : "scroll for more"} · {total - rows.length} remaining
      </span>
    </div>
  ) : total > 120 ? (
    <div className="load-more">
      <span className="mono-xs">end of the set · {total} images</span>
    </div>
  ) : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar__lede">
          <h1 className="topbar__title">{title}</h1>
          <span className="pill pill--static">{total} image{total === 1 ? "" : "s"}</span>
        </div>
        <div className="topbar__spacer" />
        {viewSwitch}
        <div className="field folder-search">
          <IconSearch width={13} height={13} />
          <input
            placeholder="Search title, prompt, notes..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search library"
          />
          {q && <button className="btn is-ghost btn--icon" style={{ height: 18, width: 18, border: 0 }} onClick={() => setQ("")} aria-label="Clear search"><IconX width={11} height={11} /></button>}
        </div>
        <Select
          value={filter.sort}
          onChange={(v) => nav({ sort: v })}
          ariaLabel="Sort order"
          align="right"
          options={[
            { value: "newest", label: "Newest" },
            { value: "oldest", label: "Oldest" },
            { value: "luma", label: "Dark to light" },
            { value: "chroma", label: "Most colorful" },
          ]}
        />
      </header>

      {/* phones hide the top bar; the folder keeps its name and its switch */}
      <div className="folder-phonebar">
        <span className="folder-phonebar__title">{title}</span>
        <span className="folder-phonebar__count">{total}</span>
        {viewSwitch}
      </div>

      <div className="work">
        <main className={"pane" + (view === "carousel" && rows.length ? " pane--flush" : "")} tabIndex={-1} ref={paneRef}>
          {rows.length === 0 ? (
            <div className="empty">
              <h2>Nothing here yet</h2>
              <p>Run the ingest to fill the library: npm run ingest, then refresh.</p>
            </div>
          ) : view === "list" ? (
            <div className="flist" role="table" aria-label={title + ", as a list"}>
              <div className="flist__row flist__row--head" role="row">
                <span role="columnheader" aria-hidden="true" />
                <span role="columnheader">Title</span>
                <span role="columnheader">Artist</span>
                <span role="columnheader">Palette</span>
                <span role="columnheader" className="num">Size</span>
                <span role="columnheader">Kind</span>
                <span role="columnheader" className="num">Added</span>
              </div>
              {rows.map((img) => (
                <button
                  key={img.id}
                  className={"flist__row" + (selected === img.id || compareSet.includes(img.id) ? " is-on" : "")}
                  role="row"
                  aria-current={selected === img.id || undefined}
                  onClick={(e) => (e.shiftKey ? toggleCompare(img.id) : openImage(img.id))}
                  title={nameOf(img) + "  (shift-click to stage for compare)"}
                >
                  <span className="flist__thumb" role="cell">
                    <img src={"/api/img/" + img.id + "?s=128"} alt="" loading="lazy" decoding="async" />
                  </span>
                  <span className="flist__main" role="cell">
                    <span className="flist__title">{nameOf(img)}</span>
                    <span className="flist__desc">{img.ai_description || "Not analysed yet"}</span>
                  </span>
                  <span className="flist__dim" role="cell" title={artistOf(img) ?? undefined}>{artistOf(img) || "—"}</span>
                  <span role="cell">
                    {img.palette.length > 0 ? (
                      <span className="swatch-row" aria-label="Palette">
                        {img.palette.slice(0, 5).map((s, i) => (
                          <i key={i} style={{ background: s.hex, width: Math.max(8, s.pct * 100) + "%" }} />
                        ))}
                      </span>
                    ) : <span className="flist__dim">—</span>}
                  </span>
                  <span className="flist__dim num" role="cell">{sizeOf(img)}</span>
                  <span className="flist__dim" role="cell">{kindOf(img)}</span>
                  <span className="flist__dim num" role="cell">{fmtDate(img.created_at)}</span>
                </button>
              ))}
              {more}
            </div>
          ) : view === "carousel" && current ? (
            <div className="gal-carousel fcar">
              <div className="gal-stage">
                <button className="gal-stage__frame" onClick={() => openImage(current.id)} title="Open its details">
                  <img key={current.id} src={"/api/img/" + current.id} alt={current.alt_text || nameOf(current)} decoding="async" />
                </button>
                <button
                  className="gal-stage__nav gal-stage__nav--prev" aria-label="Previous"
                  disabled={cursor === 0}
                  onClick={() => walk(-1)}
                ><IconCaret width={24} height={24} style={{ transform: "rotate(180deg)" }} /></button>
                <button
                  className="gal-stage__nav gal-stage__nav--next" aria-label="Next"
                  disabled={atEnd}
                  onClick={() => walk(1)}
                ><IconCaret width={24} height={24} /></button>
              </div>
              <div className="fcar__meta">
                <div className="gal-meta">
                  <span className="gal-meta__title">{nameOf(current)}</span>
                  <span className="gal-meta__rest">
                    {artistOf(current) ? artistOf(current) + " · " : ""}{sizeOf(current)} · {kindOf(current)} · {fmtDate(current.created_at)} · {cursor + 1} / {total}
                  </span>
                </div>
                {current.ai_description && <p className="fcar__desc">{current.ai_description}</p>}
              </div>
              <div
                className="gal-strip"
                ref={stripRef}
                {...stripDrag}
                onScroll={(e) => {
                  const s = e.currentTarget;
                  if (s.scrollLeft + s.clientWidth > s.scrollWidth - 400) loadMore();
                }}
              >
                {rows.map((it, i) => (
                  <button
                    key={it.id}
                    className={"gal-strip__cell" + (i === cursor ? " is-on" : "")}
                    onClick={() => {
                      setCursor(i);
                      if (selected !== null) { setSelected(it.id); setTrail([]); }
                    }}
                    title={nameOf(it)}
                    aria-current={i === cursor}
                  >
                    <img src={"/api/img/" + it.id + "?s=128"} alt="" loading="lazy" decoding="async" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid-wrap">
              <div className="masonry">
                {rows.map((img) => (
                  <Cell
                    key={img.id}
                    img={img}
                    selected={selected === img.id}
                    inCompare={compareSet.includes(img.id)}
                    onOpen={() => openImage(img.id)}
                    onToggleCompare={() => toggleCompare(img.id)}
                  />
                ))}
              </div>
              {more}
            </div>
          )}
        </main>

        {selected !== null && (
          <div className="inspector-shell">
          <Inspector
            key={selected}
            imageId={selected}
            collections={collections}
            readOnly={readOnly}
            onClose={() => { setSelected(null); setTrail([]); }}
            onNavigate={(id) => {
              setTrail((t) => (selected !== null ? [...t, selected] : t));
              setSelected(id);
            }}
            onBack={trail.length ? () => {
              const t = [...trail];
              const prev = t.pop()!;
              setTrail(t);
              setSelected(prev);
            } : null}
            onRowPatch={patchRow}
            onRemoved={() => setRows((rs) => rs.filter((r) => r.id !== selected))}
          />
          </div>
        )}
      </div>

      {compareSet.length === 2 && (
        <div className="compare-bar">
          {compareSet.map((id) => <img key={id} src={"/api/img/" + id} alt="" />)}
          <span style={{ fontSize: "var(--font-body-sm)", color: "var(--text-secondary)" }}>
            2 images staged
          </span>
          <div className="topbar__spacer" />
          <button
            className="btn is-primary"
            onClick={() => router.push("/diptych?a=" + compareSet[0] + "&b=" + compareSet[1])}
          >Open diptych</button>
          <button className="btn is-ghost" onClick={() => setCompareSet([])}>Clear</button>
        </div>
      )}
    </>
  );
}

function Cell({
  img, selected, inCompare, onOpen, onToggleCompare,
}: {
  img: ImageRow; selected: boolean; inCompare: boolean; onOpen: () => void; onToggleCompare: () => void;
}) {
  const ratio = img.width && img.height ? img.width / img.height : 1;
  return (
    <div
      className={
        "cell" + (selected || inCompare ? " is-selected" : "")
      }
      onClick={(e) => (e.shiftKey ? onToggleCompare() : onOpen())}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }}
      title={(img.ai_title || img.filename) + "  (shift-click to stage for compare)"}
    >
      <img
        src={"/api/img/" + img.id}
        alt={img.alt_text || img.ai_title || img.filename}
        loading="lazy"
        style={{ aspectRatio: String(ratio) }}
      />
      <div className="cell__meta">
        <span className="cell__name">{img.ai_title || img.filename}</span>
        {img.palette.length > 0 && (
          <span className="swatch-row">
            {img.palette.slice(0, 5).map((s, i) => (
              <i key={i} style={{ background: s.hex, width: Math.max(8, s.pct * 100) + "%" }} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
