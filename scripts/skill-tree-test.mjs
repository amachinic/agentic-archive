/*
  The skill tree: its facts are true to the agent, and it can be moved
  through, planned in and undone.
    npx tsx scripts/skill-tree-test.mjs [base] [folder for screenshots] [dark | light | phone]
*/
import { chromium } from "playwright";
import sharp from "sharp";
import fs from "node:fs";
import { NODES, NODE, AGENTS, SKILL_OF, isAbility, withNeeds } from "../lib/skills.ts";
import { DEFINITIONS } from "../lib/skill-defs.ts";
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
const OPEN = NODES.some((n) => n.stage > 0); // the time switch and the plan are only there while something is unbuilt
ok("every ability says how it works, and has words to try", NODES.filter((n) => isAbility(n.id)).every((n) => DEFINITIONS[n.id]?.does.length > 0 && (n.tool !== "use_ability" || n.say)), NODES.filter((n) => isAbility(n.id) && !DEFINITIONS[n.id]).map((n) => n.id));
const count = [0, 1, 2].map((s) => NODES.filter((n) => isAbility(n.id) && n.stage === s).length); console.log("     now, next, later:", count.join(", "));

/* the page */
const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu"] });
await Promise.all([["dark", 1500, 940], ["light", 1500, 940], ["phone", 390, 844]].filter((x) => !process.argv[4] || x[0] === process.argv[4]).map(async ([v, width, height]) => {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: v === "phone" }); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  await p.addInitScript((t) => { localStorage.setItem("atlas-theme", t); sessionStorage.setItem("atlas-booted", "1"); }, v === "light" ? "light" : "dark");
  const shot = (n) => OUT && p.screenshot({ path: OUT + "/tree-" + v + "-" + n + ".png" });
  await p.goto(BASE + "/agents/docs", { waitUntil: "load" });
  const t = p.locator(".skt"), side = p.locator(".skt-side"), btn = (n) => t.getByRole("button", { name: n, exact: true });
  await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(3200); await shot("1-all");
  /* the drawing is WebGL, so it is measured from a picture of it, clear of the panel */
  const ink = async () => {
    const b = await t.boundingBox(), q = await side.boundingBox(), phone = v === "phone", w = Math.floor(phone ? b.width : q.x - b.x) - 4, h = Math.floor(phone ? q.y - b.y : b.height - 58) - 62;
    const { data, info } = await sharp(await t.screenshot()).extract({ left: 2, top: 60, width: w, height: h }).greyscale().raw().toBuffer({ resolveWithObject: true });
    let n = 0; for (let i = 0; i < data.length; i += info.channels) if (Math.abs(data[i] - data[0]) > 60) n++; return n;
  };
  const h4 = () => side.locator("h4").innerText(), row = (n) => side.locator(".skt-row", { hasText: n }).first(), stat = (n) => side.locator(".skt-stat", { hasText: n }).first();
  const now = await ink(); ok(v + ": it is drawn", now > 1000, now);
  const pills = await t.locator(".skt-pill").evaluateAll((l) => l.map((e) => [e.textContent, +e.style.opacity])); ok(v + ": all four skills are named", pills.length === 4 && pills.every((x) => x[1] > 0.25), pills);
  if (OPEN) { await btn("Later").click(); await p.waitForTimeout(2200); const all = await ink(); await shot("2-later");
  ok(v + ": Later shows more than Now", all > now, [now, all]); } else ok(v + ": with everything built there is no time switch and no plan", await btn("Later").count() === 0 && await btn(/^My plan/).count() === 0);
  await p.locator(".skt-names").focus(); await p.keyboard.press("ArrowUp"); await p.waitForTimeout(1800); await shot("3-curate");
  ok(v + ": the arrows start at Curate", await h4() === "Curate", await h4());
  await row("Sort the canvas").click(); await p.waitForTimeout(700);
  ok(v + ": what works names its tool and can be tried", /Works now[\s\S]*sort_field[\s\S]*Try/.test(await side.innerText()), await side.innerText());
  await side.locator(".skt-side__body").evaluate((e) => e.scrollTo(0, 9999)); await side.locator(".skt-trail button", { hasText: "Curate" }).click(); await p.waitForTimeout(300);
  ok(v + ": each sheet opens at its top", await side.locator(".skt-side__body").evaluate((e) => e.scrollTop) === 0);
  await btn("Collapse the panel").click(); await p.waitForTimeout(500); const low = (await side.boundingBox()).height; await btn("Expand the panel").click(); await p.waitForTimeout(500);
  ok(v + ": the panel folds and opens", low === 50 && (await side.boundingBox()).height > 200, low);
  /* a plan brings what it builds on, and gives it back */
  await row("Set the pace").click(); await p.waitForTimeout(700); if (!OPEN) { await shot("4-ability"); ok(v + ": an ability says how it works and what it rests on", /Works now[\s\S]*use_ability[\s\S]*Try[\s\S]*Put in sequence/.test(await side.innerText()) && /When to use it/.test(await side.innerText()), await side.innerText()); await btn("Atlas").click(); await p.waitForTimeout(400); }
  if (OPEN) {
  await btn("Add to plan").click(); await p.waitForTimeout(300); await shot("4-planned");
  const planned = async () => JSON.parse(await p.evaluate(() => localStorage.getItem("atlas-skill-plan") ?? "[]")).sort().join();
  ok(v + ": adding one adds what it builds on", await planned() === "pace,sequence", await planned());
  await btn("Atlas").click(); await btn(/^My plan/).click(); await p.waitForTimeout(700); await shot("5-plan");
  await btn("Remove Put in sequence").click(); ok(v + ": removing one removes what rested on it", await planned() === "", await planned());
  await btn("Undo").click(); ok(v + ": undo brings both back", await planned() === "pace,sequence", await planned());
  await btn("Undo").click(); ok(v + ": and undo again empties it", await planned() === ""); await btn("Redo").click(); }
  await btn("Critic").click(); await p.waitForTimeout(1200); await shot("6-critic");
  ok(v + ": an agent shows its skills, and can be planned", await h4() === "Critic" && await btn("Add to my plan").count() === (OPEN ? 1 : 0) && await side.locator(".skt-stat").count() > 0);
  await p.keyboard.press("Escape"); ok(v + ": Escape goes back to Atlas", await h4() === "Atlas");
  await btn("Full screen").click(); await p.waitForTimeout(1500); await shot("7-full");
  ok(v + ": full screen covers everything", await p.evaluate(() => { const r = document.querySelector(".skt").getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight && [[5, 5], [5, innerHeight / 2], [innerWidth - 5, innerHeight - 5]].every(([x, y]) => document.elementFromPoint(x, y)?.closest(".skt")); }));
  ok(v + ": light and dark sits left of Full screen, and there is no List", await t.locator(".skt-top .skt-bar").last().evaluate((e) => [...e.children].map((x) => x.className.split(" ")[0] || x.textContent).join()) === "theme-switch,Close" && await btn("List").count() === 0);
  const theme = () => p.evaluate(() => document.documentElement.dataset.theme), was = await theme(), other = was === "dark" ? "light" : "dark";
  await btn("Switch to " + other + " mode").click(); await p.waitForTimeout(900); await shot("8-flipped");
  ok(v + ": it changes the page, and every toggle on it agrees", await theme() === other && await p.locator(".theme-switch").evaluateAll((l, w) => l.every((x) => x.ariaLabel === "Switch to " + w + " mode" && !x.classList.contains("is-rolling")), was));
  await btn("Switch to " + was + " mode").click(); await p.waitForTimeout(900);
  await btn("Close").first().click(); await p.waitForTimeout(300);
  ok(v + ": and closes back into the page", await p.evaluate(() => document.querySelector(".skt").getBoundingClientRect().width < innerWidth && !document.querySelector(".skt").matches(":popover-open")));
  ok(v + ": nothing runs off the side", await p.evaluate(() => { const m = document.querySelector("main.pane"); return m.scrollWidth <= m.clientWidth; }));
  /* Try puts the words in the chat, unsent; and the chat opens the tree */
  await stat("Research").click(); await row("Search the museums").click();
  await side.locator(".skt-acts .is-main").click(); await p.waitForURL((u) => u.pathname === "/"); await p.waitForTimeout(3500);
  const box = p.locator(".graph-ci__text");
  ok(v + ": Try puts the words in the chat, unsent", await box.inputValue() === "search the museums for chairs" && await p.locator(".ct-you").count() === 0, await box.inputValue().catch((e) => e.message));
  await box.fill("/skills"); await box.press("Enter"); const asked = Date.now(); await p.locator(".skt.is-full").waitFor({ timeout: 20000 }); console.log("     " + v + ": the chat opened it in " + (Date.now() - asked) + " ms"); await p.waitForTimeout(2500); await shot("9-network");
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  ok(v + ": the chat opens it over the canvas, and Escape leaves", await p.locator(".skt").count() === 0);
  ok(v + ": no errors", !errs.length, errs);
}));
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
