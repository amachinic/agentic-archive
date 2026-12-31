# The chat's task map

Each task has a component that suits it. A message the map understands whole goes
straight to that component; everything else goes to the agent, which has the same
components as tools. The rules live in `lib/tasks.ts`; buttons, `/` commands and typed
sentences all use the same keys.

| The task | Said as | What it reads first | Component | What the canvas does | What it offers next |
|---|---|---|---|---|---|
| Find, not sure what | `/find`, "Find something" | how many values each category holds | six ways in, with counts | nothing yet | the picker you choose |
| Find by artist | "search artist", `/artists` | what already narrows the canvas | **picker**: search box, A to Z, counts | nothing until you choose | |
| One artist's work | "rilke", "works by Rilke", a row in the picker | the artist's images | count, kinds of work, **thumbnails** | that artist only, all in sight | another artist, narrow, sort, similar, museums |
| Browse a category | "browse by mood", "what periods are there" | same as artist | the same picker; short lists drop the A to Z | nothing until you choose | |
| Narrow what is showing | "Narrow by …", `/filter` | which category divides this set best | picker, opened on "In these 126" | keeps the other filters, replaces its own category | from the new set |
| More like this | "more like this" with an image open | the open image: looks, then shared keyterms | thumbnails, closest first | that image and its matches | sort, narrow |
| Sort | "sort by colour", `/sort` | how many are showing, the current sort | the four orders, minus the one in use | a grid, top to bottom | |
| See the tags | "list the tags", `/tags` | the images showing | tag list | nothing; tap a tag to narrow | |
| Start over | "show everything again", "reset" | | | clears filters, search, sort and results | find, artists, filter, sort |
| Go back | the arrow beside any request | the canvas as it stood before that request | | canvas **and** filters return; the words go back in the box | "Bring back" |
| Match an image | +, paste or drop, with or without words | the image, any keyterm said with it | image chip, then thumbnails | the closest: by look in the full build, by colour on the public copy | similar, sort |
| See what Atlas can do | `/skills` | what works, what is next | the skill tree, over the canvas | nothing | "Try", which puts the words in the box unsent |
| See what was done | `/ledger` | the session's record | the ledger, in order | nothing | |
| Stop | the square, or Escape | | | nothing more lands | |
| A description | "lonely figures at night" | the images showing, the filters, the open image | agent, task card, then thumbnails | what it found | from the set; "show all N, without the filters" if filters hid some; "search the whole library" if a filter left nothing |
| Outside sources | "search the Met for …" | connected sources | light table, refine block | nothing | refine, pull more |
| File, tag, clean up | `/save`, `/tag`, duplicates | the images showing | proposal card, accept or reject | nothing until you accept | not offered on the read-only copy |

The larger jobs are abilities: one tool for the model (`use_ability`), and the same keys for
buttons and plain phrases (`ability:<id>`, `ability:<id>:<topic>`, `ability:<id>:@<setting>`).

| Said as | What happens |
|---|---|
| "make a visual essay about solitude" | the phrase is known whole (`lib/abilities/say.ts`), so the ability runs at once; no model decides whether to |
| "turn this into something I can show my students" | the model picks the ability |
| a button on a card | the next ability, on the same images |
| `/make`, `/check` | the common ones, to choose from |
| "where is this from?" with a picture added | the picture itself is sent, at most 1024 px |

Each ability is a function in `lib/abilities/`, listed in `index.ts` under its id from
`lib/skills.ts`. It hands back a sentence, a **piece** (`types.ts`) and the images to show. One
component draws every piece, in the chat and on `/show`, where the whole piece travels in the
link. Nothing is written until a button is pressed: that goes to `/api/abilities/save`, which
the public copy refuses.

## How a turn reads

Your request is a bubble. Under it one ATLAS holds the whole answer: the task card (one line,
opening onto every step), a quiet line for what each step came to, then the answer in full
white. A line joins each ATLAS to the next, with a square beside each: it pulses while Atlas
works and is green once work is done. The line is there at once; only the words move, swept in
line by line, and the buttons wait for them (`components/ChatTimeline.tsx`).

## Rules

1. **Recognise whole or not at all.** "Works by Rilke" is the map's. "Posters by Rilke about
   war" is the agent's. A half-understood sentence answered confidently is the worst case.
2. **A count is a promise.** The number on a row is the number of images you get. Lists opened
   on a narrowed canvas count within it, so no row leads to nothing.
3. **Show the answer where it was asked.** Results appear as thumbnails in the chat as well as
   on the canvas, and up to 60 results are framed in the space the panels leave free.
4. **Next moves come from the set.** Sorting needs more than three images; "narrow by" names the
   category that divides this set best; saving is never offered where nothing can be saved.
5. **One set of next moves at a time.** While a picker or a choice is open, the row above the
   composer steps aside.

Checked by `scripts/task-map-test.mjs` (sentences and every artist's name) and
`scripts/task-flows-test.mjs` (the whole flow in a browser). The abilities have three:
`abilities-say-test.ts` (what is said), `abilities-save-test.ts` (every write, on a throwaway
copy) and `abilities-chat-test.mjs` (the cards and the page, in a browser). The skill tree has its own,
`scripts/skill-tree-test.mjs`.
