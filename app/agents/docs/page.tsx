import "../../library.css";
import type { Metadata } from "next";
import Link from "next/link";
import ArchetypePix, { type PixMode } from "@/components/ArchetypePix";
import { IconArrowLeft } from "@/components/icons";
import { COMMANDS } from "@/lib/commands";
import { IS_HOSTED_READ_ONLY, REPO_URL } from "@/lib/runtime";

/*
  How the agents work, for the person using them. Reached from the foot of
  the Agents page; not in the sidebar. The longer version, with what each
  task reads first, is docs/task-map.md. The tool list is checked against
  the agent's own by scripts/agent-docs-test.mjs.
*/

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How Atlas works" };

const SECTIONS = [
  ["lenses", "The four lenses"], ["request", "How a request runs"], ["tasks", "What you can ask"],
  ["tools", "Tools"], ["commands", "Commands"], ["limits", "Limits"],
] as const;

const LENSES: [PixMode, string, string, "acts" | "proposes" | "read-only", string][] = [
  ["forms", "Curator", "Finds, filters, compares and sorts.", "acts", "Changes what the canvas shows, never the library."],
  ["seek", "Historian", "Searches museums and Are.na.", "read-only", "Shows what it finds and where it came from."],
  ["scan", "Archivist", "Names images with a fixed set of keyterms, and finds duplicates.", "proposes", "Never invents a keyterm."],
  ["drop", "Media Manager", "Makes folders and copies them to disk.", "proposes", "Waits for you to accept."],
];

const STEPS: [string, string][] = [
  ["You ask", "Type a request, use a “/” command, press a suggestion, or add an image."],
  ["It is matched", "A request the chat knows, like “search artist”, opens its component at once. No model is used."],
  ["Or Atlas works it out", "Anything else goes to the model, which chooses from the tools below. It has six rounds to finish."],
  ["Each step shows", "The task card says what is happening. Open it to see every step and what it found."],
  ["The answer lands", "A short answer, the images found, and next moves that fit them."],
];

/* say, get, canvas; true when it needs the full build */
const TASKS: [string, string, string, boolean?][] = [
  ["“rilke”, “works by Rilke”", "A count, the kinds of work, and thumbnails", "That artist only"],
  ["“search artist”", "Every artist, A to Z, with a search box", "No change until you choose"],
  ["“browse by mood”", "The same list for any category", "No change until you choose"],
  ["“lonely figures at night”", "The task card, a short answer, and thumbnails", "What it found"],
  ["“filter by artist”", "A list made from what is showing", "Narrows further"],
  ["“more like this”", "The closest matches to the open image", "That image and its matches"],
  ["An image, with + or paste", "The closest matches to your image", "The matches"],
  ["“sort by colour”", "Order by colour, light, period or kind", "A grid, top to bottom"],
  ["“list the tags”", "Every keyterm on what is showing", "No change; tap a tag to narrow"],
  ["“search the Met for chairs”", "Finds beside the canvas, with their licence", "No change"],
  ["“show everything again”", "A fresh start", "Every filter and sort cleared"],
  ["The arrow beside a request", "The chat as it was before it", "Goes back too"],
  ["“save these as a folder”", "A proposal to accept or reject", "No change until you accept", true],
];

const TOOLS: [string, string, string, "Canvas" | "Nothing" | "Asks first"][] = [
  ["search_library", "Curator", "Searches titles, keyterms, artists, descriptions and text in images", "Canvas"],
  ["filter_by_terms", "Curator", "Keeps images with all, any or none of the keyterms", "Canvas"],
  ["expand_similar", "Curator", "Adds images that look alike", "Canvas"],
  ["show_field", "Curator", "Puts the current set on the canvas", "Canvas"],
  ["sort_field", "Curator", "Sorts by colour, light, period or kind", "Canvas"],
  ["release_field", "Curator", "Brings everything back", "Canvas"],
  ["list_tags", "Curator", "Opens the tag list", "Nothing"],
  ["open_picker", "Curator", "Opens a searchable list of one category", "Nothing"],
  ["search_outside", "Historian", "Searches the connected sources; colour and light are measured from each picture", "Nothing"],
  ["propose_folder", "Media Manager", "Stages a folder for you to accept", "Asks first"],
];

const FULL_BUILD = new Set(["/tag", "/save"]);
const Full = () => <span className="docs__full">full build</span>;

export default function AgentDocsPage() {
  const ro = IS_HOSTED_READ_ONLY;
  return (
    <>
      <header className="topbar">
        <div className="topbar__lede">
          <Link href="/agents" className="btn is-ghost docs__back" aria-label="Back to Agents"><IconArrowLeft width={14} height={14} /></Link>
          <h1 className="topbar__title">Documentation</h1>
        </div>
        <div className="topbar__spacer" />
      </header>
      <div className="work">
        <main className="pane" tabIndex={-1} style={{ overflowY: "auto" }}>
          <div className="docs">
            <nav className="docs__toc" aria-label="On this page">
              {SECTIONS.map(([id, t]) => <a key={id} href={"#" + id}>{t}</a>)}
            </nav>
            <div className="docs__body">
              <div className="docs__intro">
                {/* phones have no top bar, so the way back is here */}
                <Link href="/agents" className="docs__up"><IconArrowLeft width={13} height={13} />Agents</Link>
                <h2>How Atlas works</h2>
                <p>Atlas is one agent. You talk to it in the Network chat; it searches and arranges the archive, and asks before it saves anything.</p>
              </div>

              <section id="lenses">
                <h3>The four lenses</h3>
                <p>Four kinds of work, one agent. Switch any of them off on the <Link href="/agents">Agents</Link> page and Atlas loses those tools.</p>
                <ul className="docs__lenses">
                  {LENSES.map(([mode, name, does, auto, rule]) => (
                    <li key={name}>
                      <span className="agentcard__pix"><ArchetypePix mode={mode} size={22} /></span>
                      <b>{name}</b>
                      <span className="docs__does">{does} <i>{rule}</i></span>
                      <span className={"agentcard__auto is-" + auto.replace("read-only", "read")}>{auto}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section id="request">
                <h3>How a request runs</h3>
                <ol className="docs__steps">
                  {STEPS.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
                </ol>
              </section>

              <section id="tasks">
                <h3>What you can ask</h3>
                <table>
                  <thead><tr><th>Say or do</th><th>You get</th><th>The canvas</th></tr></thead>
                  <tbody>
                    {TASKS.map(([say, get, canvas, full]) => (
                      <tr key={say}><td>{say}{full && ro && <Full />}</td><td data-k="You get">{get}</td><td data-k="Canvas">{canvas}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section id="tools">
                <h3>Tools</h3>
                <p>Everything the model can do. It has no others, and none of them can save on their own.</p>
                <table>
                  <thead><tr><th>Tool</th><th>What it does</th><th>Changes</th></tr></thead>
                  <tbody>
                    {TOOLS.map(([name, who, does, changes]) => (
                      <tr key={name}><td><code>{name}</code><small>{who}</small></td><td>{does}</td><td data-k="Changes">{changes}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section id="commands">
                <h3>Commands</h3>
                <p>Type “/” in the chat to see them there.</p>
                <table className="docs__cmds">
                  <tbody>
                    {COMMANDS.map((c) => (
                      <tr key={c.cmd}><td><code>{c.cmd}</code></td><td>{c.label}{ro && FULL_BUILD.has(c.cmd) && <Full />}</td><td>{c.hint}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section id="limits">
                <h3>Limits</h3>
                <ul className="docs__limits">
                  {ro && <li><b>This copy is read-only.</b> Tagging, saving folders, exporting and removing duplicates need the <a href={REPO_URL} target="_blank" rel="noreferrer noopener">full build</a>.</li>}
                  <li><b>Loose descriptions vary.</b> “Lonely figures at night” can return a different set each time. A name, a keyterm or a category is exact.</li>
                  <li><b>{ro ? "Your images are matched by colour." : "Your images are matched by look."}</b> {ro ? "They are compared in your browser and not uploaded." : "They are compared here and never join the library."}</li>
                  <li><b>Outside sources differ.</b> The Met, the Rijksmuseum, Chicago, Cleveland and Are.na are open. Europeana needs a key and Pinterest needs an account; see <Link href="/agents/connections">Connections</Link>.</li>
                  <li><b>Outside searches start small.</b> Each one shows about 12 finds first. Ask for more to go further.</li>
                </ul>
              </section>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
