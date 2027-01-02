/*
  Runs every ability on a real copy of the site and measures what comes back.
    node scripts/ability-eval.mjs [base] [out.json] [part, e.g. 0/3] [run|again|off]
  run    each ability once
  again  the same request a second time, to see how much changes
  off    each combination with one of its skills switched off: it must refuse
  The checks are code, against the records in data/atlas-public.db. Whether the
  writing is any good needs a reader: the file holds every answer in full.
*/
import fs from "node:fs"; import { DatabaseSync } from "node:sqlite"; import { NODES, NODE, SKILLS, SKILL_OF, withNeeds } from "../lib/skills.ts"; 
const [BASE = "https://archivist-agent.vercel.app", OUT = "eval.json", PART = "0/1", MODE = "run"] = process.argv.slice(2), [at, of] = PART.split("/").map(Number);
const db = new DatabaseSync(new URL("../data/atlas-public.db", import.meta.url).pathname.replace(/^\/(\w:)/, "$1").replaceAll("%20", " "), { readOnly: true });
const known = new Set(db.prepare("SELECT id FROM images").all().map((r) => r.id));
const SET = [2, 7, 49, 66, 220, 345], rodin = 2;
/** what to ask, and the blocks an answer must hold to be whole */
const CASE = {
  gaps: [{}, [], ["points"]], sequence: [{}, SET, ["works"]], pace: [{ topic: "water" }, [], ["works"]], readset: [{}, SET, ["points|table"]], critique: [{}, SET, ["points"]], theme: [{}, SET, ["works"]], walltext: [{ topic: "grief" }, [], ["text", "works"]],
  argue: [{ topic: "machines have faces" }, [], ["works"]], wall: [{ topic: "architecture" }, [], ["wall"]], audience: [{ audience: "a child" }, SET, ["text|works"]], media: [{ topic: "night" }, [], ["media"]],
  channels: [{ topic: "brutalism" }, [], ["points"]], fromimage: [{ image: rodin }, [], []], maker: [{ image: rodin }, [], ["refs|table|points"]], provenance: [{ name: "Hokusai’s Great Wave" }, [], ["points|refs|table"]], symbols: [{ image: rodin }, [], ["points"]], movement: [{ image: rodin }, [], ["points|refs|text"]], influence: [{ name: "Nietzsche" }, [], ["ties|points"]], citations: [{}, SET, ["refs"]],
  alt: [{}, SET, ["works|points|table"]], grow: [{}, [], []], doubt: [{}, [], ["points|works"]], authority: [{}, [], ["table|points"]], relate: [{}, [], ["points|works"]],
  place: [{}, SET, []], acquire: [{}, [], []], sheet: [{ topic: "water" }, [], ["works"]], publish: [{ topic: "water" }, [], ["works"]], fixity: [{}, [], []], rights: [{}, SET, ["works"]],
  essay: [{ topic: "solitude" }, [], ["text", "works", "refs"]], attribution: [{ image: rodin }, [], ["works"]], vocabulary: [{}, [], []], fillgap: [{}, [], ["finds"]], taste: [{ keep: [2, 46, 49, 58, 7], pass: [51, 345, 220] }, [], ["points", "choose"]], influencemap: [{}, [], ["ties"]], exhibition: [{ topic: "people alone" }, [], ["text", "wall", "works", "refs"]],
};
const COMBO = NODES.filter((n) => n.kind === "combination").map((n) => n.id), FULL = new Set(NODES.filter((n) => n.full).map((n) => n.id));
const ask = async (id, off = {}) => { const [args, field] = CASE[id], t = Date.now(); const r = await fetch(BASE + "/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: NODE.get(id).say ?? id }], ability: { id, args }, field, narrowed: field.length > 0, selected: args.image ?? null, mute: [], filters: [], continuation: {}, stripHeld: 0, stripKeys: [], historian: true, ...off }), signal: AbortSignal.timeout(150000) }); return { s: (Date.now() - t) / 1000, status: r.status, d: await r.json().catch(() => ({})) }; };
const links = (b) => b.flatMap((x) => (x.items ?? []).map?.((i) => i.url ?? i.pageUrl).filter(Boolean) ?? []);
const up = async (u) => { for (const method of ["HEAD", "GET"]) try { const r = await fetch(u, { method, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 link-check" }, signal: AbortSignal.timeout(12000) }); if (r.ok) return true; if (method === "GET") return [401, 403, 429].includes(r.status) ? null : false; } catch { if (method === "GET") return null; } };
async function look(id, { s, status, d }) {
  const p = d.pieces?.[0], b = p?.blocks ?? [], kinds = new Set(b.map((x) => x.is)), want = CASE[id][2], steps = (d.toolLog ?? []).filter((t) => t.tool.startsWith("ability:")).map((t) => ({ id: t.tool.slice(8), ...JSON.parse(t.result) }));
  const shown = [...new Set([...(p?.ids ?? []), ...b.flatMap((x) => (x.is === "works" ? x.items.map((i) => i.id) : x.is === "wall" ? x.walls.flatMap((w) => w.items.map((i) => i.id)) : []))])], url = [...new Set(links(b))].slice(0, 8), live = await Promise.all(url.map(up));
  const stopped = status !== 200 || /^I couldn’t finish/.test(d.reply ?? "") || !d.reply, full = /full build|public copy/i.test(d.reply ?? "") && !p, skills = [...new Set(steps.filter((x) => !x.miss).map((x) => SKILL_OF[x.id]).filter(Boolean))];
  return { id, name: NODE.get(id).name, say: NODE.get(id).say, combo: COMBO.includes(id), seconds: +s.toFixed(1), works: !stopped, full, whole: full || want.every((w) => w.split("|").some((k) => kinds.has(k))), real: shown.every((i) => known.has(i)), images: shown, links: url.length, dead: url.filter((_, i) => live[i] === false), unsure: live.filter((x) => x === null).length, skills, steps, reply: d.reply ?? d.error, piece: p };
}
const SWITCH = Object.fromEntries(SKILLS.map((s) => [s.id, s.key])), got = []; let ids = (MODE === "off" ? COMBO : Object.keys(CASE)).filter((_, i) => i % of === at);
await Promise.all([0, 1].map(async () => { while (ids.length) { const id = ids.shift(); try {
  if (MODE === "off") { const uses = [...new Set([...withNeeds([id])].map((x) => SKILL_OF[x]).filter(Boolean))]; for (const k of uses) { const r = await ask(id, { agents: { [SWITCH[k]]: false }, off: [SWITCH[k]] }); got.push({ id, off: k, reply: r.d.reply ?? r.d.error, refused: /switched off/.test(r.d.reply ?? "") }); } }
  else { const r = await look(id, await ask(id)); got.push(r); console.log((r.works && r.whole && r.real && !r.dead.length ? "ok  " : "LOOK") + " " + id.padEnd(13) + (r.seconds + "s").padStart(7) + "  " + [!r.works && "stopped", r.full && "needs the full build", !r.whole && "parts missing", !r.real && "unknown image", r.dead.length && "dead link " + r.dead[0]].filter(Boolean).join(", ") + "  " + r.skills.join("+") + "  " + (r.reply ?? "").split("\n")[0].slice(0, 110)); }
} catch (e) { got.push({ id, works: false, reply: String(e) }); console.log("LOOK " + id + " " + e); } } }));
if (MODE === "off") for (const g of got) console.log((g.refused ? "ok  " : "LOOK") + " " + g.id.padEnd(13) + " without " + g.off.padEnd(10) + (g.reply ?? "").split("\n")[0].slice(0, 90));
fs.writeFileSync(OUT, JSON.stringify(got, null, 1));
