/*
  Are.na in the chat, end to end: channels, the panel, Show more, a neighbour.
    node scripts/arena-walk-test.mjs [base] [folder for screenshots] [dark|light]
*/
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://archivist-agent.vercel.app";
const OUT = process.argv[3];
const THEME = process.argv[4] ?? "dark";
let bad = 0;
const ok = (name, pass, got) => {
  if (!pass) bad++;
  console.log((pass ? "PASS " : "FAIL ") + name + (pass || got === undefined ? "" : "   got " + JSON.stringify(got)));
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: THEME });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.addInitScript((t) => { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", t); }, THEME);
await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3500);

const tiles = () => page.$$eval(".lt__cell", (a) => a.map((x) => x.href));
const shot = async (n) => { if (OUT) await page.screenshot({ path: OUT + "/arena-" + THEME + "-" + n + ".png" }); };

const box = page.locator(".graph-ci__text").first();
await box.waitFor();
await box.fill("show Are.na channels about brutalism");
await box.press("Enter");
await page.waitForSelector(".pc-acts .pc-pill", { timeout: 40000 });
await page.waitForTimeout(2500);

const first = await tiles();
ok("sixty pictures at a first look", first.length === 60, first.length);
ok("each opens its own page on Are.na", first.every((u) => u.startsWith("https://www.are.na/block/")), first[0]);
ok("each says which channel it is in", (await page.$$(".lt__in")).length === 60);
const drawn = await page.$$eval(".lt__tile img", (a) => a.slice(0, 6).filter((i) => i.naturalWidth > 0).length);
ok("the pictures load", drawn >= 5, drawn);
await shot(1);
const foot = await page.$eval(".lt__note", (e) => e.textContent);
ok("it says how much is there", foot.includes("sources hold"), foot);
const acts = await page.$$eval(".pc-acts .pc-pill", (a) => a.map((x) => x.textContent));
ok("channels can be opened from the chat", acts.filter((a) => a.startsWith("Open “")).length >= 3, acts);

await page.click(".lt__more");
await page.waitForFunction(() => document.querySelectorAll(".lt__cell").length > 60, null, { timeout: 20000 });
const more = await tiles();
ok("Show more adds to them", more.length >= 120, more.length);
ok("none twice", new Set(more).size === more.length, more.length - new Set(more).size);

await page.locator(".pc-acts .pc-pill", { hasText: "Open “" }).first().click();
await page.waitForFunction(() => document.querySelectorAll(".pc-acts").length >= 2, null, { timeout: 40000 });
await page.waitForTimeout(2500);
const inn = await page.$$eval(".lt__in", (a) => [...new Set(a.map((x) => x.textContent))]);
ok("opening one shows that channel only", inn.length === 1, inn);
const near = await page.evaluate(() => [...document.querySelectorAll(".pc-acts")].at(-1).textContent);
ok("and offers its neighbours", near.includes("Open “"), near);
await shot(2);

ok("no errors", errors.length === 0, errors);
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
