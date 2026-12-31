/*
  Loosely worded requests, which no rule recognises: does the model reach for
  the right ability, and leave plain searches alone? Needs a model.
    node scripts/abilities-pick-test.mjs [base] [part 0-2]
*/
const BASE = process.argv[2] ?? "http://localhost:4400", PART = process.argv[3];
const ids = [2, 7, 49, 66, 220, 345, 584];
const ASK = [
  ["I need something I can hand out on paper with all of these on it", "sheet", ids], ["is there a thread running through this group?", "theme|readset", ids], ["be honest, what's weak about these as a set", "critique", ids],
  ["which bits of our collection are thin?", "gaps", []], ["am I allowed to put these on a public website", "rights", ids], ["how should these hang in a room", "wall", ids],
  ["I'm giving a talk and need proper footnotes for these", "citations", ids], ["any records in here that look wrong to you?", "doubt", []], ["find photographs of water", null, []], ["sort these by light", null, ids],
];
let bad = 0; const list = PART === undefined ? ASK : ASK.filter((_, i) => i % 3 === +PART);
for (const [q, want, field] of list) {
  const t = Date.now(), r = await fetch(BASE + "/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: q }], field, narrowed: field.length > 0 }) }), d = await r.json();
  const used = (d.pieces ?? []).map((p) => p.ability), steps = (d.toolLog ?? []).map((x) => x.tool).join(" "), ok = r.ok && (want ? new RegExp("^(?:" + want + ")$").test(used[0] ?? "") : !used.length && !/ability:/.test(steps)); if (!ok) bad++;
  console.log((ok ? "PASS " : "FAIL ") + q + " → " + (used.join() || steps || d.error) + " (" + ((Date.now() - t) / 1000).toFixed(0) + "s) " + String(d.reply ?? "").replace(/\n/g, " / ").slice(0, 130));
}
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
