import "../../library.css";
import type { Metadata } from "next";
import Link from "next/link";
import ArchetypePix from "@/components/ArchetypePix";
import DocsDemo, { Shot, type Demo } from "@/components/DocsDemo";
import { IconArrowLeft } from "@/components/icons";
import { COMMANDS } from "@/lib/commands";
import { IS_HOSTED_READ_ONLY, REPO_URL } from "@/lib/runtime";
import SkillTree from "@/components/SkillTree";
import { SKILLS } from "@/lib/skills";

/*
  How the agents work, for the person using them. Reached from the foot of
  the Agents page; not in the sidebar. The longer version, with what each
  task reads first, is docs/task-map.md. The tool list is checked against
  the agent's own by scripts/agent-docs-test.mjs.
*/

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How Atlas works" };

const SECTIONS = [
  ["tree", "The skill tree"], ["growing", "Agents and skills"],
  ["skills", "The four skills"], ["curate", "Curate", "sub"], ["research", "Research", "sub"],
  ["catalogue", "Catalogue", "sub"], ["file", "File", "sub"],
  ["pages", "The pages"], ["around", "Finding your way"], ["request", "How a request runs"], ["tasks", "What you can ask"],
  ["tools", "Tools"], ["commands", "Commands"], ["limits", "Limits"],
] as const;

const STEPS: [string, string][] = [
  ["You ask", "Type a request, use a “/” command, press a suggestion, or add an image."],
  ["It is matched", "A request the chat knows, like “search artist”, opens its component at once. No model is used."],
  ["Or Atlas works it out", "Anything else goes to the model, which chooses from the tools below. It has six rounds to finish."],
  ["Each step shows", "The task card says what is happening. Open it to see every step and what it found."],
  ["The answer lands", "A short answer, the images found, and next moves that fit them."],
];

const TREE: [string, string][] = [
  ["Pills", "The four skills are solid. What is in them is smaller and paler. Press any of them."],
  ["Now, Next, Later", "What works today, then what could grow from it."],
  ["The panel", "How many abilities work, what each one does and what it is built on. For those written out so far, also when to use it and its limits. The arrow folds it away."],
  ["Agents", "Atlas is the one that exists. Press Archivist, Historian, Curator or Critic to see the skills each would use."],
  ["My plan", "Add something that isn’t built, and what it rests on comes too. It stays in this browser and changes nothing in Atlas."],
  ["Moving", "Drag to turn. Use + and −, or the arrow keys. Type “/skills” in the chat to open it there."],
];

const AROUND: [string, string][] = [
  ["The chat’s width", "On a computer, drag its left edge. Double-click the edge to reset it. The width is remembered."],
  ["Past chats", "History keeps your recent chats in this browser. New starts another."],
  ["Going back", "The arrow beside any message returns the chat and the canvas to that point."],
  ["Filters", "One menu holds every category. What you choose shows on the bar, with Clear beside it."],
  ["Settings", "What counts as similar, how many images show, and the lines between them."],
  ["An open image", "Its panel opens under the filter bar, which stays where it is."],
  ["Light and dark", "Press the sun or moon. It shows the mode you would switch to. It is on the Network bar and the skill tree, and on a phone at the top of every page."],
];

const LOOP: [string, string][] = [
  ["Use", "What Atlas does is kept in a ledger. This works now; the read-only copy keeps it for the session."],
  ["Notice", "What you turn down, and what you correct, shows where a skill is weak."],
  ["Propose", "An agent drafts a change to the skill’s written instructions."],
  ["Test", "The change is tried on saved examples, beside the old version."],
  ["Accept", "You decide. Then every agent that uses the skill has the better one."],
];

/* each step's words sit under its picture, public/docs/<id>-<step>-<theme>.webp */
const DEMOS: Record<string, Demo[]> = {
  curate: [
    { id: "name", label: "Ask for a name", steps: ["Type a name the archive knows.", "Only those images stay on the canvas. No model is used."] },
    { id: "describe", label: "Describe it", steps: ["Say it in your own words.", "Atlas searches, and says what it is doing.", "Open the card to see each step and what it found."] },
    { id: "browse", label: "Browse", steps: ["Press “Browse the artists”.", "Type to find one.", "The canvas becomes that artist’s work."] },
    { id: "similar", label: "Find similar", look: [0, 100], steps: ["Open an image.", "Say “more like this”. The closest matches join it."] },
    { id: "sort", label: "Sort", steps: ["Ask for an order: colour, light, period or kind.", "The canvas becomes a grid in that order."] },
  ],
  research: [
    { id: "museums", label: "Search the museums", look: [100, 42, 100, 42], steps: ["Ask for something outside the archive.", "The finds open beside the canvas, with their source.", "Refine them. Here, only the Met.", "It searches again with that setting."] },
  ],
  catalogue: [
    { id: "keyterms", label: "Read an image", look: [0, 100], steps: ["Open any image for its title, artist, description and palette.", "Say “list the tags” to see the keyterms it filed."] },
  ],
  file: [
    { id: "folder", label: "Save a folder", full: true, look: [50, 100, 100], steps: ["Name a folder for what is on the canvas.", "Atlas proposes it. Nothing is saved yet.", "Accept, and it is filed."] },
  ],
};

const PAGES: [string, string, string, string][] = [
  ["network", "/", "Network", "The canvas and the chat. All four skills are used from here."],
  ["library", "/library", "Library", "Every image and folder, as a grid, a list or a carousel."],
  ["gallery", "/gallery", "Gallery", "The archive as a wall, for looking rather than asking."],
  ["analyze", "/analyze", "Analyze", "One image in full: everything catalogued about it."],
  ["connections", "/agents/connections", "Connections", "The sources Atlas may search. Switch any off."],
  ["agents", "/agents", "Agents", "Switch Atlas, or any one skill, on or off."],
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
  ["“search the museums for chairs”", "Finds beside the canvas, with their source", "No change"],
  ["“/skills”", "The skill tree, over the canvas", "No change"],
  ["“show everything again”", "A fresh start", "Every filter and sort cleared"],
  ["The arrow beside a request", "The chat as it was before it", "Goes back too"],
  ["“save these as a folder”", "A proposal to accept or reject", "No change until you accept", true],
];

const TOOLS: [string, string, string, "Canvas" | "Nothing" | "Asks first"][] = [
  ["search_library", "Curate", "Searches titles, keyterms, artists, descriptions and text in images", "Canvas"],
  ["filter_by_terms", "Curate", "Keeps images with all, any or none of the keyterms", "Canvas"],
  ["expand_similar", "Curate", "Adds images that look alike", "Canvas"],
  ["show_field", "Curate", "Puts the current set on the canvas", "Canvas"],
  ["sort_field", "Curate", "Sorts by colour, light, period or kind", "Canvas"],
  ["release_field", "Curate", "Brings everything back", "Canvas"],
  ["list_tags", "Curate", "Opens the tag list", "Nothing"],
  ["open_picker", "Curate", "Opens a searchable list of one category", "Nothing"],
  ["search_outside", "Research", "Searches the connected sources; colour and light are measured from each picture", "Nothing"],
  ["propose_folder", "File", "Stages a folder for you to accept", "Asks first"],
];

const FULL_BUILD = new Set(["/tag", "/save"]);
const Full = () => <span className="docs__full">full build</span>;

export default function AgentDocsPage() {
  const ro = IS_HOSTED_READ_ONLY;
  return (
    <>
      <header className="topbar">
        <div className="topbar__lede">
          <Link href="/agents" className="btn docs__back" aria-label="Back to Agents"><IconArrowLeft width={14} height={14} /></Link>
          <h1 className="topbar__title">Documentation</h1>
        </div>
        <div className="topbar__spacer" />
      </header>
      <div className="work">
        <main className="pane" tabIndex={-1} style={{ overflowY: "auto" }}>
          <div className="docs">
            <nav className="docs__toc" aria-label="On this page">
              {SECTIONS.map(([id, t, sub]) => <a key={id} href={"#" + id} className={sub}>{t}</a>)}
            </nav>
            <div className="docs__body">
              <div className="docs__intro">
                {/* phones have no top bar, so the way back is here */}
                <Link href="/agents" className="docs__up"><IconArrowLeft width={13} height={13} />Agents</Link>
                <h2>How Atlas works</h2>
                <p>Atlas is one agent. You talk to it in the Network chat; it searches and arranges the archive, and asks before it saves anything.</p>
              </div>

              <section id="tree">
                <h3>The skill tree</h3>
                <p>Everything Atlas can do, and what could grow from it. A solid dot works now, a circled dot is next, and a hollow one is later. Press a skill to see what is in it, and an ability to see how it works.</p>
                <SkillTree readOnly={ro} />
                <h4>How to read it</h4>
                <ul className="docs__limits">{TREE.map(([t, x]) => <li key={t}><b>{t}.</b> {x}</li>)}</ul>
                <p className="docs__after">Museums describe a curator’s work as <a href="https://www.aam-us.org/2023/06/21/curator-core-competencies/" target="_blank" rel="noreferrer noopener">preservation, research and communication</a>. Atlas is strongest at finding, sorting and recording. Interpreting and presenting, the part most people mean by curating, is still to build.</p>
              </section>

              <section id="growing">
                <h3>Agents and skills</h3>
                <p>An agent is a role. A skill is something it can do. Skills are shared, so a better one improves every agent that uses it.</p>
                <table>
                  <thead><tr><th>Word</th><th>Meaning here</th><th>Example</th></tr></thead>
                  <tbody>
                    <tr><td>Agent</td><td>Takes a request and works on it</td><td data-k="Example">Atlas</td></tr>
                    <tr><td>Skill</td><td>What an agent can do, written down once and shared</td><td data-k="Example">Curate</td></tr>
                    <tr><td>Area</td><td>A group of abilities inside a skill</td><td data-k="Example">Arrange</td></tr>
                    <tr><td>Ability</td><td>One thing inside a skill</td><td data-k="Example">Put in sequence</td></tr>
                    <tr><td>Combination</td><td>What becomes possible when skills meet</td><td data-k="Example">Exhibition</td></tr>
                  </tbody>
                </table>
                <h4>When to add an agent</h4>
                <p>Add a skill first. Add a second agent only when the work is long enough to run on its own, needs far more reading than a chat can hold, or must be judged by someone who didn’t make it. Atlas stays the one you talk to.</p>
                <h4>How skills get better</h4>
                <p>This is the plan. Only the first step exists today.</p>
                <ol className="docs__steps">
                  {LOOP.map(([t, x]) => <li key={t}><b>{t}</b><span>{x}</span></li>)}
                </ol>
                <h4>Open to other agents</h4>
                <p>The plan is to write each skill in the open <a href="https://agentskills.io/" target="_blank" rel="noreferrer noopener">Agent Skills</a> format, a folder with a plain text file of instructions, so that any agent that reads the format can use it.</p>
              </section>

              <section id="skills">
                <h3>The four skills</h3>
                <p>Each skill has one job and one limit. Switch one off on the <Link href="/agents">Agents</Link> page and Atlas loses those tools.</p>
                {SKILLS.map(({ id, mode, name, does, autonomy: auto, rule }) => (
                  <article key={id} id={id} className="docs__skill">
                    <header>
                      <span className="agentcard__pix"><ArchetypePix mode={mode} size={22} /></span>
                      <h4>{name}</h4>
                      <span className="docs__does">{does} <i>{rule}</i></span>
                      <span className={"agentcard__auto is-" + auto.replace("read-only", "read")}>{auto}</span>
                    </header>
                    <DocsDemo skill={name} demos={DEMOS[id]} fullNote={ro} />
                  </article>
                ))}
              </section>

              <section id="pages">
                <h3>The pages</h3>
                <ul className="docs__pages">
                  {PAGES.map(([pic, href, name, what]) => (
                    <li key={pic}>
                      <Link href={href}>
                        <span className="docs__pic"><Shot name={"page-" + pic} alt="" /></span>
                        <b>{name}</b><span>{what}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              <section id="around">
                <h3>Finding your way</h3>
                <ul className="docs__limits">{AROUND.map(([t, x]) => <li key={t}><b>{t}.</b> {x}</li>)}</ul>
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
