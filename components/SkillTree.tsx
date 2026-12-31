"use client";

/*
  The skill tree: everything Atlas can do and could do, as a place to move
  through, with a panel that reads like a character sheet: counts for each
  skill, and for each ability how it works. A fourth dimension, time: Now,
  Next, Later. The facts are lib/skills.ts and lib/skill-defs.ts; the drawing
  is lib/skill-grove.ts.

  Nothing here changes Atlas. A plan is a sketch, kept in this browser: any
  step can be taken back, and adding something brings along what it rests on.
*/

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AGENTS, LEADS, NODE, NODES, SKILLS, SKILL_OF, STAGES, isAbility, withNeeds, without, type SkillNode, type Stage } from "@/lib/skills";
import { DEFINITIONS } from "@/lib/skill-defs";
import { DEPTH } from "@/lib/skill-space";
import { areaOf, growGrove, litFor, type Grove } from "@/lib/skill-grove";
import ThemeToggle from "./ThemeToggle";
import { IconPlus, IconX, IconUndo, IconRefresh, IconChevronDown } from "./icons";

const KIND = { agent: "Agent", skill: "Skill", area: "Area", capability: "Ability", combination: "Combination" } as const;
const STATE = { today: "Works now", started: "Started", idea: "Not built" } as const;
const PARTS = [["when", "When to use it"], ["needs", "What it needs"], ["does", "What it does"], ["get", "What you get"], ["limits", "Its limits"], ["good", "How we know it’s good"]] as const;
const SKILL = new Map(SKILLS.map((s) => [s.id as string, s]));

const node = (id: string) => NODE.get(id)!;
const inside = (id: string) => NODES.filter((n) => n.kind === "capability" && (SKILL_OF[n.id] === id || areaOf(n.id) === id)).sort((a, b) => a.stage - b.stage);
const working = (l: SkillNode[]) => l.filter((n) => n.stage === 0).length;
/* while everything here works there is nothing to wait for and nothing to
   plan: the Now, Next, Later switch and the plan step aside until there is */
const OPEN = NODES.some((n) => n.stage > 0);
const COMBOS = NODES.filter((n) => n.kind === "combination");
const usedIn = (id: string) => COMBOS.filter((c) => c.id !== id && withNeeds([c.id]).has(id));
/* what it rests on, in an order you could build it: nothing before its own needs, what works first */
function steps(id: string): SkillNode[] {
  const left = [...withNeeds([id])].filter((x) => x !== id && isAbility(x)).map(node).sort((a, b) => a.stage - b.stage || DEPTH.get(a.id)! - DEPTH.get(b.id)!), out: SkillNode[] = [];
  while (left.length) out.push(...left.splice(left.findIndex((n) => !n.needs.some((x) => left.includes(node(x)))), 1));
  return out;
}
const skillsIn = (id: string) => { const l = new Set([...withNeeds([id])].map((x) => SKILL_OF[x])); return SKILLS.filter((s) => l.has(s.id)).map((s) => s.name); };
const listed = (l: string[]) => l.join(", ").replace(/, ([^,]*)$/, " and $1");

const Dot = ({ stage }: { stage: Stage }) => <i className={"skt-dot is-" + stage} aria-hidden />;
const Nums = ({ of }: { of: SkillNode[] }) => (
  <div className="skt-nums">{STAGES.map((t, i) => (i > 0 && !of.some((n) => n.stage === i) ? null : <div key={t}><b>{of.filter((n) => n.stage === i).length}</b><span><Dot stage={i as Stage} />{t}</span></div>))}</div>
);

export default function SkillTree({ readOnly, overlay, onTry, onClose }: {
  /** on the read-only copy, say what needs the full build */
  readOnly?: boolean;
  /** opened over another page: fills the screen, and closing leaves */
  overlay?: boolean; onTry?: (say: string) => void; onClose?: () => void;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null), gl = useRef<HTMLCanvasElement>(null), names = useRef<HTMLCanvasElement>(null), pills = useRef<HTMLDivElement>(null), side = useRef<HTMLElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [set, setSet] = useState("atlas");
  const [time, setTime] = useState<Stage>(0);
  const [list, setList] = useState(false); /* no WebGL here: the same things as a list */
  const [full, setFull] = useState(false);
  const [shut, setShut] = useState(false);
  const [copied, setCopied] = useState(false);
  /* the plan and every plan before it, so any step can be taken back */
  const [past, setPast] = useState<{ all: string[][]; i: number }>({ all: [[]], i: 0 });
  const plan = past.all[past.i];

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-skill-plan") ?? "[]"); if (Array.isArray(v) && v.length) setPast({ all: [[], v.filter((x) => NODE.has(x))], i: 1 });
      setShut(localStorage.getItem("atlas-tree-card") === "shut");
    } catch { /* a fresh start */ }
  }, []);
  const write = (all: string[][], i: number) => {
    setPast({ all, i });
    try { localStorage.setItem("atlas-skill-plan", JSON.stringify(all[i])); } catch { /* not kept */ }
  };
  const change = (next: string[]) => write([...past.all.slice(0, past.i + 1), next], past.i + 1);
  const step = (d: 1 | -1) => { const i = past.i + d; if (past.all[i]) write(past.all, i); };
  const wanted = (ids: string[]) => [...new Set([...plan, ...[...withNeeds(ids)].filter((x) => isAbility(x) && node(x).stage > 0)])];
  const togglePlan = (id: string) => change(plan.includes(id) ? without(plan, id) : wanted([id]));

  const agent = AGENTS.find((a) => a.id === set);
  const lit = useMemo(() => {
    if (sel) return litFor(sel);
    if (set === "plan") return plan.length ? withNeeds(plan) : null;
    return agent && set !== "atlas" ? withNeeds(agent.picks) : null;
  }, [sel, agent, set, plan]);

  /* ---- the drawing: made once, then told what is chosen ---- */
  const grove = useRef<Grove | null>(null), camera = useRef<"home" | "focus" | "keep">("keep");
  const pick = useCallback((id: string | null) => {
    camera.current = id ? "focus" : "home"; setSel(id);
    if (id) setTime((t) => (isAbility(id) && node(id).stage > t ? node(id).stage : t));
  }, []);
  useEffect(() => {
    grove.current = growGrove({ box: box.current!, gl: gl.current!, names: names.current!, pills: pills.current!, panel: () => side.current }, pick);
    if (!grove.current) setList(true);
    return () => { grove.current?.destroy(); grove.current = null; };
  }, [pick]);
  useEffect(() => { grove.current?.set({ sel, lit, want: time, full, paused: list }, camera.current); camera.current = "keep"; }, [sel, lit, time, full, list, shut]);

  const show = (id: string) => { setSet(id); setSel(null); camera.current = "home"; if (id !== "atlas") setTime(2); };
  const fold = () => { if (sel) camera.current = "focus"; setShut(!shut); try { localStorage.setItem("atlas-tree-card", shut ? "open" : "shut"); } catch { /* not kept */ } };
  const toStage = (i: Stage) => { if (sel && node(sel).stage > i) { pick(null); } else if (sel) camera.current = "focus"; setTime(i); };

  /* full screen is the browser's top layer, so no panel can sit over it and
     the drawing is never rebuilt */
  const setScreen = useCallback((on: boolean) => {
    const el = box.current; if (!el) return;
    if (on) { el.setAttribute("popover", "manual"); try { el.showPopover(); } catch { /* fixed is enough */ } names.current?.focus(); }
    else { try { el.hidePopover(); } catch { /* already */ } el.removeAttribute("popover"); }
    setFull(on);
  }, []);
  useEffect(() => { if (overlay) setScreen(true); }, [overlay, setScreen]);
  const leave = () => { if (overlay) onClose?.(); else setScreen(false); };

  const attempt = (say: string) => { if (onTry) onTry(say); else router.push("/?ask=" + encodeURIComponent(say)); };
  const copyPlan = async () => {
    const text = "Skill tree plan\n" + [1, 2].map((s) => plan.map(node).filter((n) => n.stage === s)
      .map((n) => "- " + n.name + " (" + STAGES[s].toLowerCase() + "): " + n.does + " Needs: " + n.needs.map((x) => node(x).name).join(", ")).join("\n")).filter(Boolean).join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* no clipboard */ }
  };

  /* arrows go to the nearest thing that way, as on a game's map */
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { if (sel) pick(node(sel).kind === "skill" || node(sel).kind === "combination" ? null : SKILL_OF[sel]); else if (set !== "atlas") show("atlas"); else if (full) leave(); else return; e.stopPropagation(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); step(e.shiftKey ? 1 : -1); return; }
    if (e.target !== names.current) return;
    if (e.key === "+" || e.key === "=") grove.current?.zoom(0.8); else if (e.key === "-") grove.current?.zoom(1.25);
    const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!way) return;
    e.preventDefault();
    const spots = grove.current?.spots() ?? [], from = spots.find((s) => s.id === sel);
    if (!from) { pick("curate"); return; }
    const best = spots.filter((s) => s !== from).map((s) => { const x = s.x - from.x, y = s.y - from.y, on = x * way[0] + y * way[1], off = Math.abs(x * way[1]) + Math.abs(y * way[0]); return { id: s.id, on, cost: on + off * 2 }; })
      .filter((o) => o.on > 6).sort((a, b) => a.cost - b.cost)[0];
    if (best) pick(best.id);
  };

  /* ---- the panel ---- */
  const row = (x: SkillNode, tail?: string, c = "") => (
    <button key={x.id} data-id={x.id} className={"skt-row is-" + x.stage + c} onClick={() => pick(x.id)}><Dot stage={x.stage} /><span>{x.name}</span>{(tail || plan.includes(x.id)) && <em>{tail || "In your plan"}</em>}</button>
  );
  const stat = (id: string, name: string, l: SkillNode[]) => (
    <button key={id} data-id={id} className="skt-stat" onClick={() => pick(id)}><span>{name}</span><span className="skt-segs">{[...l].sort((a, b) => a.stage - b.stage).map((x) => <u key={x.id} className={"is-" + x.stage} />)}</span><i>{working(l)}/{l.length}</i></button>
  );
  const combos = (l: SkillNode[], title: string) => l.length > 0 && (
    <><h5>{title}</h5><div className="skt-combos">{l.map((c) => { const all = steps(c.id); return (
      <button key={c.id} data-id={c.id} className="skt-combo" onClick={() => pick(c.id)}><b><Dot stage={c.stage} />{c.name}<em>{working(all) === all.length ? all.length + " abilities" : working(all) + " of " + all.length + " built"}</em></b><span>{skillsIn(c.id).map((s) => <s key={s}>{s}</s>)}</span></button>
    ); })}</div></>
  );

  const n = sel ? node(sel) : null;
  const sheet = () => {
    if (n?.kind === "skill") { const s = SKILL.get(n.id)!; return (
      <><Head name={n.name} tag="Skill" /><p>{s.does} {s.rule}</p><Nums of={inside(n.id)} />
        <div className="skt-stats">{s.areas.map((a) => { const l = inside(a.id); return <div key={a.id}>{stat(a.id, a.name, l)}{l.map((c) => row(c))}</div>; })}</div>{combos(usedIn(n.id), "Combines into")}</>
    ); }
    if (n?.kind === "area") { const l = inside(n.id); return (
      <><Head name={n.name} tag="Area" /><p>{n.does}</p><Nums of={l} /><h5>Abilities</h5>{l.map((c) => row(c))}{combos(usedIn(n.id), "Combines into")}</>
    ); }
    if (n) {
      const join = n.kind === "combination", rests = steps(n.id), first = rests.find((x) => x.stage > 0), next = LEADS.get(n.id)!.map(node).filter((x) => x.kind === "capability"), d = DEFINITIONS[n.id], mine = plan.includes(n.id);
      const state = n.stage === 0 ? "Works now" + (n.full && readOnly ? ", in the full build only" : "") : "Not built yet. " + (n.stage === 2 ? "Planned for later" : first ? "Waiting on others" : "Ready to build");
      return (
        <><Head name={n.name} tag={KIND[n.kind]} />
          {join && <p>New when {listed(skillsIn(n.id))} work together.</p>}
          <p>{n.does}</p>
          <p className="skt-state"><Dot stage={n.stage} />{state}{n.tool && <code>{n.tool}</code>}</p>
          {n.start && <p>{n.start}</p>}
          {(n.say || n.stage > 0) && <div className="skt-acts">
            {n.say && <button className="is-main" onClick={() => attempt(n.say!)}>Try “{n.say}”</button>}
            {n.stage > 0 && <button className={mine ? "" : "is-main"} onClick={() => togglePlan(n.id)}>{mine ? "Remove from plan" : "Add to plan"}</button>}
          </div>}
          {d && <dl className="skt-def">{PARTS.map(([k, t]) => { const v = d[k]; return <div key={k}><dt>{t}</dt><dd>{Array.isArray(v) ? <ol>{v.map((x) => <li key={x}>{x}</li>)}</ol> : v}</dd></div>; })}</dl>}
          {join && <div className="skt-stats"><div className="skt-stat"><span>Built</span><span className="skt-segs">{[...rests].sort((a, b) => a.stage - b.stage).map((x) => <u key={x.id} className={"is-" + x.stage} />)}</span><i>{working(rests)}/{rests.length}</i></div></div>}
          {rests.length > 0 && <><h5>{n.stage === 0 ? "Rests on" : "Build order"}</h5><div>{rests.map((x) => row(x, x === first ? "Build first" : join || SKILL_OF[x.id] !== SKILL_OF[n.id] ? SKILL.get(SKILL_OF[x.id])?.name : undefined, " is-step"))}{row(n, n.stage ? STAGES[n.stage] : undefined, " is-step is-here")}</div></>}
          {next.length > 0 && <><h5>Leads to</h5>{next.map((x) => row(x))}</>}
          {combos(usedIn(n.id), "Combines into")}</>
      );
    }
    if (agent) {
      const all = agent.id === "atlas" ? NODES.filter((x) => isAbility(x.id)) : [...withNeeds(agent.picks)].filter(isAbility).map(node);
      return (
        <><Head name={agent.name} tag={STATE[agent.state]} /><p>{agent.does} {agent.why}</p>
          {agent.state === "started" && <p>It has written instructions and runs from the project’s code, not from the chat.</p>}
          <Nums of={all} />
          {OPEN && agent.state !== "today" && <div className="skt-acts"><button className="is-main" onClick={() => { change(wanted(agent.picks)); show("plan"); }}>Add to my plan</button></div>}
          <div className="skt-stats">{SKILLS.map((s) => [s, all.filter((x) => SKILL_OF[x.id] === s.id)] as const).filter((x) => x[1].length).map(([s, l]) => stat(s.id, s.name, l))}</div>
          {combos(all.filter((x) => x.kind === "combination"), "Combinations")}</>
      );
    }
    return (
      <><Head name="My plan" tag="Sketch" />
        <p>{plan.length ? "Kept in this browser. Nothing here changes Atlas." : "Nothing yet. Open something that isn’t built and add it. What it builds on comes with it."}</p>
        <div className="skt-acts">
          <button disabled={past.i === 0} onClick={() => step(-1)}><IconUndo width={12} height={12} />Undo</button>
          <button disabled={past.i === past.all.length - 1} onClick={() => step(1)}><IconUndo width={12} height={12} style={{ transform: "scaleX(-1)" }} />Redo</button>
          {plan.length > 0 && <button onClick={() => change([])}>Clear</button>}
          {plan.length > 0 && <button onClick={copyPlan}>{copied ? "Copied" : "Copy"}</button>}
        </div>
        {plan.length > 0 && <ul className="skt-rows">{plan.map(node).sort((a, b) => a.stage - b.stage).map((x) => <li key={x.id}>{row(x, STAGES[x.stage])}<button className="skt-round" aria-label={"Remove " + x.name} onClick={() => togglePlan(x.id)}><IconX width={11} height={11} /></button></li>)}</ul>}</>
    );
  };
  const trail = n && [null, ...(n.kind === "capability" ? [SKILL_OF[n.id], areaOf(n.id)] : n.kind === "area" ? [SKILL_OF[n.id]] : [])];
  const over = (e: React.PointerEvent) => { const id = (e.target as Element).closest<HTMLElement>("[data-id]")?.dataset.id; grove.current?.point(id && node(id).stage <= time ? id : null); };

  return (
    <div ref={box} className={"skt" + (full ? " is-full" : "") + (list ? " is-list" : "")} onKeyDown={keys} role="group" aria-label="Skill tree">
      <canvas ref={gl} className="skt-gl" aria-hidden />
      <canvas ref={names} className="skt-names" tabIndex={list ? -1 : 0} role="img" aria-label="Atlas’s four skills, branching into what each can do. Use the arrow keys to move between them. The panel beside it says the same in words." />
      <div ref={pills} className="skt-pills" />

      {list && (
        <div className="skt-list">
          {SKILLS.map((s) => (
            <section key={s.id}><h4>{s.name}</h4><p>{s.does}</p>
              {s.areas.map((a) => { const l = inside(a.id).filter((c) => c.stage <= time && (!lit || sel || lit.has(c.id))); return l.length > 0 && <div key={a.id}><h5>{a.name}</h5>{l.map((c) => row(c))}</div>; })}
            </section>
          ))}
          {<section><h4>Combinations</h4><p>What becomes possible when skills meet.</p><div>{COMBOS.filter((x) => x.stage <= time && (!lit || sel || lit.has(x.id))).map((c) => row(c))}</div></section>}
        </div>
      )}

      <div className="skt-top">
        {OPEN ? <div className="skt-bar" role="group" aria-label="Time">{(["Now", "Next", "Later"] as const).map((t, i) => <button key={t} aria-pressed={time === i} onClick={() => toStage(i as Stage)}>{t}</button>)}</div> : <span />}
        <div className="skt-bar">
          <ThemeToggle />
          <button onClick={() => (full ? leave() : setScreen(true))}>{full ? "Close" : "Full screen"}</button>
        </div>
      </div>

      <aside ref={side} className={"skt-side" + (shut ? " is-shut" : "")} onPointerOver={over} onPointerLeave={() => grove.current?.point(null)}>
        <div className="skt-side__top">
          {trail ? (
            <nav className="skt-trail" aria-label="Where this sits">{trail.map((id, i) => <span key={id ?? "atlas"}>{i > 0 && <i aria-hidden>›</i>}<button onClick={() => pick(id)}>{id ? node(id).name : agent?.name ?? "My plan"}</button></span>)}{shut && <b><i aria-hidden>›</i>{n!.name}</b>}</nav>
          ) : (
            <div className="skt-who" role="group" aria-label="Show an agent">
              {AGENTS.map((a) => <button key={a.id} aria-pressed={set === a.id} onClick={() => show(a.id)}>{a.name}</button>)}
              {OPEN && <button aria-pressed={set === "plan"} onClick={() => show("plan")}>My plan{plan.length > 0 && " " + plan.length}</button>}
            </div>
          )}
          <button className="skt-round" aria-expanded={!shut} aria-label={shut ? "Expand the panel" : "Collapse the panel"} onClick={fold}><IconChevronDown width={13} height={13} /></button>
        </div>
        <div className="skt-side__body" key={sel ?? set}><div>{sheet()}</div></div>
      </aside>

      {!list && <div className="skt-foot">
        <span className="skt-hint">Drag to turn. {full ? "Scroll to move closer." : "Ctrl and scroll to move closer."}</span>
        <div className="skt-bar">
          <button aria-label="Move closer" onClick={() => grove.current?.zoom(0.75)}><IconPlus width={12} height={12} /></button>
          <button aria-label="Move away" onClick={() => grove.current?.zoom(1.33)}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M1.5 6h9" stroke="currentColor" strokeWidth="1.2" /></svg></button>
          <button aria-label="See all of it" onClick={() => show("atlas")}><IconRefresh width={12} height={12} /></button>
        </div>
      </div>}
    </div>
  );
}

const Head = ({ name, tag }: { name: string; tag: string }) => <div className="skt-head"><h4>{name}</h4><span>{tag}</span></div>;
