/*
  The pictures on /agents/docs, taken from the running app: every demo step
  and page, dark and light; and the README's three, dark ("readme"). Run it again when the app's look changes.
    node scripts/capture-docs.mjs [public base] [full-build base] [only,these]
  The full build should run on a COPY of an archive (ATLAS_DATA_DIR): the
  folder demo really files one. Its images are fetched from the public base.
*/
import { chromium } from "playwright";
import sharp from "sharp";
import fs from "node:fs";
const PUB = process.argv[2] ?? "https://archivist-agent.vercel.app", FULL = process.argv[3] ?? "http://localhost:4402";
const ONLY = process.argv[4]?.split(",");
const OUT = new URL("../public/docs/", import.meta.url); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu"] });

const type = (p, t) => p.locator(".graph-ci__text").pressSequentially(t, { delay: 8 });
const send = (p) => p.locator(".graph-ci__send").click();
const offer = (p, t) => p.locator(".agent-offers-slot button", { hasText: t }).first().click();
const answered = async (p) => { await p.locator(".ct-msg .ct-say").last().waitFor({ timeout: 60000 }); await p.waitForTimeout(2600); };
const pic = (p) => p.locator(".works__pic").first().click();

/* name -> [which build, what to do, taking a picture at each step] */
const DEMOS = {
  name: [PUB, async (p, shot) => { await type(p, "works by Rilke"); await shot(); await send(p); await answered(p); await shot(); }],
  describe: [PUB, async (p, shot) => {
    await type(p, "lonely figures at night"); await shot(); await send(p);
    await p.locator(".agent-task .agent-shim, .agent-task").first().waitFor({ timeout: 40000 }); await p.waitForTimeout(500); await shot();
    await answered(p); await p.locator(".agent-task__head").first().click(); await p.waitForTimeout(700); await shot();
  }],
  browse: [PUB, async (p, shot) => {
    await offer(p, "Browse the artists"); await p.waitForTimeout(1300); await shot();
    await p.locator(".kp__find input").fill("rod"); await p.waitForTimeout(400); await shot();
    await p.locator(".kp__row", { hasText: "auguste rodin" }).first().click(); await answered(p); await shot();
  }],
  sort: [PUB, async (p, shot) => {
    await type(p, "posters"); await send(p); await answered(p);
    await type(p, "sort by colour"); await shot(); await send(p); await p.waitForTimeout(3200); await shot();
  }],
  similar: [PUB, async (p, shot) => {
    await type(p, "works by Rodin"); await send(p); await answered(p); await pic(p); await p.waitForTimeout(1500); await shot();
    await type(p, "more like this"); await send(p); await p.waitForTimeout(3200); await shot();
  }],
  museums: [PUB, async (p, shot) => {
    await type(p, "search the museums for chairs"); await shot(); await send(p);
    await p.locator(".lighttable.is-in img").first().waitFor({ timeout: 70000 }); await p.waitForTimeout(6000); await shot();
    /* then only the Met */
    await p.locator(".refine-chip", { hasText: /^the met$/i }).last().click(); await p.waitForTimeout(400); await shot();
    await p.locator(".agent-refine__send").last().click(); await p.waitForTimeout(1500);
    await p.waitForFunction(() => !document.querySelector(".ct-atlas.is-working"), null, { timeout: 70000 }); await p.waitForTimeout(6000); await shot();
  }],
  keyterms: [PUB, async (p, shot) => {
    await type(p, "works by Rilke"); await send(p); await answered(p); await pic(p); await p.waitForTimeout(1600); await shot();
    await type(p, "list the tags"); await send(p); await p.waitForTimeout(2200); await shot();
  }],
  folder: [FULL, async (p, shot) => {
    await type(p, "works by Rilke"); await send(p); await answered(p);
    await type(p, "/save"); await p.locator(".graph-ci__text").press("Enter"); await p.waitForTimeout(1200);
    await p.locator("button", { hasText: "Create a new folder" }).last().click(); await p.waitForTimeout(500);
    await p.locator(".dlg input").fill(p.theme === "dark" ? "Rilke" : "Rilke works"); await shot();
    await p.locator(".dlg__foot button").last().click(); await p.locator(".agent-prop").waitFor(); await p.waitForTimeout(900); await shot();
    await p.locator(".agent-prop__yes").click(); await p.waitForTimeout(2600); await shot();
  }],
};
const PAGES = { network: "/", gallery: "/gallery", library: "/library", analyze: "/analyze", agents: "/agents", connections: "/agents/connections" };

const open = async (base, theme, url = "/", size) => {
  const c = await b.newContext({ viewport: size ?? { width: 1180, height: 740 }, deviceScaleFactor: 1.5, colorScheme: theme });
  await c.addInitScript(([t, folded]) => { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", t); if (folded) localStorage.setItem("atlas-sbc", "1"); }, [theme, !size]);
  if (base === FULL) await c.route("**/api/img/**", async (r) => { const u = new URL(r.request().url()); const x = await fetch(PUB + u.pathname); await r.fulfill({ status: x.status, contentType: "image/webp", body: Buffer.from(await x.arrayBuffer()) }).catch(() => {}); });
  const p = await c.newPage(); p.theme = theme;
  await p.goto(base + url, { waitUntil: "load" }); await p.waitForTimeout(url === "/" ? 4500 : 3500);
  return p;
};
const save = async (p, name) => { const f = new URL(name + "-" + p.theme + ".webp", OUT); fs.writeFileSync(f, await sharp(await p.screenshot()).resize(1600).webp({ quality: 74 }).toBuffer()); };
const jobs = [];
for (const theme of ["dark", "light"]) {
  for (const [k, [base, run]] of Object.entries(DEMOS)) if (!ONLY || ONLY.includes(k)) jobs.push(async () => { const p = await open(base, theme); let n = 0; try { await run(p, () => save(p, k + "-" + ++n)); console.log("ok", k, theme, n); } catch (e) { console.log("FAILED", k, theme, "after", n, String(e).slice(0, 200)); await p.screenshot({ path: (process.env.TEMP ?? ".") + "/docs-fail-" + k + ".png" }); } await p.context().close(); });
  for (const [k, url] of Object.entries(PAGES)) if (!ONLY || ONLY.includes(k)) jobs.push(async () => { const p = await open(PUB, theme, url); if (k === "analyze") { await p.locator(".analyze__grid > *").nth(4).click().catch(() => {}); await p.waitForTimeout(3000); } await save(p, "page-" + k); await p.context().close(); });
}
/* the README's: wider, the sidebar open */
const README = {
  network: ["/", async (p) => { await type(p, "works by Rodin"); await send(p); await answered(p); }],
  "skill-tree": ["/agents/docs", async (p) => { await p.locator(".skt").getByRole("button", { name: "Full screen" }).click(); await p.locator(".skt-stat", { hasText: "Curate" }).click(); await p.mouse.move(5, 500); await p.waitForTimeout(3500); }],
  agents: ["/agents", async () => {}],
};
if (!ONLY || ONLY.includes("readme")) for (const [k, [url, run]] of Object.entries(README)) jobs.push(async () => {
  const p = await open(PUB, "dark", url, { width: 1600, height: 900 }); await run(p);
  fs.writeFileSync(new URL("../docs/" + k + "-showcase.png", import.meta.url), await sharp(await p.screenshot()).resize(1920).png({ palette: true, quality: 90 }).toBuffer()); console.log("ok readme", k); await p.context().close();
});
/* four at a time: the outside sources and the model are shared */
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close();
