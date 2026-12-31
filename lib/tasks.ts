/*
  The task map: what a person says, and which component answers it.

  The chat used to have one answer for everything: a sentence, then up to
  eight buttons. 218 artists became eight, and "filter by artist" went to a
  model that could only write about it. A task has a component that suits it,
  and most tasks are plain enough to recognise without a model at all.

  resolveTask reads one message and names the action for it, or returns null
  and leaves it to the agent. It only claims a message it understands WHOLE:
  "posters by Rilke about war" is the agent's, "works by Rilke" is not.
  The keys it returns are the ones every other door uses (buttons, "/"
  commands, the offers), so the doors cannot drift apart.

    pick:<kind>:<scope>[:<query>]   open the picker for a category
                                    scope: library | field | auto
    only:<term>                     the whole library, narrowed to this term
    within:<term>                   what is showing, narrowed further
    like:<id>                       what looks like this image
    sort-*, tags, filter, post-release
    ability:<id>[:<topic>]          one of the abilities (lib/abilities/say.ts)

  The full map, with what each task reads and changes, is docs/task-map.md.
*/

import { sayAbility } from "./abilities/say";

export type Term = { name: string; kind: string; count: number };
export type TaskCtx = {
  terms: Term[];
  /** something (a filter, a search, the agent) already narrows the field */
  narrowed: boolean;
  /** the image open in the image panel, if any, and its artist */
  selected: { id: number; artist: string | null } | null;
};

/** case and accents folded away: "hutte" finds "Hütte" */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ").trim();

const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** every typed word starts some word of the name, in any order */
export function matchesName(name: string, query: string): boolean {
  const ws = words(name);
  return words(query).every((q) => ws.some((w) => w.startsWith(q)));
}

/** the letter a name files under in an A to Z; anything else is "#" */
export function letterOf(name: string): string {
  const c = fold(name).charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

/* the words people use for each category */
const KIND_WORDS: Record<string, string> = {
  artist: "artists?|artist names?|designers?|photographers?|makers?",
  work: "work types?|types? of work|kinds? of work",
  carrier: "carriers?",
  period: "periods?|decades?|eras?|years?",
  style: "styles?|movements?",
  subject: "subjects?|topics?|themes?",
  mood: "moods?",
  color: "colou?rs?",
  material: "materials?",
  process: "process(?:es)?|techniques?",
  format: "formats?",
};
const VERB = "(?:filter|search|browse|find|show|list|see|view|pick|choose|select|look|explore|get|give|open)";
const FILL = "(?:me|for|by|through|up|at|all|of|the|an?|some|every|different)";

const LEAD = /^(?:please|can you|could you|can i|i want to|i would like to|i'd like to|let me|let's|hey|hi|atlas)[, ]+/;

export function resolveTask(text: string, ctx: TaskCtx): string | null {
  let t = fold(text).replace(/[?.!]+$/, "").replace(/,? please$/, "").trim();
  const whole = t;
  while (LEAD.test(t)) t = t.replace(LEAD, "");
  if (!t || t.split(" ").length > 24) return null;
  const able = sayAbility(t) ?? sayAbility(whole);
  if (able) return able;
  if (t.split(" ").length > 9) return null;

  /* ---- the image in hand ---- */
  if (ctx.selected) {
    if (/^(?:show |find )?(?:me )?(?:more|images|others?|similar)(?: images| ones)? (?:like|to) (?:this|it)(?: one| image)?$/.test(t) || /^(?:show |find )?(?:me )?similar(?: images| ones)?$/.test(t))
      return "like:" + ctx.selected.id;
    if (ctx.selected.artist && /^(?:show |find )?(?:me )?(?:more|works?|everything|others?) (?:by|from) (?:this|the same) (?:artist|designer|photographer|person)$/.test(t))
      return "only:" + ctx.selected.artist;
  }

  /* ---- the field as a whole ---- */
  if (/^(?:show |see )?(?:me )?(?:everything|all images|the whole (?:library|archive))(?: again)?$/.test(t)
    || /^(?:reset|start over|clear(?: all)?(?: the)? (?:filters?|field|canvas)|release(?: the field)?)$/.test(t)) return "post-release";
  const sort = t.match(/^(?:sort|arrange|order)(?: (?:the canvas|the field|these|them|it|everything))? by (colou?r|light|brightness|period|decade|date|kind|type)$/);
  if (sort) return "sort-" + (/^col/.test(sort[1]) ? "colour" : /light|bright/.test(sort[1]) ? "light" : /period|decade|date/.test(sort[1]) ? "period" : "kind");
  if (/^(?:list|show|see)(?: me)?(?: all)?(?: of)?(?: the)? (?:tags|keyterms)$/.test(t)) return "tags";
  if (/^filter(?: by)?(?: an?)?(?: keyterms?)?$/.test(t)) return "filter";

  /* ---- a category: open its picker ---- */
  const has = new Set(ctx.terms.map((x) => x.kind));
  const artists = ctx.terms.filter((x) => x.kind === "artist");
  for (const [kind, w] of Object.entries(KIND_WORDS)) {
    if (!has.has(kind)) continue;
    if (new RegExp("^(?:" + VERB + "(?: " + FILL + ")* )?(?:" + w + ")(?: list)?$").test(t)
      || new RegExp("^(?:which|what|who are the|who are) ?(?:" + w + ")(?: (?:do you have|are there|are here|are in (?:here|the (?:archive|library))))?$").test(t))
      return "pick:" + kind + ":auto";
  }

  /* ---- a name ---- */
  let name = t.replace(new RegExp("^" + VERB + "(?: " + FILL + ")* "), "");
  const credited = /^(?:(?:works?|images?|pictures?|pieces?|art|everything|anything) )?(?:by|from) |^(?:artist|designer|photographer)(?: named| called)?:? /;
  const by = credited.test(name);
  name = name.replace(credited, "").trim();
  if (!name) return null;

  const exact = artists.find((x) => fold(x.name) === name);
  if (exact) return "only:" + exact.name;

  /* part of a name. A lone word that also means something else here ("king",
     "stone") is only a name when the sentence says so. */
  const nw = words(name);
  const plain = new Set(ctx.terms.filter((x) => x.kind !== "artist").flatMap((x) => words(x.name)));
  if (nw.length && nw.length <= 4 && nw.every((w) => w.length > 1) && nw.join("").length >= 4 && (by || !nw.some((w) => plain.has(w)))) {
    const full = artists.filter((x) => { const ws = words(x.name); return nw.every((w) => ws.includes(w)); });
    if (full.length === 1) return "only:" + full[0].name;
    if (full.length > 1) return "pick:artist:library:" + name;
    if (by) {
      const near = artists.filter((x) => matchesName(x.name, name));
      if (near.length) return "pick:artist:library:" + name;
    }
  }

  /* a keyterm said exactly, with nothing else in play */
  if (!ctx.narrowed && !by) {
    const term = ctx.terms.find((x) => x.kind !== "artist" && fold(x.name) === name);
    if (term) return "only:" + term.name;
  }
  return null;
}
