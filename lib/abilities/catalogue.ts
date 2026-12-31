/*
  Catalogue: name what a thing is, so it can be found again.

  Nothing here changes a record. Each ability shows what it would change and
  why; a press on the full build is what saves it.
*/
import { hammingHex } from "../imaging";
import { canonical, KIND_OF, TAXONOMY } from "../taxonomy";
import { fold } from "../tasks";
import type { Ability, Act, Block } from "./types";
import { groupFor, kin, library, listed, looksOf, many, nameCase, needGroup, rec, shared, step, theImage, upper, type Rec } from "./records";
import { checked, termsFor, words } from "./think";
import { decade } from "./research";
import { alike, article, people, wikidata, years, type Person } from "./web";

/* -------------------------------------------------------- write alt text */
type Alt = { id: number; alt: string; long: string };
export const alt: Ability = async (ctx) => {
  const one = ctx.args.topic || ctx.args.ids ? null : theImage(ctx), g = one ? { recs: [one], from: "the open image", total: 1 } : await groupFor(ctx, { most: 12, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "alt", "Which images need it? Open one, narrow the canvas, or start with one of these.");
  const out: Alt[] = [];
  await Promise.all(Array.from({ length: Math.ceil(g.recs.length / 4) }, (_, k) => g.recs.slice(k * 4, k * 4 + 4)).map(async (part) => {
    const ids = new Set(part.map((r) => r.id));
    const { out: x } = await checked<{ rows: Alt[] }>("Write alt text for someone who can’t see these pictures.\n\nRecords:\n" + part.map((r) => "#" + r.id + " \"" + r.title + "\"").join("\n")
      + "\n\n\"alt\": the one thing they need, in 60 to 125 characters. Start with the subject, never with \"image of\" or \"photo of\". If the picture is mostly words, give the words. \"long\": two or three sentences: what is where, the light, the colours, any words. Describe only what is visible. Never name a real person from their face, and never guess age, race or feelings as fact.\n\nAnswer {\"rows\":[{\"id\":0,\"alt\":\"\",\"long\":\"\"}]}",
      (y) => { const f: string[] = [], got = new Map((y.rows ?? []).map((r) => [Number(r.id), r]));
        for (const i of ids) { const r = got.get(i); if (!r) { f.push("#" + i + " is missing."); continue; } const n = r.alt?.length ?? 0;
          if (n < 25 || n > 150) f.push("#" + i + ": the alt text has " + n + " characters; it needs 60 to 125."); if (/^\s*(?:an? )?(?:image|picture|photo(?:graph)?)\b(?: of)?/i.test(r.alt ?? "")) f.push("#" + i + " starts with the kind of image; start with the subject."); if (words(r.long) < 14) f.push("#" + i + ": the long description is too short."); }
        return f; }, { pics: part.map((r) => ({ id: r.id, label: "Image #" + r.id })), max: 1100 });
    for (const r of x.rows ?? []) if (ids.has(Number(r.id))) out.push({ id: Number(r.id), alt: String(r.alt).trim(), long: String(r.long).trim() });
  }));
  const rows = g.recs.map((r) => out.find((o) => o.id === r.id)).filter((x): x is Alt => !!x);
  step(ctx, "alt", many(g.recs.length, "image"), many(rows.length, "description"));
  const esc = (s: string) => "\"" + s.replace(/"/g, "\"\"") + "\"";
  return { steps: ctx.steps, ...(one ? {} : { ids: g.recs.map((r) => r.id) }), reply: "Alt text for " + many(rows.length, "image") + "." + (g.total > g.recs.length ? "\nI take twelve at a time; " + g.total + " matched." : ""),
    piece: { ability: "alt", title: "Alt text", lead: "", ids: rows.map((r) => r.id), blocks: [{ is: "works", items: rows.map((r) => ({ id: r.id, label: r.alt, text: r.long })) }],
      acts: [{ do: "save", label: "Save to the records", op: "alt", data: { rows }, done: "Saved. Screen readers now read these out in the library and the image panel." }, { do: "copy", label: "Copy", text: rows.map((r) => r.alt).join("\n") }, { do: "download", label: "Download as a table", name: "alt-text.csv", text: "id,title,alt,description\n" + rows.map((r) => [r.id, esc(rec(r.id)!.title), esc(r.alt), esc(r.long)].join(",")).join("\n") }],
      note: "The first line is the alt text. The second is a longer description for people who want more." } };
};

/* -------------------------------------------------- propose a new keyterm */
const COMMON = new Set("the a an and of in on at to for with from by as is it its his her their this that over under into out up down off near next between through against around across behind before after two three four one man woman men women person people view scene image picture photo photograph page cover poster work untitled study part front back side top left right close large small old new black white red blue green yellow grey gray light dark long open young wearing holding standing sitting seated showing featuring titled style text type word words letters number no detail background foreground contrast font fonts bold various multiple several surrounded evoking creating adding style styled".split(" "));
export type NewTerm = { name: string; kind: string; why: string; near: string; ids: number[]; url?: string };
/** ideas that keep turning up in the titles and that no keyterm covers */
export function recurring(pool2: Rec[], least = 3): { word: string; ids: number[] }[] {
  const by = new Map<string, Set<number>>(), names = new Set([...library().kind].filter(([, k]) => k === "artist").flatMap(([n]) => fold(n).split(/[^\p{L}]+/u)));
  for (const r of pool2) {
    const w = fold(r.title + " " + (r.desc ?? "")).split(/[^\p{L}-]+/u).filter(Boolean), got = new Set<string>();
    w.forEach((x, i) => { if (x.length > 3 && !COMMON.has(x) && !names.has(x)) got.add(x.replace(/(?<=\p{L}{3}[^s])s$/u, "")); const y = w[i + 1]; if (y && x.length > 2 && y.length > 2 && !COMMON.has(x) && !COMMON.has(y) && !names.has(x) && !names.has(y)) got.add(x + " " + y); });
    for (const x of got) by.set(x, (by.get(x) ?? new Set()).add(r.id));
  }
  const have = (w: string) => !!canonical(w) || !!KIND_OF[w] || library().df.has(w) || w.split(" ").some((p) => w.includes(" ") && canonical(p)?.name === w);
  return [...by].filter(([w, s]) => s.size >= least && !have(w)).map(([word, s]) => ({ word, ids: [...s] })).sort((a, b) => b.ids.length * (b.word.includes(" ") ? 1.5 : 1) - a.ids.length * (a.word.includes(" ") ? 1.5 : 1));
}
export async function proposeTerms(pool2: Rec[], extra: { word: string; ids: number[]; from: string }[] = []): Promise<NewTerm[]> {
  const seen = recurring(pool2).slice(0, 60), at = new Map([...seen, ...extra].map((x) => [x.word, x.ids])), from = new Map(extra.map((e) => [e.word, e.from]));
  if (!at.size) return [];
  const list = Object.entries(TAXONOMY).filter(([k]) => ["subject", "style", "mood", "material", "process"].includes(k)).map(([k, v]) => k + ": " + v.join(", ")).join("\n");
  const faults = (x: { terms?: { word: string; kind: string; near: string; why: string }[] }) => (x.terms ?? []).flatMap((t) => [...(!at.has(fold(t.word)) ? ["\"" + t.word + "\" is not one of the words offered."] : []), ...(canonical(t.word) ? ["\"" + t.word + "\" is already covered by \"" + canonical(t.word)!.name + "\"."] : []), ...(!TAXONOMY[t.kind] ? ["\"" + t.kind + "\" is not a category."] : [])]);
  const got = await checked<{ terms?: { word: string; kind: string; near: string; why: string }[] }>("An image archive files everything under this fixed list:\n" + list + "\n\nThese words keep turning up in its titles, with how many images have them, and none is on the list:\n" + [...at].map(([w, i]) => w + " (" + i.length + ")" + (from.has(w) ? " from research" : "")).join(", ")
    + "\n\nWhich of them would be worth adding as a keyterm? A good keyterm names something people would search for, that no term on the list already covers, and that means one thing. Reject names of people, places, brands and publications, and words that only make sense in one title. Be strict: an empty list is a fine answer, six is the most.\n\nAnswer {\"terms\":[{\"word\":\"copied exactly\",\"kind\":\"subject|style|mood|material|process\",\"near\":\"the closest term already on the list\",\"why\":\"what it would find that the closest term can’t, at most 16 words\"}]}", faults, { max: 700 });
  const good = (got.out.terms ?? []).map((t) => ({ ...t, word: fold(t.word) })).filter((t) => at.has(t.word) && !canonical(t.word) && TAXONOMY[t.kind]).slice(0, 6);
  return Promise.all(good.map(async (t) => { const a = await article(t.word).catch(() => null); return { name: t.word, kind: t.kind, why: t.why, near: t.near, ids: at.get(t.word)!, ...(a ? { url: a.url } : {}) }; }));
}
export const termPiece = (terms: NewTerm[]): { blocks: Block[]; acts: Act[] } => ({
  blocks: [{ is: "points", items: terms.map((t) => ({ text: upper(t.name) + ", " + t.kind + ", " + many(t.ids.length, "image"), sub: upper(t.why).replace(/\.?$/, ".") + " The closest now is “" + t.near + "”.", ids: t.ids.slice(0, 8), url: t.url })) }],
  acts: [...terms.slice(0, 6).map((t): Act => ({ do: "save", label: "Add “" + t.name + "”", op: "term", data: { name: t.name, kind: t.kind, ids: t.ids }, done: "Added. " + many(t.ids.length, "image") + " filed under it." })), ...terms.slice(0, 2).map((t): Act => ({ do: "show", label: "Show “" + t.name + "”", ids: t.ids }))],
});
export const grow: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 1200, least: 4, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "grow", "I need at least four images to see what keeps coming up.");
  const n = recurring(g.recs).length, terms = await proposeTerms(g.recs);
  step(ctx, "grow", many(g.recs.length, "title"), n + " words recur, " + many(terms.length, "keyterm") + " worth adding", !terms.length);
  if (!terms.length) return { steps: ctx.steps, reply: "Nothing worth adding.\n" + n + " words recur in the titles without a keyterm, but none names something the list can’t already say." };
  return { steps: ctx.steps, ids: [...new Set(terms.flatMap((t) => t.ids))], reply: "I’d add " + listed(terms.map((t) => "“" + t.name + "”")) + ".\nThe list has no word for " + (terms.length === 1 ? "it" : "them") + ". You decide.",
    piece: { ability: "grow", title: many(terms.length, "new keyterm"), lead: "From " + many(g.recs.length, "title") + ". Nothing is added until you say so.", ...termPiece(terms), note: "The counts are images whose title or description holds the word, so read a few before you add it." } };
};

/* ------------------------------------------------- flag its own doubts */
export type Doubt = { id: number; size: number; why: string[] };
export async function doubts(rs: Rec[]): Promise<Doubt[]> {
  const names = [...new Set(rs.flatMap((r) => r.artist))], book = await people(names, 1, 0).catch(() => new Map<string, Person | null>()), out: Doubt[] = [];
  const every = [...library().kind].filter(([, k]) => k === "artist").map(([n]) => n), near = new Map<string, string>();
  for (const a of names) { const b = every.find((x) => x !== a && (alike(a, x) > 0.84 || (a.split(" ").length > 1 && fold(a).split(" ").sort().join() === fold(x).split(" ").sort().join()))); if (b) near.set(a, b); }
  const early: [string, number, string][] = [["digital photograph", 1985, "digital cameras"], ["digital painting", 1975, "digital painting"], ["vector art", 1963, "computer drawing"], ["polaroid", 1947, "Polaroid film"], ["risograph", 1980, "the risograph"], ["c-print", 1936, "colour prints"], ["3d render", 1967, "computer rendering"], ["screenshot", 1960, "screens to capture"], ["photocopy", 1938, "photocopying"], ["halftone", 1870, "halftone printing"]];
  for (const r of rs) {
    const why: [number, string][] = [], d = decade(r.period), y = r.title.match(/\b(1[5-9]\d\d|20[0-2]\d)\b/g)?.map(Number) ?? [];
    for (const a of r.artist) { const p = book.get(a);
      if (p?.sure === "sure" && d && p.born && d.to < p.born + 12) why.push([5, "Filed as " + r.period + ", but " + p.label + " was born in " + p.born]);
      if (near.has(a)) why.push([2.6, "“" + nameCase(a) + "” and “" + nameCase(near.get(a)!) + "” look like one name"]);
      if (/\.{2,}|\?/.test(a)) why.push([3, "The artist’s name is cut off: “" + a + "”"]);
      if (p === null) why.push([1.1, "“" + nameCase(a) + "” has no public record"]); }
    if (d) for (const [t, from, what] of early) if (r.has.has(t) && d.to < from) why.push([4, "Filed as " + t + " and " + r.period + ", before " + what + " existed"]);
    if (y.length) { if (!d && r.period !== null) why.push([2.4, "Undated, but its title says " + y[0]]); else if (d && !y.some((v) => v >= d.from - 1 && v <= d.to + 1)) why.push([2.2, "Its title says " + y[0] + ", but it is filed as " + r.period]); }
    for (const [a, b] of [["monochrome", "colorful"], ["dark", "bright"], ["high contrast", "low contrast"], ["minimalist", "maximalist"]]) if (r.has.has(a) && r.has.has(b)) why.push([3, "Filed as both " + a + " and " + b]);
    if (r.has.has("direct") && ["book spread", "magazine page", "record sleeve", "book cover"].includes(r.work ?? "")) why.push([1.3, "Filed as a " + r.work + ", but not as a picture of one"]);
    if (!r.work) why.push([2, "No kind of work"]); if (!r.period) why.push([1.6, "No period"]);
    if (r.tags.length < 8 && r.tags.length) why.push([1, "Only " + many(r.tags.length, "keyterm")]); if (!r.tags.length) why.push([3, "Not catalogued yet"]);
    if (why.length) { why.sort((a, b) => b[0] - a[0]); out.push({ id: r.id, size: why.reduce((s, w) => s + w[0], 0), why: why.map((w) => w[1]) }); }
  }
  return out.sort((a, b) => b.size - a.size || a.id - b.id);
}
export const doubt: Ability = async (ctx) => {
  const one = !ctx.args.topic && !ctx.args.ids && !ctx.narrowed ? theImage(ctx) : null, g = one ? { recs: [one], from: "the open image", total: 1 } : await groupFor(ctx, { most: 1200, least: 1, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "doubt", "Which images should I check?");
  const all = await doubts(g.recs), hard = all.filter((d) => d.size >= 2.2), show = (hard.length ? hard : all).slice(0, 24);
  step(ctx, "doubt", many(g.recs.length, "record"), hard.length ? many(hard.length, "record") + " to look at" : "nothing serious", !hard.length);
  if (!show.length) return { steps: ctx.steps, reply: many(g.recs.length, "record") + " checked, and nothing in " + (g.recs.length === 1 ? "it" : "them") + " contradicts itself." };
  return { steps: ctx.steps, ...(one ? {} : { ids: show.map((d) => d.id) }), reply: hard.length ? many(hard.length, "record") + (hard.length === 1 ? " needs" : " need") + " a second look.\nFirst: “" + rec(show[0].id)!.title + "”. " + show[0].why[0] + "." : "Nothing serious. " + many(all.length, "record") + (all.length === 1 ? " has" : " have") + " something small missing.",
    piece: { ability: "doubt", title: "Doubts", lead: hard.length ? "The least certain first" + (hard.length > show.length ? ", " + show.length + " of " + hard.length : "") + "." : "Small things only.", ids: show.map((d) => d.id), blocks: [{ is: "works", items: show.map((d) => ({ id: d.id, label: rec(d.id)!.title, text: d.why.slice(0, 3).join(". ") + "." })) }],
      acts: [{ do: "run", label: "Check the artists’ names", ability: "authority" }], note: "Worked out from the records: dates that can’t both be true, opposites filed together, and gaps. A flag is a question, not a mistake." } };
};

/* ------------------------------------------- use shared artist records */
export const authority: Ability = async (ctx) => {
  const said = (ctx.args.name ?? ctx.args.topic)?.trim(), open = !said && !ctx.narrowed ? theImage(ctx) : null, pool2 = said ? [] : open ? [open] : ctx.narrowed ? ctx.field.map((i) => rec(i)!).filter(Boolean) : [...library().all.values()];
  const every = [...library().kind].filter(([, k]) => k === "artist").map(([n]) => n), named = said ? every.filter((n) => fold(n).includes(fold(said))) : [], names = said ? (named.length ? named : [said]) : [...new Set(pool2.flatMap((r) => r.artist))];
  if (!names.length) return { steps: ctx.steps, reply: "None of these images names an artist." };
  const book = await people(names, 2, 8), count = (n: string) => library().df.get(n) ?? 0;
  const sure = names.filter((n) => book.get(n)?.sure === "sure"), likely = names.filter((n) => book.get(n)?.sure === "likely"), none = names.filter((n) => book.has(n) && !book.get(n)), quiet = names.filter((n) => !book.has(n));
  /* one person filed under two spellings */
  const twins: { keep: string; drop: string; label: string }[] = [], byId = new Map<string, string[]>(), all = await people(every, 1, 0);
  for (const n of every) { const p = all.get(n); if (p) byId.set(p.qid, [...(byId.get(p.qid) ?? []), n]); }
  for (const ns of byId.values()) if (ns.length > 1 && ns.some((n) => names.includes(n))) { const s = [...ns].sort((a, b) => Number(fold(all.get(b)!.label) === fold(b)) - Number(fold(all.get(a)!.label) === fold(a)) || count(b) - count(a)); for (const d of s.slice(1)) twins.push({ keep: s[0], drop: d, label: all.get(d)!.label }); }
  for (const n of names) if (!all.get(n)) { const m = every.find((x) => x !== n && alike(x, n) > 0.84 && !twins.some((t) => t.drop === n || t.drop === x)); if (m && (all.get(m) || count(m) >= count(n)) && !(twins.some((t) => t.keep === n))) twins.push({ keep: m, drop: n, label: nameCase(m) }); }
  step(ctx, "authority", many(names.length, "name"), sure.length + " matched, " + likely.length + " possible, " + none.length + " without a record");
  const row = (n: string) => { const p = book.get(n)!; return { text: p.label + (fold(p.label) !== fold(n) ? " (filed as " + nameCase(n) + ")" : ""), sub: [upper(p.about), years(p), p.ulan ? "ULAN " + p.ulan : ""].filter(Boolean).join(" · "), url: wikidata(p.qid) }; };
  const top = [...sure].sort((a, b) => count(b) - count(a));
  return { steps: ctx.steps, reply: names.length === 1 ? (sure.length || likely.length ? book.get(names[0])!.label + ": " + (book.get(names[0])!.about || "on record") + "." + (likely.length ? "\nA possible match, not a certain one." : "") : quiet.length ? "The name records aren’t answering. Try again in a minute." : "No public record matches “" + nameCase(names[0]) + "”.") : sure.length + " of " + names.length + " artists are linked to a public record." + (twins.length ? "\n" + many(twins.length, "name") + (twins.length === 1 ? " looks" : " look") + " like another spelling of someone already here." : ""),
    piece: { ability: "authority", title: names.length === 1 ? book.get(names[0])?.label ?? nameCase(names[0]) : "Artist records", lead: names.length === 1 ? "" : "Each name against Wikidata, with its Getty number where there is one.",
      blocks: [...(twins.length ? [{ is: "table" as const, head: "One person, two spellings", cols: ["Filed as", "Same as"], rows: twins.map((t) => [nameCase(t.drop), nameCase(t.keep)]) }] : []), ...(top.length ? [{ is: "points" as const, head: "Matched", items: top.slice(0, 60).map(row) }] : []), ...(likely.length ? [{ is: "points" as const, head: "Possible, check these", items: likely.slice(0, 20).map(row) }] : []), ...(none.length ? [{ is: "text" as const, head: "No record", text: listed(none.map(nameCase)) + "." }] : []), ...(quiet.length ? [{ is: "text" as const, head: "Not looked up yet", text: listed(quiet.map(nameCase)) + "." }] : [])],
      acts: [...(sure.length ? [{ do: "save" as const, label: "Link the matched names", op: "authority", data: { rows: sure.map((n) => ({ name: n, qid: book.get(n)!.qid, label: book.get(n)!.label, ulan: book.get(n)!.ulan, viaf: book.get(n)!.viaf })) }, done: "Linked." }] : []), ...twins.slice(0, 5).map((t): Act => ({ do: "save", label: "Merge into " + nameCase(t.keep), op: "merge", data: { from: t.drop, to: t.keep }, done: "Merged." }))],
      note: "Matched means the name is spelt the same and the record is of someone who makes things. Two people can still share a name." } };
};

/* ------------------------------------------------------ link work to work */
export type Pair = { a: number; b: number; kind: "copy" | "version" | "study" | "series"; why: string; size: number };
const bare = (s: string) => fold(s).replace(/\b(?:the|a|an|of|in|on|for|by|and|with|from|to)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
const numbered = (s: string) => fold(s).replace(/\b(?:\d+|[ivx]+|one|two|three|four|five|part|no|vol|volume|page|spread)\b/g, " ").replace(/[^\p{L}]+/gu, " ").trim();
export async function pairs(rs: Rec[]): Promise<{ list: Pair[]; compared: number }> {
  const maybe: { a: Rec; b: Rec; t: number; who: boolean }[] = [];
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const a = rs[i], b = rs[j], who = a.artist.some((x) => b.has.has(x)), t = alike(bare(a.title), bare(b.title));
    if ((who && (t > 0.42 || kin(a, b) > 0.5)) || t > 0.72) maybe.push({ a, b, t, who });
  }
  maybe.sort((x, y) => y.t + Number(y.who) * 0.4 + kin(y.a, y.b) - (x.t + Number(x.who) * 0.4 + kin(x.a, x.b)));
  const pick = maybe.slice(0, 160), L = await looksOf([...new Set(pick.flatMap((p) => [p.a.id, p.b.id]))]), list: Pair[] = [];
  for (const { a, b, t, who } of pick) {
    const x = L.get(a.id), y = L.get(b.id), bits = x && y ? hammingHex(x.hash, y.hash) : 64, near = x && y ? Math.abs(x.light - y.light) + Math.abs(x.colour - y.colour) : 9, sk = /\b(?:study|sketch|draft|maquette|preparatory|proof)\b/i;
    if (bits <= 6 && near < 0.12) list.push({ a: a.id, b: b.id, kind: "copy", why: "The same picture", size: 5 - bits / 10 });
    else if (bits <= 14 && (who || t > 0.6)) list.push({ a: a.id, b: b.id, kind: "version", why: "The same composition, " + (near > 0.18 ? "in other tones" : "with changes"), size: 4 });
    else if (who && (sk.test(a.title) !== sk.test(b.title)) && t > 0.4) list.push({ a: a.id, b: b.id, kind: "study", why: "One is a study, by the same maker", size: 3.5 });
    else if ((t > 0.8 && numbered(a.title) === numbered(b.title) && numbered(a.title).length > 6) || (who && t > 0.62) || (who && kin(a, b) > 0.62 && a.work === b.work && a.period === b.period)) list.push({ a: a.id, b: b.id, kind: "series", why: who ? "Same maker" + (t > 0.62 ? " and nearly the same title" : ", period and kind; both " + shared(a, b).filter((s) => s.kind !== "artist").slice(0, 2).map((s) => s.name).join(", ")) : "Nearly the same title", size: 2 + t });
  }
  return { list: list.sort((p, q) => q.size - p.size), compared: L.size };
}
export const relate: Ability = async (ctx) => {
  const open = !ctx.args.topic && !ctx.args.ids && !ctx.narrowed ? theImage(ctx) : null, g = open ? { recs: [...library().all.values()], from: "the whole archive", total: 0 } : await groupFor(ctx, { most: 1200, least: 2, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "relate", "Which images should I link?");
  let { list, compared } = await pairs(open ? g.recs.filter((r) => r.id === open.id || r.artist.some((a) => open.has.has(a)) || alike(bare(r.title), bare(open.title)) > 0.4 || kin(r, open) > 0.45) : g.recs);
  if (open) list = list.filter((p) => p.a === open.id || p.b === open.id);
  step(ctx, "relate", open ? "“" + open.title + "”" : many(g.recs.length, "image"), many(list.length, "link") + ", " + compared + " compared by eye", !list.length);
  if (!list.length) return { steps: ctx.steps, reply: open ? "Nothing else here is a study, a version, a copy or part of a series with “" + open.title + "”." : "I found no studies, versions, copies or series among these." };
  /* pairs of one kind that touch make one family */
  const root = new Map<string, string>(), top = (x: string): string => (root.get(x) === undefined || root.get(x) === x ? x : top(root.get(x)!)), at = (p: Pair, i: number) => p.kind + i; for (const p of list) { const a = top(at(p, p.a)), b = top(at(p, p.b)); root.set(a, b); }
  const fam = new Map<string, Pair[]>(); for (const p of list) { const k = top(at(p, p.a)); fam.set(k, [...(fam.get(k) ?? []), p]); }
  const NAME = { copy: "Copies", version: "Versions", study: "Studies", series: "Series" }, groups = [...fam.values()].map((ps) => { const best = ps[0], ids = [...new Set(ps.flatMap((p) => [p.a, p.b]))]; return { kind: best.kind, why: best.why, ids }; }).sort((a, b) => ["copy", "version", "study", "series"].indexOf(a.kind) - ["copy", "version", "study", "series"].indexOf(b.kind) || b.ids.length - a.ids.length);
  const n = (k: Pair["kind"]) => groups.filter((x) => x.kind === k).length, ids = groups.flatMap((x) => x.ids);
  return { steps: ctx.steps, ids: [...new Set(ids)].slice(0, 200), reply: many(groups.length, "family", "families") + " of related works: " + listed((["copy", "version", "study", "series"] as const).filter(n).map((k) => n(k) + " " + (n(k) === 1 && k !== "series" ? k : NAME[k].toLowerCase()))) + ".",
    piece: { ability: "relate", title: "Related works", lead: many(new Set(ids).size, "image") + " belong with another.", ids: [...new Set(ids)].slice(0, 200), blocks: [{ is: "points", items: groups.slice(0, 24).map((x) => ({ text: NAME[x.kind] + ": “" + rec(x.ids[0])!.title + "”" + (x.ids.length > 1 ? " and " + many(x.ids.length - 1, "other") : ""), sub: x.why + ".", ids: x.ids.slice(0, 10) })) }],
      acts: [{ do: "save", label: "Link them all", op: "links", data: { rows: list.map((p) => ({ a: p.a, b: p.b, kind: { copy: "relates", version: "iteration", study: "derives", series: "relates" }[p.kind], note: NAME[p.kind] + ". " + p.why })) }, done: "Linked. The lines are on the canvas." }],
      note: "Copies and versions are found by comparing the pictures themselves; series by maker, title, period and kind." } };
};
