/* The chat's "/" commands. The composer's menu and the documentation page
   (app/agents/docs) both read this list. */
export const COMMANDS = [
  { cmd: "/find", key: "find", label: "Find something", hint: "search the library, re-form the field", arch: "curator" },
  { cmd: "/artists", key: "pick:artist:auto", label: "Browse the artists", hint: "every artist, A to Z, with a search", arch: "curator" },
  { cmd: "/filter", key: "filter", label: "Filter by keyterm", hint: "a category, then a keyterm in it", arch: "curator" },
  { cmd: "/tags", key: "tags", label: "List the tags", hint: "every keyterm on the field, by kind", arch: "curator" },
  { cmd: "/sort", key: "sort", label: "Sort the canvas", hint: "by colour, light, period or kind", arch: "curator" },
  { cmd: "/tag", key: "tag", label: "Tag my new images", hint: "keyterms for the un-analyzed", arch: "archivist" },
  { cmd: "/save", key: "save", label: "Save a folder", hint: "keep digital, mirror to disk, or both", arch: "media manager" },
  { cmd: "/ledger", key: "timeline", label: "Ledger", hint: "everything done, in order", arch: "atlas" },
];
