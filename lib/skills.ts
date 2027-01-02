/*
  What Atlas can do, and what could be built next: the one list behind the
  skill tree (components/SkillTree.tsx) and the documentation.

  The words, used the way the field uses them:
    agent        something that takes a request and works on it. Named as a
                 ROLE: Atlas, the Curator, the Critic.
    skill        something an agent can do. Named as a VERB: curate, research.
                 Any agent may use any skill.
    ability      one thing inside a skill ("capability" in the code). Some are tools the model calls, some
                 are parts of the app, some are not built yet.

  `stage` must stay true: 0 only when it works today. `full` means it works in
  the full build but not on the read-only copy. `start` says what exists of
  something unbuilt. scripts/skill-tree-test.mjs checks the links and that
  every tool named here is one the agent has. Abilities whose tool is
  use_ability live in lib/abilities, under the same id.
*/
export type Stage = 0 | 1 | 2;
export const STAGES = ["Works now", "Next", "Later"] as const;

export type NodeKind = "agent" | "skill" | "area" | "capability" | "combination";
export type SkillNode = {
  id: string; kind: NodeKind; name: string; does: string; stage: Stage;
  /** what it grows from: its place in the tree, and what must exist first */
  needs: string[];
  tool?: string; full?: boolean; start?: string;
  /** a request to try in the chat */
  say?: string;
};

type Cap = Omit<SkillNode, "kind" | "needs"> & { needs?: string[] };
type Area = { id: string; name: string; does: string; caps: Cap[] };
export type SkillId = "curate" | "research" | "catalogue" | "file";
/** `key` is the switch's name in storage and in the request: older than these names */
export type SkillDef = {
  id: SkillId; key: string; name: string; does: string; rule: string;
  mode: "forms" | "seek" | "scan" | "drop"; autonomy: "acts" | "proposes" | "read-only"; areas: Area[];
};

export const SKILLS: SkillDef[] = [
  {
    id: "curate", key: "curator", name: "Curate", mode: "forms", autonomy: "acts",
    does: "Choose what belongs together, and say why.", rule: "Changes what the canvas shows, never the library.",
    areas: [
      { id: "find", name: "Find", does: "Get to the right images.", caps: [
        { id: "search", name: "Search by word", does: "Searches titles, keyterms, artists, descriptions and the text inside images.", stage: 0, tool: "search_library", say: "lonely figures at night" },
        { id: "filter", name: "Filter by keyterm", does: "Keeps the images with all, any or none of the keyterms you name.", stage: 0, tool: "filter_by_terms", say: "filter by artist" },
        { id: "browse", name: "Browse a category", does: "Opens a searchable list of artists, moods, periods or any other category.", stage: 0, tool: "open_picker", say: "browse by mood" },
      ] },
      { id: "compare", name: "Compare", does: "See how images relate.", caps: [
        { id: "alike", name: "Find what looks alike", does: "Brings in the images closest to the ones you are looking at.", stage: 0, tool: "expand_similar", say: "more like this" },
        { id: "pair", name: "Compare two images", does: "Puts two images side by side and writes what they share and where they part.", stage: 0, full: true },
        { id: "gaps", name: "See what is missing", does: "Says what a group lacks: a period, a material, a point of view.", stage: 0, tool: "use_ability", needs: ["alike", "readset"], say: "what is missing?" },
      ] },
      { id: "arrange", name: "Arrange", does: "Put images in an order that means something.", caps: [
        { id: "sort", name: "Sort the canvas", does: "Orders by colour, light, period or kind.", stage: 0, tool: "sort_field", say: "sort by colour" },
        { id: "sequence", name: "Put in sequence", does: "Orders images so that each one leads to the next.", stage: 0, tool: "use_ability", needs: ["sort"], say: "put these in sequence" },
        { id: "pace", name: "Set the pace", does: "Decides where to slow down, where to break and where to end.", stage: 0, tool: "use_ability", needs: ["sequence"], say: "set the pace" },
      ] },
      { id: "judge", name: "Judge", does: "Look hard, and form a view.", caps: [
        { id: "readone", name: "Read one image", does: "Writes up its light, technique, composition, colour, what works and what doesn’t.", stage: 0, full: true },
        { id: "readset", name: "Read a group", does: "Compares composition, light and colour across a whole group.", stage: 0, tool: "use_ability", needs: ["readone"], say: "read the group" },
        { id: "critique", name: "Give a critique", does: "Says what is strong and what is weak, and names the standard it judged by.", stage: 0, tool: "use_ability", needs: ["readset"], say: "critique these" },
      ] },
      { id: "interpret", name: "Interpret", does: "Say what the images mean together.", caps: [
        { id: "theme", name: "Name a theme", does: "Finds the idea a group of images shares.", stage: 0, tool: "use_ability", needs: ["interpret", "readset"], say: "name the theme" },
        { id: "walltext", name: "Write wall text", does: "Writes the short text that introduces a group or labels one image.", stage: 0, tool: "use_ability", needs: ["theme"], say: "write wall text for these" },
        { id: "argue", name: "Make an argument", does: "Takes a position and picks the images that support it, and the ones that don’t.", stage: 0, tool: "use_ability", needs: ["theme", "movement"], say: "argue that machines have faces" },
      ] },
      { id: "present", name: "Present", does: "Shape it for people to see.", caps: [
        { id: "wall", name: "Lay out a wall", does: "Decides size, spacing and neighbours for a set of images.", stage: 0, tool: "use_ability", say: "lay out a wall about architecture" },
        { id: "audience", name: "Write for an audience", does: "Rewrites the same show for a student, a buyer or a child.", stage: 0, tool: "use_ability", needs: ["walltext"], say: "write this for a child" },
        { id: "media", name: "Mix media", does: "Works with video, sound and text as well as still images.", stage: 0, tool: "use_ability", needs: ["wall"], say: "find films about night" },
      ] },
    ],
  },
  {
    id: "research", key: "historian", name: "Research", mode: "seek", autonomy: "read-only",
    does: "Look beyond the archive, and check what is true.", rule: "Shows what it finds and where it came from. It can’t save.",
    areas: [
      { id: "lookout", name: "Search", does: "Reach the museums and Are.na.", caps: [
        { id: "museums", name: "Search the museums", does: "Searches every connected source and shows the finds beside the canvas.", stage: 0, tool: "search_outside", say: "search the museums for chairs" },
        { id: "channels", name: "Walk Are.na", does: "Opens the channels people made on a subject, and follows a picture or a channel to its neighbours.", stage: 0, tool: "use_ability", needs: ["museums"], say: "show Are.na channels about brutalism" },
        { id: "angles", name: "Try several angles", does: "Searches again with synonyms, movements and named artists, because a catalogue only matches its own words.", stage: 0, needs: ["museums"] },
        { id: "narrow", name: "Narrow the finds", does: "Refines by colour, light, period, kind or source.", stage: 0, needs: ["museums"] },
        { id: "fromimage", name: "Search from an image", does: "Finds where a picture comes from, starting with the picture.", stage: 0, tool: "use_ability", needs: ["museums"], say: "where is this from?" },
      ] },
      { id: "verify", name: "Verify", does: "Check before believing.", caps: [
        { id: "licence", name: "Read the licence", does: "Shows how each outside find may be used.", stage: 0 },
        { id: "maker", name: "Check who made it", does: "Confirms an artist with two sources before naming them.", stage: 0, tool: "use_ability", needs: ["licence"], say: "who made this?" },
        { id: "provenance", name: "Trace where it has been", does: "Follows a work’s owners and exhibitions, and says where the trail stops.", stage: 0, tool: "use_ability", needs: ["maker"], say: "trace where Hokusai’s Great Wave has been" },
      ] },
      { id: "context", name: "Context", does: "Put a work back in its world.", caps: [
        { id: "symbols", name: "Read the symbols", does: "Explains what the figures and objects stood for at the time.", stage: 0, tool: "use_ability", say: "read the symbols" },
        { id: "movement", name: "Place it in its time", does: "Says which movement or moment a work belongs to, and what it answered.", stage: 0, tool: "use_ability", say: "what movement is this?" },
        { id: "influence", name: "Trace influence", does: "Shows who looked at whom, and what they took.", stage: 0, tool: "use_ability", needs: ["movement"], say: "who influenced Nietzsche?" },
      ] },
      { id: "cite", name: "Cite", does: "Show where it came from.", caps: [
        { id: "source", name: "Link to the source", does: "Every outside find opens at the museum or channel it came from.", stage: 0 },
        { id: "citations", name: "Write the citations", does: "Makes a proper reference list for a group of images.", stage: 0, tool: "use_ability", needs: ["source"], say: "cite these" },
      ] },
    ],
  },
  {
    id: "catalogue", key: "archivist", name: "Catalogue", mode: "scan", autonomy: "proposes",
    does: "Name what a thing is, so it can be found again.", rule: "Never adds a keyterm by itself.",
    areas: [
      { id: "describe", name: "Describe", does: "Put what is there into words.", caps: [
        { id: "title", name: "Title and describe", does: "Writes a title and a plain description of what is visible.", stage: 0, full: true },
        { id: "ocr", name: "Read text in images", does: "Reads the words printed in a picture, so search can find them.", stage: 0, full: true },
        { id: "alt", name: "Write alt text", does: "Describes an image for someone who can’t see it.", stage: 0, tool: "use_ability", needs: ["title"], say: "write alt text for these" },
      ] },
      { id: "classify", name: "Classify", does: "File it under shared words.", caps: [
        { id: "keyterms", name: "Assign keyterms", does: "Files the work, period, material, subject, style and mood from a fixed list.", stage: 0, full: true },
        { id: "listtags", name: "List the keyterms", does: "Shows every keyterm on what you are looking at.", stage: 0, tool: "list_tags", say: "list the tags" },
        { id: "grow", name: "Propose a new keyterm", does: "Suggests a word when the list has none that fits. You decide.", stage: 0, tool: "use_ability", needs: ["keyterms"], say: "propose a new keyterm" },
      ] },
      { id: "check", name: "Check", does: "Keep the record honest.", caps: [
        { id: "doubles", name: "Find duplicates", does: "Finds the same image filed twice, and offers to remove the lesser copy.", stage: 0, full: true },
        { id: "ledger", name: "Keep a ledger", does: "Records what was done, in order.", stage: 0, say: "/ledger" },
        { id: "doubt", name: "Flag its own doubts", does: "Marks the entries it is least sure of, for you to look at first.", stage: 0, tool: "use_ability", needs: ["keyterms"], say: "flag your doubts" },
      ] },
      { id: "connect", name: "Connect", does: "Tie records to each other and the world.", caps: [
        { id: "authority", name: "Use shared artist records", does: "Links each artist to a public name record, so spellings stop mattering.", stage: 0, tool: "use_ability", say: "check the artists' names" },
        { id: "relate", name: "Link work to work", does: "Joins studies, versions, copies and series.", stage: 0, tool: "use_ability", needs: ["authority"], say: "link work to work" },
      ] },
    ],
  },
  {
    id: "file", key: "manager", name: "File", mode: "drop", autonomy: "proposes",
    does: "Put things where they belong, and keep them safe.", rule: "Waits for you to accept. Originals are never touched.",
    areas: [
      { id: "collect", name: "Collect", does: "Keep a group together.", caps: [
        { id: "folder", name: "Make a folder", does: "Proposes a named folder of what is showing.", stage: 0, full: true, tool: "propose_folder" },
        { id: "place", name: "Suggest where it goes", does: "Matches new images to the folders you already have.", stage: 0, full: true, tool: "use_ability", needs: ["folder"], say: "where should these go?" },
        { id: "acquire", name: "Bring in a find", does: "Adds a museum image to the archive, with its licence and source.", stage: 0, full: true, tool: "use_ability", needs: ["folder", "licence"], say: "add these finds" },
      ] },
      { id: "deliver", name: "Deliver", does: "Get it out of the archive.", caps: [
        { id: "disk", name: "Copy to disk", does: "Copies a folder to your computer as real files.", stage: 0, full: true },
        { id: "sheet", name: "Make a contact sheet", does: "Lays a folder out as a PDF to print or send.", stage: 0, tool: "use_ability", needs: ["disk"], say: "make a contact sheet about water" },
        { id: "publish", name: "Publish a page", does: "Turns a folder into a page people can visit.", stage: 0, tool: "use_ability", needs: ["sheet"], say: "make a page about water" },
      ] },
      { id: "protect", name: "Protect", does: "Make sure it lasts.", caps: [
        { id: "fixity", name: "Check files are intact", does: "Confirms no file has changed since it was added.", stage: 0, full: true, tool: "use_ability", say: "check the files are intact" },
        { id: "rights", name: "Track permissions", does: "Remembers what may be shown, where, and until when.", stage: 0, tool: "use_ability", needs: ["protect", "licence"], say: "check the permissions" },
      ] },
    ],
  },
];

/* what appears only when skills meet: each needs at least two of them */
const COMBOS: Omit<SkillNode, "kind">[] = [
  { id: "essay", name: "Visual essay", does: "A sequence of images with a written argument and its sources.", stage: 0, tool: "use_ability", needs: ["sequence", "walltext", "citations"], say: "make a visual essay about solitude" },
  { id: "attribution", name: "Settle an attribution", does: "Names an unknown maker from the image and the record, or says it can’t.", stage: 0, tool: "use_ability", needs: ["maker", "doubt", "authority"], say: "who could have made this?" },
  { id: "vocabulary", name: "A vocabulary that grows", does: "Finds new words in the titles and in what research turns up. You decide which join the list.", stage: 0, tool: "use_ability", needs: ["grow", "symbols"], say: "grow the vocabulary" },
  { id: "fillgap", name: "Fill a gap", does: "Notices what the archive lacks, finds it in a museum and offers to add it.", stage: 0, tool: "use_ability", needs: ["gaps", "angles", "acquire"], say: "fill a gap" },
  { id: "taste", name: "Learn your eye", does: "Learns from what you keep and what you turn down, and can explain what it learned.", stage: 0, tool: "use_ability", needs: ["critique", "folder", "ledger"], say: "learn my taste" },
  { id: "influencemap", name: "Map of influence", does: "Draws who shaped whom among the people in the archive, from public records.", stage: 0, tool: "use_ability", needs: ["influence", "relate", "alike"], say: "draw a map of influence" },
  { id: "exhibition", name: "Exhibition", does: "An argument, a wall, a text and a page, with what still needs permission.", stage: 0, tool: "use_ability", needs: ["argue", "pace", "wall", "publish", "rights"], say: "make an exhibition about people alone" },
];

export const NODES: SkillNode[] = [
  { id: "atlas", kind: "agent", name: "Atlas", does: "The one agent today. It holds all four skills, and asks before it saves.", stage: 0, needs: [] },
  ...SKILLS.flatMap((s): SkillNode[] => [
    { id: s.id, kind: "skill", name: s.name, does: s.does + " " + s.rule, stage: 0, needs: ["atlas"] },
    ...s.areas.flatMap((a): SkillNode[] => [
      { id: a.id, kind: "area", name: a.name, does: a.does, stage: Math.min(...a.caps.map((c) => c.stage)) as Stage, needs: [s.id] },
      ...a.caps.map((c): SkillNode => {
        /* a capability always hangs from something in its own area */
        const own = c.needs?.some((n) => n === a.id || a.caps.some((x) => x.id === n));
        return { ...c, kind: "capability", needs: own ? c.needs! : [a.id, ...(c.needs ?? [])] };
      }),
    ]),
  ]),
  ...COMBOS.map((c): SkillNode => ({ ...c, kind: "combination" })),
];
export const NODE = new Map(NODES.map((n) => [n.id, n]));

/** the skill each node belongs to; a combination belongs to none */
export const SKILL_OF: Record<string, SkillId> = Object.fromEntries(
  SKILLS.flatMap((s) => [[s.id, s.id], ...s.areas.flatMap((a) => [[a.id, s.id], ...a.caps.map((c) => [c.id, s.id])])]),
);
/** what a node leads to */
export const LEADS = new Map(NODES.map((n) => [n.id, NODES.filter((m) => m.needs.includes(n.id)).map((m) => m.id)]));

/** these, and everything they rest on */
export function withNeeds(ids: Iterable<string>): Set<string> {
  const out = new Set<string>(), todo = [...ids];
  while (todo.length) { const id = todo.pop()!; if (out.has(id) || !NODE.has(id)) continue; out.add(id); todo.push(...NODE.get(id)!.needs); }
  return out;
}
/** a plan without this one, or anything that rested on it */
export function without(plan: string[], id: string): string[] {
  return plan.filter((p) => !withNeeds([p]).has(id));
}
export const isAbility = (id: string) => ["capability", "combination"].includes(NODE.get(id)!.kind);

/* An agent is a role: a selection from the tree, with one reason to be separate. */
export type AgentDef = { id: string; name: string; does: string; why: string; state: "today" | "started" | "idea"; picks: string[] };
export const AGENTS: AgentDef[] = [
  { id: "atlas", name: "Atlas", state: "today", does: "Everything here.", why: "The one you talk to. It stays the only door.",
    picks: NODES.filter((n) => n.stage === 0).map((n) => n.id) },
  { id: "archivist", name: "Archivist", state: "started", does: "Works through the untagged images.", why: "Long, repetitive work that can run while you do something else.",
    picks: ["title", "ocr", "alt", "keyterms", "doubles", "doubt", "vocabulary"] },
  { id: "historian", name: "Historian", state: "idea", does: "Takes one question and comes back with sources.", why: "It reads far more than a chat should hold, and returns only the answer.",
    picks: ["angles", "narrow", "fromimage", "attribution", "citations", "movement", "symbols"] },
  { id: "curator", name: "Curator", state: "idea", does: "Builds a show from a brief.", why: "Works on one project for days, with its own brief and drafts.",
    picks: ["exhibition", "essay", "search", "filter", "alike"] },
  { id: "critic", name: "Critic", state: "idea", does: "Judges what the others made.", why: "Whoever made the work shouldn’t be the one to approve it.",
    picks: ["critique", "pair", "gaps", "doubt"] },
];
