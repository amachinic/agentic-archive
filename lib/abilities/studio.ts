/*
  Where skills work on one thing together (the visual essay, the exhibition).

  The first build was a relay: keyterms chose ten images nobody had looked at,
  the next step named what they had in common, code ordered them by likeness,
  and the last wrote captions. Each step could only pass on less than it was
  given. Judged blind against one plain request to the same model, it lost
  every time (scripts/synergy/PLAN.md).

  Here each skill adds something the others don't have, and the last one can
  change anything:
    Curate     sees every candidate, finds what they say about the subject,
               and plans a route through the best of them
    Catalogue  looks hard at each chosen picture and says what is truly there,
               correcting the record where it is wrong
    Research   who the makers were, on public record
    File       what may not be shown, before anyone builds on it
    Curate     writes from all of that, then reads the whole thing as a
               critic with the pictures in view: swaps, cuts, reorders, mends
    Catalogue  holds every finished label against its picture, while
    Curate     tests the idea on the pictures that stayed, and only then
               writes the opening: one written earlier describes a show that
               has since changed
*/
import type { Ctx } from "./types";
import { groupFor, line, many, recs, step, type Group, type Rec } from "./records";
import { checked, hollow, strangers, termsFor, think, without, words } from "./think";
import { people, type Person } from "./web";
import { clearance } from "./file";

export type Show = { title: string; idea: string; intro: string; items: { rec: Rec; text: string; against: boolean }[]; holds: string; left: { rec: Rec; why: string }[]; cut: number; mended: string[] };
type Plan = { idea: string; route: string[]; items: { id: number; job: string; against?: boolean }[]; looked?: { id: number; fit: number }[]; bench: number[]; out: { id: number; why: string }[] };
type Seen = { seen: { id: number; facts: string; missed: string; wrong: string }[] };
type Draft = { faults?: string[]; title: string; idea: string; intro: string; items: { id: number; text: string; against?: boolean }[]; holds?: string };

const VOICE = "Write as a good critic does for a general reader: plain, exact, a little surprising. Short sentences, varied. No praise, no filler, no list of moods, and never \"invites us\", \"reminds us\", \"speaks to\" or \"captures\".";
const pics = (rs: Rec[]) => rs.map((r) => ({ id: r.id, label: "#" + r.id }));
const span = (p: Person) => [p.about, p.born ? p.born + (p.died ? " to " + p.died : "") : ""].filter(Boolean).join(", ");
const ALONE = /\b(?:the )?only (?:one|picture|image|work|photograph|portrait|figure|scene)\b/i;

export async function makeShow(ctx: Ctx, kind: "essay" | "exhibition"): Promise<{ show: Show; g: Group } | null> {
  const g = await groupFor(ctx, { most: 24, least: 4, terms: termsFor }); if (!g) return null;
  const subject = ctx.args.topic?.trim(), case_ = kind === "exhibition";
  /* File first: what may not be shown is never on the table */
  const clear = case_ ? await clearance(g.recs, "a public page").catch(() => []) : [], stop = new Set(clear.filter((x) => x.state === "no").map((x) => x.id)), table = g.recs.filter((r) => !stop.has(r.id));
  if (case_) step(ctx, "rights", many(g.recs.length, "image"), stop.size ? stop.size + " may not be shown" : "none ruled out");
  const ids = new Set(table.map((r) => r.id)), most = Math.min(9, table.length), least = Math.min(table.length > 9 ? 7 : 6, table.length);

  /* two curators who don't see each other's plan: one goes by the pictures, one by the thought */
  const planning = (lead: string) => think<Plan>((subject ? "Someone asked an image archive for " + (case_ ? "a small exhibition" : "a visual essay") + " about \"" + subject + "\"." : "These images are to become " + (case_ ? "a small exhibition" : "a visual essay") + ".") + " You are its curator. Below are the candidates with their records. Look at every picture; the records are often thin and sometimes wrong.\n\nRecords:\n" + table.map(line).join("\n")
    + "\n\nFirst judge every picture against the request: what it shows, and its fit, 3 a visitor sees the link at once, 2 after a moment, 1 only if told, 0 none. A dark mood, or a person merely present, is a 1.\nThen choose " + least + " to " + most + " pictures. Use the 3s, all of them unless two make the same point, and then the 2s; never a 1 or a 0 while a better one is unused. Range as widely as the subject does: different answers to the request, different kinds of picture, scales and times, and never the same pose twice." + (case_ ? " One or two may push against the idea; mark them." : "")
    + "\nThen the idea, which comes from those pictures and not the other way round: one specific thing they let a visitor see about " + (subject ? "\"" + subject + "\"" : "their subject") + " that most people would not have said first, and would nod at on looking. It is about the subject, not about what the pictures look like." + (case_ ? " A sensible person could still argue with it." : "") + " If a picture has to be talked into it, the idea is wrong, not the picture. Not \"always\", not \"the same in all\", and no scheme of from-this-to-that laid over pictures that don't move that way.\nThen the order: each picture adds, turns or answers, the strongest opening first, and last the one that leaves most to think about.\n" + lead
    + "\n\nAnswer {\"looked\":[{\"id\":0,\"shows\":\"at most 9 words\",\"fit\":0}],\"items\":[{\"id\":0,\"job\":\"at most 14 words\"" + (case_ ? ",\"against\":false" : "") + "}],\"idea\":\"\",\"route\":[\"three or four turns\"],\"bench\":[up to four ids, the next best],\"out\":[{\"id\":0,\"why\":\"at most 10 words, only for ones that looked right and weren't\"}]}\nEvery id is the number after #.", { pics: pics(table), max: 3000, temperature: 0.6 });
  const two = await Promise.all([planning("Care most for directness and range: a visitor should feel the subject has been looked at from every side."), planning("Care most for the thought: the order should make a visitor see the later pictures differently because of the earlier ones.").catch(() => null)]);
  const plan = two[0], other = two[1], seen = new Set<number>(), pick = <T extends { id: number }>(xs?: T[]) => (xs ?? []).map((x) => ({ ...x, id: Number(x.id) })).filter((x) => ids.has(x.id) && !seen.has(x.id) && !!seen.add(x.id));
  let items = pick(plan.items); if (items.length < Math.min(4, table.length)) items = [...items, ...pick(table.map((r) => ({ id: r.id, job: "" })))].slice(0, least);
  const theirs = (other?.items ?? []).map((x) => ({ ...x, id: Number(x.id) })).filter((x) => ids.has(x.id)), bench = [...pick(theirs), ...pick((plan.bench ?? []).map((id) => ({ id })))].slice(0, 6).map((x) => x.id), chosen = recs(items.map((x) => x.id)), extra = recs(bench);
  step(ctx, case_ ? "argue" : "theme", "looked at " + table.length + " of " + g.total, other ? "two plans, " + chosen.length + " and " + theirs.length + " images" : "chose " + chosen.length);

  const names = [...new Set([...chosen, ...extra].flatMap((r) => r.artist))];
  const [look, book] = await Promise.all([
    think<Seen>("Look hard at each picture and say what is really there. People will write about these from your notes, so a wrong word becomes a wrong label.\n\nRecords, which may be mistaken:\n" + [...chosen, ...extra].map(line).join("\n") + "\n\nFor each: \"facts\", what is certainly visible: who or what, doing what, facing or moving which way (up or down, towards or away), how many, where, how it was made, and any words you can read, copied exactly. \"missed\", the one telling detail a hurried visitor would not notice. \"wrong\", only what the picture plainly and certainly contradicts in the record; nearly always empty. Where the title says one thing (up, down, a name) and you are not certain it is mistaken, the title stands. What you can't tell, leave out.\n\nAnswer {\"seen\":[{\"id\":0,\"facts\":\"at most 45 words\",\"missed\":\"at most 16 words\",\"wrong\":\"\"}]}", { pics: pics([...chosen, ...extra]), max: 2400, fine: true, temperature: 0.1 }).catch((): Seen => ({ seen: [] })),
    people(names, 2, 8).catch(() => new Map<string, Person | null>())]);
  const notes = new Map((look.seen ?? []).map((s) => [Number(s.id), s])), known = new Map([...book].filter(([, p]) => p?.sure === "sure").map(([n, p]) => [n, span(p!)]));
  const wrong = [...notes.values()].filter((s) => s.wrong?.trim() && !/^(?:none|nothing|no\b|empty|n\/a)/i.test(s.wrong.trim())).length;
  step(ctx, "readone", many(notes.size, "picture") + " close up", wrong ? many(wrong, "record") + " corrected" : "records hold"); if (names.length) step(ctx, "authority", many(names.length, "maker"), known.size + " on public record");
  const sheet = (r: Rec) => { const s = notes.get(r.id); return line(r) + (s ? "\n   Seen: " + s.facts + (s.missed ? " Easily missed: " + s.missed : "") + (s.wrong?.trim() ? " Record is wrong about: " + s.wrong : "") : "") + r.artist.filter((a) => known.has(a)).map((a) => "\n   On record, " + a + ": " + known.get(a)).join(""); };
  const shape = "{\"title\":\"two to six words\",\"idea\":\"one sentence, at most 32 words\",\"intro\":\"45 to 80 words\",\"items\":[{\"id\":0,\"text\":\"16 to 34 words\"" + (case_ ? ",\"against\":false" : "") + "}]" + (case_ ? ",\"holds\":\"does the position survive its own pictures? at most 45 words\"" : "");

  const draft = await think<Draft>("Write " + (case_ ? "the exhibition" : "the visual essay") + (subject ? " about \"" + subject + "\"" : "") + ", from two curators' plans and the close looking. They worked apart. Take the plan whose pictures answer the request most directly and from most sides, and whose idea is truest to what was seen up close; then better it with any picture or thought from the other.\n\nPlan one. Idea: " + plan.idea + "\nOrder: " + items.map((i) => "#" + i.id + " " + i.job).join("; ") + (other && theirs.length ? "\n\nPlan two. Idea: " + other.idea + "\nOrder: " + theirs.map((i) => "#" + i.id + " " + i.job).join("; ") : "") + "\n\nThe pictures:\n" + [...chosen, ...extra].map(sheet).join("\n") + "\n\nUse " + least + " to " + most + " of them, in order."
    + "\n\nThe introduction opens on the idea, not on the show. Each label starts from something in that picture a visitor can check, then says the one thing it adds. Short: the picture does most of the work. Say what things mean; don't only list them, and don't explain the idea again. Leave out counts and directions unless the point rests on them. Where \"Seen\" and the record differ, build nothing on that point. Give a maker or a date only if it is above, and only when it helps. " + VOICE + "\n\nAnswer " + shape + "}", { pics: pics([...chosen, ...extra]), max: 2800, temperature: 0.6 });
  step(ctx, "walltext", many((draft.items ?? []).length, "label"), "“" + String(draft.title ?? "").slice(0, 60) + "”");

  const all = [...chosen, ...extra], may = new Set(all.map((r) => r.id)), truth = [subject ?? "", plan.idea, ...all.map((r) => sheet(r) + " " + (r.desc ?? "") + " " + (r.text ?? ""))].join(" ");
  const faults = (x: Draft) => {
    const f: string[] = [], had = new Set<number>(), its = x.items ?? [];
    for (const i of its) { const id = Number(i.id); if (!may.has(id)) f.push("#" + i.id + " is not one of the pictures."); if (had.has(id)) f.push("#" + id + " is used twice."); had.add(id); if (words(i.text) > 44) f.push("The label for #" + id + " has " + words(i.text) + " words; the most is 34."); if (/#\d/.test(i.text)) f.push("The label for #" + id + " shows a record number."); }
    if (its.length < least) f.push("It needs at least " + least + " pictures."); if (words(x.intro) < 35 || words(x.intro) > 105) f.push("The introduction has " + words(x.intro) + " words; it needs 45 to 80.");
    const text = [x.title + ".", x.idea, x.intro, x.holds ?? "", ...its.map((i) => i.text)].join(" "); for (const w of strangers(text, truth)) f.push("\"" + w + "\" is a name or date nothing here holds."); const h = hollow(text); if (h.length) f.push("Replace: " + h.join(", ") + "."); if (ALONE.test(text)) f.push("It calls something the only one. Check every picture, or drop the claim.");
    return f;
  };
  const { out: done, mended } = await checked<Draft>("You are the last reader before " + (case_ ? "this exhibition opens" : "this visual essay goes out") + ", and you can change anything. It was asked for as " + (subject ? "\"" + subject + "\"" : "a set of these pictures") + ".\n\nThe draft:\n" + JSON.stringify({ title: draft.title, idea: draft.idea, intro: draft.intro, items: draft.items, ...(case_ ? { holds: draft.holds } : {}) }) + "\n\nEvery picture at hand, those it uses and those it doesn't:\n" + all.map(sheet).join("\n")
    + "\n\nLook at every picture again. First list the faults, as the hardest critic you know would put them, picture by picture and then for the whole. Then mend every one:\n- A picture a visitor would not connect with " + (subject ? "\"" + subject + "\"" : "the subject") + " goes, or is swapped for one not yet used. One that answers the request more directly than something in the draft comes in.\n- Two that make the same point: keep the stronger.\n- Anything a label says that the picture does not show: correct it. Check directions, numbers, and who is doing what. Never soften something grave.\n- A label that only describes: say what it means for the idea. A label that only asserts: tie it to something visible.\n- If the order could be shuffled without loss, reorder it, and end on the picture that changes the first one.\n- If the idea could sit over any set of pictures, sharpen it. If a picture is being talked into the idea, change the idea.\n- Keep " + least + " to " + most + " pictures.\nKeep what already works, and never mention what you changed or took out. " + VOICE + "\n\nAnswer {\"faults\":[\"at most 18 words each\"]," + shape.slice(1) + "}", faults, { pics: pics(all), max: 4000, temperature: 0.4 });
  const used = new Set<number>(); let cut = 0; const tidy = (s: string) => { const bad = strangers(s, truth); if (bad.length) cut++; return without(String(s ?? "").replace(/\s*\(?#\d+\)?/g, "").trim(), bad); };
  let out = (done.items ?? []).map((i) => ({ ...i, id: Number(i.id) })).filter((i) => may.has(i.id) && !used.has(i.id) && !!used.add(i.id)); if (out.length < 3) out = (draft.items ?? []).map((i) => ({ ...i, id: Number(i.id) })).filter((i) => may.has(i.id));
  const by = new Map(all.map((r) => [r.id, r])), was = new Set(chosen.map((r) => r.id)), swapped = out.filter((i) => !was.has(i.id)).length, gone = chosen.filter((r) => !out.some((i) => i.id === r.id)).length;
  step(ctx, "critique", "the whole draft, with the pictures", [swapped ? swapped + " swapped in" : "", gone ? gone + " taken out" : "", mended ? many(mended, "fault") + " mended" : ""].filter(Boolean).join(", ") || many((done.faults ?? []).length, "fault") + " found and mended");
  /* the hang is settled. Now the labels against the pictures, and the opening from what is really there */
  const hung = out.map((i) => ({ ...i, rec: by.get(i.id)!, text: tidy(i.text) })), list = hung.map((i) => sheet(i.rec) + "\n   Label: " + i.text).join("\n");
  const [held, open] = await Promise.all([
    think<{ labels?: { id: number; untrue?: string; text?: string }[] }>("Hold each label against its picture. Is anything it says plainly untrue of what is shown: who, what, how many, which way, what they do, what is written? An opinion or a mood is not untrue. Where the record and the label agree and you are not certain, leave it.\n\n" + list + "\n\nGive only the labels that say something untrue, each rewritten in the same voice and at the same length with that put right and its thought kept. None is a good answer.\n\nAnswer {\"labels\":[{\"id\":0,\"untrue\":\"at most 12 words\",\"text\":\"the whole label, put right\"}]}", { pics: pics(hung.map((i) => i.rec)), max: 1400, fine: true, temperature: 0 }).catch(() => null),
    think<{ tried?: unknown; title?: string; idea?: string; intro?: string; holds?: string }>("The pictures and their order are settled" + (subject ? " for " + (case_ ? "an exhibition" : "a visual essay") + " about \"" + subject + "\"" : "") + ". Write its opening last, from what is really here.\n\nThe idea so far: " + (done.idea || plan.idea) + "\nThe title so far: " + done.title + "\n\nIn order:\n" + list + "\n\nFirst try the idea on every picture: does it bear it out, complicate it, or contradict it? If one contradicts it, change the idea until it is true of them all, and keep it as sharp" + (case_ ? ", a position someone could still dispute" : "") + ". Never claim the same thing of every picture unless you can point to it in each. Then the introduction: it opens on the idea, about the subject and not about the show, and says what looking at these together gives. Name one or two pictures at most, and never say which comes first or last, or what it ends on. " + VOICE + "\n\nAnswer {\"tried\":[{\"id\":0,\"does\":\"bears out|complicates|contradicts\"}],\"title\":\"two to six words\",\"idea\":\"one sentence, at most 32 words\",\"intro\":\"45 to 80 words\"" + (case_ ? ",\"holds\":\"does the position survive its own pictures? at most 45 words\"" : "") + "}", { pics: pics(hung.map((i) => i.rec)), max: 1200, temperature: 0.4 }).catch(() => null)]);
  /* "2" can mean image 2 or the second in the list: a label put right still shares most of its words with the old one */
  const kept = (was: string, now: string) => { const w = (s: string) => new Set(s.toLowerCase().match(/\p{L}{3,}/gu) ?? []), a = w(was), b = w(now); return [...a].filter((x) => b.has(x)).length >= a.size * 0.4; };
  const fixes = new Map((held?.labels ?? []).filter((l) => l.untrue?.trim() && words(l.text ?? "") > 12 && words(l.text ?? "") < 62).map((l) => [Number(l.id), tidy(l.text!)])); let righted = 0;
  for (const i of hung) { const t = fixes.get(i.id); if (t && words(t) > 10 && t !== i.text && kept(i.text, t)) { i.text = t; righted++; } }
  if (held) step(ctx, "doubt", many(hung.length, "label") + " against the pictures", righted ? righted + " put right" : "all hold");
  if (open && words(open.intro ?? "") > 30 && open.idea) { done.title = open.title || done.title; done.idea = open.idea; done.intro = open.intro!; if (open.holds) done.holds = open.holds; step(ctx, "walltext", "the opening, written last", "“" + String(done.title).slice(0, 60) + "”"); }
  return { g, show: { title: String(done.title || draft.title || "Untitled").replace(/[“”"]/g, "").replace(/\.$/, ""), idea: tidy(done.idea || draft.idea || plan.idea), intro: tidy(done.intro || draft.intro), holds: tidy(done.holds ?? draft.holds ?? ""), items: hung.map((i) => ({ rec: i.rec, text: i.text, against: case_ && i.against === true })), left: pick(plan.out).slice(0, 4).map((o) => ({ rec: table.find((r) => r.id === o.id)!, why: o.why })), cut, mended: done.faults ?? [] } };
}
