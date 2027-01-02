/*
  What appears only when skills meet. Each of these runs abilities from two or
  more skills, one feeding the next, and shows every step it took.
*/
import { db } from "../db";
import { fold } from "../tasks";
import { MEDIUMS, searchConnected, type Candidate, type Medium } from "../sources";
import type { Ability, Act, Block, Result, Tie } from "./types";
import { pool, choose, groupFor, library, line, listed, looksOf, many, marksOf, nameCase, needGroup, needImage, rec, recs, step, theImage, upper, bytes, lookAt, type Rec } from "./records";
import { canThink, termsFor, think } from "./think";
import { asText, findGaps, hang, paced } from "./curate";
import { checkMaker, decade, inArchive, matchOutside, MUSEUM, refsFor, showFind, signs } from "./research";
import { proposeTerms, termPiece } from "./catalogue";
import { clearance } from "./file";
import { influences, people } from "./web";
import { makeShow } from "./studio";

/* --------------------------------------------------------- visual essay */
export const essay: Ability = async (ctx) => {
  const made = await makeShow(ctx, "essay");
  if (!made) return needGroup(ctx, "essay", "What is it about? Give me a subject, narrow the canvas, or start with one of these.");
  const { show: w } = made, o = w.items.map((i) => i.rec), c = await refsFor(o, ctx.args.style ?? ""), ids = o.map((x) => x.id); step(ctx, "citations", c.style, many(c.items.length, "reference"));
  const text = asText({ title: w.title, intro: w.intro, labels: w.items.map((i) => ({ id: i.rec.id, text: i.text })) });
  return { steps: ctx.steps, ids, ordered: true, reply: "“" + w.title + "”, an essay in " + many(o.length, "image") + ".\n" + w.idea,
    piece: { ability: "essay", title: w.title, lead: w.idea, ids, ordered: true, blocks: [{ is: "text", text: w.intro }, { is: "works", items: w.items.map((i) => ({ id: i.rec.id, label: i.rec.title, text: i.text, big: true })) }, { is: "refs", head: "References", items: c.items }],
      acts: [{ do: "page", label: "Open as a page" }, { do: "copy", label: "Copy the text", text: text + "\n\nReferences\n" + c.items.map((i) => i.text).join("\n") }, { do: "run", label: "Rewrite for an audience", ability: "audience", args: { ids, title: w.title, text } }, { do: "sheet", label: "Contact sheet" }],
      note: "The idea, the order and the words are Atlas’s. Each picture was looked at close up, and names and dates were checked against the records." + cutSay(w.cut) } };
};
const cutSay = (n: number) => (n ? " " + many(n, "sentence") + " came out because no record backs " + (n === 1 ? "it" : "them") + "." : "");

/* ------------------------------------------------ settle an attribution */
export const attribution: Ability = async (ctx) => {
  const r = theImage(ctx);
  if (!r) return needImage(ctx, "Which image? Open one whose maker you want settled.");
  type Guess = { reads: string; names: { name: string; why: string; from: "signature" | "words" | "known" | "style" }[]; title: string | null; searches: string[] };
  const bare = line({ ...r, tags: r.tags.filter((t) => t.kind !== "artist") } as Rec), first = think<{ name?: string | null }>("Who made this?\nRecord: " + bare + "\n\nA wrong name costs as much as a right one gains, and \"can't say\" costs nothing.\n\nAnswer {\"name\":\"the maker, or empty if you can't say\"}", { pics: [{ id: r.id, label: "The picture" }], max: 200, temperature: 0, fine: true }).catch(() => ({ name: "" }));
  const s = await think<Guess>("Who made this? Look closely, first for a signature, a credit line, a caption or any printed name, then at how it is made.\nRecord: " + line({ ...r, tags: r.tags.filter((t) => t.kind !== "artist") } as Rec)
    + "\n\nGive up to six possible makers, the likeliest first, each with what in the picture points to them. Each one will be looked up and compared with works in museums, so a fair guess is useful and a wrong one does no harm. A name printed in a picture may be its subject, publisher or author: give who made the picture, and that name too. If you know this very work, or it is a design only one person made, mark it \"known\" and give its title. A name from style alone is weak: say so by marking it \"style\". If nothing points to anyone, give none.\n\nAnswer {\"reads\":\"any words you can read, or empty\",\"names\":[{\"name\":\"\",\"why\":\"at most 18 words\",\"from\":\"signature|words|known|style\"}],\"title\":\"the work’s title if you recognise it, otherwise null\",\"searches\":[\"up to four short museum searches that would find this very work: its likely title, its subject with the kind of work\"]}", { pics: [{ id: r.id, label: "The picture" }], max: 800, fine: true });
  const own = String((await first).name ?? "").split(/[;(]/)[0].trim(), plain = /^(?:\p{Lu}[\p{L}.'’-]*|\d+|de|van|von|der|la|le|du|di|da|and|of|the|&)(?: (?:\p{Lu}[\p{L}.'’-]*|\d+|de|van|von|der|la|le|du|di|da|and|of|the|&)){0,5}$/u.test(own) && !/^(?:Empty|None|Unknown|The image|Not )/.test(own) ? own : "";
  const filed = r.artist[0], names = [...new Map([...(plain ? [{ name: plain, why: "The first name that came to mind on looking.", from: "known" as const }] : []), ...(filed ? [{ name: nameCase(filed), why: "This archive files it under this name.", from: "words" as const }] : []), ...(s.names ?? [])].map((n) => [fold(n.name), n])).values()].slice(0, 6);
  step(ctx, "ocr", "“" + r.title + "”", s.reads ? "reads “" + s.reads.slice(0, 60) + "”" : "no signature or credit", !s.reads); step(ctx, "attribution", "possible makers", names.length ? listed(names.map((n) => n.name)) : "none", !names.length);
  const mine = await lookAt(await bytes(r.id)), out = await matchOutside(ctx, mine, [...new Set([...names.map((n) => n.name + (s.title ? " " + s.title.split(" ").slice(0, 3).join(" ") : "")), ...(s.searches ?? [])])], 12), same = out.hits.filter((h) => h.bits <= 10)[0];
  step(ctx, "fromimage", out.looked + " museum pictures", same ? "the same picture at " + MUSEUM[same.c.source] : "none is this picture", !same);
  const checks = await Promise.all(names.map(async (n) => ({ n, m: await checkMaker(ctx, n.name, r).catch(() => null) }))), worded = (x: { from: string }, name: string) => fold(s.reads ?? "").includes(fold(name).split(" ").at(-1)!);
  step(ctx, "maker", names.map((n) => n.name).join(", ") || "no name", checks.filter((c) => c.m?.p?.sure === "sure").length + " on public record");
  /* Curate, as the doubter: the picture beside works the museums hold by each name, and no word of what was guessed first */
  const rivals = checks.filter((c) => c.m && c.m.fits !== false), beside = (await pool(rivals.flatMap((c) => c.m!.works.slice(0, 2).map((w) => ({ name: c.n.name, w }))), 12, async (x) => ({ ...x, url: await showFind(x.w) }))).flatMap((x) => (x?.url ? [x] : []));
  const doubt = same || !rivals.length ? null : await think<{ maker?: string; sure?: boolean; why?: string }>("The first picture has no maker on file. Possible makers: " + listed(rivals.map((c) => c.n.name)) + "." + (beside.length ? " After it come works by them from museums." : "") + "\nRecord: " + line({ ...r, tags: r.tags.filter((t) => t.kind !== "artist") } as Rec) + "\n\nTry to prove each name wrong. Does what you see belong to this maker alone, or would many others do? A name printed in a picture can be its subject, its publisher or its author, and not who made it. Say sure only if you would put it on a museum label.\n\nAnswer {\"maker\":\"one of the names, or empty\",\"sure\":true or false,\"why\":\"at most 18 words\"}", { pics: [{ id: r.id, label: "The picture" }, ...beside.map((x) => ({ url: x.url!, label: "By " + x.name + ", “" + x.w.title.slice(0, 60) + "”" }))], max: 220, temperature: 0, fine: true }).catch(() => null);
  const stands = (name: string) => !!doubt?.sure && !!doubt.maker && fold(doubt.maker).includes(fold(name).split(" ").at(-1)!);
  if (doubt) step(ctx, "critique", beside.length ? "beside " + many(beside.length, "museum work") : "the picture again", doubt.sure && doubt.maker ? doubt.maker + " holds up" : "not certain", !doubt.sure);
  /* what counts: the same picture under a name in a museum, the name printed in it, or a name that survives the doubter */
  const scored = checks.map(({ n, m }) => ({ n, m, on: !!same && !!same.c.creator && fold(same.c.creator).includes(fold(n.name).split(" ").at(-1)!), in: worded(n, n.name) })).map((x) => ({ ...x, v: (x.on ? 5 : 0) + (x.in ? 2.4 : 0) + (stands(x.n.name) ? 2.8 : 0) + (plain && fold(x.n.name) === fold(plain) ? (x.in || x.m?.p ? 3 : 1.5) : x.in ? -1.5 : 0) + (x.m?.p?.sure === "sure" ? 0.8 : 0) + (x.m?.fits === true ? 0.5 : x.m?.fits === false ? -4 : 0) + (x.n.from === "style" ? 0 : 0.3) })).sort((a, b) => b.v - a.v);
  const top = scored[0], museum = same?.c.creator && !scored.some((x) => x.on) ? same.c.creator : null, settled = museum ?? (top?.on ? top.n.name : null), probable = !settled && top && top.v >= 3 ? top.n.name : null;
  const verdict = settled ? "It is by " + settled + ". " + MUSEUM[same!.c.source] + " holds the same picture under that name." : probable ? "Probably " + probable + (top.in ? ": the name is in the picture" + (top.m?.fits ? " and the dates fit" : "") : doubt?.why ? ". " + upper(doubt.why.replace(/\.$/, "")) : "") + "." : "I can’t say who made this." + (top ? " " + top.n.name + " is possible, but nothing confirms it." : "");
  const refs = [...(same ? [{ text: MUSEUM[same.c.source] + ", “" + same.c.title + "”" + (same.c.creator ? ", " + same.c.creator : ""), url: same.c.pageUrl ?? undefined }] : []), ...(top?.m?.sources ?? [])];
  return { steps: ctx.steps, reply: verdict, piece: { ability: "attribution", title: settled ?? probable ?? "Maker unknown", lead: verdict, ids: [r.id], blocks: [{ is: "works", items: [{ id: r.id, label: r.title, big: true }] }, ...(scored.length ? [{ is: "table" as const, head: "The evidence", cols: ["Name", "In the picture", "Museum", "Second look", "Dates"], rows: scored.map((x) => [x.n.name, x.in ? "Printed in it" : x.n.from === "style" ? "Style only" : "No", x.on ? "Same picture" : "No", stands(x.n.name) ? "Holds up" : doubt ? "Not certain" : "Not needed", x.m?.fits === true ? "Fit" : x.m?.fits === false ? "Don’t fit" : "Unknown"]) }, { is: "points" as const, head: "What pointed there", items: scored.map((x) => ({ text: x.n.name, sub: upper(x.n.why) })) }] : []), ...(refs.length ? [{ is: "refs" as const, head: "Sources", items: refs }] : [])],
    acts: (settled || probable) && !(filed && fold(filed) === fold(settled ?? probable!)) ? [{ do: "save", label: "File it under " + (settled ?? probable), op: "artist", data: { id: r.id, name: settled ?? probable }, done: "Filed under " + (settled ?? probable) + "." }] : [], note: "Settled needs the same picture in a museum’s own catalogue. Probable needs the name in the picture, or a second look that tried to prove it wrong and couldn’t." } };
};

/* ------------------------------------------- a vocabulary that grows */
export const vocabulary: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 1200, least: 4, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "vocabulary", "Which images should the words come from?");
  /* research first: what is really in a few of the pictures, by the museums' own index */
  const few = choose(g.recs, 3), found: { word: string; ids: number[]; from: string }[] = [], all = [...library().all.values()];
  const got = await Promise.all(few.map((r) => signs(ctx, r).then((s) => ({ r, s: s.list.filter((x) => x.icon) })).catch(() => null)));
  for (const x of got) for (const t of x?.s ?? []) if (!found.some((f) => f.word === t.what)) { const ids = [...new Set([x!.r.id, ...all.filter((r) => (" " + fold(r.title) + " ").match(new RegExp("\\b" + t.what.replace(/[^\p{L} -]/gu, "") + "s?\\b", "u"))).map((r) => r.id)])]; if (ids.length >= 2) found.push({ word: t.what, ids, from: t.icon!.text }); }
  step(ctx, "symbols", listed(few.map((r) => "“" + r.title.slice(0, 26) + "”")), many(found.length, "word") + " the index knows");
  const terms = await proposeTerms(g.recs, found), used = found.filter((f) => terms.some((t) => t.name === f.word));
  step(ctx, "grow", "checked against " + library().df.size + " keyterms", terms.length ? many(terms.length, "word") + " to add" : "none needed", !terms.length);
  if (!terms.length) return { steps: ctx.steps, reply: "The list holds up. " + (found.length ? "Research turned up " + listed(found.slice(0, 4).map((f) => f.word)) + ", and each is already covered or too rare." : "Nothing new came out of the research.") };
  return { steps: ctx.steps, ids: [...new Set(terms.flatMap((t) => t.ids))], reply: many(terms.length, "word") + " to add: " + listed(terms.map((t) => t.name)) + "." + (used.length ? "\n" + upper(listed(used.map((u) => u.word))) + " came from reading the pictures against the museums’ index." : "\nAll from words that recur in the titles; the research added none."),
    piece: { ability: "vocabulary", title: "New words", lead: "From the titles, and from what three pictures hold. Each was checked against the list.", ...termPiece(terms), note: "A word joins the list only when you add it. From then on you can filter by it." } };
};

/* ----------------------------------------------------------- fill a gap */
export const fillgap: Ability = async (ctx) => {
  if (!ctx.sources.length) return { steps: ctx.steps, reply: "No museum is connected, so there is nowhere to look for what is missing." };
  const g = await groupFor(ctx, { most: 1200, least: 6, whole: true });
  if (!g) return needGroup(ctx, "fillgap", "I need a group of images to see what it lacks.");
  const whole = !ctx.narrowed && !ctx.args.ids?.length, { gaps } = await findGaps(g.recs, whole), said = ctx.args.topic?.trim();
  const gap = said ? { kind: "subject", term: said, text: "You named it" } : gaps[0];
  step(ctx, "gaps", many(g.recs.length, "image"), gap ? "“" + gap.term + "”" : "nothing obvious", !gap);
  if (!gap) return { steps: ctx.steps, reply: "Nothing obvious is missing, so there is no gap to fill." };
  /* what the group is about, so that what fills the gap also belongs */
  const about = whole ? [] : marksOf(g.recs, 0.4).filter((m) => ["subject", "mood", "style"].includes(m.kind)).slice(0, 2).map((m) => m.term), when = gap.kind === "period" ? decade(gap.term) : null, medium = MEDIUMS.find((m) => gap.term.includes(m)) ?? null;
  const base = gap.kind === "period" ? (about.length ? about : ["portrait", "landscape", "design"]) : [gap.term, ...about.map((a) => gap.term + " " + a)], seen = new Set<string>(), items: Candidate[] = [];
  /* Research: a catalogue rarely files a thing under the word we use for it */
  const worded = gap.kind === "period" || !canThink() ? [] : (await think<{ searches?: string[] }>("An image archive has nothing for \"" + gap.term + "\" (" + gap.kind + ")" + (about.length ? ", and the group is about " + about.join(" and ") : "") + ". Museum search matches the words of a catalogue record. Write four searches that would bring back works that really are this: how a cataloguer words the technique, material or kind, and artists or workshops known for it. One to three words each.\n\nAnswer {\"searches\":[\"\"]}", { max: 200 }).catch(() => ({ searches: [] }))).searches ?? [];
  const queries = [...new Set([...base.slice(0, 2), ...worded.map((w) => String(w).slice(0, 50))])].slice(0, 6);
  const got = await Promise.all(queries.map((q) => searchConnected(q, { limit: 14, allow: ctx.sources, medium: (gap.kind === "work" ? medium : null) as Medium | null, years: when ? { from: Math.max(1, when.from), to: when.to } : null }).catch(() => null)));
  const fits = (c: Candidate) => c.source !== "arena" || !when; for (const x of got) for (const c of x?.results ?? []) { const k = c.source + c.remoteId; if (!seen.has(k) && fits(c)) { seen.add(k); items.push(c); } }
  /* Catalogue: look at them, because a match in the words is not a match in the picture */
  const first = [...items.filter((c) => c.keepable), ...items.filter((c) => !c.keepable)], eyed = first.slice(0, 64), small = canThink() && gap.kind !== "period" ? await pool(eyed, 12, showFind) : [], can = eyed.map((c, i) => ({ c, url: small[i] })).filter((x) => !!x.url), truly = new Set<Candidate>(); let looked = false;
  const halves = [can.slice(0, 32), can.slice(32)].filter((x) => x.length);
  await Promise.all(halves.map(async (can) => { const v = await think<{ yes?: number[] }>("Which of these really are \"" + gap.term + "\" (" + gap.kind + ")? Judge by the picture first and the title second. Something that only mentions the word, or comes near it, is not one. Be strict; none is a good answer.\n\n" + can.map((x, i) => (i + 1) + ". " + x.c.title).join("\n") + "\n\nAnswer {\"yes\":[numbers from the list]}", { pics: can.map((x, i) => ({ url: x.url!, label: String(i + 1) })), max: 400, temperature: 0 }).catch(() => null); if (v) { looked = true; for (const n of v.yes ?? []) if (can[Number(n) - 1]) truly.add(can[Number(n) - 1].c); } }));
  if (looked) { step(ctx, "readone", "looked at " + can.length, many(truly.size, "one", "ones") + " really " + (truly.size === 1 ? "is" : "are"), !truly.size); items.splice(0, items.length, ...first.filter((c) => truly.has(c))); }
  const free = items.filter((c) => c.keepable), show = [...free, ...items.filter((c) => !c.keepable)].slice(0, 30).map(({ preview: _p, ...c }) => c as Candidate);
  step(ctx, "angles", queries.join(", ") + (when ? ", " + (when.from < 0 ? "before 1900" : when.from + " to " + when.to) : ""), many(items.length, "find"), !items.length); step(ctx, "acquire", many(items.length, "find"), free.length + " free to keep");
  const down = got.every((x) => !x || (x.failed.length > 0 && x.failed.length === x.searched.length));
  if (!items.length) return { steps: ctx.steps, reply: "The gap is “" + gap.term + "”" + (down ? ". The museums aren’t answering just now, so try again in a minute." : looked ? ". The museums returned " + first.length + " works for it, but looking at them, none really is one." : ", but the museums returned nothing for it.") };
  const top = show.filter((c) => c.keepable).slice(0, 12);
  return { steps: ctx.steps, finds: { query: queries[0], items: show }, reply: "The gap is “" + gap.term + "”. " + gap.text + ".\n" + many(items.length, "museum find") + " could fill it, " + free.length + " free to keep." + (ctx.readOnly ? "\nAdding them works in the full build." : ""),
    piece: { ability: "fillgap", title: "To fill “" + gap.term + "”", lead: gap.text + ".", blocks: [{ is: "finds", items: show.slice(0, 12).map((c) => ({ ...c, why: [c.licence, MUSEUM[c.source]].filter(Boolean).join(", ") })) }, ...(gaps.length > 1 && !said ? [{ is: "points" as const, head: "Other gaps", items: gaps.slice(1, 5).map((x) => ({ text: upper(x.term), sub: x.text + "." })) }] : [])],
      acts: [...(ctx.readOnly || !top.length ? [] : [{ do: "save" as const, label: "Add all " + top.length, op: "acquire", data: { finds: top }, done: "Added." }]), ...gaps.slice(1, 3).filter(() => !said).map((x): Act => ({ do: "run", label: "Fill “" + x.term + "”", ability: "fillgap", args: { topic: x.term } }))], note: looked ? "Atlas looked at " + can.length + " finds and kept the ones that really are. Look yourself before you add." : "Look before you add: a museum can file a work under a word it barely shows." } };
};

/* ------------------------------------------------------- learn your eye */
export type Taste = { likes: { term: string; k: number; p: number; w: number }[]; dislikes: Taste["likes"]; look: string[]; right: number; tried: number };
export async function learn(keep: Rec[], pass: Rec[]): Promise<Taste & { score: (r: Rec) => number }> {
  const terms = new Set([...keep, ...pass].flatMap((r) => r.tags.filter((t) => !["format", "carrier"].includes(t.kind)).map((t) => t.name))), all = [...library().all.values()];
  const back = pass.length ? pass : all.filter((r) => !keep.includes(r));
  const weigh = (K: Rec[], P: Rec[]) => new Map([...terms].map((t) => { const k = K.filter((r) => r.has.has(t)).length, p = P.filter((r) => r.has.has(t)).length, base = (library().df.get(t) ?? 1) / all.length; return [t, Math.log((k + 4 * base) / (K.length + 4)) - Math.log((p + 4 * base) / (P.length + 4))]; }));
  const W = weigh(keep, back), sum = (r: Rec, w: Map<string, number>) => r.tags.reduce((s, t) => s + (w.get(t.name) ?? 0), 0) / Math.sqrt(Math.max(1, r.tags.length));
  /* tried on itself: each choice is guessed from all the others */
  let right = 0, tried = 0;
  if (pass.length >= 3 && keep.length >= 3 && keep.length + pass.length <= 200) for (const r of [...keep, ...pass]) { const K = keep.filter((x) => x !== r), P = pass.filter((x) => x !== r), w = weigh(K, P), v = sum(r, w), mid = (K.reduce((s, x) => s + sum(x, w), 0) / K.length + P.reduce((s, x) => s + sum(x, w), 0) / P.length) / 2; tried++; if ((v > mid) === keep.includes(r)) right++; }
  const row = (t: string) => ({ term: t, k: keep.filter((r) => r.has.has(t)).length, p: back.filter((r) => r.has.has(t)).length, w: W.get(t)! }), list = [...terms].map(row);
  const L = await looksOf([...keep, ...pass].slice(0, 80).map((r) => r.id)), avg = (rs: Rec[], f: "light" | "colour" | "contrast" | "empty") => { const v = rs.map((r) => L.get(r.id)?.[f]).filter((x): x is number => x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }, look: string[] = [];
  if (pass.length) for (const [f, more, less, by] of [["light", "Brighter", "Darker", 0.07], ["colour", "More colourful", "Less colourful", 0.04], ["contrast", "Stronger in contrast", "Softer in contrast", 0.08], ["empty", "Emptier", "Fuller", 0.09]] as const) { const a = avg(keep, f), b = avg(pass, f); if (a !== null && b !== null && Math.abs(a - b) > by) look.push((a > b ? more : less) + " than what you pass on"); }
  return { likes: list.filter((x) => x.k >= 2 && x.w > 0.35).sort((a, b) => b.w * Math.sqrt(b.k) - a.w * Math.sqrt(a.k)).slice(0, 6), dislikes: pass.length ? list.filter((x) => x.p >= 2 && x.w < -0.35).sort((a, b) => a.w * Math.sqrt(a.p) - b.w * Math.sqrt(b.p)).slice(0, 5) : [], look, right, tried, score: (r) => sum(r, W) };
}
export const taste: Ability = async (ctx) => {
  const known = library().all, K = new Set((ctx.args.keep ?? []).filter((i) => known.has(i))), P = new Set((ctx.args.pass ?? []).filter((i) => known.has(i)));
  if (!ctx.readOnly) {
    /* what was filed and starred was kept; what was turned down or marked out was not */
    const c = db(); for (const r of c.prepare("SELECT DISTINCT image_id i FROM image_collections").all() as { i: number }[]) K.add(r.i); for (const r of c.prepare("SELECT id, flagged f, rating s FROM images WHERE flagged != 0 OR rating > 0").all() as { id: number; f: number; s: number }[]) (r.f < 0 || (r.s > 0 && r.s < 3) ? P : K).add(r.id);
    for (const e of c.prepare("SELECT detail d FROM events WHERE action = 'reject' ORDER BY at DESC LIMIT 60").all() as { d: string }[]) try { for (const i of (JSON.parse(e.d).ids ?? []) as number[]) if (!K.has(i)) P.add(i); } catch { /* an old row */ }
  }
  for (const i of K) P.delete(i);
  const keep = recs([...K]).filter((r) => r.tags.length), pass = recs([...P]).filter((r) => r.tags.length), done = new Set([...K, ...P]);
  const fresh = (n: number, score?: (r: Rec) => number) => { const rest = [...known.values()].filter((r) => !done.has(r.id) && r.tags.length > 5); if (!score) { let s = 7 + done.size * 13; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; return rest.map((r) => ({ r, v: rnd() })).sort((a, b) => a.v - b.v).slice(0, n).map((x) => x.r); } const by = rest.map((r) => ({ r, v: score(r) })).sort((a, b) => b.v - a.v); return choose(by.slice(0, n * 3).map((x) => x.r), n, (_, i) => 1.4 * (1 - i / (n * 3))); };
  if (keep.length < 4 || (!pass.length && keep.length < 8)) { step(ctx, "taste", many(keep.length, "kept", "kept") + ", " + pass.length + " passed on", "too few to learn from", true);
    return { steps: ctx.steps, reply: (keep.length ? "I know " + keep.length + " of your choices, which is too few." : "I haven’t seen you choose anything yet.") + "\nKeep or pass on these twelve, and I’ll say what I learned.", piece: { ability: "taste", title: "Keep or pass", lead: "Go by your first reaction.", blocks: [{ is: "choose", ids: fresh(12).map((r) => r.id), ability: "taste" }], acts: [], note: "What you press stays in this browser" + (ctx.readOnly ? "." : ", and your folders and stars count too.") } }; }
  const t = await learn(keep, pass), next = fresh(12, t.score); step(ctx, "ledger", many(keep.length, "image") + " kept, " + pass.length + " passed on", "read"); step(ctx, "taste", t.tried ? "guessed each choice from the others" : "against the rest of the archive", t.tried ? t.right + " of " + t.tried + " right" : many(t.likes.length, "habit"));
  const pc = (x: { k: number; p: number }, side: "k" | "p") => (side === "k" ? x.k + " of " + keep.length + " kept" : x.p + " of " + pass.length + " passed on") + (pass.length ? ", " + (side === "k" ? x.p + " of " + pass.length + " passed on" : x.k + " of " + keep.length + " kept") : "");
  const sureness = t.tried ? t.right / t.tried : 0;
  return { steps: ctx.steps, ids: next.map((r) => r.id), reply: (t.likes.length ? "You lean towards " + listed(t.likes.slice(0, 3).map((x) => x.term)) + (t.dislikes.length ? ", and away from " + listed(t.dislikes.slice(0, 2).map((x) => x.term)) : "") + "." : "I see no clear habit yet.") + (t.tried ? "\nGuessing each of your choices from the others, I got " + t.right + " of " + t.tried + (sureness < 0.65 ? ". That is barely better than chance, so don’t lean on this yet." : ".") : "") + "\nTwelve you might keep are on the canvas.",
    piece: { ability: "taste", title: "Your eye", lead: "Learned from " + keep.length + " you kept" + (pass.length ? " and " + pass.length + " you passed on" : "") + ".", ids: next.map((r) => r.id), blocks: [{ is: "points", head: "You keep", items: [...t.likes.map((x) => ({ text: upper(x.term), sub: pc(x, "k") })), ...t.look.map((x) => ({ text: x }))] }, ...(t.dislikes.length ? [{ is: "points" as const, head: "You pass on", items: t.dislikes.map((x) => ({ text: upper(x.term), sub: pc(x, "p") })) }] : []), { is: "choose", head: "You might keep these", ids: next.map((r) => r.id), ability: "taste" }],
      acts: [], note: "Every reason above is a count you can check. Keep or pass on these and it learns again." } };
};

/* ---------------------------------------------------- map of influence */
/* a few images rarely hold two people on record as linked: then the whole archive is drawn, and it says so */
export const influencemap: Ability = async (ctx) => {
  const near = await drawMap(ctx); if (near.piece || !ctx.narrowed || ctx.args.topic) return near;
  const all = await drawMap({ ...ctx, narrowed: false, steps: [] });
  return all.piece ? { ...all, reply: all.reply + "\nThe images showing hold no two people on record as linked, so this is the whole archive." } : near;
};
const drawMap: Ability = async (ctx) => {
  const pool2 = ctx.narrowed && !ctx.args.topic ? recs(ctx.field) : ctx.args.topic ? (await groupFor(ctx, { most: 1200, least: 1, terms: termsFor }))?.recs ?? [] : [...library().all.values()], names = [...new Set(pool2.flatMap((r) => r.artist))];
  const book = await people(names, 1, 0), known = [...book.values()].filter((p) => p?.sure === "sure").map((p) => p!), here = await inArchive(); step(ctx, "authority", many(names.length, "artist"), known.length + " on public record");
  if (known.length < 2) return { steps: ctx.steps, reply: "Too few of these name an artist with a public record to draw a map." };
  let links; try { links = await influences([...new Set(known.map((p) => p.qid))]); } catch { return { steps: ctx.steps, reply: "Wikidata isn’t answering just now. Try again in a minute." }; }
  const mine = new Set(known.map((p) => p.qid)), inside = links.filter((l) => mine.has(l.from) && mine.has(l.to)), outer = new Map<string, { name: string; ls: typeof links }>();
  for (const l of links) for (const [q, n] of [[l.from, l.fromName], [l.to, l.toName]] as const) if (!mine.has(q)) { const o = outer.get(q) ?? { name: n, ls: [] }; o.ls.push(l); outer.set(q, o); }
  /* someone outside earns a place by joining two people who are here */
  const joins = [...outer.entries()].map(([q, o]) => ({ q, ...o, n: new Set(o.ls.map((l) => (l.from === q ? l.to : l.from))).size })).filter((o) => o.n >= 2).sort((a, b) => b.n - a.n).slice(0, 10), keep = [...inside, ...joins.flatMap((j) => j.ls)].slice(0, 70);
  step(ctx, "influence", links.length + " recorded links", inside.length + " between people here, " + joins.length + " who join them", !keep.length);
  if (!keep.length) return { steps: ctx.steps, reply: "None of these " + known.length + " artists is recorded as having looked to another." };
  const count = (q: string) => { const n = here.get(q); return n ? library().df.get(n) ?? 0 : 0; }, label = new Map(keep.flatMap((l) => [[l.from, l.fromName], [l.to, l.toName]] as [string, string][])), ties: Tie[] = keep.map((l) => ({ from: l.fromName, to: l.toName, how: l.how })), deg = new Map<string, number>(); for (const l of keep) deg.set(l.toName, (deg.get(l.toName) ?? 0) + 1);
  const most = [...deg].sort((a, b) => b[1] - a[1])[0], inIt = [...label.keys()].filter((q) => here.has(q)).map((q) => here.get(q)!), ids = pool2.filter((r) => r.artist.some((a) => inIt.includes(a))).map((r) => r.id);
  /* and look at each other's work: the nearest pair on record */
  const say = (l: (typeof keep)[number]) => ({ text: l.fromName + (l.how === "studied with" ? " studied with " : " looked to ") + l.toName, sub: count(l.from) && count(l.to) ? "Both are here." : (count(l.from) ? l.toName : l.fromName) + " isn’t in this archive." });
  return { steps: ctx.steps, ids, reply: many(label.size, "person", "people") + " and " + many(keep.length, "recorded link") + ".\nThe most looked to is " + most[0] + ", by " + most[1] + ".", piece: { ability: "influencemap", title: "Who shaped whom", lead: "A line joins someone to a person they looked to or studied with.", ids, blocks: [{ is: "ties", people: [...label].map(([q, n]) => ({ name: n, here: count(q) })), ties }, { is: "points", head: "Links between people here", items: inside.slice(0, 30).map(say) }, ...(joins.length ? [{ is: "points" as const, head: "Joined by someone who isn’t here", items: joins.map((j) => ({ text: j.name, sub: "Joins " + listed([...new Set(j.ls.map((l) => (l.from === j.q ? l.toName : l.fromName)))].slice(0, 5)) + "." })) }] : [])],
    acts: [{ do: "show", label: "Show their work", ids }, ...joins.slice(0, 1).map((j): Act => ({ do: "run", label: "Trace " + j.name, ability: "influence", args: { name: j.name } })), { do: "page", label: "Open as a page" }], note: "From Wikidata, which records well-known links and misses many. " + (names.length - known.length ? many(names.length - known.length, "artist") + " had no certain record and " + (names.length - known.length === 1 ? "is" : "are") + " not on the map." : "") } };
};

/* ----------------------------------------------------------- exhibition */
export const exhibition: Ability = async (ctx): Promise<Result> => {
  const made = await makeShow(ctx, "exhibition");
  if (!made) return needGroup(ctx, "exhibition", "What is the show about? Give me a subject or a claim, narrow the canvas, or start with one of these.");
  const { show: w } = made, o = w.items.map((i) => i.rec); if (o.length < 3) return { steps: ctx.steps, reply: "Too few of these may be shown to make an exhibition." };
  const ok = await clearance(o, "a public page"), ask = ok.filter((x) => x.state === "ask"), unsure = ok.filter((x) => x.state === "unknown"), L = await looksOf(o.map((r) => r.id)), { peak } = paced(o, L);
  const { walls } = hang(o, L); step(ctx, "wall", "to scale, in this order", many(walls.length, "wall")); const refs = await refsFor(o, ""); step(ctx, "rights", many(o.length, "image"), ask.length + " to ask about, " + unsure.length + " unknown");
  const ids = o.map((r) => r.id), text = asText({ title: w.title, intro: w.intro, labels: w.items.map((i) => ({ id: i.rec.id, text: i.text })) });
  const blocks: Block[] = [{ is: "text", text: w.intro }, { is: "wall", head: "The wall", walls }, { is: "works", items: w.items.map((i) => ({ id: i.rec.id, label: i.rec.title + (i.against ? " (against)" : ""), text: i.text, big: true })) }, ...(w.holds ? [{ is: "text" as const, head: "Does it hold?", text: w.holds }] : []),
    ...(ask.length + unsure.length ? [{ is: "points" as const, head: "Before it goes public", items: [...ask, ...unsure].map((x) => ({ text: rec(x.id)!.title, sub: x.why + "." })) }] : []), { is: "refs", head: "References", items: refs.items }];
  return { steps: ctx.steps, ids, ordered: true, reply: "“" + w.title + "”, " + many(o.length, "image") + " on " + many(walls.length, "wall") + ".\nIt argues: " + w.idea + (ask.length + unsure.length ? "\n" + (ask.length + unsure.length) + " still need clearing before it goes public." : ""),
    piece: { ability: "exhibition", title: w.title, lead: w.idea, ids, ordered: true, blocks, acts: [{ do: "page", label: "Open the exhibition" }, { do: "sheet", label: "Contact sheet" }, { do: "run", label: "Text for an audience", ability: "audience", args: { ids, title: w.title, text } }, { do: "run", label: "Critique it", ability: "critique", args: { ids } }], note: "The high point is “" + o[peak].title + "”. Sizes are suggestions. Permissions are a guide, not legal advice." + cutSay(w.cut) } };
};
