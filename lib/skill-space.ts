/*
  Where everything stands in the skill tree's space. Atlas is at the centre of
  a trunk; each skill takes a share of the circle round it, sized by how much
  is in it; its areas and capabilities reach outward, and what isn't built yet
  stands higher. Combinations gather above the middle, between the skills they
  join. Fixed, so a thing is always found in the same place.
*/
import { NODES, NODE, SKILLS } from "./skills";

export type V3 = [number, number, number];

function layout(): Map<string, V3> {
  const at = new Map<string, V3>([["atlas", [0, 0, 0]]]);
  const put = (id: string, angle: number, r: number, y: number) => at.set(id, [Math.cos(angle) * r, y, Math.sin(angle) * r]);
  const total = SKILLS.reduce((n, s) => n + s.areas.length + 0.7, 0);
  let turn = 0;
  for (const s of SKILLS) {
    const share = ((s.areas.length + 0.7) / total) * Math.PI * 2, from = turn;
    turn += share;
    put(s.id, from + share / 2, 2.0, 0.75);
    s.areas.forEach((a, i) => {
      const step = share / (s.areas.length + 0.7), angle = from + step * (i + 0.85);
      put(a.id, angle, 3.25 + (i % 2) * 0.3, 1.0 + (i % 2) * 1.25);
      a.caps.forEach((c, j) => {
        const side = j - (a.caps.length - 1) / 2;
        put(c.id, angle + side * step * 0.36, 4.5 + (i % 2) * 0.3 + (j % 2) * 0.55 + c.stage * 0.2, 0.9 + (i % 2) * 1.4 + c.stage * 0.95 + (j % 2) * 0.3);
      });
    });
  }
  const combos = NODES.filter((n) => n.kind === "combination");
  combos.forEach((n, i) => {
    const m = n.needs.map((d) => at.get(d)!), c = [0, 2].map((k) => m.reduce((t, p) => t + p[k], 0) / m.length);
    /* their own direction, nudged round so two never stand together */
    const angle = Math.atan2(c[1], c[0]) * 0.35 + (i / combos.length) * Math.PI * 2 * 0.65;
    put(n.id, angle, n.id === "exhibition" ? 0.2 : 2.0, n.id === "exhibition" ? 6.3 : 4.3 + (i % 2) * 0.75);
  });
  /* ease apart anything still too close */
  const ids = [...at.keys()].filter((id) => ["capability", "combination"].includes(NODE.get(id)!.kind));
  for (let k = 0; k < 60; k++) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = at.get(ids[i])!, b = at.get(ids[j])!, d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], l = Math.hypot(...d) || 1;
    if (l >= 0.95) continue;
    const push = (0.95 - l) / l / 4;
    for (let x = 0; x < 3; x++) { a[x] += d[x] * push; b[x] -= d[x] * push; }
  }
  return at;
}
export const PLACE = layout();

/** steps from Atlas: what the tree grows in, in order */
export const DEPTH = new Map<string, number>();
const depth = (id: string): number => DEPTH.get(id) ?? (DEPTH.set(id, 0), DEPTH.set(id, NODE.get(id)!.needs.length ? 1 + depth(NODE.get(id)!.needs[0]) : 0), DEPTH.get(id)!);
NODES.forEach((n) => depth(n.id));
