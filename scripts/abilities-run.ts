/*
  Runs abilities on the published archive, outside the app, and says what came
  back. Needs a model for the ones that look or write:

    node scripts/model-bridge.mjs                         # terminal 1
    npx tsx scripts/abilities-run.ts sequence theme=calm  # terminal 2: id, or id=topic
    npx tsx scripts/abilities-run.ts --all --out out.json
*/
import fs from "node:fs";
process.env.ATLAS_ARCHIVE_MODE ??= "public";
process.env.ATLAS_AGENT_PROVIDER ??= "openai";
process.env.OPENAI_API_KEY ??= "bridge";
process.env.OPENAI_ENDPOINT ??= "http://localhost:4712/v1/chat/completions";
async function main() {
  if (!process.env.ATLAS_BLOB_BASE_URL) { const r = await fetch("https://archivist-agent.vercel.app/api/img/5", { redirect: "manual" }); process.env.ATLAS_BLOB_BASE_URL = r.headers.get("location")!.replace(/\/archive\/.*/, ""); }
  const { ABILITIES } = await import("../lib/abilities/index"), { library } = await import("../lib/abilities/records");
  const argv = process.argv.slice(2), at = argv.indexOf("--out"), out = at >= 0 ? argv.splice(at, 2)[1] : null, every = [...library().all.keys()];
  const jobs = argv.includes("--all") ? Object.keys(ABILITIES) : argv, got: Record<string, unknown> = {}; let next = 0, bad = 0;
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, async () => { while (next < jobs.length) {
    const job = jobs[next++], [id, ...rest] = job.split("="), said = rest.join("="), open = /^#\d+$/.test(said) ? Number(said.slice(1)) : null, t = Date.now();
    try {
      const r = await ABILITIES[id]({ field: every, narrowed: false, open, table: [], sources: ["met", "artic", "cleveland", "rijks", "arena"], args: said && !open ? (/^(?:maker|influence|movement|authority|provenance)$/.test(id) ? { name: said } : { topic: said }) : {}, readOnly: true, steps: [] });
      got[job] = r; console.log("\n== " + job + " (" + ((Date.now() - t) / 1000).toFixed(1) + "s)\n" + r.reply + (r.need ? "\n  offers: " + r.need.map((n) => n.key).join(" | ") : "") + "\n  steps: " + r.steps.map((s) => s.ability + " [" + s.detail.slice(0, 50) + "] " + s.result.slice(0, 60)).join(" > ") + (r.piece ? "\n  piece: " + r.piece.title + " | " + r.piece.blocks.map((b) => b.is + ("items" in b ? b.items.length : "")).join(", ") : ""));
    } catch (e) { bad++; console.log("\n== " + job + " FAILED " + (e instanceof Error ? e.stack?.split("\n").slice(0, 4).join(" | ") : e)); }
  } }));
  if (out) fs.writeFileSync(out, JSON.stringify(got, null, 1));
  process.exit(bad ? 1 : 0);
}
main();
