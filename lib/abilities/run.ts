/*
  The one door to the abilities, for the model's tool and for a pressed button
  alike: it checks the switches, tidies what was asked, runs it, and turns a
  failure into a sentence.
*/
import { NODE, SKILLS, SKILL_OF, withNeeds } from "../skills";
import { DEFINITIONS } from "../skill-defs";
import { ABILITIES } from "./index";
import { NoModel } from "./think";
import type { Args, Ctx, Result } from "./types";

export const isAbilityId = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(ABILITIES, id);
/** the skills an ability draws on */
export const skillsOf = (id: string) => [...new Set([id, ...(SKILL_OF[id] ? [] : withNeeds([id]))].map((x) => SKILL_OF[x]).filter(Boolean))];
/** the first skill it needs that is switched off, by name */
export function blocked(id: string, off: Set<string>): string | null {
  return SKILLS.find((s) => off.has(s.key) && skillsOf(id).includes(s.id))?.name ?? null;
}
const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
const nums = (v: unknown, n: number) => { const x = (Array.isArray(v) ? v : []).map(Number).filter((i) => Number.isSafeInteger(i) && i > 0).slice(0, n); return x.length ? x : undefined; };
/* "these", "this one", "what is showing": the canvas, not a subject */
const HERE = /^(?:(?:all )?(?:of )?(?:these|this|those|them|it|the (?:group|set|canvas|field|images?|selection)|this (?:one|image|picture|group|set)|what(?:’|')?s? (?:is )?showing|these (?:images|pictures|ones)|the open image|everything|the (?:whole )?(?:archive|library|collection)))$/i;
export function argsOf(raw: unknown): Args {
  const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, t = text(a.topic, 200), n = text(a.name, 160), image = Number(a.image);
  return { topic: t && !HERE.test(t) ? t : undefined, name: n && !HERE.test(n) ? n : undefined, audience: text(a.audience, 120), style: text(a.style, 200), text: text(a.text, 9000), title: text(a.title, 120), until: text(a.until, 20), where: text(a.where, 80),
    ids: nums(a.ids, 400), keep: nums(a.keep, 400), pass: nums(a.pass, 400), image: Number.isSafeInteger(image) && image > 0 ? image : undefined };
}
export async function runAbility(id: string, ctx: Ctx): Promise<Result> {
  try { return await ABILITIES[id](ctx); }
  catch (e) {
    const why = e instanceof NoModel ? "it needs a model key, and none is set" : e instanceof Error ? (e.name === "TimeoutError" ? "the model took too long" : e.message === "fetch failed" ? "a source or the model can’t be reached" : e.message) : "something went wrong";
    if (!(e instanceof NoModel)) console.error("[ability " + id + "]", e);
    return { steps: [...ctx.steps, { ability: id, detail: "", result: "stopped", miss: true }], reply: why.startsWith("I couldn’t") ? why + ".\nNothing changed." : "I couldn’t finish “" + (NODE.get(id)?.name ?? id) + "”: " + why + ". Nothing changed." };
  }
}
/** what the model is told it can do */
export function catalogue(off: Set<string>): { ids: string[]; lines: string } {
  const ids = Object.keys(ABILITIES).filter((id) => !blocked(id, off));
  return { ids, lines: ids.map((id) => { const n = NODE.get(id); return "- " + id + ": " + (n?.does ?? "") + " When: " + (DEFINITIONS[id]?.when ?? "") + (n?.say ? " e.g. “" + n.say + "”" : ""); }).join("\n") };
}
