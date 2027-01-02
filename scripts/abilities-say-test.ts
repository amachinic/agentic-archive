/* Plain requests that name an ability, and ones that must not.  npx tsx scripts/abilities-say-test.ts */
import { resolveTask } from "../lib/tasks";
import { ABILITIES } from "../lib/abilities";
import { NODES } from "../lib/skills";
import { TAXONOMY } from "../lib/taxonomy";
const terms = [...Object.entries(TAXONOMY).flatMap(([kind, v]) => (v as readonly string[]).map((name) => ({ name, kind, count: 3 }))), ...["rene magritte", "rainer maria rilke", "auguste rodin", "hokusai"].map((name) => ({ name, kind: "artist", count: 3 }))];
const ctx = { terms, narrowed: false, selected: null };
const YES: [string, string][] = [
  ["Make a visual essay about solitude", "essay:solitude"], ["make an essay from these", "essay"], ["Can you make me an exhibition about machines and bodies?", "exhibition:machines and bodies"],
  ["name the theme", "theme"], ["what do these share?", "theme"], ["put these in sequence", "sequence"], ["Set the pace", "pace"], ["what is missing?", "gaps"], ["what's missing from the archive", "gaps"], ["what does the archive lack", "gaps"],
  ["read the group", "readset"], ["critique these", "critique"], ["critique this as a typographer", "critique:@a typographer"], ["write wall text for these", "walltext"], ["write the wall text about grief", "walltext:grief"],
  ["argue that the grid is a cage", "argue:the grid is a cage"], ["lay out a wall", "wall"], ["lay out a wall about architecture", "wall:architecture"], ["write this for a child", "audience:@child"], ["find films about night", "media:night"],
  ["show Are.na channels about brutalism", "channels:brutalism"], ["open the are.na channel sentimental-brutalism", "channels:sentimental-brutalism"], ["where is this from?", "fromimage"], ["who made this?", "maker"], ["trace where this has been", "provenance"], ["read the symbols", "symbols"], ["what does this mean", "symbols"], ["what movement is this", "movement"],
  ["who influenced rilke", "influence:rilke"], ["who influenced whom", "influencemap"], ["draw a map of influence", "influencemap"], ["cite these", "citations"], ["cite these in MLA", "citations:@MLA"], ["write the citations", "citations"],
  ["write alt text", "alt"], ["write alt text for these", "alt"], ["propose a new keyterm", "grow"], ["flag your doubts", "doubt"], ["check the records", "doubt"], ["check the artists' names", "authority"], ["link work to work", "relate"],
  ["where should these go", "place"], ["add these finds", "acquire"], ["make a contact sheet", "sheet"], ["make a contact sheet of rodin", "sheet:rodin"], ["publish these as a page", "publish"], ["make a page about water", "publish:water"],
  ["check the files are intact", "fixity"], ["can I use these?", "rights"], ["check the permissions", "rights"], ["fill a gap", "fillgap"], ["fill the newsprint gap", "fillgap:newsprint"], ["learn my taste", "taste"], ["who could have made this", "attribution"], ["grow the vocabulary", "vocabulary"],
];
const NO = ["lonely figures at night", "posters by rilke about war", "works by rilke", "search the museums for chairs", "sort by colour", "list the tags", "filter by artist", "show me everything", "more like this", "show me portraits", "find windows", "show me the sea", "what can you do", "make a folder of these", "make it darker", "write a poem", "who are you", "show the posters from the 1920s"];
let bad = 0;
for (const [q, want] of YES) { const got = resolveTask(q, ctx); if (got !== "ability:" + want) { bad++; console.log("✗", q, "→", got, "wanted", want); } }
for (const q of NO) { const got = resolveTask(q, ctx); if (got?.startsWith("ability:")) { bad++; console.log("✗", q, "→", got); } }
/* every ability can be reached by saying something */
const reach = new Set(YES.map(([, k]) => k.split(":")[0]));
for (const id of Object.keys(ABILITIES)) if (!reach.has(id)) { bad++; console.log("✗ nothing says", id); }
for (const n of NODES) if (n.say && ABILITIES[n.id] && !resolveTask(n.say, ctx)?.startsWith("ability:" + n.id)) { bad++; console.log("✗ its own example misses:", n.id, n.say, resolveTask(n.say, ctx)); }
console.log(bad ? bad + " wrong" : "all " + (YES.length + NO.length) + " phrases right, all " + Object.keys(ABILITIES).length + " abilities reachable"); process.exit(bad ? 1 : 0);
