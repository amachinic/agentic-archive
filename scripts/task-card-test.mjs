/*
  How a turn shows its work, checked by driving the real panel.

  Treatment C from the turns sandbox: a turn's work is ONE task card under
  one ATLAS. Closed, its line says what is happening now; done, the same line
  is the receipt; the chevron opens every step on one rail. A choice once
  made is said by your bubble, not by a highlighted chip; only one set of
  next moves shows at a time, and while it does the offers above the
  composer step aside.

  No model is needed: /api/agent and /api/agent/apply are answered here, as
  the agent would answer, so nothing is written to the library.

  Needs the dev server up:  npm run dev
    node scripts/task-card-test.mjs
*/
import { chromium } from "playwright";

const BASE = "http://localhost:4400";
const res = [];
const ok = (n, pass, d) => { res.push(pass); console.log((pass ? "PASS " : "FAIL ") + n + (d ? "\n        " + d : "")); };

const ping = await fetch(BASE).catch(() => null);
if (!ping || !ping.ok) { console.error("nothing serving " + BASE + " -- start `npm run dev` first"); process.exit(1); }

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 }, colorScheme: "dark" });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("        [pageerror] " + e.message));
await page.addInitScript(() => { try { sessionStorage.setItem("atlas-booted", "1"); } catch {} });

/* the agent, answered here: a two-step search, then a two-step proposal */
let turn = 0;
const ids = Array.from({ length: 24 }, (_, i) => i + 12);
await page.route(/\/api\/agent$/, async (route) => {
  turn++;
  await new Promise((r) => setTimeout(r, 1500));
  const body = turn === 1 ? {
    toolLog: [
      { tool: "search_library", args: { query: "theatre posters" }, result: JSON.stringify({ count: 24 }) },
      { tool: "show_field", args: {}, result: JSON.stringify({ shown: 24 }) },
    ],
    ids, reply: "24 are on the field now.",
  } : {
    toolLog: [
      { tool: "filter_by_terms", args: { terms: ["poster"] }, result: JSON.stringify({ count: 24 }) },
      { tool: "propose_folder", args: { name: "Theatre bills" }, result: JSON.stringify({ staged: true, count: 24 }) },
    ],
    proposal: { name: "Theatre bills", note: "", ids, exists: false },
    reply: "Staged: Theatre bills, 24 images.",
  };
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
});
await page.route(/\/api\/agent\/apply$/, (route) => route.fulfill({
  status: 200, contentType: "application/json",
  body: JSON.stringify({ created: true, collectionId: 999999, name: "Theatre bills", filed: 24 }),
}));

await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.evaluate(() => { try { localStorage.removeItem("atlas-conversations"); } catch {} });
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!document.querySelector(".graph-stage canvas") && !!document.querySelector(".chatdock .graph-ci__text"), null, { timeout: 120000 });
await page.waitForTimeout(1500);

const lastCard = () => page.locator(".chatscroll .agent-task").last();
/* the line as read: its parts (who, what, count) with a space between */
const cardLine = () => lastCard().locator(".agent-task__head").evaluate((h) => [...h.children].map((c) => c.textContent.trim()).filter(Boolean).join(" "));
const away = () => page.evaluate(() => document.querySelector(".agent-offers-slot")?.classList.contains("is-away"));
const liveSets = () => page.locator(".chatscroll > .agent-ctas").count();
/* every ATLAS name in the thread after the opener, and what follows each */
const names = () => page.evaluate(() => [...document.querySelectorAll(".chatscroll > :not(.agent-home) > .mono-xs")].map((x) => x.textContent));

console.log("═══ a shortcut flow: Sort, then By light");
await page.locator(".agent-offers__cta", { hasText: "Sort the canvas" }).click();
await page.waitForTimeout(1200);
ok("the chooser is a set of cards, each with its line of detail",
   (await page.locator(".chatscroll .agent-ctas:not(.agent-ctas--pills) .agent-cta").count()) === 5
   && (await page.locator(".chatscroll .agent-cta .agent-cta__s", { hasText: "dark → bright" }).count()) === 1);
ok("while it is live the offers step aside", await away());
await page.locator(".chatscroll .agent-cta", { hasText: "By light" }).click();
await page.waitForTimeout(900);
ok("picking leaves the thread: the chooser goes and your bubble says it",
   (await liveSets()) === 0 && (await page.locator(".chat-msg.is-user").last().textContent()).includes("By light"));
ok("the work is one card, live, its line naming the lens and the task",
   (await page.locator(".chatscroll .agent-task").count()) === 1 && /curator re-ordering the grid…/.test(await cardLine()), await cardLine());
ok("there is no narrating head or boxed row any more",
   (await page.locator(".agent-turnhead, .agent-tool").count()) === 0);
await page.waitForFunction(() => !document.querySelector(".agent-task:not(.is-done)"), null, { timeout: 10000 });
await page.waitForTimeout(900);
ok("done, the line is the receipt: what was done, and how long", /curator re-ordered the grid \d+\.\ds/.test(await cardLine()), await cardLine());
ok("ATLAS is named once for the turn: the reply under the card goes unlabelled",
   await page.evaluate(() => { const card = [...document.querySelectorAll(".chatscroll > .agent-turn")].pop(); const next = card?.nextElementSibling; return !!next && next.matches(".chat-msg.is-ai") && !next.querySelector(".mono-xs"); }));
ok("the follow-ups are pills, one set, and the offers are away",
   (await liveSets()) === 1 && (await page.locator(".chatscroll .agent-ctas--pills .agent-cta--pill").count()) >= 3 && await away());

console.log("\n═══ a prompt turn");
await page.fill(".graph-ci__text", "theatre posters from the sixties");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
ok("sending spends the follow-ups before it", (await liveSets()) === 0);
ok("the offers come back while Atlas works", !(await away()));
ok("before the agent answers, the turn is one thinking line under ATLAS",
   await page.evaluate(() => { const t = [...document.querySelectorAll(".chatscroll > .agent-turn")].pop(); return !!t && !!t.querySelector(".agent-think .agent-shim") && !t.querySelector(".agent-task") && t.querySelector(".mono-xs")?.textContent === "atlas"; }));
await page.waitForFunction(() => { const c = [...document.querySelectorAll(".agent-task")].pop(); return c && !c.classList.contains("is-done") && c.querySelector(".agent-task__n"); }, null, { timeout: 10000 });
await page.waitForTimeout(400);
ok("once it answers, the card counts through the plan, with a hairline of progress",
   /curator searching the library… 1\/2/.test(await cardLine()) && (await lastCard().locator(".agent-task__bar").count()) === 1, await cardLine());
await lastCard().locator(".agent-task__head").click();
await page.waitForTimeout(500);
ok("opened mid-task: both steps on the rail, one running, one still to come",
   (await lastCard().locator(".agent-step").count()) === 2
   && (await lastCard().locator(".agent-step.is-run").count()) === 1
   && (await lastCard().locator(".agent-step.is-todo").count()) === 1
   && (await lastCard().locator(".agent-task__head").getAttribute("aria-expanded")) === "true");
await page.waitForTimeout(2000);
ok("between steps the line is already on the next one, not on the reply",
   /curator re-forming the field… 2\/2/.test(await cardLine()), await cardLine());
await page.waitForFunction(() => !document.querySelector(".agent-task:not(.is-done)") && !document.querySelector(".agent-think"), null, { timeout: 15000 });
await page.waitForTimeout(600);
ok("done: the receipt says how many steps and how long", /curator 2 steps \d+\.\ds/.test(await cardLine()), await cardLine());
ok("left open, both steps are checked with their results",
   (await lastCard().locator(".agent-step.is-done").count()) === 2 && (await lastCard().locator(".agent-step__r").count()) === 2);
await lastCard().locator(".agent-task__head").click();
await page.waitForTimeout(500);
ok("the chevron folds it back to its one line", (await lastCard().locator(".agent-step").count()) === 0);
ok("one set of pills ends the turn", (await liveSets()) === 1);

console.log("\n═══ a proposal, accepted");
await page.fill(".graph-ci__text", "keep these as a folder");
await page.keyboard.press("Enter");
await page.waitForFunction(() => !!document.querySelector(".agent-prop__yes"), null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.click(".agent-prop__yes");
await page.waitForTimeout(600);
ok("Accept spends the suggestions before it, and the filing is a card of its own",
   (await liveSets()) === 0 && /media manager filing the folder… 1\/2/.test(await cardLine()), await cardLine());
await page.waitForFunction(() => !document.querySelector(".agent-task:not(.is-done)"), null, { timeout: 15000 });
await page.waitForTimeout(800);
ok("filed: its receipt, then one set of pills", /media manager 2 steps/.test(await cardLine()) && (await liveSets()) === 1, await cardLine());
ok("every card in the thread is named ATLAS once", (await names()).every((n) => n === "atlas" || n === "you"), (await names()).join(" "));

await browser.close();
const pass = res.filter(Boolean).length;
console.log("\n═══ " + pass + "/" + res.length + " PASS");
process.exit(pass === res.length ? 0 : 1);
