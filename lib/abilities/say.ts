/*
  Plain requests for an ability, recognised without a model, and how a key
  ("ability:essay:solitude") carries one. A request is only claimed when all of
  it is understood; anything else is Atlas's to work out.

    ability:<id>            on what is showing, or the open image
    ability:<id>:<topic>    on a subject, or a named person
    ability:<id>:@<value>   its one setting: who it is for, or which style
*/
import { NODE, SKILLS, SKILL_OF, withNeeds, type SkillId } from "../skills";

const SETTING: Record<string, string> = { audience: "audience", citations: "style", critique: "style", rights: "until" };
export function parseKey(key: string): { id: string; args: Record<string, unknown> } | null {
  const m = key.match(/^ability:([a-z]+)(?::([\s\S]+))?$/); if (!m) return null;
  return { id: m[1], args: !m[2] ? {} : m[2].startsWith("@") ? { [SETTING[m[1]] ?? "topic"]: m[2].slice(1) } : { topic: m[2] } };
}
/** how an ability's step is shown: its name, and whose skill it is */
export function abilityFace(id: string): { who: SkillId | "atlas"; mode: "forms" | "seek" | "scan" | "drop"; name: string } {
  const own = SKILL_OF[id] ?? [...withNeeds([id])].map((x) => SKILL_OF[x]).find(Boolean), s = SKILLS.find((x) => x.id === own);
  return { who: SKILL_OF[id] ?? "atlas", mode: s?.mode ?? "forms", name: NODE.get(id)?.name ?? id };
}

const G = "(?:make|write|build|create|put together|plan|design|draw|curate|do|give|show)(?: me)?";
const T = "(?:(?:all )?(?:of )?(?:these|this|those|them|it|that)(?: (?:images?|pictures?|ones?|group|set|works?|artists?))?|the (?:images?|pictures?|group|set|canvas|selection|archive|collection|library)|what(?:’|')?s showing|everything)";
const ON = "(?: (?:about|on|of|for|from|with|around)(?: " + T + "$)?(?: (.+))?)?";
const SAYS: [string, string][] = [
  ["exhibition", G + "(?: an?| the)? (?:exhibition|exhibit|show)" + ON],
  ["essay", G + "(?: an?| the)? (?:(?:visual|photo|picture|image) )?essay" + ON],
  ["theme", "(?:name|find|give me|what(?: is|'s))(?: the| a)? (?:shared |common )?theme" + ON],
  ["theme", "is there (?:a|any) (?:theme|thread|idea|connection)(?: .+)?"],
  ["theme", "what do (?:these|they|those)(?: images| pictures)? (?:share|have in common)"],
  ["sequence", "(?:put|arrange|order) " + T + " in(?:to)?(?: a| an)? (?:sequence|order)"],
  ["sequence", "(?:" + G + "(?: a| the)? sequence" + ON + "|sequence " + T + ")"],
  ["pace", "(?:set|work out|plan)(?: the| a)? pace" + ON],
  ["gaps", "(?:what(?: is|'s)|see what is|see what's|show(?: me)? what is|show(?: me)? what's) missing(?: here| (?:in|from) " + T + ")?"],
  ["gaps", "what (?:does|do) " + T + " lack"],
  ["fillgap", "fill (?:a|the|the first|this|that) gaps?" + ON], ["fillgap", "fill the (.+) gap"],
  ["readset", "read " + "(?:the group|the set|this group|this set|these|them|these images|the group together)"],
  ["critique", "(?:critique|" + G + " a critique of) " + T], ["critique", G + " a critique"],
  ["walltext", G + "(?: the| a| some)? (?:wall text|wall label|labels?|introduction)" + ON],
  ["argue", "argue(?: that| for)? (.+)"], ["argue", G + " an? (?:argument|case) (?:that|for|about) (.+)"],
  ["wall", "how (?:should|would|could|do) (?:i |we |you )?(?:hang )?" + T + "(?: hang| be hung)?(?: (?:in|on) (?:a|the) (?:room|wall|gallery))?"], ["wall", "(?:lay out|hang|" + G + ")(?: a| the)? (?:wall|hang)" + ON], ["wall", "(?:lay out|hang) " + T + "(?: on (?:a|the) wall)?"],
  ["media", "(?:find|add|get|show)(?: me)?(?: some)? (?:films?|videos?|sounds?|music|recordings?)(?: and (?:films?|videos?|sounds?|music|text))?(?: (?:about|for|on|of|to go with)(?: " + T + "$)?(?: (.+))?)?"], ["media", "mix media"],
  ["channels", "(?:" + G + "|find|browse|open|search|walk|look through)(?: the| some)? are\\.?na(?: channels?)?(?: (?:about|on|for|of|with|called))?(?: (.+))?"], ["channels", "(?:find|browse|open|show(?: me)?)(?: the| some)? channels? (?:about|on|for|of|called) (.+)"], ["channels", "(?:where else (?:is|was) )?(?:https?://)?(?:www\\.)?are\\.na/(\\S+?)(?: saved)?\\??"],
  ["fromimage", "where (?:is|does|did|was) (?:this|it)(?: image| picture| one)?(?: come)? from"], ["fromimage", "(?:find|what is|what's)(?: the)? source(?: of (?:this|it)(?: image| picture)?)?"], ["fromimage", "search from (?:this|the|an)(?: image| picture)?"],
  ["attribution", "(?:settle|work out)(?: the| an)? attribution(?: of " + T + ")?"], ["attribution", "who (?:could|might|may) have made (?:this|it)"],
  ["maker", "who (?:made|painted|took|designed|drew|photographed) (?:this|it)(?: image| picture| one)?"], ["maker", "check who made (?:this|it)"], ["maker", "(?:check|verify) (?:the )?(?:artist|maker) (.+)"],
  ["provenance", "(?:where has (?:this|it) been|trace where (?:this|it)(?: has|'s) been|trace (?:the|its|this one's) (?:provenance|past|history))"], ["provenance", "(?:(?:trace|show me|find) )?(?:the )?provenance of (.+)"], ["provenance", "trace where (.+) (?:has|have) been"],
  ["symbols", "(?:read|explain|show(?: me)?|what are)(?: the)? symbols(?: (?:in|of) " + T + ")?"], ["symbols", "what does (?:this|it)(?: image| picture)? (?:mean|symboli[sz]e|stand for)"],
  ["movement", "place (?:this|it|these) in (?:its|their) time"], ["movement", "(?:what|which) movement (?:is|does) (?:this|it)(?: from| belong to| part of)?"], ["movement", "(?:what|which) movement (?:is|was|does|did) (.+?)(?: part of| belong to| in| from)?"],
  ["influencemap", "(?:" + G + "(?: an?| the)? )?(?:map of influences?|influence map)" + ON], ["influencemap", "who (?:influenced|shaped) whom?"],
  ["influence", "who (?:influenced|shaped|inspired) (.+)"], ["influence", "(?:trace|show me)(?: the)? influences? (?:of|on) (.+)"], ["influence", "who did (.+) (?:influence|look to|look at|inspire|shape)"], ["influence", "trace (?:their|its|his|her) influence"],
  ["citations", "(?:cite " + T + "|(?:" + G + "(?: the| a)? )?(?:citations?|references|reference list|bibliography)" + ON + ")"],
  ["alt", "(?:" + G + "|add)(?: the| some)? alt[ -]?text" + ON],
  ["vocabulary", "(?:grow|build|extend)(?: the| our| a| my)? vocabulary"],
  ["grow", "(?:propose|suggest|" + G + ")(?: an?| some)?(?: new)? (?:keyterms?|key terms?)"],
  ["doubt", "(?:are there |do )?(?:any|which|what) records?(?: in here| here)? .*(?:wrong|off|doubtful|mistaken|suspicious).*"], ["doubt", "(?:flag|show|list)(?: me)?(?: your| its| the)?(?: own)? doubts"], ["doubt", "what are you (?:least |un)sure (?:of|about)"], ["doubt", "check the records?"],
  ["authority", "(?:check|link|use|match)(?: the)?(?: shared)? artists?'?s? (?:names|records)"], ["authority", "use shared artist records"],
  ["relate", "link work to work"], ["relate", "(?:link|find|show)(?: me)?(?: the)? (?:related works|versions|studies|copies and versions|studies and versions)"],
  ["place", "where (?:should|do|does) (?:these|this|it|they)(?: images?| one)? (?:go|belong)"], ["place", "suggest where (?:it|this|these|they) goe?s?"],
  ["acquire", "(?:add|bring in|keep)(?: the| these| this| those| all the)? finds?(?: to the archive)?"],
  ["sheet", "print " + T], ["sheet", "(?:" + G + "|print)(?: an?| the)? contact sheet" + ON],
  ["publish", "(?:publish " + T + "(?: as a page)?|publish a page" + ON + "|" + G + "(?: an?| the)? (?:web ?)?page" + ON + ")"],
  ["fixity", "(?:check|make sure)(?: that)?(?: all)?(?: the| my| our)? files(?: are)?(?: all)?(?: intact| ok| okay)?"], ["fixity", "are(?: all)?(?: the| my) files(?: all)? intact"],
  ["rights", "(?:am i|are we) allowed to .+"], ["rights", "(?:track|check|show(?: me)?|what are)(?: the)? (?:permissions|rights)(?: (?:of|for|on) " + T + ")?"], ["rights", "(?:what|which)(?: of these| ones| images)? (?:can|may) i (?:show|use|publish)"], ["rights", "(?:can|may) i (?:show|use|publish) (?:this|these|it|them)"],
  ["taste", "(?:learn my (?:eye|taste)|what(?: is|'s) my taste|what do i like|what have you learned about (?:me|my taste|my eye))"],
];
const RULES = SAYS.map(([id, r]) => [id, new RegExp("^(?:" + r + ")$")] as const);
const FOR: [RegExp, (m: RegExpMatchArray) => string][] = [
  [new RegExp("^(?:re)?write (?:this|it|that|the (?:text|show|wall text))? ?for (?:an? |the )?(.+)$"), (m) => "ability:audience:@" + m[1]],
  [new RegExp("^cite (?:" + T + ") in (chicago|mla|apa)(?: style)?$"), (m) => "ability:citations:@" + m[1].toUpperCase().replace("CHICAGO", "Chicago")],
  [new RegExp("^critique (?:" + T + ") (?:by|against|as|for) (.+)$"), (m) => "ability:critique:@" + m[1]],
];
const HERE = new RegExp("^" + T + "$");
/** t is folded: lower case, no accents, no closing full stop */
export function sayAbility(t: string): string | null {
  for (const [r, key] of FOR) { const m = t.match(r); if (m) return key(m); }
  for (const [id, r] of RULES) { const m = t.match(r); if (m) { const topic = m.slice(1).find(Boolean)?.trim(); return "ability:" + id + (topic && !HERE.test(topic) ? ":" + topic : ""); } }
  return null;
}
