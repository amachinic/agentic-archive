/*
  Research: walk Are.na. People there sort by saving a picture into channels,
  so the channels are the tags, and following them is how you get around:
  a subject to its channels, a channel to its pictures, a picture to every
  other channel that holds it.
*/
import { about, ArenaError, findChannels, inside, neighbours, pictures, savedIn, type Channel } from "../arena";
import type { Ability, Act, Result } from "./types";
import { many, step } from "./records";

const size = (c: Channel) => c.count.toLocaleString("en-GB") + " saved" + (c.owner ? " by " + c.owner : "");
const open = (c: Channel): Act => ({ do: "run", label: "Open “" + (c.title.length > 30 ? c.title.slice(0, 28).trim() + "…" : c.title) + "”", ability: "channels", args: { topic: "channel/" + c.slug } });
const rows = (cs: { c: Channel; also?: string }[]) => cs.map(({ c, also }) => ({ text: c.title, sub: [size(c), also].filter(Boolean).join(", "), url: c.url }));
const NOTE = "From public channels on Are.na. It records no rights, so nothing here can be kept: follow a picture to its original.";

export const channels: Ability = async (ctx) => {
  const said = ctx.args.topic?.trim() ?? "", none = (reply: string): Result => ({ steps: ctx.steps, reply });
  if (!ctx.sources.includes("arena")) return none("Are.na isn’t connected. You can switch it on under Agents, Connections.");
  if (!said) return { steps: ctx.steps, reply: "Channels about what?", need: ["Brutalism", "Melancholy", "Typography"].map((t) => ({ key: "ability:channels:" + t.toLowerCase(), label: t })) };
  const path = said.replace(/^(?:https?:\/\/)?(?:www\.)?are\.na\//i, ""), block = path.match(/^block\/(\d+)/)?.[1], slug = block ? null : path !== said || /^channel\//.test(said) ? path.split(/[?#]/)[0].split("/").filter(Boolean).at(-1) : null;
  try {
    /* a channel's own address, typed without the rest of it */
    if (!block && !slug && /^[\w]+(?:-[\w]+)+$/.test(said) && (await about(said.toLowerCase()).catch(() => null))) return channels({ ...ctx, args: { topic: "channel/" + said.toLowerCase() } });
    if (block) {
      const s = await savedIn(block), cs = s.channels.sort((a, b) => b.count - a.count); step(ctx, "channels", "picture " + block, many(s.of, "channel") + " hold it", !cs.length);
      if (!cs.length) return none("No public channel holds that picture any more.");
      const near = await inside(cs[0]);
      return { steps: ctx.steps, finds: { query: cs[0].title, items: near.items.slice(0, 60), total: near.total, more: { q: "channel/" + cs[0].slug, only: "arena", taken: 60 } }, reply: many(s.of, "channel") + " " + (s.of === 1 ? "holds" : "hold") + " that picture.\nThe largest, “" + cs[0].title + "”, is beside the canvas.",
        piece: { ability: "channels", title: "Where else it was saved", lead: "Each is someone’s reason to keep the same picture.", blocks: [{ is: "points", items: rows(cs.slice(0, 12).map((c) => ({ c }))) }], acts: cs.slice(0, 3).map(open), note: NOTE } };
    }
    if (slug) {
      const c = await about(slug), got = await inside(c), near = await neighbours(slug, got.items), next = near.slice(0, 8); step(ctx, "channels", "“" + c.title + "”", many(got.items.length, "picture")); step(ctx, "channels", "what its pictures are also in", many(next.length, "channel") + " nearby", !next.length);
      return { steps: ctx.steps, ...(got.items.length ? { finds: { query: c.title, items: got.items.slice(0, 60), total: c.count, more: { q: "channel/" + slug, only: "arena", taken: Math.min(60, got.items.length) } } } : {}), reply: "“" + c.title + "”, " + size(c) + "." + (got.items.length ? "\nThe first " + Math.min(60, got.items.length) + " pictures are beside the canvas." : "\nIt holds no pictures, only words and links.") + (next.length ? " " + many(next.length, "channel") + " nearby to go on to." : ""),
        piece: { ability: "channels", title: c.title, lead: c.about || size(c) + ".", blocks: [...(next.length ? [{ is: "points" as const, head: "Nearby", items: rows(next.map((n) => ({ c: n.channel, also: n.shared ? "shares pictures with this one" : "holds this channel" }))) }] : []), ...(got.channels.length ? [{ is: "points" as const, head: "Channels inside it", items: rows(got.channels.slice(0, 6).map((x) => ({ c: x }))) }] : [])], acts: next.slice(0, 4).map((n) => open(n.channel)), note: "Nearby was worked out from six of its pictures. " + NOTE } };
    }
    const f = await findChannels(said); step(ctx, "channels", "“" + said + "”", many(f.channels.length, "channel"), !f.channels.length);
    if (!f.channels.length) return none("No Are.na channel is named for “" + said + "”. Channels have short, plain names, so try one or two words.");
    const p = await pictures(said, 60), from = new Set(p.items.map((x) => x.channel)).size; step(ctx, "museums", "the first channels", many(p.items.length, "picture") + " from " + from);
    return { steps: ctx.steps, ...(p.items.length ? { finds: { query: said, items: p.items, total: f.held, more: { q: said, only: "arena", taken: p.items.length } } } : {}), reply: (f.of > f.channels.length ? "About " + f.of : String(f.channels.length)) + " Are.na channels are about “" + said + "”. The " + (f.of > f.channels.length ? f.channels.length + " nearest" : "set") + " hold " + f.held.toLocaleString("en-GB") + " pictures, texts and links.\n" + many(p.items.length, "picture") + " from the first few " + (p.items.length === 1 ? "is" : "are") + " beside the canvas.",
      piece: { ability: "channels", title: "Channels about " + said, lead: "Each was put together by someone by hand.", blocks: [{ is: "points", items: rows(f.channels.slice(0, 12).map((c) => ({ c }))) }], acts: f.channels.slice(0, 4).map(open), note: NOTE } };
  } catch (e) { if (e instanceof ArenaError) return none("Are.na didn’t open: " + e.message + "."); throw e; }
};
