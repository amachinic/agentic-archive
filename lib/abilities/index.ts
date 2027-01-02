/* Every ability built on this layer, by its id in lib/skills.ts. */
import type { Ability } from "./types";
import * as curate from "./curate";
import * as research from "./research";
import * as catalogue from "./catalogue";
import * as file from "./file";
import * as together from "./together";
import { channels } from "./channels";

export const ABILITIES: Record<string, Ability> = {
  gaps: curate.gaps, sequence: curate.sequence, pace: curate.pace, readset: curate.readset, critique: curate.critique, theme: curate.theme, walltext: curate.walltext, argue: curate.argue, wall: curate.wall, audience: curate.audience, media: curate.media,
  fromimage: research.fromimage, maker: research.maker, provenance: research.provenance, symbols: research.symbols, movement: research.movement, influence: research.influence, citations: research.citations, channels: channels,
  alt: catalogue.alt, grow: catalogue.grow, doubt: catalogue.doubt, authority: catalogue.authority, relate: catalogue.relate,
  place: file.place, acquire: file.acquire, sheet: file.sheet, publish: file.publish, fixity: file.fixity, rights: file.rights,
  essay: together.essay, attribution: together.attribution, vocabulary: together.vocabulary, fillgap: together.fillgap, taste: together.taste, influencemap: together.influencemap, exhibition: together.exhibition,
};
