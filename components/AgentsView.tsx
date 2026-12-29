"use client";

/*
  One agent, four skills. Atlas is the only agent running today; a skill is
  something it can do, with one job and one limit. Roles (Curator, Critic) are
  kept for agents and verbs (curate, research) for skills: see lib/skills.ts.
  Autonomy is a SETTING per skill.
*/

import { useEffect, useState } from "react";
import Link from "next/link";
import ArchetypePix from "./ArchetypePix";
import { SKILLS } from "@/lib/skills";
import GlyphLoader from "./GlyphLoader";
import { IconArrowLeft, IconCaret } from "./icons";

const CARDS = SKILLS.map((s) => ({
  ...s, ...({
    catalogue: { status: "live · analyze studio", budget: "vision · per image" },
    curate: { status: "live · in the Network panel", budget: "per turn · ~2k tokens" },
    research: { status: "live · via Connections", budget: "per search · sources' APIs" },
    file: { status: "live · save a folder", budget: "0 tokens (local)" },
  }[s.id]),
  /* what works today, by the names the tree uses */
  can: s.areas.flatMap((a) => a.caps).filter((c) => c.stage === 0).map((c) => c.name),
}));

const GUIDELINES: [string, string][] = [
  ["One agent, four skills", "There is one agent today. A skill is something it can do, with one job and one limit: nothing has to be explained twice, and nothing is handed over behind your back."],
  ["Hand-off is shared data", "Skills share the same vocabulary, palettes and fingerprints, never messages you can't see. Curate sorts by the keyterms Catalogue assigned, and File keeps what Curate brought together."],
  ["Autonomy is a setting", "Every skill holds one of three levels. ACTS may change what you see (the field, an arrangement) but never the library. PROPOSES may only stage changes for your accept. READ-ONLY may only look: Research searches the outside sources and shows what it finds, and cannot write at all."],
  ["The library is written once", "Exactly one door writes agent intentions into the library: an accepted proposal. Atlas never creates, files, merges or deletes directly: you accept, or nothing happens."],
  ["Local first", "Fingerprints, keyterms, palettes and similarity are free. Atlas reasons against local tools by default and spends model tokens only where language or vision genuinely helps. Outside sources are reached read-only through Connections, and what they hold enters the library only through the accept door."],
  ["Everything is visible", "Four doors (conversation, CTAs, “/” commands, contextual triggers) route into the same actions. Every tool call renders in the thread as it happens, and /history keeps the session’s record."],
];

export default function AgentsView() {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [openRule, setOpenRule] = useState<number | null>(null);

  useEffect(() => {
    try {
      const v = localStorage.getItem("atlas-agents-enabled");
      if (v) setEnabled(JSON.parse(v));
    } catch { /* first run */ }
  }, []);
  const isOn = (key: string) => enabled[key] !== false;
  const toggle = (key: string) => {
    setEnabled((e) => {
      const next = { ...e, [key]: !(e[key] !== false) };
      try { localStorage.setItem("atlas-agents-enabled", JSON.stringify(next)); } catch { /* ok */ }
      return next;
    });
  };

  return (
    <div className="agents">
      <div className="agents__hero">
        <div className="agentcard__top">
          <span className="agentcard__pix"><GlyphLoader size={30} /></span>
          <span className="agentcard__name">Atlas</span>
          <span className="agentcard__auto is-proposes">proposes</span>
        </div>
        <p className="agentcard__desc">
          One agent with four skills. Atlas plans in the Network conversation, works the
          library&apos;s own local tools first, and stages every write as a proposal you accept
          or reject. Switch a skill off and Atlas can&apos;t use it.
        </p>
        <div className="agents__doors">
          <span className="agents__door">conversation</span>
          <span className="agents__door">home CTAs</span>
          <span className="agents__door">&ldquo;/&rdquo; commands</span>
          <span className="agents__door">contextual triggers</span>
        </div>
        <div className="agentcard__foot">
          <span className={"agentcard__status" + (isOn("atlas") ? " is-on" : "")}>
            <i />{isOn("atlas") ? "live · in the Network panel" : "switched off"}
          </span>
          <span className="agentcard__budget">per turn · ~2k tokens</span>
          <button
            className={"agentcard__switch" + (isOn("atlas") ? " on" : "")}
            role="switch"
            aria-checked={isOn("atlas")}
            aria-label="Enable Atlas"
            title="Switching Atlas off silences the agent everywhere"
            onClick={() => toggle("atlas")}
          />
        </div>
      </div>

      <div className="agents__grid">
        {CARDS.map((a) => (
          <div key={a.key} className={"agentcard" + (isOn("atlas") && isOn(a.key) ? " is-live" : "")}>
            <div className="agentcard__top">
              <span className="agentcard__pix"><ArchetypePix mode={a.mode} size={30} /></span>
              <span className="agentcard__name">{a.name}</span>
              <span className={"agentcard__auto is-" + a.autonomy.replace("read-only", "read")}>{a.autonomy}</span>
            </div>
            <p className="agentcard__desc">{a.does} {a.rule}</p>
            <div className="agentcard__tools">
              {a.can.map((t) => <span key={t} className="agentcard__tool">{t}</span>)}
            </div>
            <div className="agentcard__foot">
              <span className={"agentcard__status" + (isOn("atlas") && isOn(a.key) ? " is-on" : "")}>
                <i />{isOn("atlas") && isOn(a.key) ? a.status : "switched off"}
              </span>
              <span className="agentcard__budget">{a.budget}</span>
              <button
                className={"agentcard__switch" + (isOn(a.key) ? " on" : "")}
                role="switch"
                aria-checked={isOn(a.key)}
                aria-label={"Enable " + a.name}
                title={"Switch " + a.name + " off and Atlas can’t use it"}
                onClick={() => toggle(a.key)}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="agents__rules">
        <span className="mono-label">Guidelines</span>
        {GUIDELINES.map(([t, body], i) => (
          <div key={i} className={"rule" + (openRule === i ? " is-open" : "")}>
            <button
              className="rule__head"
              onClick={() => setOpenRule((v) => (v === i ? null : i))}
              aria-expanded={openRule === i}
            >
              <span className="rule__n">{String(i + 1).padStart(2, "0")}</span>
              <h3>{t}</h3>
              <IconCaret width={13} height={13} />
            </button>
            <div className="rule__body">
              <div><p>{body}</p></div>
            </div>
          </div>
        ))}
      </div>

      <div className="agents__docs">
        <div>
          <h2>Documentation</h2>
          <p>The skill tree, how a request runs, what you can ask, and the limits.</p>
        </div>
        <Link href="/agents/docs" className="btn">Read the docs<IconArrowLeft width={13} height={13} /></Link>
      </div>
    </div>
  );
}
