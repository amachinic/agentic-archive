/*
  The chat as a timeline, driven in a real browser: the one line of work and
  what it opens onto, the answer as points, stopping, going back, images.
  The agent is answered here, so no model is needed.
    node scripts/chat-timeline-test.mjs [base] [folder for screenshots] [dark|light|phone]
*/
import { chromium } from "playwright";
import zlib from "node:zlib";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3], ONLY = process.argv[4];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };

/* a plain red PNG, 90 x 60 */
const crc = (b) => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
const chunk = (t, d) => { const h = Buffer.alloc(4), e = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); h.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([h, b, e]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(90, 0); ihdr.writeUInt32BE(60, 4); ihdr[8] = 8; ihdr[9] = 2;
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: 60 }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 270 }, (_, i) => [200, 30, 30][i % 3]))]))))), chunk("IEND", Buffer.alloc(0))]);

const LONG = "I searched for \"solitary figure night\" and then filtered for images tagged with both \"solitary\" and \"figure\". The field now shows 3 images of solitary figures. Most are photographs from the 1960s and 1970s. The word night is not a keyterm here, so it was left out.";
const browser = await chromium.launch();
for (const [name, w, h, scheme] of [["dark", 1500, 940, "dark"], ["light", 1500, 940, "light"], ["phone", 390, 844, "dark"]].filter((v) => !ONLY || v[0] === ONLY)) {
  console.log("--- " + name);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); } catch {} }, scheme);
  await p.route(/\/api\/agent$/, async (r) => {
    const q = r.request().postDataJSON().messages.at(-1).content;
    await new Promise((x) => setTimeout(x, /slow/.test(q) ? 6000 : 500));
    await r.fulfill({ json: { reply: LONG, sort: null, release: false, ids: [1, 2, 3], toolLog: [
      { tool: "search_library", args: { query: "a very long line of words that would never fit on one line of the panel at any width at all" }, result: JSON.stringify({ count: 0 }) },
      { tool: "search_library", args: { query: "solitary figure" }, result: JSON.stringify({ count: 303 }) },
      { tool: "filter_by_terms", args: { terms: ["solitary", "figure", "night"], match: "all" }, result: JSON.stringify({ count: 3, unknown: ["night"] }) },
      { tool: "show_field", args: {}, result: JSON.stringify({ shown: 3 }) },
    ] } }).catch(() => {});
  });
  const sheet = async () => { if (name === "phone") { await p.locator("button", { hasText: /^Prompt$/i }).first().click(); await p.waitForTimeout(700); } };
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3300); await sheet();
  const say = async (t) => { await p.fill(".graph-ci__text", t); await p.press(".graph-ci__text", "Enter"); };
  const shot = (n) => OUT ? p.screenshot({ path: OUT + "/chat-" + name + "-" + n + ".png" }) : null;
  const fits = () => p.evaluate(() => { const s = document.querySelector(".chatscroll"), r = s.getBoundingClientRect(); return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll(".ct-line, .ct-say, .ct-points li, .ct-ask__box")].every((e) => { const x = e.getBoundingClientRect(); return x.right <= r.right + 0.5 && x.left >= r.left; }) && [...s.querySelectorAll(".ct-line")].every((e) => e.getBoundingClientRect().height < 32); });
  const scope = () => p.locator(".graph-ci__scope").innerText();

  await say("lonely figures at night");
  await p.waitForTimeout(250);
  ok("while it waits, one line says so", /reading your request/i.test(await p.locator(".ct-line").innerText()));
  await p.waitForFunction(() => /^Searching a very long/.test(document.querySelector(".ct-line__t")?.textContent ?? ""), null, { timeout: 5000 });
  ok("the line says what it is doing now, on one line, inside the panel", await fits());
  await shot("1-working");
  await p.locator(".ct-points li").first().waitFor({ timeout: 9000 }); await p.waitForTimeout(500);
  ok("done, the line is short and says what came of it", /^Searched and filtered/.test(await p.locator(".ct-line").innerText()) && /3 images/.test(await p.locator(".ct-line").innerText()), await p.locator(".ct-line").innerText());
  ok("each dot sits level with its line", await p.evaluate(() => [...document.querySelectorAll(".ct-step:not(.ct-step--bare)")].every((e) => { const t = e.querySelector(".ct-line__t, .ct-say, .ct-step__h b"); const r = document.createRange(); r.selectNodeContents(t); const l = r.getClientRects()[0]; return Math.abs(l.top + l.height / 2 - (e.getBoundingClientRect().top + 10.5)) <= 1.5; })));
  ok("the steps stay folded until asked for", await p.locator(".ct-io").count() === 0);
  ok("the answer is points, not a paragraph", await p.locator(".ct-points li").count() === 3, await p.locator(".ct-points li").allInnerTexts());
  ok("with what it found", await p.locator(".works__pic").count() === 3);
  await shot("2-answer");
  await p.locator("button.ct-line").click(); await p.waitForTimeout(400);
  ok("opened: every step, with IN and OUT", await p.locator(".ct-io").count() === 4 && await p.locator(".ct-io kbd", { hasText: "IN" }).count() === 3);
  ok("a step that found nothing is marked", await p.locator(".ct-step.is-miss").count() === 1);
  ok("still inside the panel", await fits());
  await p.locator(".chatscroll").evaluate((e) => { e.scrollTop = e.scrollHeight - e.clientHeight - 60; }); await p.waitForTimeout(200);
  await shot("3-steps");
  ok("the request stays pinned over its turn", await p.evaluate(() => { const s = document.querySelector(".chatscroll").getBoundingClientRect(), a = document.querySelector(".ct-ask").getBoundingClientRect(); return a.bottom > s.top + 20; }));
  await p.locator("button.ct-line").click();

  await say("rilke"); await p.waitForTimeout(900);
  const two = await scope();
  ok("the composer says what the next request acts on", /15, rainer maria rilke/.test(two), two);
  await say("this one is slow"); await p.waitForTimeout(500);
  await p.locator('.graph-ci__send[aria-label="Stop"]').click(); await p.waitForTimeout(400);
  ok("stop stops it", /^Stopped/.test(await p.locator(".ct-say").last().innerText()) && await p.locator('.graph-ci__send[aria-label="Send"]').count() === 1);
  await p.waitForTimeout(700);
  await p.locator('[aria-label="Go back to an earlier request"]').click();
  ok("the way back lists every request", await p.locator(".ct-menu button").count() === 3);
  await shot("4-back-menu");
  await p.locator(".ct-menu button", { hasText: "rilke" }).click(); await p.waitForTimeout(500);
  ok("going back ends the chat just before it", await p.locator(".ct-turn").count() === 1);
  ok("puts the canvas back", /^3 found/.test(await scope()), await scope());
  ok("and the words in the box", await p.inputValue(".graph-ci__text") === "rilke");
  await shot("5-went-back");
  await p.locator(".ct-aside button").click(); await p.waitForTimeout(400);
  ok("bring back undoes that", await p.locator(".ct-turn").count() === 3 && await scope() === two, await scope());

  await p.setInputFiles('.graph-ci input[type="file"]', { name: "red.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(400);
  ok("an image waits as a chip, with its size", /red\.png\s*90×60/.test(await p.locator(".graph-ci .ct-chip").innerText()), await p.locator(".graph-ci .ct-chip").innerText().catch(() => null));
  await shot("6-attached");
  await say("posters like this"); await p.waitForTimeout(2600);
  ok("sent, it stays with the request", await p.locator(".ct-turn").last().locator(".ct-ask .ct-chip img").count() === 1);
  ok("and is compared, within the kind it was asked about", /^The \d+ closest to red\.png/.test(await p.locator(".ct-say").last().innerText()), await p.locator(".ct-say").last().innerText());
  await p.locator("button.ct-line").last().click(); await p.waitForTimeout(300);
  ok("saying how", /under poster, by (colour|look)/.test(await p.locator(".ct-turn").last().innerText()), await p.locator(".ct-turn").last().innerText());
  await p.waitForTimeout(400); await shot("7-image");
  const n = await p.locator(".ct-turn").count();
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2800); await sheet();
  await p.locator(".histpill").click(); await p.waitForTimeout(500);
  await p.locator(".chat-hist__row").first().click(); await p.waitForTimeout(900);
  ok("kept in History, image and all", await p.locator(".ct-turn").count() === n && await p.locator(".ct-ask .ct-chip img").count() === 1, await p.locator(".ct-turn").count());
  await p.locator('.ct-ask [aria-label="Go back to before this"]').nth(1).click({ force: true }); await p.waitForTimeout(400);
  ok("and going back still works there", await p.locator(".ct-turn").count() === 1 && /^3 found/.test(await scope()), await scope());
  ok("no errors", !errs.length, errs);
  await ctx.close();
}
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
