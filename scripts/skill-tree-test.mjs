/*
  The skill tree: its facts are true to the agent, and it can be moved
  through, planned in and undone.
    npx tsx scripts/skill-tree-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
import fs from "node:fs";
import { NODES, NODE, AGENTS, SKILL_OF, isAbility, withNeeds } from "../lib/skills.ts";
import { PLACE } from "../lib/skill-space.ts";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };

/* the facts */
const tools = new Set([...fs.readFileSync(new URL("../app/api/agent/route.ts", import.meta.url), "utf8").matchAll(/^ {6}name: "(\w+)"/gm)].map((m) => m[1]));
ok("every id is used once", NODE.size === NODES.length, NODES.map((n) => n.id).filter((x, i, a) => a.indexOf(x) !== i));
ok("everything it needs exists", NODES.every((n) => n.needs.every((x) => NODE.has(x))) && AGENTS.every((a) => a.picks.every((x) => NODE.has(x))), NODES.flatMap((n) => n.needs.filter((x) => !NODE.has(x))));
ok("every tool named is one the agent has", NODES.every((n) => !n.tool || tools.has(n.tool)), NODES.filter((n) => n.tool && !tools.has(n.tool)).map((n) => n.tool));
ok("nothing rests on what comes after it", NODES.every((n) => n.needs.every((x) => NODE.get(x).stage <= n.stage)), NODES.flatMap((n) => n.needs.filter((x) => NODE.get(x).stage > n.stage).map((x) => n.id + "<" + x)));
ok("nothing rests on itself", NODES.every((n) => !withNeeds(n.needs).has(n.id)));
ok("a combination joins two skills or more", NODES.filter((n) => n.kind === "combination").every((n) => new Set(n.needs.map((x) => SKILL_OF[x])).size > 1), NODES.filter((n) => n.kind === "combination" && new Set(n.needs.map((x) => SKILL_OF[x])).size < 2).map((n) => n.id));
ok("everything has a place, and room", NODES.every((n) => PLACE.get(n.id)?.every(Number.isFinite)));
const count = [0, 1, 2].map((s) => NODES.filter((n) => isAbility(n.id) && n.stage === s).length); console.log("     now, next, later:", count.join(", "));

/* the page */
const browser = await chromium.launch();
await Promise.all([["dark", 1500, 940], ["light", 1500, 940], ["phone", 390, 844]].map(async ([v, width, height]) => {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: v === "phone" }); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  await p.addInitScript((t) => { localStorage.setItem("atlas-theme", t); sessionStorage.setItem("atlas-booted", "1"); }, v === "light" ? "light" : "dark");
  const shot = (n) => OUT && p.screenshot({ path: OUT + "/tree-" + v + "-" + n + ".png" });
  await p.goto(BASE + "/agents/docs", { waitUntil: "load" });
  const t = p.locator(".skt"), side = p.locator(".skt-side"), btn = (n) => t.getByRole("button", { name: n, exact: true });
  await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(3200); await shot("1-all");
  const ink = () => p.evaluate(() => { const c = document.querySelector(".skt canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 120) n++; return n; });
  const all = await ink(); ok(v + ": it is drawn", all > 1500, all);
  await btn("Now").click(); await p.waitForTimeout(1600); const now = await ink(); await shot("2-now");
  ok(v + ": Now shows less than Later", now < all, [now, all]);
  /* arrows from the centre, then the panel says what it is */
  await p.locator(".skt canvas").focus(); await p.keyboard.press("ArrowUp"); await p.waitForTimeout(900);
  ok(v + ": the arrows start at Atlas", await side.locator("h4").innerText() === "Atlas");
  await side.locator(".skt-chip", { hasText: "Curate" }).click(); await p.waitForTimeout(900); await shot("3-curate");
  await side.locator(".skt-chip", { hasText: "Arrange" }).click(); await side.locator(".skt-chip", { hasText: "Sort the canvas" }).click(); await p.waitForTimeout(700);
  ok(v + ": what works names its tool and can be tried", /Works now[\s\S]*sort_field[\s\S]*Try/.test(await side.innerText()), await side.innerText());
  /* a plan brings what it builds on, and gives it back */
  await side.locator(".skt-chip", { hasText: "Put in sequence" }).click(); await side.locator(".skt-chip", { hasText: "Set the pace" }).click(); await p.waitForTimeout(700);
  await btn("Add to plan").click(); await p.waitForTimeout(300); await shot("4-planned");
  const planned = async () => JSON.parse(await p.evaluate(() => localStorage.getItem("atlas-skill-plan") ?? "[]")).sort().join();
  ok(v + ": adding one adds what it builds on", await planned() === "pace,sequence", await planned());
  await btn(/^My plan/).click().catch(() => t.locator(".skt-agents button").last().click()); await p.waitForTimeout(700); await shot("5-plan");
  await btn("Remove Put in sequence").click(); ok(v + ": removing one removes what rested on it", await planned() === "", await planned());
  await btn("Undo").click(); ok(v + ": undo brings both back", await planned() === "pace,sequence", await planned());
  await btn("Undo").click(); ok(v + ": and undo again empties it", await planned() === ""); await btn("Redo").click();
  await btn("Critic").click(); await p.waitForTimeout(1200); await shot("6-critic");
  ok(v + ": an agent shows its reason and its skills", /Why a separate agent/i.test(await side.innerText()) && await side.locator(".skt-rows li").count() > 3);
  await p.keyboard.press("Escape"); await btn("Everything").click();
  await btn("Full screen").click(); await p.waitForTimeout(1500); await shot("7-full");
  ok(v + ": full screen covers everything", await p.evaluate(() => { const r = document.querySelector(".skt").getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight && [[5, 5], [5, innerHeight / 2], [innerWidth - 5, innerHeight - 5]].every(([x, y]) => document.elementFromPoint(x, y)?.closest(".skt")); }));
  await btn("List").click(); await p.waitForTimeout(400); await shot("8-list");
  ok(v + ": the list has every capability", await t.locator(".skt-list .skt-rows li").count() === count.reduce((a, b) => a + b), await t.locator(".skt-list .skt-rows li").count());
  await btn("Tree").click(); await btn("Close").first().click(); await p.waitForTimeout(300);
  ok(v + ": and closes back into the page", await p.evaluate(() => document.querySelector(".skt").getBoundingClientRect().width < innerWidth && !document.querySelector(".skt").matches(":popover-open")));
  ok(v + ": nothing runs off the side", await p.evaluate(() => { const m = document.querySelector("main.pane"); return m.scrollWidth <= m.clientWidth; }));
  /* Try puts the words in the chat, unsent; and the chat opens the tree */
  await p.locator(".skt canvas").focus(); await p.keyboard.press("ArrowUp"); await side.locator(".skt-chip", { hasText: "Research" }).click(); await side.locator(".skt-chip", { hasText: "Search" }).first().click(); await side.locator(".skt-chip", { hasText: "Search the museums" }).click();
  await side.locator(".is-main").click(); await p.waitForURL((u) => u.pathname === "/"); await p.waitForTimeout(3500);
  const box = p.locator(".graph-ci__text");
  ok(v + ": Try puts the words in the chat, unsent", await box.inputValue() === "search the museums for chairs" && await p.locator(".ct-you").count() === 0, await box.inputValue().catch((e) => e.message));
  await box.fill("/skills"); await box.press("Enter"); await p.locator(".skt.is-full").waitFor({ timeout: 8000 }); await p.waitForTimeout(2500); await shot("9-network");
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  ok(v + ": the chat opens it over the canvas, and Escape leaves", await p.locator(".skt").count() === 0);
  ok(v + ": no errors", !errs.length, errs);
}));
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
