/*
  What an ability hands back.

  Every ability in lib/abilities returns one Result: a sentence for the chat,
  and usually a Piece, which is the work itself (a theme, a sequence, a wall, a
  reference list). A Piece is plain data, so one component draws all of them
  (components/Piece.tsx), it travels in a link (/show), and it can be printed.
*/
import type { Candidate, SourceId2 } from "./web-types";

export type Work = { id: number; label?: string; text?: string; big?: boolean };
export type Hung = { id: number; x: number; y: number; w: number; h: number };
export type Media = { kind: "video" | "sound" | "text"; title: string; by?: string; year?: string; url: string; embed?: string; licence: string; why?: string };
export type Tie = { from: string; to: string; how: string; source?: string };

export type Block =
  | { is: "text"; head?: string; text: string }
  /** a row per point; ids shows the images it speaks about */
  | { is: "points"; head?: string; items: { text: string; sub?: string; ids?: number[]; url?: string }[] }
  /** images with words under them, in order */
  | { is: "works"; head?: string; items: Work[] }
  | { is: "table"; head?: string; cols: string[]; rows: string[][] }
  | { is: "refs"; head?: string; items: { text: string; url?: string }[] }
  /** centimetres, measured from the left end and the floor */
  | { is: "wall"; head?: string; walls: { width: number; height: number; items: Hung[] }[] }
  | { is: "ties"; head?: string; people: { name: string; here: number }[]; ties: Tie[] }
  | { is: "media"; head?: string; items: Media[] }
  /** keep or pass on each: what the person presses is what is learned */
  | { is: "choose"; head?: string; ids: number[]; ability: string }
  | { is: "finds"; head?: string; items: (Candidate & { why?: string })[] };

/** something the person can press under a piece */
export type Act =
  | { do: "run"; label: string; ability: string; args?: Record<string, unknown> }
  | { do: "show"; label: string; ids: number[]; ordered?: boolean }
  | { do: "copy"; label: string; text: string }
  | { do: "page"; label: string }
  | { do: "sheet"; label: string }
  | { do: "download"; label: string; name: string; text: string }
  /** a write: only the full build offers it, and only a press runs it */
  | { do: "save"; label: string; op: string; data: Record<string, unknown>; done?: string };

export type Piece = {
  ability: string;
  title: string;
  lead: string;
  blocks: Block[];
  acts: Act[];
  /** the images it is about, in its order */
  ids?: number[];
  ordered?: boolean;
  /** how it was checked, and what it could not be sure of */
  note?: string;
};

/** how to go on with an outside search without asking a model again */
export type More = { q: string; only: string; taken: number };

export type Step = { ability: string; detail: string; result: string; miss?: boolean };

export type Result = {
  reply: string;
  piece?: Piece;
  /** what the canvas should show */
  ids?: number[];
  ordered?: boolean;
  finds?: { query: string; items: Candidate[]; total?: number; more?: More };
  steps: Step[];
  /** it could not start: what it needs, and ways to give it */
  need?: { key: string; label: string; sub?: string }[];
};

export type Args = {
  /** what it should be about, in the person's words */
  topic?: string;
  /** an artist, or a work */
  name?: string;
  audience?: string;
  style?: string;
  /** images to work on, when they are not the ones showing */
  ids?: number[];
  image?: number;
  /** text to rework (Write for an audience) */
  text?: string;
  until?: string;
  where?: string;
  title?: string;
  /** images the person kept, and passed on */
  keep?: number[];
  pass?: number[];
};

export type Ctx = {
  /** what the canvas shows, in its order */
  field: number[];
  /** something narrowed it: a filter, a search, a result */
  narrowed: boolean;
  /** the image open beside the chat */
  open: number | null;
  /** a picture added to the message, as a data URL */
  picture?: string;
  /** the outside finds beside the canvas */
  table: Candidate[];
  sources: SourceId2[];
  args: Args;
  /** the public copy: it can look but not write */
  readOnly: boolean;
  steps: Step[];
};

export type Ability = (ctx: Ctx) => Promise<Result>;
