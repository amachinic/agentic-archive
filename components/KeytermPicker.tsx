"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { IconSearch, IconX } from "./icons";
import { letterOf, matchesName } from "@/lib/tasks";

/*
  Choosing ONE value from a category: the artist list above all.

  The shape is the country list of a phone's sign-up form, because the task is
  the same: you know roughly what you want and there are two hundred of them.
  Type to find it, or run a finger down the A to Z on the right edge. A row is
  a destination, not a checkbox: choosing it is the answer, and the canvas goes
  there. (Ticking several at once is the Filters menu's job.)

  When something already narrows the field, the list opens on what is showing,
  with counts to match, so no row can lead to nothing; the switch at the top
  widens it to the whole library. Which one a row was chosen from decides
  whether it narrows further or starts afresh.

  Short categories (a dozen colours) drop the letters and the "most" shelf.
*/

export type PickItem = { name: string; count: number };
export type PickScope = "library" | "field";

const LONG = 24;   // below this an A to Z is furniture
const SHELF = 5;
const COLLATE = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export default function KeytermPicker({
  noun, plural, library, field, fieldSize, startScope, startQuery, onPick, onSearch,
}: {
  noun: string;
  plural: string;
  library: PickItem[];
  /** the same category over what is showing; null when nothing narrows it */
  field: PickItem[] | null;
  fieldSize: number;
  startScope: PickScope;
  startQuery?: string;
  onPick: (name: string, scope: PickScope) => void;
  /** nothing here matches: hand the words to the full search */
  onSearch: (q: string) => void;
}) {
  const [scope, setScope] = useState<PickScope>(startScope);
  const [q, setQ] = useState(startQuery ?? "");
  const [active, setActive] = useState(-1);
  const [here, setHere] = useState("");      // the letter in view
  const uid = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const azRef = useRef<HTMLDivElement>(null);

  const eff: PickScope = scope === "field" && field ? "field" : "library";
  const items = useMemo(
    () => [...(eff === "field" ? field! : library)].sort((a, b) => COLLATE.compare(a.name, b.name)),
    [eff, field, library],
  );
  const query = q.trim();
  const hits = useMemo(() => (query ? items.filter((x) => matchesName(x.name, query)) : items), [items, query]);
  const long = items.length >= LONG;

  /* the shelf, then the letters; "#" files last */
  const sections = useMemo(() => {
    const out: { id: string; title: string; rows: PickItem[] }[] = [];
    if (query || !long) return [{ id: "all", title: "", rows: hits }];
    out.push({ id: "top", title: "Most images", rows: [...items].sort((a, b) => b.count - a.count || COLLATE.compare(a.name, b.name)).slice(0, SHELF) });
    const by = new Map<string, PickItem[]>();
    for (const x of items) { const l = letterOf(x.name); by.set(l, [...(by.get(l) ?? []), x]); }
    for (const l of [...by.keys()].sort((a, b) => (a === "#" ? 1 : b === "#" ? -1 : a < b ? -1 : 1))) out.push({ id: l, title: l, rows: by.get(l)! });
    return out;
  }, [items, hits, query, long]);
  const flat = useMemo(() => sections.flatMap((s) => s.rows), [sections]);
  const letters = long && !query ? [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ#"] : [];
  const filled = new Set(sections.map((s) => s.id));

  /* a mouse is ready to type; on touch a keyboard would cover the list */
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => { setActive(query ? 0 : -1); if (listRef.current) listRef.current.scrollTop = 0; }, [query, eff]);

  function jump(letter: string) {
    const list = listRef.current;
    if (!list) return;
    /* a letter with nobody under it goes to the next one that has */
    const at = letters.indexOf(letter);
    const to = letters.slice(at).find((l) => filled.has(l)) ?? [...letters].reverse().find((l) => filled.has(l));
    const sec = to ? list.querySelector<HTMLElement>('[data-sec="' + to + '"]') : null;
    if (sec) { list.scrollTop = sec.offsetTop; setHere(to!); }
  }
  function scrub(e: React.PointerEvent) {
    const r = azRef.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.max(0, Math.min(letters.length - 1, Math.floor(((e.clientY - r.top) / r.height) * letters.length)));
    jump(letters[i]);
  }
  function onScroll() {
    const list = listRef.current;
    if (!list || !letters.length) return;
    let cur = "";
    for (const s of list.querySelectorAll<HTMLElement>("[data-sec]")) {
      if (s.offsetTop <= list.scrollTop + 4) cur = s.dataset.sec ?? ""; else break;
    }
    setHere(cur === "top" ? "" : cur);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = Math.max(0, Math.min(flat.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(n);
      listRef.current?.querySelector('[data-i="' + n + '"]')?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const x = flat[active];
      if (x) onPick(x.name, eff);
      else if (query && !hits.length) onSearch(query);
    } else if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); }
  }

  let i = -1;
  return (
    <div className={"kp" + (long ? " kp--long" : "")}>
      <label className="kp__find">
        <IconSearch width={14} height={14} />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder={"Search " + items.length + " " + (items.length === 1 ? noun : plural)}
          aria-label={"Search " + plural}
          role="combobox"
          aria-expanded
          aria-controls={uid}
          aria-activedescendant={active >= 0 ? uid + active : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        {q && <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Clear the search"><IconX width={12} height={12} /></button>}
      </label>
      {field && field.length > 0 && (
        <div className="kp__scope" role="group" aria-label="List from">
          <button type="button" className={eff === "field" ? "on" : ""} aria-pressed={eff === "field"} onClick={() => setScope("field")}>
            In these {fieldSize} <i>{field.length}</i>
          </button>
          <button type="button" className={eff === "library" ? "on" : ""} aria-pressed={eff === "library"} onClick={() => setScope("library")}>
            Whole library <i>{library.length}</i>
          </button>
        </div>
      )}
      <div className="kp__body">
        <div className="kp__list" ref={listRef} onScroll={onScroll} id={uid} role="listbox" aria-label={plural}>
          {sections.map((s) => (
            <div key={s.id} data-sec={s.id} role="group" aria-label={s.title || plural}>
              {s.title && <h4>{s.title}</h4>}
              {s.rows.map((x) => {
                i++;
                return (
                  <button
                    key={x.name}
                    type="button"
                    id={uid + i}
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === active}
                    data-i={i}
                    className={"kp__row" + (i === active ? " is-active" : "")}
                    onClick={() => onPick(x.name, eff)}
                  >
                    <span>{x.name}</span><i>{x.count}</i>
                  </button>
                );
              })}
            </div>
          ))}
          {!hits.length && (
            <div className="kp__none">
              <p>No {noun} matches “{query}”.</p>
              <button type="button" onClick={() => onSearch(query)}>Search titles and descriptions instead</button>
            </div>
          )}
        </div>
        {letters.length > 0 && (
          <div
            className="kp__az"
            ref={azRef}
            aria-label="Jump to a letter"
            onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
            onPointerMove={(e) => { if (e.buttons) scrub(e); }}
          >
            {letters.map((l) => (
              <span key={l} className={(filled.has(l) ? "" : "is-empty") + (here === l ? " is-here" : "")}>{l}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
