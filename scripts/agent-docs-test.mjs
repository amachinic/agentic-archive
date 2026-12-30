/*
  The agents' documentation: reached from the foot of /agents, absent from the
  sidebar, true to the agent's own tool list, and readable at every width.
    node scripts/agent-docs-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const real = [...fs.readFileSync(new URL("../app/api/agent/route.ts", import.meta.url), "utf8").matchAll(/^ {6}name: "(\w+)"/gm)].map((m) => m[1]).sort();
const browser = await chromium.launch();
await Promise.all([["dark", 1500, 940], ["light", 1500, 940], ["phone", 390, 844]].map(async ([v, width, height]) => {
  const p = await browser.newPage({ viewport: { width, height } }); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((t) => localStorage.setItem("atlas-theme", t), v === "light" ? "light" : "dark");
  await p.goto(BASE + "/agents", { waitUntil: "load" }); await p.waitForTimeout(800);
  const cta = p.locator(".agents__docs a");
  ok(v + ": the door is the last thing on the Agents page", await cta.count() === 1 && await p.evaluate(() => document.querySelector(".agents").lastElementChild.matches(".agents__docs")));
  ok(v + ": and not in the sidebar", await p.locator('.sidebar a[href="/agents/docs"]').count() === 0);
  await cta.scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  if (OUT) await p.screenshot({ path: OUT + "/docs-" + v + "-0-door.png" });
  await cta.click(); await p.waitForURL("**/agents/docs"); await p.locator(".docs").waitFor(); await p.waitForTimeout(500);
  const tools = (await p.locator("#tools code").allInnerTexts()).sort();
  ok(v + ": it lists the agent's own tools, all of them", JSON.stringify(tools) === JSON.stringify(real), [tools, real]);
  ok(v + ": nothing runs off the side", await p.evaluate(() => { const m = document.querySelector("main.pane"); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll(".docs *")].every((e) => e.closest(".skt-pills") /* pills that follow the tree, clipped by it */ || e.getBoundingClientRect().right <= innerWidth + 1); }));
  if (OUT) { const h = await p.evaluate(() => { const m = document.querySelector("main.pane"); return m.scrollHeight + 200; }); await p.setViewportSize({ width, height: h }); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "/docs-" + v + "-1-page.png" }); await p.setViewportSize({ width, height }); }
  /* the demos: every step has its picture, in this theme; choosing a step stops the show */
  const t = v === "light" ? "light" : "dark", want = [];
  for (const d of await p.locator(".demo").all()) {
    const picks = await d.locator(".demo__picks button").all(); /* none when there is only one example */
    for (const pick of picks.length ? picks : [null]) {
      await pick?.click(); await p.waitForTimeout(60);
      want.push(...await d.locator(".demo__shot img.on-" + t).evaluateAll((e) => e.map((x) => x.getAttribute("src"))));
    }
    await d.locator(".demo__steps button").last().click();
  }
  want.push(...await p.locator(".docs__pages img.on-" + t).evaluateAll((e) => e.map((x) => x.getAttribute("src"))));
  const got = await Promise.all(want.map(async (s) => (await fetch(BASE + s)).status));
  ok(v + ": every demo step and page has its picture", want.length === 27 && got.every((s) => s === 200), [want.length, want.filter((_, i) => got[i] !== 200)]);
  await p.waitForTimeout(400);
  ok(v + ": choosing a step shows it and stops there", await p.evaluate(() => [...document.querySelectorAll(".demo")].every((d) => d.querySelector(".demo__play").textContent === "Play" && d.querySelector(".demo__steps li:last-child .is-on") && getComputedStyle([...d.querySelectorAll(".demo__shot")].at(-1)).opacity > 0.9)));
  await p.locator(".demo__play").first().click(); await p.locator(".demo__stage").first().scrollIntoViewIfNeeded(); const at = () => p.locator(".demo").first().locator(".demo__steps button.is-on").innerText(); const was = await at(); await p.waitForTimeout(4300);
  ok(v + ": and Play walks on", await at() !== was, was);
  const words = (await p.locator("main.pane").innerText()) + (await (await fetch(BASE + "/agents")).text());
  ok(v + ": one word for them, skills", !/archetype(?!Pix)|\blens(es)?\b(?!_)|subagent|multi-agent/i.test(words.replace(/<script[\s\S]*?<\/script>/g, "")), words.match(/.{30}(archetype|lens|subagent|multi-agent).{20}/i)?.[0]);
  if (v !== "phone") { await p.locator(".docs__toc a", { hasText: "Tools" }).click(); await p.waitForTimeout(700); ok(v + ": the contents jump to their section", await p.evaluate(() => { const y = document.querySelector("#tools").getBoundingClientRect().top; return y > 40 && y < 200; }), await p.evaluate(() => document.querySelector("#tools").getBoundingClientRect().top)); }
  await p.locator(v === "phone" ? ".docs__up" : ".docs__back").click({ timeout: 4000 }); await p.waitForURL(/\/agents$/);
  ok(v + ": and there is a way back", true);
  ok(v + ": no errors", !errs.length, errs);
}));
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
