/* The chat's "/" commands. The composer's menu and the documentation page
   (app/agents/docs) both read this list. */
export const COMMANDS = [
  { cmd: "/find", key: "find", label: "Find something", hint: "search the library, re-form the field", arch: "curate" },
  { cmd: "/artists", key: "pick:artist:auto", label: "Browse the artists", hint: "every artist, A to Z, with a search", arch: "curate" },
  { cmd: "/filter", key: "filter", label: "Filter by keyterm", hint: "a category, then a keyterm in it", arch: "curate" },
  { cmd: "/tags", key: "tags", label: "List the tags", hint: "every keyterm on the field, by kind", arch: "curate" },
  { cmd: "/sort", key: "sort", label: "Sort the canvas", hint: "by colour, light, period or kind", arch: "curate" },
  { cmd: "/tag", key: "tag", label: "Tag my new images", hint: "keyterms for the un-analyzed", arch: "catalogue" },
  { cmd: "/make", key: "make", label: "Make something", hint: "an essay, a show, a wall, a sheet, a page", arch: "curate" },
  { cmd: "/check", key: "check", label: "Check the records", hint: "doubts, names, permissions, files", arch: "catalogue" },
  { cmd: "/save", key: "save", label: "Save a folder", hint: "keep digital, mirror to disk, or both", arch: "file" },
  { cmd: "/skills", key: "tree", label: "Skill tree", hint: "what Atlas can do, and what could come next", arch: "atlas" },
  { cmd: "/ledger", key: "timeline", label: "Ledger", hint: "everything done, in order", arch: "atlas" },
];
