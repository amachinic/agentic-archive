/*
  The two parts of PLAN.md that have a right answer.
    npx tsx scripts/synergy/known.ts draw  <out.json> <seed> <pictures> [gaps.txt] [how many gaps] [skip.json]
    npx tsx scripts/synergy/known.ts maker <out.json>      hidden maker: the combination against asking once
    npx tsx scripts/synergy/known.ts gap   <out.json>      fill a gap: the combination against one plain search
    npx tsx scripts/synergy/known.ts say   <out.json>      the score
  maker and gap each write a file of their own, so they can run side by side.
*/
import fs from "node:fs"; import { spawn } from "node:child_process";
process.env.ATLAS_ARCHIVE_MODE ??= "public"; process.env.ATLAS_AGENT_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "bridge"; process.env.OPENAI_ENDPOINT = "http://localhost:4712/v1/chat/completions";
const [, , STAGE, OUT, ...REST] = process.argv, LANES = Number(process.env.LANES ?? 3);
type Maker = { id: number; title: string; truth: string; together?: string; once?: string };
type Gap = { term: string; together?: Find[]; plain?: Find[] }; type Find = { key: string; title: string; source: string; url: string | null; right?: boolean };
const part = (p: string) => OUT.replace(/\.json$/, "." + p + ".json"), read = <T>(f: string, or: T): T => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : or);
const rng = (s: number) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = <T>(xs: T[], r: () => number) => xs.map((x) => ({ x, v: r() })).sort((a, b) => a.v - b.v).map((y) => y.x);
function judge(content: unknown[]): Promise<Record<string, unknown>> {
  return new Promise((res, rej) => {
    const cp = spawn("claude", ["-p", "--model", "claude-sonnet-5-6", "--effort", "low", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--tools", "\"\"", "--system-prompt", "\"You answer with one JSON object and nothing else.\""], { shell: true, windowsHide: true, cwd: process.env.TEMP });
    let o = ""; const t = setTimeout(() => { cp.kill(); rej(new Error("timeout")); }, 120_000); cp.stdout.on("data", (d) => (o += d));
    cp.on("close", () => { clearTimeout(t); try { const r = o.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x?.type === "result"); const s = String(r.result); res(JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1))); } catch { rej(new Error("unreadable " + o.slice(-150))); } });
    cp.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n");
  });
}
const twice = async <T>(f: () => Promise<T>) => { try { return await f(); } catch { return f(); } };
async function lanes(jobs: (() => Promise<unknown>)[], save: () => void) { let i = 0; await Promise.all(Array.from({ length: LANES }, async () => { while (i < jobs.length) { const j = jobs[i++]; try { await twice(j); } catch (e) { console.log("LOST", e instanceof Error ? e.message.slice(0, 160) : e); } save(); } })); }

(async () => {
  const t0 = Date.now();
  if (!process.env.ATLAS_BLOB_BASE_URL) { const r = await fetch("https://archivist-agent.vercel.app/api/img/5", { redirect: "manual" }); process.env.ATLAS_BLOB_BASE_URL = r.headers.get("location")!.replace(/\/archive\/.*/, ""); }
  const { ABILITIES } = await import("../../lib/abilities/index"), R = await import("../../lib/abilities/records"), { think } = await import("../../lib/abilities/think"), { fold } = await import("../../lib/tasks"), { showFind } = await import("../../lib/abilities/research"), { searchConnected } = await import("../../lib/sources");
  const MUSEUMS = ["met", "artic", "cleveland", "rijks"], ctx = (args: Record<string, unknown>, more = {}) => ({ field: [...R.library().all.keys()], narrowed: false, open: null, table: [], sources: MUSEUMS, args, readOnly: true, steps: [], ...more }) as never;
  const last = (n: string) => fold(n).split(" ").at(-1)!, same = (a: string, bs: string) => bs.split("|").some((b) => !!a && !!b && (fold(a).includes(last(b)) || fold(b).includes(last(a))));

  if (STAGE === "draw") {
    const [seed, n, gaps, m, skip] = REST, r = rng(Number(seed)), used = read<{ maker: Maker[]; gap: Gap[] }>(skip ?? "", { maker: [], gap: [] }), no = new Set([...used.maker.map((x) => x.id)]), who = new Set(used.maker.map((x) => fold(x.truth)));
    /* one maker on file, the name nowhere in the record's own words, and never the same maker twice */
    const pick: Maker[] = []; for (const x of mix([...R.library().all.values()].filter((x) => x.artist.length === 1), r)) { if (pick.length >= Number(n)) break; const a = x.artist[0]; if (no.has(x.id) || who.has(fold(a)) || fold([x.title, x.desc, x.work].join(" ")).includes(last(a))) continue; who.add(fold(a)); pick.push({ id: x.id, title: x.title, truth: a }); }
    const text = gaps ? fs.readFileSync(gaps, "utf8") : "[]", list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as string[], had = new Set(used.gap.map((g) => g.term));
    const store = { maker: pick, gap: mix(list.filter((t) => !had.has(t)), r).slice(0, Number(m ?? 0)).map((term) => ({ term })) }; fs.writeFileSync(OUT, JSON.stringify(store, null, 1));
    for (const x of pick) console.log("#" + x.id, x.title, "|", x.truth); console.log(store.gap.map((g) => g.term).join(", "));
  }
  if (STAGE === "maker") {
    const all = read<{ maker: Maker[] }>(OUT, { maker: [] }).maker, got = read<Maker[]>(part("maker"), all), save = () => fs.writeFileSync(part("maker"), JSON.stringify(got, null, 1));
    /* hidden from both sides */
    for (const g of got) { const x = R.rec(g.id)!; x.artist = []; x.tags = x.tags.filter((t) => t.kind !== "artist"); x.has.delete(g.truth); }
    await lanes(got.flatMap((g) => [
      ...(g.together !== undefined ? [] : [async () => { const a = await ABILITIES.attribution(ctx({ image: g.id }, { open: g.id })); g.together = /^Maker unknown$/.test(a.piece!.title) ? "" : a.piece!.title; }]),
      ...(g.once !== undefined ? [] : [async () => { const x = R.rec(g.id)!, a = await think<{ name?: string | null }>("Who made this?\nRecord: " + R.line(x) + "\n\nA wrong name costs as much as a right one gains, and \"can't say\" costs nothing.\n\nAnswer {\"name\":\"the maker, or empty if you can't say\"}", { pics: [{ id: g.id, label: "The picture" }], max: 200, fine: true }); g.once = /can.?t say|unknown/i.test(a.name ?? "") ? "" : (a.name ?? ""); }]),
    ]), save);
  }
  if (STAGE === "gap") {
    const got = read<Gap[]>(part("gap"), read<{ gap: Gap[] }>(OUT, { gap: [] }).gap), save = () => fs.writeFileSync(part("gap"), JSON.stringify(got, null, 1)), eyes = new Map<string, Promise<boolean>>();
    type C = Parameters<typeof showFind>[0]; const keep = (c: C): Find => ({ key: c.source + c.remoteId, title: c.title, source: c.source, url: c.pageUrl }), pictures = new Map<string, C>();
    const note = (cs: C[]) => cs.slice(0, 12).map((c) => { pictures.set(c.source + c.remoteId, c); return keep(c); });
    await lanes(got.flatMap((g) => [
      ...(g.together ? [] : [async () => { const a = await ABILITIES.fillgap(ctx({ topic: g.term })), b = a.piece?.blocks.find((x) => x.is === "finds") as { items: C[] } | undefined; g.together = note(b?.items ?? []); }]),
      ...(g.plain ? [] : [async () => { const a = await searchConnected(g.term, { limit: 12, allow: MUSEUMS as never }); g.plain = note([...a.results.filter((c) => c.keepable), ...a.results.filter((c) => !c.keepable)]); }]),
    ]), save);
    /* another model looks at each find once, and isn't told which side brought it */
    const see = (g: Gap, f: Find) => { const k = g.term + "|" + f.key; if (!eyes.has(k)) eyes.set(k, (async () => { const c = pictures.get(f.key), url = c ? await showFind(c) : null; if (!url) throw new Error("no picture for " + f.key); const j = await judge([{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: url.split(",")[1] } }, { type: "text", text: "An image archive has nothing for \"" + g.term + "\". A museum offers this work, titled \"" + f.title + "\". Is it really one, so that it would fill that gap?\n\nAnswer {\"yes\":true or false}" }]); return j.yes === true; })()); return eyes.get(k)!; };
    await lanes(mix(got.flatMap((g) => [...(g.together ?? []), ...(g.plain ?? [])].filter((f) => f.right === undefined).map((f) => async () => { f.right = await see(g, f).catch((e) => { eyes.delete(g.term + "|" + f.key); throw e; }); })), rng(5)), save);
  }

  /* ---- what it says ---- */
  const range = (d: number[]) => { const r = rng(11), m = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length), v = Array.from({ length: 4000 }, () => m(Array.from({ length: d.length }, () => d[Math.floor(r() * d.length)]))).sort((a, b) => a - b); return m(d).toFixed(2) + " (" + v[100].toFixed(2) + " to " + v[3900].toFixed(2) + ")"; };
  const M = read<Maker[]>(part("maker"), []).filter((g) => g.together !== undefined && g.once !== undefined), G = read<Gap[]>(part("gap"), []).filter((g) => g.together && g.plain);
  if (M.length && STAGE !== "gap") { const s = (a: string, t: string) => (!a || /^(?:empty|none|n\/a|not |cannot|can.t)/i.test(a.trim()) ? 0 : same(a, t) ? 1 : -1); for (const k of ["together", "once"] as const) { const v = M.map((g) => s(g[k]!, g.truth)); console.log("maker", k.padEnd(9), "right", v.filter((x) => x > 0).length, "wrong", v.filter((x) => x < 0).length, "can't say", v.filter((x) => !x).length, "of", v.length); } console.log("maker difference per picture, right minus wrong", range(M.map((g) => s(g.together!, g.truth) - s(g.once!, g.truth)))); for (const g of M) console.log("  #" + g.id, g.truth, "| together:", g.together || "-", "| once:", g.once || "-"); }
  if (G.length && STAGE !== "maker") { for (const k of ["together", "plain"] as const) { const f = G.flatMap((g) => g[k]!).filter((x) => x.right !== undefined); console.log("gap", k.padEnd(9), "right", f.filter((x) => x.right).length, "of", f.length, "shown,", (100 * f.filter((x) => x.right).length / Math.max(1, f.length)).toFixed(0) + "%"); } const n = (fs: Find[]) => fs.filter((x) => x.right).length, w = (fs: Find[]) => fs.filter((x) => x.right === false).length; console.log("gap difference per gap, right ones in the first 12", range(G.map((g) => n(g.together!) - n(g.plain!)))); console.log("gap difference per gap, wrong ones in the first 12", range(G.map((g) => w(g.together!) - w(g.plain!)))); for (const g of G) console.log("  " + g.term, "| together", n(g.together!) + "/" + g.together!.length, "| plain", n(g.plain!) + "/" + g.plain!.length); }
  console.log(STAGE, ((Date.now() - t0) / 1000).toFixed(0) + "s"); process.exit(0);
})();
