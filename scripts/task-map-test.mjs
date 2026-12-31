/*
  The task map (lib/tasks.ts), checked sentence by sentence against the
  library's own keyterms: which ones it answers itself, and which it must
  leave to the agent. No server needed:
    npx tsx scripts/task-map-test.mjs [database]
*/
import { DatabaseSync } from "node:sqlite";
import { resolveTask } from "../lib/tasks.ts";
const conn = new DatabaseSync(process.argv[2] ?? "data/atlas-public.db", { readOnly: true });
const terms = conn.prepare("SELECT t.name, t.kind, COUNT(*) AS count FROM tags t JOIN image_tags it ON it.tag_id = t.id GROUP BY t.id").all();
const has = (n) => terms.find((t) => t.name.toLowerCase() === n.toLowerCase())?.name;
const rilke = has("rainer maria rilke");
const ctx = { terms, narrowed: false, selected: null };
const open = { terms, narrowed: true, selected: { id: 7, artist: rilke } };
const cases = [
  ["search artist", "pick:artist:auto"], ["Filter by artist", "pick:artist:auto"], ["show me all the artists", "pick:artist:auto"],
  ["which artists are in the archive?", "pick:artist:auto"], ["browse by mood", "pick:mood:auto"], ["what periods are there", "pick:period:auto"],
  ["rainer maria rilke", "only:" + rilke], ["show me works by Rainer Maria Rilke", "only:" + rilke], ["rilke", "only:" + rilke], ["anything by rilke please", "only:" + rilke],
  ["sort by colour", "sort-colour"], ["arrange these by decade", "sort-period"], ["show everything again", "post-release"], ["reset", "post-release"],
  ["list all the tags", "tags"], ["filter", "filter"],
  ["more like this", "like:7", open], ["more by this artist", "only:" + rilke, open], ["more like this", null],
  /* the agent's */
  ["posters by rilke about war", null], ["lonely figures at night", null], ["find something melancholy and blue", null],
  ["who was rilke", null], ["search the met for rilke", null], ["save these as a folder called Rilke", null], ["why are there only five", null], ["hello", null], ["thanks", null], ["yes", null], ["more", null],
];
let bad = 0;
for (const [q, want, c] of cases) {
  const got = resolveTask(q, c ?? ctx);
  const ok = got === want; if (!ok) bad++;
  console.log((ok ? "PASS " : "FAIL ") + JSON.stringify(q) + " -> " + got + (ok ? "" : "   wanted " + want));
}
/* every artist, typed as written, reaches that artist */
const artists = terms.filter((t) => t.kind === "artist");
const miss = artists.filter((t) => t.name.split(/\s+/).length <= 9 && resolveTask(t.name, ctx) !== "only:" + t.name);
console.log((miss.length ? "FAIL " : "PASS ") + (artists.length - miss.length) + "/" + artists.length + " artists reached by name" + (miss.length ? ": " + miss.map((t) => t.name).slice(0, 8).join(" | ") : ""));
process.exit(bad || miss.length ? 1 : 0);
