/*
  Curate: choose what belongs together, and say why.

  Reading, ordering, pacing, finding what is missing and hanging are worked
  out from the records and from measuring the pictures. Naming a theme,
  judging, arguing and writing are done by a model that is shown the pictures,
  and checked here before anything is handed on.
*/
import { TAXONOMY } from "../taxonomy";
import type { Ability, Block, Ctx, Hung, Work } from "./types";
import { choose, fit, groupFor, hueName, idf, kin, library, line, listed, looksOf, many, marksOf, nameCase, needGroup, rec, shared, step, theImage, upper, type Group, type Look, type Mark, type Rec } from "./records";
import { checked, hollow, named, strangers, STYLE, termsFor, think, without, words } from "./think";
import { article, media as findMedia, people } from "./web";

const knownOf = (rs: Rec[], more = "") => rs.map((r) => r.title + " " + r.tags.map((t) => t.name).join(" ") + " " + (r.desc ?? "") + " " + (r.text ?? "")).join(" ") + " " + more;
const picsOf = (rs: Rec[]) => rs.map((r) => ({ id: r.id, label: "Image #" + r.id }));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const lead = (g: Group) => (g.total > g.recs.length ? g.recs.length + " of " + g.total + " images from " + g.from : many(g.recs.length, "image") + " from " + g.from);
const tell = (terms: string[]) => listed(terms.map((t) => "“" + t + "”"));

/* ---------------------------------------------------------- read a group */
export type Reading = { marks: Mark[]; looks: Map<number, Look>; odd: { id: number; why: string }[]; core: Rec[]; said: { head: string; text: string }[] };
export async function read(group: Rec[]): Promise<Reading> {
  const looks = await looksOf(group.map((r) => r.id)), ls = [...looks.values()], n = ls.length || 1, marks = marksOf(group);
  const share = (f: (l: Look) => boolean) => ls.filter(f).length;
  const said: Reading["said"] = [];
  const dark = share((l) => l.light < 0.33), bright = share((l) => l.light > 0.64), hard = share((l) => l.contrast > 0.75), soft = share((l) => l.contrast < 0.42);
  said.push({ head: "Light", text: (dark > n / 2 ? "Mostly dark: " + dark + " of " + n + "." : bright > n / 2 ? "Mostly bright: " + bright + " of " + n + "." : "Mixed: " + dark + " dark, " + bright + " bright, " + (n - dark - bright) + " between.") + (hard > n / 2 ? " Strong contrast in " + hard + "." : soft > n / 2 ? " Low contrast in " + soft + "." : "") });
  const hues = new Map<string, number>(); for (const l of ls) hues.set(hueName(l), (hues.get(hueName(l)) ?? 0) + 1);
  const top = [...hues].sort((a, b) => b[1] - a[1]);
  if (top.length) said.push({ head: "Colour", text: top[0][1] > n / 2 ? "Mostly " + top[0][0] + ": " + top[0][1] + " of " + n + (top[1] ? ", then " + top[1][0] + " (" + top[1][1] + ")" : "") + "." : "No single colour: " + top.slice(0, 3).map(([h, c]) => h + " " + c).join(", ") + "." });
  const mid = share((l) => Math.abs(l.x - 0.5) < 0.06 && Math.abs(l.y - 0.5) < 0.07), low = share((l) => l.y > 0.57), high = share((l) => l.y < 0.43), left = share((l) => l.x < 0.44), right = share((l) => l.x > 0.56), open = share((l) => l.empty > 0.45), even = share((l) => l.even > 0.86);
  const sides = ([["low in the frame", low], ["high in the frame", high], ["to the left", left], ["to the right", right]] as [string, number][]).sort((a, b) => b[1] - a[1])[0];
  said.push({ head: "Composition", text: (mid >= n * 0.45 ? "The weight sits in the middle in " + mid + " of " + n + "." : sides[1] >= n * 0.3 ? "The weight falls " + sides[0] + " in " + sides[1] + " of " + n + "." : "The weight moves around from image to image.")
    + (open >= n * 0.35 ? " " + open + " leave close to half the frame empty." : open === 0 ? " None leaves much of the frame empty." : "") + (even >= n * 0.4 ? " " + even + " are close to symmetrical." : "") });
  if (marks.length) said.push({ head: "What they share", text: upper(listed(marks.slice(0, 4).map((m) => m.term + " (" + m.n + ")"))) + "." });
  /* who doesn't belong: by what it is filed under, or by how far its look is from the rest */
  const m = { light: mean(ls.map((l) => l.light)), colour: mean(ls.map((l) => l.colour)), contrast: mean(ls.map((l) => l.contrast)) };
  const sd = (k: "light" | "colour" | "contrast") => Math.sqrt(mean(ls.map((l) => (l[k] - m[k]) ** 2))) || 1;
  const s = { light: sd("light"), colour: sd("colour"), contrast: sd("contrast") }, odd: Reading["odd"] = [];
  if (group.length >= 5) for (const r of group) {
    const l = looks.get(r.id), f = fit(r, marks), z = l ? { light: (l.light - m.light) / s.light, colour: (l.colour - m.colour) / s.colour } : null;
    const lacks = marks.slice(0, 4).filter((x) => !r.has.has(x.term));
    if (marks.length >= 2 && f < 0.3) odd.push({ id: r.id, why: "Not filed under " + listed(lacks.slice(0, 3).map((x) => x.term)) });
    else if (z && Math.abs(z.light) > 2.1 && s.light > 0.06) odd.push({ id: r.id, why: "Much " + (z.light > 0 ? "brighter" : "darker") + " than the rest" });
    else if (z && z.colour > 2.3 && s.colour > 0.04) odd.push({ id: r.id, why: "Far more colourful than the rest" });
  }
  const out = new Set(odd.map((o) => o.id));
  return { marks, looks, odd: odd.slice(0, Math.floor(group.length / 3)), core: group.filter((r) => !out.has(r.id)), said };
}
export const readset: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 48, least: 3, terms: termsFor });
  if (!g) return needGroup(ctx, "readset", "Which group should I read? Narrow the canvas first, or start with one of these.");
  const r = await read(g.recs), n = r.looks.size;
  step(ctx, "readset", lead(g), n + " measured, " + (r.odd.length ? r.odd.length + " apart" : "none apart"));
  const both = r.said.map((s) => s.text);
  return { steps: ctx.steps, ids: g.recs.map((x) => x.id), reply: (r.marks.length ? upper(tell(r.marks.slice(0, 3).map((m) => m.term))) + (r.marks.length > 1 ? " hold" : " holds") + " this group together." : "Nothing in the records holds this group together.") + "\n" + both[0] + (r.odd.length ? "\n" + many(r.odd.length, "image") + (r.odd.length === 1 ? " stands" : " stand") + " apart." : ""),
    piece: { ability: "readset", title: "How this group looks", lead: "Read from " + lead(g) + ".", ids: g.recs.map((x) => x.id),
      blocks: [{ is: "points", items: r.said.map((s) => ({ text: s.head, sub: s.text })) },
        ...(r.odd.length ? [{ is: "works" as const, head: "Stands apart", items: r.odd.map((o) => ({ id: o.id, label: rec(o.id)!.title, text: o.why })) }] : [])],
      acts: [{ do: "run", label: "Name the theme", ability: "theme" }, { do: "run", label: "Put them in sequence", ability: "sequence" }, ...(r.odd.length ? [{ do: "show" as const, label: "Leave those out", ids: r.core.map((x) => x.id) }] : [])],
      note: "Light, colour and balance are measured on each picture. What they share comes from the keyterms." } };
};

/* --------------------------------------------------------- name a theme */
export type Theme = { title: string; sentence: string; evidence: { id: number; seen: string }[]; left_out: { id: number; why: string }[] };
export async function nameTheme(g: Rec[], topic?: string, r?: Reading): Promise<{ theme: Theme; left: string[]; mended: number }> {
  const ids = new Set(g.map((x) => x.id)), known = knownOf(g, topic);
  const ask = "These " + g.length + " images were put together" + (topic ? " for \"" + topic + "\"" : "") + ". Look at every one, then name the single idea they share.\n\nRecords:\n" + g.map(line).join("\n")
    + (r?.marks.length ? "\n\nThe group holds far more of these keyterms than the archive does: " + r.marks.slice(0, 6).map((m) => m.term + " (" + m.n + " of " + g.length + ")").join(", ") + "." : "")
    + "\n\nThe idea must be specific enough that a stranger could use it to decide which new images belong. \"Beauty\", \"emotion\" or a list of subjects is not an idea. It must be true of what is in the pictures.\n" + STYLE
    + "\n\nAnswer {\"title\":\"two to five words\",\"sentence\":\"the idea, one sentence of at most 28 words\",\"evidence\":[{\"id\":0,\"seen\":\"what in this picture shows it, at most 16 words\"}],\"left_out\":[{\"id\":0,\"why\":\"at most 10 words\"}]}\nGive evidence for every image that fits. An image your sentence is not true of must be left out.";
  const faults = (x: Theme) => {
    const f: string[] = [], ev = x.evidence ?? [], out = x.left_out ?? [];
    if (words(x.title) < 1 || words(x.title) > 7) f.push("The title needs two to five words.");
    if (words(x.sentence) < 6 || words(x.sentence) > 34) f.push("The sentence has " + words(x.sentence) + " words; the most is 28.");
    for (const e of [...ev, ...out]) if (!ids.has(Number(e.id))) f.push("#" + e.id + " is not one of the images.");
    for (const i of ids) if (![...ev, ...out].some((e) => Number(e.id) === i)) f.push("#" + i + " is neither shown to fit nor left out.");
    if (ev.length < Math.min(3, ids.size)) f.push("At least three images must show the idea.");
    for (const w of strangers([x.title + ".", x.sentence, ...ev.map((e) => e.seen)].join(" "), known)) f.push("\"" + w + "\" is a name or date that is not in the records.");
    const h = hollow(x.title + " " + x.sentence + " " + ev.map((e) => e.seen).join(" ")); if (h.length) f.push("Replace: " + h.join(", ") + ".");
    return f;
  };
  const got = await checked<Theme>(ask, faults, { pics: picsOf(g), max: 1800 });
  const t = got.out, seen = new Set<number>();
  const good = <T extends { id: number }>(xs: T[] | undefined) => (xs ?? []).map((e) => ({ ...e, id: Number(e.id) })).filter((e) => ids.has(e.id) && !seen.has(e.id) && !!seen.add(e.id));
  t.evidence = good(t.evidence); t.left_out = good(t.left_out);
  t.title = String(t.title ?? "").replace(/[“”".]/g, "").trim() || "Untitled"; t.sentence = String(t.sentence ?? "").trim();
  return { theme: t, left: got.left, mended: got.mended };
}
export const theme: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 10, least: 3, terms: termsFor });
  if (!g) return needGroup(ctx, "theme", "Which images? Narrow the canvas first, or start with one of these.");
  const r = await read(g.recs); step(ctx, "readset", lead(g), r.marks.slice(0, 3).map((m) => m.term).join(", ") || "little in common");
  const { theme: t } = await nameTheme(g.recs, ctx.args.topic, r);
  step(ctx, "theme", "looked at " + g.recs.length, t.evidence.length + " show it" + (t.left_out.length ? ", " + t.left_out.length + " don’t" : ""));
  return { steps: ctx.steps, ids: [...t.evidence, ...t.left_out].map((e) => e.id), reply: t.title + ".\n" + t.sentence,
    piece: { ability: "theme", title: t.title, lead: t.sentence, ids: t.evidence.map((e) => e.id),
      blocks: [{ is: "works", head: "Where you can see it", items: t.evidence.map((e) => ({ id: e.id, label: rec(e.id)!.title, text: e.seen })) },
        ...(t.left_out.length ? [{ is: "works" as const, head: "Doesn’t fit", items: t.left_out.map((e) => ({ id: e.id, label: rec(e.id)!.title, text: e.why })) }] : [])],
      acts: [{ do: "run", label: "Write the wall text", ability: "walltext", args: { ids: t.evidence.map((e) => e.id), title: t.title, text: t.sentence } }, { do: "run", label: "Make a visual essay", ability: "essay", args: { ids: t.evidence.map((e) => e.id) } }, ...(t.left_out.length ? [{ do: "show" as const, label: "Show only those that fit", ids: t.evidence.map((e) => e.id) }] : [])],
      note: "Atlas looked at " + lead(g) + ". The theme is a reading, not a fact." } };
};

/* ------------------------------------------------------ put in sequence */
const apartHue = (a: Look, b: Look) => { const d = Math.abs(a.hue - b.hue) % 360; return (Math.min(d, 360 - d) / 180) * Math.min(1, Math.min(a.colour, b.colour) * 5); };
export function apart(a: Rec, b: Rec, L: Map<number, Look>): number {
  const x = L.get(a.id), y = L.get(b.id), k = 1 - Math.min(1, kin(a, b) * 2.2);
  if (!x || !y) return 0.3 + 0.7 * k;
  return 0.42 * k + 0.22 * Math.abs(x.light - y.light) * 1.6 + 0.14 * apartHue(x, y) + 0.1 * Math.min(1, Math.abs(x.colour - y.colour) * 3) + 0.12 * Math.hypot(x.x - y.x, x.y - y.y) * 3;
}
const loud = (l?: Look) => (l ? 0.45 * l.contrast + 0.35 * Math.min(1, l.colour * 2.5) + 0.2 * (1 - l.empty) : 0.5);
/** the shortest walk through the group: each image next to one it leads to */
export function walk(group: Rec[], L: Map<number, Look>): Rec[] {
  if (group.length < 3) return group;
  const n = group.length, D = group.map((a) => group.map((b) => apart(a, b, L))), cost = (o: number[]) => o.slice(1).reduce((s, x, i) => s + D[o[i]][x], 0);
  let best: number[] = [], low = Infinity;
  for (let s = 0; s < n; s += Math.max(1, Math.floor(n / 12))) {
    const left = new Set(group.keys()), o = [s]; left.delete(s);
    while (left.size) { const at = o[o.length - 1]; let bi = -1, bd = Infinity; for (const j of left) if (D[at][j] < bd) { bd = D[at][j]; bi = j; } o.push(bi); left.delete(bi); }
    for (let go = true, k = 0; go && k < 30; k++) { go = false;
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        const a = i ? D[o[i - 1]][o[i]] : 0, b = j < n - 1 ? D[o[j]][o[j + 1]] : 0, c = i ? D[o[i - 1]][o[j]] : 0, d = j < n - 1 ? D[o[i]][o[j + 1]] : 0;
        if (c + d < a + b - 1e-9) { o.splice(i, j - i + 1, ...o.slice(i, j + 1).reverse()); go = true; }
      } }
    const c = cost(o); if (c < low) { low = c; best = [...o]; }
  }
  /* it opens on the stronger of its two ends and closes on the quieter */
  const o = best.map((i) => group[i]);
  return loud(L.get(o[0].id)) >= loud(L.get(o[n - 1].id)) ? o : o.reverse();
}
/** why this one follows that one */
function because(a: Rec, b: Rec, L: Map<number, Look>): string {
  const s = shared(a, b).filter((t) => idf(t.name) > 0.9).slice(0, 2).map((t) => (t.kind === "artist" ? nameCase(t.name) : t.name)), x = L.get(a.id), y = L.get(b.id), by: string[] = [];
  if (x && y) {
    if (y.light - x.light > 0.25) by.push("the light comes up"); else if (x.light - y.light > 0.25) by.push("it darkens");
    if (y.colour - x.colour > 0.14) by.push("colour arrives"); else if (x.colour - y.colour > 0.14) by.push("colour drains");
    if (!by.length && x.colour > 0.12 && y.colour > 0.12 && apartHue(x, y) < 0.12) by.push("the same " + hueName(y));
  }
  return upper([s.length ? "both " + s.join(", ") : "", ...by].filter(Boolean).join("; ") || "A change of subject");
}
export async function ordered(ctx: Ctx, most = 40): Promise<{ g: Group; o: Rec[]; L: Map<number, Look> } | null> {
  const g = await groupFor(ctx, { most, least: 3, terms: termsFor });
  if (!g) return null;
  const L = await looksOf(g.recs.map((r) => r.id));
  return { g, o: walk(g.recs, L), L };
}
export const sequence: Ability = async (ctx) => {
  const s = await ordered(ctx, 48);
  if (!s) return needGroup(ctx, "sequence", "Which images should I put in order? Narrow the canvas first, or start with one of these.");
  const { g, o, L } = s, ids = o.map((r) => r.id), jumps = o.slice(1).map((r, i) => apart(o[i], r, L)), before = g.recs.slice(1).map((r, i) => apart(g.recs[i], r, L));
  const better = Math.round((1 - mean(jumps) / (mean(before) || 1)) * 100);
  step(ctx, "sequence", lead(g), "in order" + (better > 3 ? ", steps " + better + "% smaller" : ""));
  return { steps: ctx.steps, ids, ordered: true, reply: many(o.length, "image") + " in order.\nIt opens with “" + o[0].title + "” and closes with “" + o.at(-1)!.title + "”.",
    piece: { ability: "sequence", title: "In sequence", lead: "Each image leads to the next, by what they share, their light and their colour.", ids, ordered: true,
      blocks: [{ is: "works", items: o.map((r, i) => ({ id: r.id, label: r.title, text: i ? because(o[i - 1], r, L) : "Opens: the stronger of the two ends" })) }],
      acts: [{ do: "run", label: "Set the pace", ability: "pace", args: { ids } }, { do: "run", label: "Lay out a wall", ability: "wall", args: { ids } }, { do: "sheet", label: "Contact sheet" }],
      note: lead(g) + ". Worked out by code, so the same images always give the same order." } };
};

/* --------------------------------------------------------- set the pace */
export type Chapter = { name: string; from: number; to: number };
export function paced(o: Rec[], L: Map<number, Look>) {
  const jumps = o.slice(1).map((r, i) => apart(o[i], r, L)), m = mean(jumps), sd = Math.sqrt(mean(jumps.map((j) => (j - m) ** 2)));
  /* a break goes where the change is biggest, and never leaves one image alone */
  const cuts: number[] = [], most = Math.max(1, Math.min(5, Math.floor(o.length / 4))) - 1;
  for (const [j, i] of jumps.map((x, i) => [x, i + 1] as const).sort((a, b) => b[0] - a[0])) {
    if (cuts.length >= most || j < m + 0.35 * sd) break;
    if (i >= 2 && o.length - i >= 2 && cuts.every((c) => Math.abs(c - i) >= 2)) cuts.push(i);
  }
  const at = [0, ...cuts.sort((a, b) => a - b), o.length], used = new Set<string>();
  const chapters: Chapter[] = at.slice(0, -1).map((from, k) => {
    const part = o.slice(from, at[k + 1]), n = new Map<string, number>();
    for (const r of part) for (const t of r.tags) if (!["format", "carrier", "color"].includes(t.kind)) n.set(t.name, (n.get(t.name) ?? 0) + 1);
    const top = [...n].filter(([t]) => !used.has(t)).map(([t, c]) => [t, (c / part.length) * (0.6 + idf(t))] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "part " + (k + 1);
    used.add(top); return { name: upper(top), from, to: at[k + 1] };
  });
  const v = o.map((r) => loud(L.get(r.id))), role = new Map<number, string>();
  const peak = v.indexOf(Math.max(...v.slice(1, -1).length ? v.slice(1, -1) : v));
  for (const c of chapters) {
    let slow = -1; for (let i = Math.max(1, c.from); i < Math.min(c.to, o.length - 1); i++) if (i !== peak && (slow < 0 || v[i] < v[slow])) slow = i;
    if (slow > 0 && c.to - c.from >= 3) role.set(slow, "Slow down. The quietest here: give it room of its own");
  }
  role.set(peak, "The high point. Largest, and alone on its stretch of wall");
  role.set(0, "Open. Let people arrive before the next one");
  role.set(o.length - 1, "End. Leave space after it");
  return { chapters, role, peak, v };
}
export const pace: Ability = async (ctx) => {
  const s = await ordered(ctx, 32);
  if (!s) return needGroup(ctx, "pace", "Which images should I pace? Narrow the canvas first, or start with one of these.");
  /* already in an order worth keeping: the one it was given */
  const keep = !!ctx.args.ids?.length && ctx.args.ids.length === s.g.recs.length, o = keep ? s.g.recs : s.o, { chapters, role, peak } = paced(o, s.L), ids = o.map((r) => r.id);
  step(ctx, "sequence", lead(s.g), keep ? "kept as it was" : "in order"); step(ctx, "pace", many(o.length, "image"), many(chapters.length, "part") + ", high point at " + (peak + 1));
  return { steps: ctx.steps, ids, ordered: true, reply: many(chapters.length, "part") + ": " + listed(chapters.map((c) => c.name.toLowerCase())) + ".\nThe high point is number " + (peak + 1) + ", “" + o[peak].title + "”.",
    piece: { ability: "pace", title: "Pace", lead: chapters.length > 1 ? "It breaks " + (chapters.length === 2 ? "once" : chapters.length - 1 + " times") + ", where one image to the next changes most." : "One part, with no break: nothing changes enough to need one.", ids, ordered: true,
      blocks: chapters.map((c): Block => ({ is: "works", head: c.name, items: o.slice(c.from, c.to).map((r, i) => ({ id: r.id, label: r.title, text: role.get(c.from + i), big: role.has(c.from + i) })) })),
      acts: [{ do: "run", label: "Lay out a wall", ability: "wall", args: { ids } }, { do: "sheet", label: "Contact sheet" }],
      note: "How loud an image is comes from its contrast, colour and how full its frame is." } };
};

/* ------------------------------------------------------ what is missing */
export type Gap = { kind: string; term: string; text: string; size: number };
/* a museum can’t fill these, and few archives miss them */
const BORN_DIGITAL = new Set(["3d render", "meme", "screenshot", "screen display", "digital photograph", "digital painting", "vector art", "typeface specimen", "mixed media"]);
export async function findGaps(group: Rec[], whole: boolean): Promise<{ gaps: Gap[]; view: { text: string; sub: string }[] }> {
  const { all, df } = library(), n = group.length, here = new Map<string, number>(), gaps: Gap[] = [];
  for (const r of group) for (const t of r.has) here.set(t, (here.get(t) ?? 0) + 1);
  const marks = new Set(marksOf(group, 0.5).map((m) => m.kind));
  for (const kind of ["period", "material", "process", "work", "subject", "mood"]) {
    /* a group made of posters doesn't lack paintings: its own kind is its frame */
    if (!whole && marks.has(kind) && kind !== "period") continue;
    const terms = TAXONOMY[kind].filter((t) => t !== "undated"), covered = group.filter((r) => r.tags.some((t) => t.kind === kind && t.name !== "undated")).length;
    if (covered < Math.max(4, n * 0.2)) continue;
    for (const t of terms) {
      const c = here.get(t) ?? 0, of = df.get(t) ?? 0;
      if (whole) { const usual = covered / terms.length; if (c < usual * 0.15) gaps.push({ kind, term: t, text: c ? "Only " + many(c, "image") : "None at all", size: (usual - c) / usual + (kind === "period" ? 0.35 : 0) + (c ? 0 : 0.2) - (BORN_DIGITAL.has(t) ? 0.6 : 0) }); }
      else { const due = (of / all.size) * n; if (due >= 1.6 && c < due * 0.25) gaps.push({ kind, term: t, text: (c ? "Only " + c : "None") + " here. A group this size would usually have about " + Math.round(due), size: (due - c) / Math.sqrt(due) }); }
    }
  }
  /* whose eyes: from the public records of the artists */
  const names = [...new Set(group.flatMap((r) => r.artist))].slice(0, 220), book = names.length ? await people(names, 2, 6).catch(() => new Map()) : new Map();
  const who = [...book.values()].filter((p) => p && p.sure === "sure"), view: { text: string; sub: string }[] = [];
  const credited = group.filter((r) => r.artist.length).length;
  if (credited < n * 0.6) view.push({ text: "Makers", sub: n - credited + " of " + n + " name no maker, so whose view they show can’t be told." });
  if (who.length >= 5) {
    const from = new Map<string, number>(); for (const p of who) for (const c of p.from.slice(0, 1)) from.set(c, (from.get(c) ?? 0) + 1);
    const top = [...from].sort((a, b) => b[1] - a[1]), women = who.filter((p) => /female|woman/.test(p.gender ?? "")).length, men = who.filter((p) => /^male|^man|trans man/.test(p.gender ?? "")).length;
    if (top.length) view.push({ text: "Where they are from", sub: "Of " + who.length + " makers with a public record: " + top.slice(0, 4).map(([c, k]) => c + " " + k).join(", ") + "." + (absent(from).length ? " None from " + listed(absent(from)) + "." : "") });
    if (women + men >= 5) view.push({ text: "Women and men", sub: women + " women and " + men + " men, as Wikidata records them." });
    const alive = who.filter((p) => p.born && !p.died && p.born > 1940).length; view.push({ text: "Living", sub: alive + " of " + who.length + " are living." });
  }
  return { gaps: gaps.sort((a, b) => b.size - a.size), view };
}
const PARTS: [string, RegExp][] = [["Africa", /Africa|Nigeria|Kenya|Ghana|Egypt|Senegal|Mali|Ethiopia|Morocco|Algeria|Congo|Cameroon|Zimbabwe/], ["Latin America", /Brazil|Mexico|Argentina|Chile|Colombia|Peru|Cuba|Venezuela|Uruguay/], ["South Asia", /India|Raj|Pakistan|Bangladesh|Sri Lanka|Nepal/], ["the Middle East", /Iran|Iraq|Turkey|Ottoman|Lebanon|Syria|Israel|Palestin|Saudi|Jordan/], ["East Asia", /Japan|China|Korea|Taiwan|Hong Kong/]];
const absent = (from: Map<string, number>) => PARTS.filter(([, r]) => ![...from.keys()].some((c) => r.test(c))).map(([p]) => p).slice(0, 4);
export const gaps: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 1200, least: 6, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "gaps", "I need at least six images to say what is missing.");
  const whole = !ctx.narrowed && !ctx.args.topic && !ctx.args.ids, { gaps: found, view } = await findGaps(g.recs, whole);
  const by = new Map<string, Gap[]>(); for (const x of found) by.set(x.kind, [...(by.get(x.kind) ?? []), x]);
  const kinds = [...by].sort((a, b) => b[1][0].size - a[1][0].size), first = found[0];
  step(ctx, "gaps", many(g.recs.length, "image"), found.length ? many(found.length, "gap") : "nothing obvious", !found.length);
  const WORD: Record<string, string> = { period: "Periods", material: "Materials", process: "Processes", work: "Kinds of work", subject: "Subjects", mood: "Moods" };
  return { steps: ctx.steps, reply: first ? "The clearest gap is “" + first.term + "”.\n" + first.text + "." + (kinds.length > 1 ? "\nAlso thin: " + listed(kinds.slice(1, 4).map(([, v]) => v[0].term)) + "." : "") : "Nothing obvious is missing, going by how these are filed.",
    piece: { ability: "gaps", title: "What is missing", lead: whole ? "Across the whole archive, against its own list of keyterms." : "In " + g.from + " (" + g.total + "), against what the whole archive holds.",
      blocks: [...kinds.slice(0, 5).map(([k, v]): Block => ({ is: "points", head: WORD[k], items: v.slice(0, 4).map((x) => ({ text: upper(x.term), sub: x.text + "." })) })), ...(view.length ? [{ is: "points" as const, head: "Whose view", items: view }] : [])],
      acts: first ? [{ do: "run", label: "Fill the first gap", ability: "fillgap", args: whole ? {} : { ids: g.recs.map((r) => r.id).slice(0, 400) } }] : [],
      note: "Counted from the keyterms, so a gap can also mean something was filed under another word." } };
};

/* ------------------------------------------------------ give a critique */
const STANDARDS: Record<string, string> = {
  photograph: "Does the frame choose one thing, does the light do some of the telling, and is the moment the right one?",
  poster: "Is it understood from across a street in three seconds, and does it reward a second look up close?",
  "graphic design": "Is the order of reading clear, is every element needed, and does the type carry the voice?",
  "book spread": "Do the two pages work as one, is the text comfortable to read, and does the space have a purpose?",
  "book cover": "Does it make one promise about the book, and hold at the size of a stamp?",
  painting: "Does the surface, the colour and the drawing pull the same way, and does it hold the eye once the subject is known?",
  illustration: "Is it understood without its text, and does the way it is drawn add to what it says?",
  "record sleeve": "Can it be spotted in a rack, and does it sound like the record?",
  group: "Does each image earn its place, does the group say more than its images do alone, and would anything be missed if it were taken out?",
};
type Verdict = { verdict: string; strong: { id: number; say: string }[]; weak: { id: number; say: string }[]; change: string };
export const critique: Ability = async (ctx) => {
  const one = ctx.args.topic || ctx.args.ids ? null : theImage(ctx), g = one ? null : await groupFor(ctx, { most: 9, least: 2, terms: termsFor });
  if (!one && !g) return needGroup(ctx, "critique", "What should I judge? Open an image, narrow the canvas, or start with one of these.");
  const group = one ? [one] : g!.recs, asked = ctx.args.style?.trim(), kind = one ? one.work ?? "" : "group", standard = asked || STANDARDS[kind] || STANDARDS[/photo|film|screen/.test(kind) ? "photograph" : /poster|sign/.test(kind) ? "poster" : /page|book/.test(kind) ? "book spread" : one ? "graphic design" : "group"];
  const ids = new Set(group.map((r) => r.id)), known = knownOf(group, standard);
  const ask = "Judge " + (one ? "this image" : "these " + group.length + " images as a group") + " by ONE standard, and only this one:\n\"" + standard + "\"\n\nRecords:\n" + group.map(line).join("\n")
    + "\n\nBe honest and exact. Name what is strong and what is weak, always pointing at something visible: a corner, an edge, a line of type, where the light falls. At least one weakness. Do not soften it, do not be cruel, and do not judge the people shown.\n" + STYLE
    + "\n\nAnswer {\"verdict\":\"one sentence, at most 26 words, that answers the standard\",\"strong\":[{\"id\":0,\"say\":\"at most 24 words\"}],\"weak\":[{\"id\":0,\"say\":\"at most 24 words\"}],\"change\":\"the one change that would help most, at most 28 words\"}\n" + (one ? "Two to four of each." : "Two to four of each, naming different images.");
  const faults = (x: Verdict) => {
    const f: string[] = [], all = [...(x.strong ?? []), ...(x.weak ?? [])];
    if (!x.strong?.length || !x.weak?.length) f.push("It needs at least one strength and one weakness.");
    for (const a of all) { if (!ids.has(Number(a.id))) f.push("#" + a.id + " is not one of the images."); if (words(a.say) > 32) f.push("\"" + a.say.slice(0, 40) + "…\" is over 24 words."); }
    if (words(x.verdict) < 5 || words(x.verdict) > 34) f.push("The verdict needs 5 to 26 words.");
    const t = [x.verdict, x.change, ...all.map((a) => a.say)].join(" "); for (const w of strangers(t, known)) f.push("\"" + w + "\" is a name or date that is not in the records."); const h = hollow(t); if (h.length) f.push("Replace: " + h.join(", ") + ".");
    return f;
  };
  const { out: v } = await checked<Verdict>(ask, faults, { pics: picsOf(group), max: 1500, fine: !!one });
  const put = (xs: Verdict["strong"]) => (xs ?? []).filter((x) => ids.has(Number(x.id))).slice(0, 4).map((x) => ({ ...x, say: named(x.say) }));
  v.verdict = named(v.verdict); v.change = named(v.change);
  step(ctx, "critique", one ? "“" + one.title + "”" : lead(g!), put(v.strong).length + " strong, " + put(v.weak).length + " weak");
  const row = (x: { id: number; say: string }) => (one ? { text: x.say } : { text: x.say, ids: [Number(x.id)] });
  return { steps: ctx.steps, ...(one ? {} : { ids: group.map((r) => r.id) }), reply: v.verdict + "\nIt was judged by one standard, named on the card.",
    piece: { ability: "critique", title: one ? one.title : "Critique", lead: v.verdict, ids: group.map((r) => r.id),
      blocks: [{ is: "text", head: "Judged by", text: standard }, { is: "points", head: "Strong", items: put(v.strong).map(row) }, { is: "points", head: "Weak", items: put(v.weak).map(row) }, { is: "text", head: "What I would change", text: v.change }],
      acts: [{ do: "run", label: "Read the group", ability: "readset" }, ...(one ? [] : [{ do: "run" as const, label: "Put them in sequence", ability: "sequence" }])], note: "One opinion, by one standard. Ask for another: “critique this for how well it prints”." } };
};

/* ------------------------------------------------------ write wall text */
export type Wall = { title: string; intro: string; labels: { id: number; text: string }[] };
export async function write(g: Rec[], t: { title?: string; sentence?: string; topic?: string }): Promise<{ wall: Wall; cut: number }> {
  const ids = new Set(g.map((r) => r.id)), known = knownOf(g, (t.title ?? "") + " " + (t.sentence ?? "") + " " + (t.topic ?? ""));
  const ask = "Write the wall text for this small show. Look at every image first.\n" + (t.sentence ? "The idea: " + (t.title ? t.title + ". " : "") + t.sentence + "\n" : t.topic ? "The subject: " + t.topic + "\n" : "")
    + "\nRecords, in hanging order:\n" + g.map(line).join("\n") + "\n\nThe introduction is 45 to 90 words. It says what the idea is, why these images show it, and what to look for. Each label is 14 to 34 words: first something a visitor can check by looking, then what this picture adds that the others don't. Never restate the idea in a label, and never end two labels the same way. Never guess who made something, when, or what happened outside the frame. " + STYLE
    + "\n\nAnswer {\"title\":\"two to six words\",\"intro\":\"\",\"labels\":[{\"id\":0,\"text\":\"\"}]}";
  const faults = (x: Wall) => {
    const f: string[] = [], lab = new Map((x.labels ?? []).map((l) => [Number(l.id), String(l.text)]));
    if (words(x.intro) < 38 || words(x.intro) > 104) f.push("The introduction has " + words(x.intro) + " words; it needs 45 to 90.");
    for (const i of ids) if (!lab.has(i)) f.push("#" + i + " has no label.");
    for (const [i, s] of lab) { if (!ids.has(i)) f.push("#" + i + " is not one of the images."); if (words(s) > 42) f.push("The label for #" + i + " has " + words(s) + " words; the most is 34."); const own = rec(i); if (own) for (const w of strangers(s, known)) f.push("In the label for #" + i + ", \"" + w + "\" is a name or date the record does not hold."); }
    for (const w of strangers(x.intro ?? "", known)) f.push("In the introduction, \"" + w + "\" is a name or date the records do not hold.");
    /* a label that only repeats the idea is a label nobody needs */
    const ends = [...lab.entries()].map(([i, s]) => [i, s.toLowerCase().replace(/[^\p{L} ]/gu, "").trim().split(/\s+/).slice(-3).join(" ")] as const), same = ends.filter(([, e], _, l) => l.filter(([, o]) => o === e).length > 1);
    if (same.length) f.push("The labels for " + same.map(([i]) => "#" + i).join(", ") + " end the same way. Say what each picture adds instead.");
    const h = hollow([x.title, x.intro, ...lab.values()].join(" ")); if (h.length) f.push("Replace: " + h.join(", ") + ".");
    return f;
  };
  const { out } = await checked<Wall>(ask, faults, { pics: picsOf(g), max: 2600 });
  let cut = 0;
  const tidy = (s: string) => { const bad = strangers(s, known); if (bad.length) cut++; return without(String(s ?? "").trim(), bad); };
  const lab = new Map((out.labels ?? []).map((l) => [Number(l.id), l.text]));
  return { wall: { title: String(t.title || out.title || "Untitled").replace(/[“”"]/g, "").replace(/\.$/, ""), intro: tidy(out.intro), labels: g.map((r) => ({ id: r.id, text: tidy(lab.get(r.id) ?? "") })) }, cut };
}
export const asText = (w: Wall) => w.title + "\n\n" + w.intro + "\n\n" + w.labels.map((l) => (rec(l.id)?.title ?? "") + "\n" + l.text).join("\n\n");
const cutNote = (n: number) => (n ? " " + many(n, "sentence") + " came out: " + (n === 1 ? "it" : "they") + " named something no record holds." : "");
export const walltext: Ability = async (ctx) => {
  const one = ctx.args.topic || ctx.args.ids || ctx.narrowed ? null : theImage(ctx), g = one ? { recs: [one], from: "the open image", total: 1 } : await groupFor(ctx, { most: 9, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "walltext", "Which images should I write about? Open one, narrow the canvas, or start with one of these.");
  const { wall: w, cut } = await write(g.recs, { title: ctx.args.title, sentence: ctx.args.text, topic: ctx.args.topic });
  step(ctx, "walltext", lead(g), many(w.labels.length, "label") + ", " + words(w.intro) + " words to open");
  return { steps: ctx.steps, ...(one ? {} : { ids: g.recs.map((r) => r.id) }), reply: "“" + w.title + "”.\nAn introduction and " + many(w.labels.length, "label") + ".",
    piece: { ability: "walltext", title: w.title, lead: "", ids: g.recs.map((r) => r.id), blocks: [{ is: "text", text: w.intro }, { is: "works", items: w.labels.map((l) => ({ id: l.id, label: rec(l.id)!.title, text: l.text })) }],
      acts: [{ do: "copy", label: "Copy the text", text: asText(w) }, { do: "run", label: "Rewrite for an audience", ability: "audience", args: { ids: g.recs.map((r) => r.id), title: w.title, text: asText(w) } }, { do: "page", label: "Open as a page" }],
      note: "Written from the pictures and the records. Names and dates were checked against the records." + cutNote(cut) } };
};

/* ---------------------------------------------------- make an argument */
type Case = { claim: string; for: { id: number; say: string }[]; against: { id: number; say: string }[]; holds: string };
export async function arguing(ctx: Ctx): Promise<{ c: Case; g: Group; context: { title: string; url: string } | null } | null> {
  const g = await groupFor(ctx, { most: 12, least: 5, terms: termsFor });
  if (!g) return null;
  /* somewhere to disagree from: images on the same subject the group left out */
  const inside = new Set(g.recs.map((r) => r.id)), marks = marksOf(g.recs, 0.3);
  const rest = g.total <= 12 ? choose([...library().all.values()].filter((r) => !inside.has(r.id) && marks.slice(0, 3).filter((m) => r.has.has(m.term)).length === 1), 4) : [];
  const all = [...g.recs.slice(0, 10), ...rest], ids = new Set(all.map((r) => r.id));
  /* what the time was arguing about, when a movement is named */
  const moves = [...new Set(g.recs.flatMap((r) => r.tags.filter((t) => t.kind === "style").map((t) => t.name)))].map((t) => MOVES[t]).filter(Boolean), wiki = moves[0] ? await article(moves[0]).catch(() => null) : null;
  const known = knownOf(all, (ctx.args.topic ?? "") + " " + (wiki?.text ?? ""));
  const position = /\b(?:that|is|are|was|were|should|can|cannot|never|always|more|less|better|than)\b/i.test(ctx.args.topic ?? "") ? ctx.args.topic : null;
  const ask = (position ? "Argue this position: \"" + position + "\"." : "Take a position that these images can prove or disprove" + (ctx.args.topic ? ", about \"" + ctx.args.topic + "\"" : "") + ". A position is a claim someone sensible could disagree with, not a theme.") + " The claim is about what these pictures show, never about what photography or art does in general."
    + "\n\nRecords:\n" + all.map(line).join("\n") + (wiki ? "\n\nBackground, from Wikipedia on " + wiki.title + ": " + wiki.text.slice(0, 900) : "")
    + "\n\nPick the images that support it, and the ones that count against it. Both sides must point at something visible. An honest case has at least one image against. " + STYLE
    + "\n\nAnswer {\"claim\":\"one sentence, at most 24 words\",\"for\":[{\"id\":0,\"say\":\"why, at most 24 words\"}],\"against\":[{\"id\":0,\"say\":\"why, at most 24 words\"}],\"holds\":\"does the claim survive? one or two sentences, at most 45 words\"}\nThree to six for, one to four against.";
  const faults = (x: Case) => {
    const f: string[] = [], both = [...(x.for ?? []), ...(x.against ?? [])];
    if ((x.for ?? []).length < 3) f.push("It needs at least three images for the claim."); if (!(x.against ?? []).length) f.push("It needs at least one image against the claim.");
    if (/\b(?:photography|documentary|art|visual)\b.{0,30}\b(?:captur|show|reveal|highlight|depict|reflect|express|convey)/i.test(x.claim ?? "")) f.push("The claim says what photography or art does in general. Say something about the subject of these pictures.");
    if (words(x.claim) < 5 || words(x.claim) > 30) f.push("The claim needs 5 to 24 words.");
    const seen = new Set<number>(); for (const b of both) { const i = Number(b.id); if (!ids.has(i)) f.push("#" + b.id + " is not one of the images."); if (seen.has(i)) f.push("#" + i + " is used twice."); seen.add(i); if (words(b.say) > 32) f.push("The reason for #" + i + " is over 24 words."); }
    const t = [x.claim, x.holds, ...both.map((b) => b.say)].join(" "); for (const w of strangers(t, known)) f.push("\"" + w + "\" is a name or date no source here holds."); const h = hollow(t); if (h.length) f.push("Replace: " + h.join(", ") + ".");
    return f;
  };
  const { out: c } = await checked<Case>(ask, faults, { pics: picsOf(all), max: 2200 }), seen = new Set<number>();
  const good = (xs: Case["for"]) => (xs ?? []).map((x) => ({ id: Number(x.id), say: String(x.say) })).filter((x) => ids.has(x.id) && !seen.has(x.id) && !!seen.add(x.id));
  c.for = good(c.for); c.against = good(c.against); c.claim = named(c.claim); c.holds = named(c.holds); for (const x of [...c.for, ...c.against]) x.say = named(x.say);
  return { c, g, context: wiki ? { title: wiki.title, url: wiki.url } : null };
}
export const MOVES: Record<string, string> = { swiss: "International Typographic Style", brutalist: "Brutalist architecture", modernist: "Modernism", surreal: "Surrealism", expressionist: "Expressionism", psychedelic: "Psychedelic art", conceptual: "Conceptual art", minimalist: "Minimalism (visual arts)", documentary: "Documentary photography", glitch: "Glitch art", geometric: "Geometric abstraction" };
export const argue: Ability = async (ctx) => {
  const r = await arguing(ctx);
  if (!r) return needGroup(ctx, "argue", "What should I argue about? Give me a claim, narrow the canvas, or start with one of these.");
  const { c, g, context } = r;
  step(ctx, "argue", lead(g), c.for.length + " for, " + c.against.length + " against");
  const row = (x: { id: number; say: string }): Work => ({ id: x.id, label: rec(x.id)!.title, text: x.say }), ids = [...c.for, ...c.against].map((x) => x.id);
  return { steps: ctx.steps, ids, reply: c.claim + "\n" + c.for.length + " images support it, " + c.against.length + (c.against.length === 1 ? " counts" : " count") + " against.",
    piece: { ability: "argue", title: "An argument", lead: c.claim, ids: c.for.map((x) => x.id), blocks: [{ is: "works", head: "For", items: c.for.map(row) }, { is: "works", head: "Against", items: c.against.map(row) }, { is: "text", head: "Does it hold?", text: c.holds }, ...(context ? [{ is: "refs" as const, head: "Background", items: [{ text: "Wikipedia, “" + context.title + "”", url: context.url }] }] : [])],
      acts: [{ do: "run", label: "Build the exhibition", ability: "exhibition", args: { ids, topic: c.claim } }, { do: "show", label: "Show only those for", ids: c.for.map((x) => x.id) }], note: "Looked at " + lead(g) + "." } };
};

/* ------------------------------------------------------ lay out a wall */
/** each image at a size its role and its file can carry; centimetres */
export function hang(o: Rec[], L: Map<number, Look>, wide = 720): { walls: { width: number; height: number; items: Hung[] }[]; soft: number[] } {
  const { role, peak, chapters } = paced(o, L), starts = new Set(chapters.map((c) => c.from)), H = 320, EYE = 150, soft: number[] = [];
  const size = o.map((r, i) => {
    const ratio = Math.max(0.35, Math.min(3, r.w / r.h)), area = i === peak ? 9000 : role.has(i) ? 4200 : 2300;
    let h = Math.min(185, Math.sqrt(area / ratio)), w = h * ratio;
    if (w > 230) { w = 230; h = w / ratio; }
    /* below 60 dots an inch a print goes soft at arm's length: it needs a bigger file */
    if (r.w / (w / 2.54) < 60) soft.push(r.id);
    return { r, i, w, h };
  });
  /* two small ones of a kind may share a column */
  type Col = { w: number; items: { id: number; dy: number; w: number; h: number }[]; first: number };
  const cols: Col[] = [];
  for (let k = 0; k < size.length; k++) {
    const a = size[k], b = size[k + 1];
    if (b && !role.has(a.i) && !role.has(b.i) && !starts.has(b.i) && a.h + b.h < 125 && Math.abs(a.w - b.w) < 22 && cols.length % 3 === 1) {
      const all = a.h + b.h + 8; cols.push({ first: a.i, w: Math.max(a.w, b.w), items: [{ id: a.r.id, dy: all / 2 - a.h / 2, w: a.w, h: a.h }, { id: b.r.id, dy: -(all / 2 - b.h / 2), w: b.w, h: b.h }] }); k++;
    } else cols.push({ first: a.i, w: a.w, items: [{ id: a.r.id, dy: 0, w: a.w, h: a.h }] });
  }
  const gapAt = (c: Col) => (starts.has(c.first) ? 95 : c.first === peak || c.first === peak + 1 ? 60 : 28);
  const walls: { width: number; height: number; items: Hung[] }[] = []; let row: Col[] = [], used = 0;
  const put = () => {
    if (!row.length) return;
    const inner = row.reduce((s, c, i) => s + c.w + (i ? gapAt(c) : 0), 0); let x = (wide - inner) / 2; const items: Hung[] = [];
    row.forEach((c, i) => { if (i) x += gapAt(c); for (const t of c.items) items.push({ id: t.id, x: x + (c.w - t.w) / 2, y: EYE + t.dy - t.h / 2, w: t.w, h: t.h }); x += c.w; });
    walls.push({ width: wide, height: H, items: items.map((t) => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) })) }); row = []; used = 0;
  };
  for (const c of cols) { const need = c.w + (row.length ? gapAt(c) : 0); if (row.length && used + need > wide - 90) put(); used += row.length ? need : c.w; row.push(c); }
  put();
  return { walls, soft };
}
export const wall: Ability = async (ctx) => {
  const s = await ordered(ctx, 24);
  if (!s) return needGroup(ctx, "wall", "Which images should I hang? Narrow the canvas first, or start with one of these.");
  const keep = !!ctx.args.ids?.length && ctx.args.ids.length === s.g.recs.length, o = keep ? s.g.recs : s.o, { walls, soft } = hang(o, s.L), ids = o.map((r) => r.id), { peak } = paced(o, s.L);
  const all = walls.flatMap((w) => w.items), big = all.find((i) => i.id === o[peak].id)!;
  step(ctx, "sequence", lead(s.g), keep ? "kept as it was" : "in order"); step(ctx, "wall", many(o.length, "image"), many(walls.length, "wall"));
  return { steps: ctx.steps, ids, ordered: true, reply: many(o.length, "image") + " on " + many(walls.length, "wall") + " of " + walls[0].width / 100 + " metres.\nThe largest is “" + o[peak].title + "”, " + big.w + " by " + big.h + " cm.",
    piece: { ability: "wall", title: "The wall", lead: "Drawn to scale, with the centres at 150 cm, about eye height.", ids, ordered: true,
      blocks: [{ is: "wall", walls }, { is: "table", head: "Sizes", cols: ["No.", "Title", "Width × height"], rows: o.map((r, i) => { const h = all.find((x) => x.id === r.id)!; return [String(i + 1), r.title, h.w + " × " + h.h + " cm"]; }) }],
      acts: [{ do: "copy", label: "Copy the sizes", text: o.map((r, i) => { const h = all.find((x) => x.id === r.id)!; return i + 1 + ". " + r.title + ", " + h.w + " × " + h.h + " cm"; }).join("\n") }, { do: "page", label: "Open as a page" }, { do: "sheet", label: "Contact sheet" }],
      note: "These are print sizes I suggest. The archive doesn’t hold the size of the original works." + (soft.length ? " " + many(soft.length, "image") + (soft.length === 1 ? " needs" : " need") + " a larger file than the archive holds to print sharply at this size." : "") } };
};

/* ------------------------------------------------ write for an audience */
export const AUDIENCES: Record<string, { name: string; how: string; grade: number }> = {
  child: { name: "A child", how: "a child of eight. Short words, short sentences, and one question that makes them look again. No difficult ideas left unexplained, and nothing babyish.", grade: 6 },
  student: { name: "A student", how: "a student of art or design. Say how each thing was done and what to compare it with. Explain any term you use.", grade: 13 },
  buyer: { name: "A buyer", how: "someone deciding whether to buy a print. Say what it is, what it would be like to live with, and plainly what is not known: maker, date, edition. No sales talk and no prices.", grade: 12 },
};
/** roughly the school year a text asks for */
export function grade(s: string): number {
  const w = s.match(/[\p{L}’']+/gu) ?? [], n = Math.max(1, (s.match(/[.!?]+/g) ?? []).length), syl = w.reduce((a, x) => a + Math.max(1, (x.toLowerCase().replace(/e$/, "").match(/[aeiouy]+/g) ?? []).length), 0);
  return w.length ? 0.39 * (w.length / n) + 11.8 * (syl / w.length) - 15.59 : 0;
}
export const audience: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 7, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "audience", "Which images is the text about? Narrow the canvas first, or start with one of these.");
  let base = ctx.args.text ?? "", title = ctx.args.title ?? "";
  if (words(base) < 30) { const w = await write(g.recs, { topic: ctx.args.topic, title: ctx.args.title, sentence: base || undefined }); base = asText(w.wall); title = w.wall.title; step(ctx, "walltext", lead(g), "wrote the show’s text first"); }
  const said = (ctx.args.audience ?? "").toLowerCase(), named = Object.keys(AUDIENCES).filter((k) => said.includes(k) || (k === "child" && /kid|child|young|family/.test(said)) || (k === "buyer" && /buy|collector|client/.test(said)));
  const who = named.length ? named.map((k) => ({ key: k, ...AUDIENCES[k] })) : said ? [{ key: "own", name: upper(said), how: said + ".", grade: 14 }] : Object.entries(AUDIENCES).map(([key, v]) => ({ key, ...v }));
  const known = knownOf(g.recs, base), out: { name: string; text: string; grade: number }[] = [];
  await Promise.all(who.map(async (a, i) => {
    const { out: x } = await checked<{ text: string }>("Rewrite this show’s text for " + a.how + "\n\nThe text:\n" + base.slice(0, 5000) + "\n\nKeep the idea and every fact. Add no new fact, name or date. One piece of running text, 90 to 170 words, in two or three short paragraphs separated by a blank line. " + STYLE + "\n\nAnswer {\"text\":\"\"}",
      (y) => [...(words(y.text) < 70 || words(y.text) > 190 ? ["It has " + words(y.text) + " words; it needs 90 to 170."] : []), ...(grade(y.text ?? "") > a.grade + 1 ? ["It reads at about year " + Math.round(grade(y.text)) + "; use shorter words and sentences."] : []), ...strangers(y.text ?? "", known).map((w) => "\"" + w + "\" is not in the show’s text or records."), ...hollow(y.text ?? "").map((w) => "Replace \"" + w + "\".")], { max: 900 });
    out[i] = { name: a.name, text: without(String(x.text ?? "").trim(), strangers(x.text ?? "", known)), grade: grade(x.text ?? "") };
  }));
  step(ctx, "audience", listed(out.map((o) => o.name.toLowerCase())), out.map((o) => words(o.text) + " words").join(", "));
  return { steps: ctx.steps, ids: g.recs.map((r) => r.id), reply: "The same show, for " + listed(out.map((o) => o.name.toLowerCase())) + ".",
    piece: { ability: "audience", title: title || "For an audience", lead: "", ids: g.recs.map((r) => r.id), blocks: out.map((o): Block => ({ is: "text", head: o.name, text: o.text })),
      acts: [{ do: "copy", label: "Copy the text", text: out.map((o) => o.name + "\n\n" + o.text).join("\n\n\n") }], note: "Reads at about school year " + listed(out.map((o) => String(Math.max(1, Math.round(o.grade))))) + (out.length > 1 ? ", in that order." : ".") + " No fact was added." } };
};

/* ---------------------------------------------------------- mix media */
export const media: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 6, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "media", "What should the film and sound go with? Narrow the canvas first, or start with one of these.");
  const marks = marksOf(g.recs, 0.34).map((m) => m.term), topic = ctx.args.topic?.trim();
  const KINDS = ["video", "sound", "text"] as const, about = "These images are in a small show" + (topic ? " about \"" + topic + "\"" : "") + ". Records:\n" + g.recs.map(line).join("\n");
  const plan = await think<{ searches?: { kind: string; words: string }[] }>(about + "\n\nSuggest searches of an archive of old industrial and home films and silent film (video), poems, stories and instrumental music (sound), and out-of-copyright books (text), for things that would sit beside these images in one room. Match the subject or the time first, then the mood. Each search is ONE or TWO plain words likely to be in a title or a description, such as \"night\", \"lighthouse\" or \"factory\".\n\nAnswer {\"searches\":[{\"kind\":\"video|sound|text\",\"words\":\"\"}]} with three for each kind.", { pics: picsOf(g.recs.slice(0, 4)), max: 500 });
  const hunts = (plan.searches ?? []).filter((x) => (KINDS as readonly string[]).includes(x.kind)).slice(0, 9), pool2: Awaited<ReturnType<typeof findMedia>> = [];
  for (const got of await Promise.all(hunts.map((h) => findMedia(String(h.words).replace(/[^\p{L}\p{N} ]/gu, " "), h.kind as "video", 6)))) for (const m of got) if (!pool2.some((x) => x.url === m.url)) pool2.push(m);
  /* chosen from what came back, so the reason given is about the thing itself */
  const picked = !pool2.length ? [] : (await think<{ chosen?: { n: number; why: string }[] }>(about + "\n\nFound:\n" + pool2.map((m, i) => i + ". [" + m.kind + "] " + m.title + (m.by ? ", " + m.by : "") + (m.year ? ", " + m.year : "") + (m.about ? ": " + m.about : "")).join("\n") + "\n\nChoose what truly belongs beside these images: at most two of each kind, and none of a kind if nothing fits. Refuse anything lurid, or linked only by a word. Answer {\"chosen\":[{\"n\":0,\"why\":\"what it is and what it adds, from the lines above, at most 14 words\"}]}.", { max: 500 })).chosen ?? [];
  const items: Extract<Block, { is: "media" }>["items"] = picked.filter((x, i, l) => pool2[Number(x.n)] && l.findIndex((y) => Number(y.n) === Number(x.n)) === i).map((x) => { const { about: _, ...m } = pool2[Number(x.n)]; void _; return { ...m, why: String(x.why ?? "").slice(0, 140) }; });
  const kinds = (["video", "sound", "text"] as const).map((k) => ({ k, xs: items.filter((x) => x.kind === k).slice(0, 2) })).filter((x) => x.xs.length), HEAD = { video: "To watch", sound: "To hear", text: "To read" };
  const n = kinds.reduce((s, x) => s + x.xs.length, 0);
  step(ctx, "media", hunts.slice(0, 4).map((s) => s.words).join(", "), pool2.length + " found, " + n + " chosen", !n);
  if (!n) return { steps: ctx.steps, reply: "I found " + (pool2.length ? "some film, sound and text, but none of it belongs beside these." : "no film, sound or text for these that is free to use.")};
  return { steps: ctx.steps, ids: g.recs.map((r) => r.id), reply: many(n, "piece") + " to go with " + many(g.recs.length, "image") + ": " + listed(kinds.map((x) => x.xs.length + " to " + { video: "watch", sound: "hear", text: "read" }[x.k])) + ".",
    piece: { ability: "media", title: topic ? upper(topic) : "Film, sound and text", lead: "Things to put beside these images. They play here.", ids: g.recs.map((r) => r.id), blocks: [{ is: "works", items: g.recs.map((r) => ({ id: r.id, label: r.title })) }, ...kinds.map((x): Block => ({ is: "media", head: HEAD[x.k], items: x.xs }))],
      acts: [{ do: "page", label: "Open as a page" }], note: "From collections on the Internet Archive that somebody looks after: Prelinger films, LibriVox, netlabels and Project Gutenberg. Check the licence before you use one." } };
};
