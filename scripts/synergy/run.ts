/*
  Runs the test in PLAN.md. Needs the stand-in model: BRIDGE_MODEL=claude-haiku-5-5 node scripts/model-bridge.mjs
    npx tsx scripts/synergy/run.ts <requests.json> <out.json> make|judge|count|control|known
  Each stage keeps what is already done, so it can be stopped and run again.
*/
import fs from "node:fs"; import { spawn } from "node:child_process";
process.env.ATLAS_ARCHIVE_MODE ??= "public"; process.env.ATLAS_AGENT_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "bridge"; process.env.OPENAI_ENDPOINT = "http://localhost:4712/v1/chat/completions";
type Made = { title: string; idea: string; intro: string; items: { id: number; text: string }[]; seconds: number; calls?: number };
type Row = { topic: string; task: "essay" | "exhibition"; arms: Record<string, Made>; votes: Record<string, { judge: string; flip: boolean; won: string; why: string }[]>; lost?: string };
const [, , REQ, OUT, STAGE] = process.argv, LANES = Number(process.env.LANES ?? 6), JUDGES = ["claude-opus-5-6", "claude-sonnet-5-6"];
const store: { rows: Row[]; fit: Record<string, boolean>; truth: Record<string, { wrong: boolean; what: string }>; known: Record<string, unknown> } = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { rows: [], fit: {}, truth: {}, known: {} };
const save = () => fs.writeFileSync(OUT, JSON.stringify(store));
let calls = 0;
type Part = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
function claude(model: string, content: Part[]): Promise<Record<string, unknown>> {
  return new Promise((res, rej) => {
    const cp = spawn("claude", ["-p", "--model", model, "--effort", "low", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--tools", "\"\"", "--system-prompt", "\"You answer with one JSON object and nothing else.\""], { shell: true, windowsHide: true, cwd: process.env.TEMP });
    let o = ""; const t = setTimeout(() => { cp.kill(); rej(new Error("timeout")); }, 150_000); cp.stdout.on("data", (d) => (o += d));
    cp.on("close", () => { clearTimeout(t); calls++; try { const r = o.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x?.type === "result"); const s = String(r.result); res(JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1))); } catch { rej(new Error("unreadable: " + o.slice(-200))); } });
    cp.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n");
  });
}
const twice = async <T>(f: () => Promise<T>) => { try { return await f(); } catch { return f(); } };
async function pool<T>(jobs: (() => Promise<T>)[]) { let i = 0, bad = 0; await Promise.all(Array.from({ length: LANES }, async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { bad++; console.log("LOST", e instanceof Error ? e.message.slice(0, 200) : e); } save(); } })); return bad; }

(async () => {
  if (!process.env.ATLAS_BLOB_BASE_URL) { const r = await fetch("https://archivist-agent.vercel.app/api/img/5", { redirect: "manual" }); process.env.ATLAS_BLOB_BASE_URL = r.headers.get("location")!.replace(/\/archive\/.*/, ""); }
  const { ABILITIES } = await import("../../lib/abilities/index"), R = await import("../../lib/abilities/records"), { think, termsFor } = await import("../../lib/abilities/think"), sharp = (await import("sharp")).default, t0 = Date.now();
  const ctx = (args: Record<string, unknown>, more = {}) => ({ field: [...R.library().all.keys()], narrowed: false, open: null, table: [], sources: ["met", "artic", "cleveland", "rijks", "arena"], args, readOnly: true, steps: [], ...more }) as never;
  const shot = new Map<number, Promise<Part>>(); const pic = (id: number) => { if (!shot.has(id)) shot.set(id, (async () => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: (await sharp((await R.bytes(id))!).rotate().flatten({ background: "#fff" }).resize(420, 420, { fit: "inside" }).jpeg({ quality: 78 }).toBuffer()).toString("base64") } }) as Part)()); return shot.get(id)!; };
  const words = (m: Made) => [m.idea, m.intro, ...m.items.map((i) => i.text)].join(" ").split(/\s+/).length;
  for (const topic of JSON.parse(fs.readFileSync(REQ, "utf8")) as string[]) for (const task of ["essay", "exhibition"] as const) if (!store.rows.some((r) => r.topic === topic && r.task === task)) store.rows.push({ topic, task, arms: {}, votes: {} });

  if (STAGE === "make") {
    const together = async (row: Row) => { const t = Date.now(), r = await ABILITIES[row.task](ctx({ topic: row.topic })); if (!r.piece) throw new Error(row.task + " " + row.topic + ": " + r.reply); const b = r.piece.blocks; const items = b.flatMap((x) => (x.is === "works" ? x.items : [])).map((x) => ({ id: x.id, text: x.text ?? "" })); row.arms.together = { title: r.piece.title, idea: r.piece.lead, intro: (b.find((x) => x.is === "text") as { text: string }).text, items, seconds: (Date.now() - t) / 1000 }; };
    const plain = async (row: Row, name: string, more: number) => {
      const t = Date.now(), g = await R.groupFor(ctx({ topic: row.topic }), { most: 24, least: 4, terms: termsFor }); if (!g) throw new Error("no images for " + row.topic);
      const pics = g.recs.map((r) => ({ id: r.id, label: "#" + r.id })), ids = new Set(g.recs.map((r) => r.id)), shape = "Answer {\"title\":\"\",\"idea\":\"one sentence\",\"intro\":\"\",\"items\":[{\"id\":0,\"text\":\"the label\"}]} with the items in order. Every id is the number after # in the record, and the label does not repeat it.";
      const ask = (row.task === "essay" ? "Make a visual essay about \"" + row.topic + "\" from this archive." : "Make a small exhibition about \"" + row.topic + "\" from this archive. It should argue something.") + " Choose 6 to 10 of these images, put them in order, and write a title, the idea, an introduction and a label for each image.\n\nRecords:\n" + g.recs.map(R.line).join("\n") + "\n\n" + shape;
      type A = Omit<Made, "seconds">; const clean = (a: A) => ({ ...a, items: (a.items ?? []).map((i) => ({ id: Number(i.id), text: String(i.text) })).filter((i) => ids.has(i.id)) });
      let a = clean(await think<A>(ask, { pics, max: 2600 }));
      for (let k = 0; k < more; k++) a = clean(await think<A>(ask + "\n\nYour draft:\n" + JSON.stringify(a) + "\n\nLook at the pictures again. Improve the draft: swap images that fit badly, sharpen the idea, correct anything untrue, and fix the order. Return the whole thing.", { pics, max: 2600 }));
      if (a.items.length < 3) throw new Error("too few items"); row.arms[name] = { title: a.title, idea: a.idea, intro: a.intro, items: a.items, seconds: (Date.now() - t) / 1000 };
    };
    const jobs = store.rows.flatMap((row) => [["together", () => together(row)], ["once", () => plain(row, "once", 0)], ["retry", () => plain(row, "retry", 2)], ["again", () => plain(row, "again", 0)]] as [string, () => Promise<void>][]).map((x, i) => ({ x, row: store.rows[Math.floor(i / 4)] })).filter(({ x, row }) => !row.arms[x[0]]).map(({ x }) => () => twice(x[1]));
    console.log(jobs.length + " to make"); await pool(jobs);
    for (const r of store.rows) console.log(r.topic, "|", r.task, "|", Object.entries(r.arms).map(([k, m]) => k + " " + m.items.length + " images " + words(m) + " words").join(", "));
  }

  const show = async (m: Made, n: string): Promise<Part[]> => [{ type: "text", text: "=== " + n + " ===\nTitle: " + m.title + "\nIdea: " + m.idea + "\nIntroduction: " + m.intro }, ...(await Promise.all(m.items.map(async (i, k): Promise<Part[]> => [{ type: "text", text: (k + 1) + "." }, await pic(i.id), { type: "text", text: "Label: " + i.text }]))).flat()];
  const vote = async (row: Row, key: string, a: Made, b: Made, judge: string, flip: boolean) => {
    const [x, y] = flip ? [b, a] : [a, b], j = await claude(judge, [{ type: "text", text: "A visitor asked an image archive for " + (row.task === "essay" ? "a visual essay" : "a small exhibition") + " about \"" + row.topic + "\". Two were made from the same archive. Look at both, pictures and words." }, ...(await show(x, "FIRST")), ...(await show(y, "SECOND")), { type: "text", text: "Which would you put in front of that visitor? Weigh how well the pictures answer the request, whether the idea is specific and worth having, whether the words are true of the pictures and add something, whether the order leads somewhere, and how well it reads. Longer is not better, and neither is shorter.\n\nAnswer {\"why\":\"one sentence on what decided it\",\"better\":\"first\" or \"second\"}" }]);
    const first = String(j.better).toLowerCase().includes("first"); (row.votes[key] ??= []).push({ judge, flip, won: first !== flip ? "a" : "b", why: String(j.why) });
  };
  const ballot = (row: Row, key: string, a: Made | undefined, b: Made | undefined, judges = JUDGES) => (!a || !b ? [] : judges.flatMap((judge) => [false, true].filter((flip) => !(row.votes[key] ?? []).some((v) => v.judge === judge && v.flip === flip)).map((flip) => () => twice(() => vote(row, key, a, b, judge, flip)))));
  if (STAGE === "judge") await pool(store.rows.flatMap((r) => [...ballot(r, "together_once", r.arms.together, r.arms.once), ...ballot(r, "together_retry", r.arms.together, r.arms.retry)]));
  if (STAGE === "control") await pool(store.rows.flatMap((r) => { const m = r.arms.together; if (!m) return []; const moved = { ...m, items: m.items.map((i, k) => ({ id: i.id, text: m.items[(k + 2) % m.items.length].text })) }; const j = [JUDGES[store.rows.indexOf(r) % 2]]; return [...ballot(r, "planted", m, moved, j), ...ballot(r, "once_once", r.arms.once, r.arms.again, j)]; }));
  if (STAGE === "count") {
    const jobs: (() => Promise<unknown>)[] = [], had = new Set<string>();
    for (const r of store.rows) for (const m of Object.values(r.arms)) for (const i of m.items) {
      const f = r.topic + "|" + i.id, t = i.id + "|" + i.text;
      if (!(f in store.fit) && !had.has(f)) { had.add(f); jobs.push(() => twice(async () => { const j = await claude("claude-sonnet-5-6", [await pic(i.id), { type: "text", text: "Someone asked an image archive for pictures about \"" + r.topic + "\". Does this picture belong? A loose mood is not enough: a visitor should see why it is there without being told.\n\nAnswer {\"fits\":true or false}" }]); store.fit[f] = j.fits === true; })); }
      if (!(t in store.truth) && !had.has(t)) { had.add(t); jobs.push(() => twice(async () => { const j = await claude("claude-sonnet-5-6", [await pic(i.id), { type: "text", text: "A label for this picture reads:\n\"" + i.text + "\"\n\nIs anything it says about the picture untrue, or stated as fact when the picture does not show it? Opinion and mood do not count.\n\nAnswer {\"wrong\":true or false,\"what\":\"the untrue part, or empty\"}" }]); store.truth[t] = { wrong: j.wrong === true, what: String(j.what ?? "") }; })); }
    }
    console.log(jobs.length + " to read"); await pool(jobs);
  }

  /* ---- what it says ---- */
  const rng = (s: number) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const range = (by: Map<string, number[]>) => { const g = [...by.values()], r = rng(11), m = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length), v = Array.from({ length: 4000 }, () => m(Array.from({ length: g.length }, () => g[Math.floor(r() * g.length)]).flat())).sort((a, b) => a - b); return (100 * m(g.flat())).toFixed(0) + "% (" + (100 * v[100]).toFixed(0) + " to " + (100 * v[3900]).toFixed(0) + "), " + g.flat().length + " pairs"; };
  for (const key of ["together_once", "together_retry", "planted", "once_once"]) for (const task of ["all", "essay", "exhibition"]) { const by = new Map<string, number[]>(); for (const r of store.rows) { const v = r.votes[key]; if (v?.length && (task === "all" || r.task === task)) by.set(r.topic, [...(by.get(r.topic) ?? []), v.filter((x) => x.won === "a").length / v.length]); } if (by.size) console.log(key.padEnd(15), task.padEnd(11), range(by)); }
  for (const j of JUDGES) { const v = store.rows.flatMap((r) => ["together_once", "together_retry"].flatMap((k) => (r.votes[k] ?? []).filter((x) => x.judge === j))); if (v.length) console.log(j, "chose together", (100 * v.filter((x) => x.won === "a").length / v.length).toFixed(0) + "%, chose the first shown", (100 * v.filter((x) => (x.won === "a") !== x.flip).length / v.length).toFixed(0) + "%"); }
  for (const arm of ["together", "once", "retry"]) { const ms = store.rows.filter((r) => r.arms[arm]).map((r) => ({ r, m: r.arms[arm] })); if (!ms.length) continue; const f = ms.flatMap(({ r, m }) => m.items.map((i) => store.fit[r.topic + "|" + i.id])).filter((x) => x !== undefined), t = ms.flatMap(({ m }) => m.items.map((i) => store.truth[i.id + "|" + i.text]?.wrong)).filter((x) => x !== undefined); console.log(arm.padEnd(9), "fits " + (f.length ? (100 * f.filter(Boolean).length / f.length).toFixed(0) + "% of " + f.length : "-"), "| labels with something untrue " + (t.length ? (100 * t.filter(Boolean).length / t.length).toFixed(0) + "% of " + t.length : "-"), "| words " + Math.round(ms.reduce((s, x) => s + words(x.m), 0) / ms.length), "| images " + (ms.reduce((s, x) => s + x.m.items.length, 0) / ms.length).toFixed(1), "| seconds " + Math.round(ms.reduce((s, x) => s + x.m.seconds, 0) / ms.length)); }
  save(); console.log(STAGE, calls + " judge calls", ((Date.now() - t0) / 1000).toFixed(0) + "s"); process.exit(0);
})();
