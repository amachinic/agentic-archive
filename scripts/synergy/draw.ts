/* Draws the final requests: 12 of the 40 another model wrote, by a fixed random number, leaving out any the archive holds too little of.
     npx tsx scripts/synergy/draw.ts <forty.txt> <seed> <how many> <out.json> [skip.json] */
import fs from "node:fs";
process.env.ATLAS_ARCHIVE_MODE ??= "public"; process.env.ATLAS_AGENT_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "bridge"; process.env.OPENAI_ENDPOINT = "http://localhost:4712/v1/chat/completions";
(async () => {
  const [, , from, seed, n, out, skip] = process.argv, text = fs.readFileSync(from, "utf8"), all = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as string[], no = new Set<string>(skip ? JSON.parse(fs.readFileSync(skip, "utf8")) : []);
  let s = Number(seed); const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const mix = all.map((t) => ({ t, v: r() })).sort((a, b) => a.v - b.v).map((x) => x.t).filter((t) => !no.has(t)), R = await import("../../lib/abilities/records"), { termsFor } = await import("../../lib/abilities/think"), got: string[] = [];
  for (const t of mix) { if (got.length >= Number(n)) break; const g = await R.groupFor({ field: [...R.library().all.keys()], narrowed: false, open: null, table: [], sources: [], args: { topic: t }, readOnly: true, steps: [] } as never, { most: 24, least: 24, terms: termsFor }); console.log((g ? "in   " : "thin ") + t); if (g) got.push(t); }
  fs.writeFileSync(out, JSON.stringify(got)); process.exit(0);
})();
