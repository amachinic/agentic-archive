/*
  One question to a model, with pictures, answered as JSON.

  Models look and write here; they never count, sort, or say what the archive
  holds. Whatever comes back is checked by code against the records, sent back
  once if it fails, and anything still unsupported is taken out.
*/
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { IS_HOSTED_READ_ONLY } from "../runtime";
import { fold } from "../tasks";
import { TAXONOMY } from "../taxonomy";
import { address, bytes, library, pool } from "./records";

type Provider = "anthropic" | "openai" | "groq";
function provider(): Provider {
  const want = (process.env.ATLAS_AGENT_PROVIDER || "").toLowerCase();
  if (want === "anthropic" || want === "openai" || want === "groq") return want;
  return process.env.GROQ_API_KEY ? "groq" : process.env.OPENAI_API_KEY ? "openai" : "anthropic";
}
const keyOf = (p: Provider) => (p === "groq" ? process.env.GROQ_API_KEY : p === "openai" ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY)?.trim();
export const canThink = () => !!keyOf(provider());
export class NoModel extends Error { constructor() { super("This needs a model key, and none is set. Add one to .env.local."); } }

export type Pic = { id?: number; url?: string; label: string };
/* a picture on the public copy is sent as its address, so it isn't
   downloaded here only to be uploaded again; anything else goes as bytes */
async function carry(p: Pic, px: number): Promise<{ label: string; url: string } | null> {
  const at = p.id ? address(p.id) : null;
  if (at) return { label: p.label, url: at };
  const m = p.url?.match(/^data:image\/[\w+.-]+;base64,(.+)$/);
  const buf = p.id ? await bytes(p.id) : m ? Buffer.from(m[1], "base64") : null;
  if (!buf) return p.url?.startsWith("https://") ? { label: p.label, url: p.url } : null;
  const jpg = await sharp(buf, { failOn: "none", limitInputPixels: 120_000_000 }).rotate().flatten({ background: "#ffffff" }).resize(px, px, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { label: p.label, url: "data:image/jpeg;base64," + jpg.toString("base64") };
}

const ROLE = "You work in an image archive. You look closely, write plainly, and say only what the picture or the record shows. You answer with one JSON object and nothing else.";
export async function think<T>(ask: string, o: { pics?: Pic[]; max?: number; fine?: boolean; temperature?: number } = {}): Promise<T> {
  const p = provider(), key = keyOf(p);
  if (!key) throw new NoModel();
  /* without this a model is apt to number the pictures 0, 1, 2 */
  if (/"id":0/.test(ask)) ask += "\nEvery id is the number after # in the records, never a position in the list.";
  const seen = o.pics?.length ? (await pool(o.pics, 8, (x) => carry(x, o.fine ? 1100 : 560))).filter((x) => !!x) : [];
  if (o.pics?.length && !seen.length) throw new Error("the pictures could not be read");
  const max = o.max ?? 2200;
  let said = "";
  for (let go = 0; go < 3; go++) {
    if (p === "anthropic") {
      const m = await new Anthropic({ timeout: 80_000 }).messages.create({
        model: process.env.ANTHROPIC_MODEL || "claude-opus-5", max_tokens: max + 4000, system: ROLE, thinking: { type: "adaptive" }, output_config: { effort: "low" },
        messages: [{ role: "user", content: [
          ...seen.flatMap((s): Anthropic.ContentBlockParam[] => [{ type: "text", text: s.label },
            { type: "image", source: s.url.startsWith("data:") ? { type: "base64", media_type: "image/jpeg", data: s.url.split(",")[1] } : { type: "url", url: s.url } }]),
          { type: "text", text: ask }] }],
      });
      said = m.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    } else {
      const groq = p === "groq";
      const res = await fetch(groq ? "https://api.groq.com/openai/v1/chat/completions" : process.env.OPENAI_ENDPOINT || "https://api.openai.com/v1/chat/completions", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(85_000),
        body: JSON.stringify({
          model: groq ? (seen.length ? process.env.GROQ_VISION_MODEL || "qwen/qwen3.6-27b" : process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b")
            : IS_HOSTED_READ_ONLY ? process.env.ATLAS_HOSTED_MODEL || "gpt-4.1-mini" : process.env.OPENAI_MODEL || "gpt-4.1",
          max_tokens: max, temperature: o.temperature ?? 0.3, response_format: { type: "json_object" }, ...(groq ? { reasoning_format: "hidden" } : {}),
          messages: [{ role: "system", content: ROLE }, { role: "user", content: [
            ...seen.flatMap((s) => [{ type: "text", text: s.label }, { type: "image_url", image_url: { url: s.url, ...(groq ? {} : { detail: o.fine ? "high" : "low" }) } }]),
            { type: "text", text: ask }] }],
        }),
      });
      if (!res.ok) {
        const t = await res.text();
        if (/per day|TPD|insufficient_quota/i.test(t)) throw new Error("the model’s quota for today is used up");
        if ((res.status === 429 || res.status >= 500) && go < 2) { await new Promise((r) => setTimeout(r, 1500 * (go + 1))); continue; }
        throw new Error("the model answered " + res.status);
      }
      said = ((await res.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
    }
    try { /* records are shown as "#12", so a model sometimes hands the number back that way */
      return JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1), (k, v) => (k === "id" && typeof v === "string" && /^#?\d+$/.test(v.trim()) ? Number(v.trim().replace("#", "")) : v)) as T; } catch { /* cut short or not JSON: ask again */ }
  }
  throw new Error("the model’s answer could not be read");
}
/** ask, let code check it, and give it one chance to put the faults right */
export async function checked<T extends object>(ask: string, faults: (x: T) => string[], o: Parameters<typeof think>[1] = {}): Promise<{ out: T; left: string[]; mended: number }> {
  const first = await think<T>(ask, o), f = faults(first);
  if (!f.length) return { out: first, left: [], mended: 0 };
  const again = await think<T>(ask + "\n\nYour last answer:\n" + JSON.stringify(first) + "\n\nChecking it against the records found these faults:\n" + f.slice(0, 14).map((x) => "- " + x).join("\n") + "\nReturn the whole corrected JSON. Change only what is needed.", o).catch(() => first);
  const out = { ...first, ...again }, left = faults(out);
  return left.length <= f.length ? { out, left, mended: f.length - left.length } : { out: first, left: f, mended: 0 };
}

/* ---- checking what was written ---- */
export const words = (s: unknown) => String(s ?? "").trim().split(/\s+/).filter(Boolean).length;
const FINE = /^(?:I|European?|Asian?|African|American|Japanese|Chinese|German|French|Italian|British|English|Dutch|Swiss|Russian|Spanish|Christian|Buddhist|Biblical|Bible|Christ|God|Latin|Greek|Roman|Gothic|Renaissance|Baroque|Modernis[mt]|Bauhaus|Surrealis[mt]|Western|Eastern|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|X|T|CD|LP|TV|Swiss Style)$/;
/** names and years in a text that nothing in `known` holds */
export function strangers(text: string, known: string): string[] {
  /* words in quotation marks are read off the picture, not claimed about it */
  text = text.replace(/[“"‘][^”"’]{1,90}[”"’]/g, " ");
  const k = fold(known), out: string[] = [];
  for (const y of text.match(/\b1[0-9]\d\d(?:s)?\b|\b20\d\d(?:s)?\b/g) ?? []) if (!k.includes(y.replace(/s$/, "")) && !k.includes(y.slice(0, 3) + "0s")) out.push(y);
  for (const m of text.matchAll(/(?<=[\p{Ll},;:–-] )\p{Lu}[\p{L}’'-]+(?: \p{Lu}[\p{L}’'-]+)*/gu)) {
    const w = m[0].replace(/[’']s$/, "");
    if (FINE.test(w) || w.split(" ").every((x) => FINE.test(x) || k.includes(fold(x)))) continue;
    out.push(w);
  }
  return [...new Set(out)];
}
/** "#577" as the person knows it: by its title */
export const named = (s: string) => String(s ?? "").replace(/#(\d{1,6})\b/g, (m, i) => { const r = library().all.get(Number(i)); return r ? "“" + r.title + "”" : m; });
/** the text without the sentences that hold one of these */
export function without(text: string, bad: string[]): string {
  if (!bad.length) return text;
  return (text.match(/[^.!?]+[.!?]+[”"’')]*\s*|[^.!?]+$/g) ?? [text]).filter((s) => !bad.some((b) => s.includes(b))).join("").trim();
}
/** the words a museum label reaches for when it has nothing to say */
export const HOLLOW = /\b(explor\w*|invit\w*|juxtapos\w*|liminal\w*|tapestr\w*|testament|delv\w*|interplay|dialogue|resonat\w*|evocative|evok\w*|transcend\w*|profound\w*|meditation on|captur\w* the essence|timeless|seamless\w*)\b/gi;
export const hollow = (s: string) => [...new Set((s.match(HOLLOW) ?? []).map((x) => x.toLowerCase()))];
export const STYLE = "Write plain English at the level of a good newspaper. Short sentences. Name what can be seen. No praise, no filler, and none of these words: explore, invite, juxtapose, interplay, dialogue, resonate, evocative, evoke, testament, delve, liminal, tapestry, transcend, profound.";

/** a subject in someone’s own words, as keyterms the archive really uses */
export async function termsFor(topic: string): Promise<string[]> {
  if (!canThink()) return [];
  const { df } = library(), list = ["mood", "subject", "style", "work", "period", "material"].map((k) => k + ": " + (TAXONOMY[k] ?? []).filter((t) => df.has(t)).join(", ")).join("\n");
  const r = await think<{ terms?: string[] }>("Choose the keyterms that would find images about: \"" + topic.slice(0, 200) + "\".\nOnly from this list, copied exactly:\n" + list + "\n\nChoose one to four, the closest first. Answer {\"terms\":[]}. Use an empty list if nothing is close.", { max: 200 }).catch((e: Error) => { throw new Error("I couldn’t work out which images “" + topic.slice(0, 60) + "” means, because " + (e.message === "fetch failed" ? "the model can’t be reached" : e.name === "TimeoutError" ? "the model took too long" : e.message)); });
  return (r.terms ?? []).map((t) => String(t).toLowerCase().replace(/^\w+:\s*/, "")).filter((t) => df.has(t)).slice(0, 4);
}
