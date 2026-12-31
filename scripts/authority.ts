/*
  Finds the public name record (Wikidata, with its ULAN and VIAF numbers) for
  every artist in the published archive, and keeps the answers in
  data/authority.json so a page never waits for 200 lookups.

    npx tsx scripts/authority.ts            the exact names that are missing
    npx tsx scripts/authority.ts 20         and search for 20 that no record spells so
    npx tsx scripts/authority.ts --all      everything again
*/
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
const FILE = "data/authority.json", all = process.argv.includes("--all");
const kept = JSON.parse(fs.readFileSync(FILE, "utf8"));
if (all) process.env.AUTHORITY_AGAIN = "1";
process.env.AUTHORITY_PATIENT = "1";
async function main() {
  const { people } = await import("../lib/abilities/web");
  const { fold } = await import("../lib/tasks");
  const d = new DatabaseSync("data/atlas-public.db", { readOnly: true });
  const names = (d.prepare("SELECT DISTINCT t.name n FROM tags t JOIN image_tags i ON i.tag_id = t.id WHERE t.kind = 'artist' ORDER BY 1").all() as { n: string }[]).map((r) => r.n);
  const todo = names.filter((n) => all || !(fold(n) in kept)), out = { ...kept };
  const got = await people(todo, 1, Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 0));
  for (const [n, p] of got) out[fold(n)] = p;
  fs.writeFileSync(FILE, "{\n" + Object.keys(out).sort().map((k) => JSON.stringify(k) + ":" + JSON.stringify(out[k])).join(",\n") + "\n}\n");
  /* and every recorded influence and teacher among them, so the map is drawn at once */
  const { influences } = await import("../lib/abilities/web"), sure = (Object.values(out) as ({ sure: string; qid: string } | null)[]).filter((p) => p?.sure === "sure").map((p) => p!.qid);
  if (!process.argv.includes("--names")) { process.env.AUTHORITY_AGAIN = "1"; const links = await influences(sure); fs.writeFileSync("data/influence.json", JSON.stringify({ of: sure, links: links.map((l) => [l.from, l.fromName, l.to, l.toName, l.how]) }).replace(/\],\[/g, "],\n[")); console.log("links", links.length); }
  const v = Object.values(out) as ({ sure: string } | null)[];
  console.log("names", names.length, "looked up", got.size, "no answer", todo.length - got.size, "| sure", v.filter((x) => x?.sure === "sure").length, "likely", v.filter((x) => x?.sure === "likely").length, "none", v.filter((x) => !x).length);
}
main();
