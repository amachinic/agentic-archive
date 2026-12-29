"use client";

/*
  What an answer found, shown where it was asked: a row of the images under
  the reply. The canvas holds the full set; this is the glance that says
  whether it is the right one, and a click opens an image in the image panel.
*/
type Node = { id: number; label: string; hex: string };
const SHOWN = 12;

export default function WorksStrip({ ids, nodes, selected, onOpen }: {
  ids: number[]; nodes: Node[]; selected: number | null; onOpen: (id: number) => void;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const works = ids.slice(0, SHOWN).map((id) => byId.get(id)).filter((n): n is Node => !!n);
  if (!works.length) return null;
  return (
    <div className="works" role="list" aria-label="Images found">
      {works.map((n) => (
        <button
          key={n.id}
          type="button"
          role="listitem"
          className={"works__pic" + (n.id === selected ? " is-on" : "")}
          style={{ background: n.hex }}
          title={n.label}
          aria-label={"Open " + n.label}
          onClick={() => onOpen(n.id)}
        >
          <img src={"/api/img/" + n.id + "?s=128"} alt="" loading="lazy" decoding="async" />
        </button>
      ))}
      {ids.length > works.length && <span className="works__more">+{ids.length - works.length} on the canvas</span>}
    </div>
  );
}
