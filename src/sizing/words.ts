import type { CategoryId } from '@/domain/categories';
import type { FitSigns, FitWord } from './types';

/**
 * What a piece's own words say about how it fits. A wrong word moves the size and silence does not,
 * so anything that may be about something else, another garment, a mood, a pocket, is left out.
 *
 * On trousers, jeans and shorts `fit` is the room in seat and thigh. The waistband is what the label says, whatever the fit.
 * A leg on its own, straight, wide, tapered or barrel, is the shape below the thigh: it is in `heard` and never in `fit`.
 */

type Level = 'none' | 'low' | 'medium' | 'high';
type Words = { title: string; text: string };

/** Long enough for every list and product page so far. The end of a longer text is about washing and delivery. */
const LONGEST = 2000;
const LEGS: readonly CategoryId[] = ['trousers', 'jeans', 'shorts'];
const TOP_NOUN = "(?:t-?shirts?|tees?|tops?|henleys?|polos?|(?:over)?shirts?|shackets?|button-?(?:ups?|downs?)|sweaters?|jumpers?|cardigans?|hood(?:y|ies?)|sweatshirts?|pullovers?|crew(?:-?necks?)?|half-zips?|turtlenecks?|knits?|jackets?|(?:top|over|pea)?coats?|blazers?|puffers?|parkas?|vests?|gilets?|bombers?|tanks?)";
const LEG_NOUN = '(?:jeans?|trousers?|pants?|chinos?|joggers?|(?:sweat|track)pants?|(?:sweat|board)?shorts?(?![ -]sleeve)|bottoms|leggings)';

/** What may stand between "a" and "fit". One unknown word in between, and the phrase is not read. */
const DESCRIBES = [
  'slightly|semi|somewhat|rather|(?:a )?(?:bit|little|touch)|extra|super|ultra|very|more|just[ -]right',
  'skinny|slim(?:mer)?|trim(?:mer)?|fitted|muscle|snug|close(?:r)?|tight(?:er)?|narrow(?:er)?|tailored|athletic',
  'regular|standard|classic|traditional|normal|straight',
  'relaxed|loose(?:r)?|roomy|roomier|easy|easier|boxy|boxier|full(?:er)?|generous|wide(?:r)?|baggy|baggier|slouchy|over-?sized?',
  'cropped|taper(?:ed)?|barrel|balloon|flared?|boot-?cut|carrot|leg|mid-rise|high-rise|low-rise|dropped-shoulder|drop-shoulder|shoulder',
  'contemporary|modern|clean|cool|comfortable|comfort|flattering|timeless|signature|original|vintage|soft|neat|streamlined|effortless|versatile|structured',
].join('|');
const JOINED = '(?:[ -]|, (?:and |yet |but )?| and | yet | but | & |/)';
/** Looked for first, because it is quick. Only then is what stands in front of it read. */
const HEAD = /[ ,/-](fit(?:s|ting|ted)?|cuts?|silhouettes?|shape|profile|design|legs?)\b/gi;
const IN_FRONT = new RegExp(`(?:^|[^\\w-])((?:(?:${DESCRIBES})${JOINED}){1,7})$`, 'i');
/** "Fits slim in waist and hips", "the fit is boxy and a bit oversized". */
const SAYS = new RegExp(`\\b(?:(?:fits|runs?|(?:is|are|was) cut|(?:fit|cut|silhouette) (?:is|sits|feels|stays))(?: to be)? )((?:${DESCRIBES})(?:${JOINED}(?:${DESCRIBES})){0,4})(?![ -](?:fit|cut|silhouette|shape|leg))\\b`, 'gi');
/** "Relaxed in fit", "slim through the hip and thigh". */
const THROUGH = /\b((?:slightly |a (?:bit|little) )?(?:slim|tight|relaxed|loose|roomy|roomier|generous|easy|boxy))(?: \w+)? (?:through|in|across) (?:the )?(?:fit|cut|body|chest|torso|seat|hips?|thighs?|legs?)\b/gi;
const bareIn = (noun: string) => ({
  /** "This oversized hoodie" is the piece itself, and so is the one a sentence opens with. In the middle of one, "an oversized hoodie" may be any. */
  these: new RegExp(`(?:\\b(?:this|these)|(?:^|[.!:¦] )(?:an?|our)) ((?:(?:${DESCRIBES}),? ){1,4})(?:[\\w'’-]+ ){0,4}?(?:${noun}|style)\\b`, 'gi'),
  fitted: new RegExp(`\\b(fitted) (?:[\\w'’-]+ ){0,5}?${noun}\\b`, 'gi'),
  cropped: new RegExp(`\\b(?:slightly )?cropped (?:[\\w'’-]+ ){0,2}?(?:${noun}|fit|cut|length|body|silhouette|shape|legs?|hem|proportions?|style)\\b|\\bslightly cropped\\b|\\bcropped (?:at|through|in|and boxy)\\b`, 'i'),
  /** "Slim-fit joggers" in the text of a jacket. */
  other: new RegExp(`^(?:[ -](?!for |and |with |to |over |under |or )[\\w'’-]+)?[ -]${noun}\\b`, 'i'),
});
const IN_TOPS = bareIn(TOP_NOUN), IN_LEGS = bareIn(LEG_NOUN);
/** In a name these stand alone: "Slim Pacific Twill Shirt". What is oversized, loose or slim there may also be a part of the piece. */
const IN_NAME = /\brelaxed\b|\bloose\b(?![ -]?(?:legs?|ends|gauge|thread|knit|weave|stitch)\b)|\b(?:skinny|(?:semi[ -])?slim|over-?sized?|boxy|baggy|fitted|straight)\b(?![ -]?legs?\b)(?! (?:ends|gauge|thread|water|[\w-]+ (?:pockets?|hood|collar|logo|lapels?|cuffs?)|pockets?|hood|collar|logo|lapels?|cuffs?|check|plaid|stripes?|graphic|print|buttons?|patch|belt|strap)\b)/gi;
/** Athletic is a cut only where it stands with another cut, "Athletic Taper", or closes the name. Elsewhere it is for sports, or a gray. */
const ATHLETIC_NAME = /\b(?:fit \d athletic|athletic (?:fit|cut|slim|straight|taper(?:ed)?|(?:stretch-)?(?:cotton|twill|denim|corduroy))|athletic (?:[\w-]+ ){0,3}?(?:jeans?|denim|chinos?|trousers?))\b|[|,-] athletic$/i;
const LEG_SHAPE = /\b(?:straight|wide|tapered|barrel|balloon|flared?)[ -]legs?\b|\b(?:tapered|taper|wide|barrel|balloon|baggy|flared?|carrot)(?: leg)?[ -]fit\b|\b(?:barrel|balloon|baggy|boot-?cut|tapered)\b/gi;
const WIDE_LEG = /^(?:wide[ -]legs?|barrel|balloon|baggy)/i;

/** From here to the end of the sentence the text is about what to wear it with. */
const WORN_WITH = /((?:\b(?:(?:pair|team|throw|match|goes|looks)(?:s|es|ed|ing)?|(?:wear|style|layer) (?:it|them|this|these)|wear (?:open|loose)|worn)\b[^.;!?]{0,50}? (?:with|over|under|beneath|alongside)|\b(?:layer(?:s|ed|ing)?|wear) (?:[a-z]+ )?(?:over|under|beneath)|(?:^|[.!?-] )wear with))\b[^.;!?]*/gi;
/** Said of something this piece is not, or is only compared to. */
const NOT_THIS = /(?:\b(?:not|never|no(?!-)|without|less|than|unlike|nothing|neither|nor|rather|instead|whether|when|if|between|versus|vs|too|your|prefer|available in|comes? in|both|losing|want|compared (?:to|with))|n['’]t)\b[^.;:!?]{0,28}$/i;
const ONE_OF = /\b(?:slim|relaxed|regular|straight|athletic|classic|standard|skinny|tapered) or (?:a )?$/i;
/** A drawcord gives "an easy fit" and a cuff "a snug fit", on any piece. */
const BY_A_PART = /\b(?:waist\w*|cuffs?|draw\w+|elastic\w*|adjust\w*|hood|liner|velcro|straps?|fasteners?|ensur\w+|yoke)\b[^.;!?]{0,60}$/i;
const OF_A_PART = /^ (?:in|at|through|around) (?:the )?(?:\w+ )?(?:arms?|sleeves?|shoulders?|ankles?|calf|calves|knees?|bottom|hem|waist(?!,? (?:and )?hips)|cuffs?|lower)\b|^ (?:is |if )?(?:desired|preferred)\b/i;

const MIDDLE: Record<FitWord, FitWord> = { skinny: 'slim', slim: 'regular', regular: 'regular', relaxed: 'regular', oversized: 'relaxed' };
const SIDE: Record<FitWord, number> = { skinny: -2, slim: -1, regular: 0, relaxed: 1, oversized: 2 };

interface Read { fit: FitWord; /** Said outright, hinted at, or only "straight", which is the shape of any ordinary piece. */ weight: 2 | 1 | 0 }
/** What a run of words such as "relaxed, slightly oversized" comes to. Half a step, "semi-slim", is rounded to the ordinary side, because that moves the size less. */
function readWords(run: string, legs: boolean, head: string): Read | null {
  const words = run.toLowerCase().replace(/over-?sized?/g, 'oversized').replace(/drop(ped)?-shoulder/g, ' ').split(/[^a-z]+/).filter(Boolean);
  // The words right before "leg" are the shape of the leg. Only a slim or a loose leg says something about the thigh.
  const leg = /^leg/.test(head) ? words.length : words.lastIndexOf('leg');
  for (let i = leg - 1; i >= 0 && /^(?:straight|wide|wider|taper|tapered|narrow|narrower|barrel|balloon|flare|flared|classic|regular|full|generous|clean|easy|very|slightly|more)$/.test(words[i]!); i--) words[i] = '';
  const shape = /^(?:silhouette|shape|profile|design)/.test(head);
  // "Athletic slim" has room for the thigh in a slim leg. On legs that is neither.
  if (legs && words.includes('athletic') && words.includes('slim')) return null;
  const found: FitWord[] = [];
  let straight = false, weak = shape, tailored = false, half = false, very = false;
  for (const word of words) {
    let is: FitWord | null = null;
    if (/^(?:slightly|semi|somewhat|bit|little|touch)$/.test(word)) { half = true; continue; }
    if (/^(?:extra|super|ultra)$/.test(word)) { very = true; continue; }
    if (/^(?:more|slimmer|trimmer|closer|tighter|narrower|looser|roomier|easier|boxier|fuller|wider|baggier|easy|snug|close)$/.test(word)) weak = true;
    if (word === 'skinny') is = 'skinny';
    else if (word === 'slim') is = very ? 'skinny' : 'slim';
    else if (/^(?:slimmer|trim|trimmer|fitted|muscle|snug|closer?|tight|tighter|narrow|narrower)$/.test(word)) is = shape && /^close/.test(word) ? null : 'slim';
    else if (word === 'oversized' || (!legs && /^bagg/.test(word))) is = 'oversized';
    else if (/^(?:relaxed|loose|looser|roomy|roomier|boxy|boxier|slouchy|bagg\w+)$/.test(word)) is = 'relaxed';
    else if (/^(?:easy|easier|full|fuller|generous|wide|wider)$/.test(word)) is = shape && /^(?:eas|full)/.test(word) ? null : 'relaxed';
    // An athletic cut leaves room for the thigh, and on the chest it follows the body.
    else if (word === 'athletic') is = !legs ? 'slim' : words.includes('contemporary') ? null : 'relaxed';
    // A classic silhouette is praise, a classic fit is a cut.
    else if (/^(?:regular|standard|classic|traditional|normal)$/.test(word)) is = shape ? null : 'regular';
    else if (word === 'straight') straight = true;
    else if (word === 'tailored') tailored = !shape;
    if (is) found.push(half ? MIDDLE[is] : is);
    if (is && half) weak = true;
    if (is) half = very = false;
  }
  const sides = found.map((f) => SIDE[f]);
  const low = Math.min(0, ...sides), high = Math.max(0, ...sides);
  if (low < 0 && high > 0) return null;
  // "An easy tailored fit" is in the middle of the two.
  if (tailored && words.some((w) => /^eas/.test(w)) && high === 1 && found.length === 1) return { fit: 'regular', weight: 2 };
  if (low < 0 || high > 0) return { fit: found.find((f) => SIDE[f] === (low || high))!, weight: weak ? 1 : 2 };
  if (found.length) return { fit: 'regular', weight: weak ? 1 : 2 };
  if (straight) return { fit: 'regular', weight: 0 };
  // "Tailored barrel fit" is a kind of trousers.
  return tailored && !words.some((w) => /^(?:barrel|balloon|flared?|carrot|taper|tapered)$/.test(w)) ? { fit: 'slim', weight: 2 } : null;
}

const short = (phrase: string) => phrase.replace(/^[\s,/&-]+|[\s,/&-]+$/g, '').replace(/\s+/g, ' ').slice(0, 40);

/** Without one of these no sentence says anything about the cut beyond what stands before "fit". */
const CUT_WORD = /slim|skinny|fitted|trim|snug|tight|relaxed|loose|room|boxy|boxier|sized?|baggy|slouchy|generous|easy|regular|classic|straight/i;

interface Vote extends Read { said: string }
/** Every place in one text that describes the cut of this piece. */
function votesIn(text: string, legs: boolean, name: boolean): Vote[] {
  const votes: Vote[] = [];
  const nouns = legs ? IN_LEGS : IN_TOPS, others = legs ? IN_TOPS : IN_LEGS;
  const take = (start: number, end: number, run: string, head: string) => {
    const read = readWords(run, legs, head.toLowerCase());
    if (!read) return;
    if (!name) {
      const before = text.slice(Math.max(0, start - 72), start), after = text.slice(end, end + 48);
      if (/^fitting/i.test(head) && /^ (?:neck|collar|cuff|hood|sleeve|waist)/i.test(after)) return;
      if (NOT_THIS.test(before) || ONE_OF.test(before) || OF_A_PART.test(after) || others.other.test(after)) return;
      if (/\b(?:easy|snug|close|tailored|fitted|comfortable)\b/i.test(run) && (BY_A_PART.test(before) || / for an? $/i.test(before))) return;
    }
    votes.push({ ...read, said: short(text.slice(start, end)) });
  };
  for (const m of text.matchAll(HEAD)) {
    const at = m.index! + 1, from = Math.max(0, at - 90);
    const run = IN_FRONT.exec(text.slice(from, at))?.[1];
    if (run) take(at - run.length, at + m[1]!.length, run, m[1]!);
  }
  if (name) {
    const bare = [...text.matchAll(IN_NAME)].map((m) => m[0]).filter((w) => legs || !/straight/i.test(w));
    const athletic = legs ? ATHLETIC_NAME.exec(text)?.[0] : null;
    const read = votes.length ? null : readWords([...bare, athletic ? 'athletic' : ''].join(' '), legs, 'fit');
    if (read) votes.push({ ...read, said: short(athletic ?? bare.join(' ')) });
    return votes;
  }
  const phrase = (pattern: RegExp, run: (said: string) => string) => {
    for (const m of text.matchAll(pattern)) take(m.index!, m.index! + m[0].length, run(m[1]!), 'fit');
  };
  if (!CUT_WORD.test(text)) return votes;
  phrase(SAYS, (said) => (legs && /^wide/i.test(said) ? '' : said));
  phrase(THROUGH, (said) => `${said} more`);
  // These tailored trousers, this athletic short: a kind of piece and not a cut.
  phrase(nouns.these, (said) => said.replace(/\b(?:tailored|athletic|classic|traditional|standard|easy|regular)\b/gi, ''));
  if (/fitted/i.test(text)) phrase(nouns.fitted, (said) => said);
  return votes;
}

/** The name counts before the text, and what is said outright before a hint. Two different answers of the same weight cancel out. */
function fitIn({ title, text }: Words, legs: boolean): { fit: FitWord | null; heard: string[] } {
  const ranked = [...votesIn(title, legs, true).map((v) => ({ ...v, weight: v.weight ? v.weight + 2 : 0 })), ...(text ? votesIn(text, legs, false) : [])];
  const top = Math.max(-1, ...ranked.map((v) => v.weight));
  const best = ranked.filter((v) => v.weight === top);
  const said = [...new Set(best.map((v) => v.fit))];
  const shapes = legs ? [title, text].flatMap((t) => [...t.matchAll(LEG_SHAPE)].filter((m) => !NOT_THIS.test(t.slice(Math.max(0, m.index - 40), m.index))).map((m) => short(m[0]))) : [];
  let fit = said.length === 1 ? said[0]! : null;
  // What is oversized is called loose and relaxed too, and the other way around it is not.
  if (said.length === 2 && SIDE[said[0]!] * SIDE[said[1]!] > 0) fit = Math.abs(SIDE[said[0]!]) > Math.abs(SIDE[said[1]!]) ? said[0]! : said[1]!;
  // "Classic fit. Wide leg fit." is no ordinary pair of trousers.
  if (fit === 'regular' && shapes.some((s) => WIDE_LEG.test(s))) fit = null;
  return { fit, heard: [...best.map((v) => v.said), ...shapes.slice(0, 1)] };
}

function croppedIn({ title, text }: Words, legs: boolean): string | null {
  const named = /\b(?:slightly )?crop(?:ped)?\b|\b7\/8\b|\bankle[ -]length\b/i.exec(title);
  if (named && (legs || /crop/i.test(named[0]))) return named[0];
  const m = (legs ? IN_LEGS : IN_TOPS).cropped.exec(text) ?? (legs ? /\bankle[ -]length\b|\babove the ankle\b/i.exec(text) : null);
  return m && !NOT_THIS.test(text.slice(Math.max(0, m.index - 48), m.index)) && !/\b(?:look|sleeve|collar|favou?rite)\b/i.test(text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 8)) ? m[0] : null;
}

const A_BIT = '(?:(?:a (?:bit|little|touch)|slightly|very|quite|rather) )?';
const ENDS = '(?=\\s*(?:[.,;:!)–-]|so\\b|and\\b|we\\b|$))';
/** How the piece is, which holds for everyone who wears it. */
const RUNS: [RegExp, 1 | -1][] = [
  [new RegExp(`\\b(?:runs?|fits|comes? up|sizing is) ${A_BIT}(?:large|big)\\b${ENDS}`, 'i'), -1],
  [new RegExp(`\\b(?:runs?|fits|comes? up|sizing is) ${A_BIT}small\\b${ENDS}`, 'i'), 1],
];
/** What to do about it. */
const ORDER: [RegExp, 1 | -1][] = [
  [/\bsiz(?:e|ing) down\b|\b(?:one|1|a) (?:full )?size (?:down|smaller)\b/i, -1],
  [/\bsiz(?:e|ing) up\b|\b(?:one|1|a) (?:full )?size (?:up|larger|bigger)\b/i, 1],
];
const USUAL = /\btrue[ -]to[ -]size\b|\b(?:take|order|choose|pick|select|stick (?:to|with)|go (?:for|with)) your (?:usual|normal|regular|true) size\b/i;
/**
 * Advice for some and not for all: "Between sizes? Size down." speaks to a person between two sizes, "size up for a looser fit"
 * to someone who wants another fit than this one is made for. Taken for everyone it would move the others off their size.
 * "Size down for a regular fit" is for everyone, because it says what the label gives.
 */
const FOR_SOME = /\b(?:between|if|prefer\w*|some|women|may|might|could|want\w*|like|model|wearing)\b|\btry(?:ing)?\b|\b(?:for|get) (?:(?:an?|the|even|more|extra|slightly) ){0,3}(?:loos|room|slouch|relax|bagg|overs|slim|snug|tight|clos|fitted|comfort|eas|crop|layer)/i;

function adviceIn(all: string): { advice: -1 | 0 | 1 | null; said: string | null; sentence: string } {
  const found = new Map<-1 | 0 | 1, string>();
  let sentence = '';
  const read = (pattern: RegExp, is: -1 | 0 | 1, always: boolean) => {
    const m = pattern.exec(all);
    if (!m) return;
    const from = Math.max(0, m.index - 90), head = all.slice(from, m.index), tail = all.slice(m.index, m.index + 110);
    // A question right before it belongs to it: "Between sizes?"
    const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf(' - '), head.lastIndexOf('; '), head.lastIndexOf('¦'));
    const end = /[.!?;¦]|\s-\s/.exec(tail.slice(m[0].length));
    const around = head.slice(cut + 1) + tail.slice(0, m[0].length + (end?.index ?? 110));
    sentence ||= tail.slice(0, m[0].length + (end?.index ?? 110));
    if (/(?:\b(?:not|never|no need to|without)|n['’]t)\b[^.;!?]{0,14}$/i.test(head) || (!always && FOR_SOME.test(around))) return;
    found.set(is, m[0]);
  };
  for (const [pattern, is] of RUNS) read(pattern, is, true);
  for (const [pattern, is] of ORDER) read(pattern, is, false);
  read(USUAL, 0, true);
  const only = found.size === 1 ? [...found][0]! : null;
  return { advice: only?.[0] ?? null, said: only?.[1] ?? null, sentence };
}

const ELASTIC = 'elastane?|spandex|lycra|elastomultiester';
const SHARE = new RegExp(`(\\d{1,3}(?:[.,]\\d{1,2})?)\\s?%\\s?(?:[a-z][a-z™®-]*\\s){0,4}?(${ELASTIC}|cotton|linen|flax|wool|merino|cashmere|silk|polyester|polyamide|nylon|viscose|rayon|modal|lyocell|tencel|hemp|acrylic|alpaca|mohair|yak|cupro|acetate|triacetate|ramie|bamboo|polypropylene|leather)`, 'gi');
const SOME_ELASTIC = new RegExp(`\\b(?:${ELASTIC})\\b`, 'i');
const ELASTIC_SHARE = new RegExp(`[\\d.,]{1,5}\\s?%\\s?(?:${ELASTIC})`, 'i');
/** The share of elastane in the first cloth that is named, which is the outside. Null when the shares are not all there. */
function elasticIn(text: string): number | null {
  let total = 0, elastic = 0;
  for (const [, n, fibre] of text.matchAll(SHARE)) {
    const share = Number.parseFloat(n!.replace(',', '.'));
    total += share;
    // Elastomultiester is a polyester with a curl, a fifth as lively as elastane.
    if (/^(?:ela|spa|lyc)/i.test(fibre!)) elastic += /multi/i.test(fibre!) ? share / 5 : share;
    if (total >= 99.5) break;
  }
  return elastic > 0 || total >= 99.5 ? elastic : null;
}

/** Stretch in a waistband, a cuff or a lining is not stretch in the cloth. */
const STRETCH_PART = /\bstretch(?:y|able)?[ -](?:[\w-]+ )?(?:waist\w*|draw\w+|cuffs?|panels?|mesh|liner|lining|rib|hem|binding|inserts?|gussets?|yarn)\b|\bpower stretch® cuffs\b/gi;
const NO_STRETCH = /\b(?:non|no|zero|without)[ -]stretch\b|\bstretch-free\b|\brigid(?:,? [\w.-]+){0,3} (?:denim|selvedge|jeans?|canvas|cotton|fabric|duck|twill)\b|\brigid handfeel\b/i;
const RIGID_OTHER = /\b(?:than|typical|traditional|feeling|instead of|found in)\s(?:\w+\s)?$/i;
const A_LITTLE = /\b(?:hint|touch|bit|little|slight|slightest|subtle|subtly|minimal|low|just enough|right amount|comfort|mechanical|natural|some)(?: of)?(?: (?:added|natural|mechanical|2-way|two-way))?[ -]stretch(?:y)?\b|\b(?:a little|natural|just enough) give\b/i;
const CLEARLY = /\b(?:(?:4|four|2|two|bi|multi)[ -]?(?:way|directional)?[ -]stretch|high[ -]stretch|super[ -]?stretch|max(?:imum)? stretch|multidirectional stretch|stretchy|stretches both ways|stretch technology|(?:comfort|softness|durability|breathability)(?:,| and) stretch)\b/i;
const STRETCHES = /\b(?<!\b(?:to|or|will|would|can|may|and|every|not|next|last|long|final|home|good) )stretch(?:able)?\b(?! (?:out|through|marks?|your|just|goals)\b)/i;
const STRETCH_CLOTH = /^stretch[ -](?:cotton|linen|wool|nylon|denim|twill|poplin|canvas|corduroy|flannel|jersey|velvet|jeans?|chinos?|fabric|woven|knit)\b/i;
const SQUEEZES = /\bcompression (?:shorts?|tees?|t-?shirts?|shirts?|tights|fit|tops?|fabric)\b|\bcompressive (?:fit|feel|fabric)\b/i;

/** Workwear and denim call it flex and do not say how much. */
const FLEX = /\b(?:rugged|built-in|active|extreme|easy|fire) ?flex\b|\bflex™? (?:jeans?|denim|duck|canvas)\b|\blevi['’]s® flex\b/i;
const LINED = /\b\w{1,20}[- ]lin(?:ed|ing)\b/gi;
const SWEAT_CLOTH = /\b(?:sweat ?(?:shirt|pant|short)s?|hood(?:y|ies?)|fleece|terry|towelling|loopback|sherpa|velour)\b/i;
const JERSEY = /\b(?:jersey|interlock|piqu[eé]|slub|pima|supima)\b/i;
/** Ribs and loops, which open up when they are pulled. */
const OPEN_KNIT = /\b(?:sweaters?|jumpers?|cardigans?|knitted|knit|crochet|cable|turtle-?necks?|roll-?necks?|mock-?neck|merino|cashmere|lambswool|mohair|alpaca|wool|rib(?:bed)?|waffle|thermal|bouclé|intarsia)\b/i;
const OPEN_CLOTH = /\b(?:rib(?:bed)?|waffle|thermal|cable)[ -](?:knit|stitch|jersey|cotton)\b|\b(?:ribbed throughout|all-over rib\w*)\b/i;
const HIDE = /(?<!\bfaux )\b(?:leather|suede|nubuck|shearling|lambskin|calfskin|goatskin|sheepskin)\b(?![ -](?:patch|trim|tab|detail|logo|elbow|effect|look))/i;
const WOVEN = /\b(?:oxford|poplin|flannel|twill|chambray|denim|corduroy|seersucker|broadcloth|canvas|drill|satin|broderie|voile|gauze|tweed|melton|gabardine|moleskin|velvet|herringbone|ripstop|waxed|gore-tex|nylon|taffeta|cotton|linen|silk|viscose|rayon|lyocell|hemp|wool|cashmere|down|puffer|quilted|topcoat|overcoat|peacoat|trench)\b/i;
/** Cloths that trousers are made of without elastane. A cotton twill may well have some and not say so. */
const FIRM_TROUSERS = /\b(?:linen|wool|flannel|tweed|silk)\b/i;

/** The outside of a coat. "Padded denim hoodie jacket" is not made of sweatshirt. */
const SHELL = /\b(?:padded|puffers?|quilted|down|denim|trucker|nylon|shell|technical|waterproof|rain)\b/i;

type Cloth = 'open' | 'knit' | 'woven' | null;
function clothOf(category: CategoryId, { title, text }: Words): Cloth {
  const unlined = (s: string) => (/[- ]lin(?:ed|ing)/i.test(s) ? s.replace(LINED, ' ') : s);
  const name = unlined(title), about = unlined(text);
  if (category === 'jeans') return 'woven';
  if (/\b(?:waffle|thermal)\b/i.test(name)) return 'open';
  if (category === 'tshirt' || category === 'polo') {
    if (OPEN_KNIT.test(name.replace(/\brib\b.*$/i, ' ')) && !JERSEY.test(name)) return 'open';
    return OPEN_CLOTH.test(about) || /\bthis (?:[\w-]+ ){0,3}sweater\b|\bsweater[ -]knit\b/i.test(about) ? 'open' : 'knit';
  }
  if (category === 'knitwear') {
    // A training top may be anything. One that names its cotton or its wool is not that kind.
    if (/\b(?:UPF|performance|technical)\b/i.test(about) && !/\b(?:cotton|merino|wool|cashmere|viscose)\b/i.test(`${name} ${about}`)) return null;
    if (/\bknitted hood|\bcrochet\b/i.test(about)) return 'open';
    if (SWEAT_CLOTH.test(name) || (/\bcardigan\b/i.test(name) && /\bfleece\b/i.test(about))) return /\b(?:cashmere|merino|wool)\b/i.test(name) ? 'open' : 'knit';
    if (OPEN_KNIT.test(name)) return 'open';
    if (SWEAT_CLOTH.test(about)) return 'knit';
    return OPEN_KNIT.test(about) ? 'open' : JERSEY.test(`${name} ${about}`) ? 'knit' : null;
  }
  // Shirts, jackets and legs are woven unless they are called something else.
  if (HIDE.test(name)) return 'woven';
  if (/\b(?:faux|effect)\b/i.test(name)) return null;
  if (category === 'jacket' && SHELL.test(name)) return 'woven';
  if (/\bknitted (?:[\w-]+ ){0,3}(?:blazer|jacket|shirt)\b/i.test(about)) return 'open';
  if (SWEAT_CLOTH.test(name) || /\b(?:jersey|interlock|piqu[eé])\b/i.test(name)) return 'knit';
  if (/\b(?:knit(?:ted)?|crochet|waffle|sweater|cardigan)\b/i.test(name) && !/\bwarp knit\b/i.test(name)) return 'open';
  if (category === 'trousers' || category === 'shorts') {
    if (SWEAT_CLOTH.test(about) || /\bjersey\b/i.test(about)) return 'knit';
    return /\b(?:joggers?|track)\b/i.test(name) ? null : 'woven';
  }
  return 'woven';
}

/**
 * How far the cloth gives. Low is a T-shirt jersey that barely gives or denim with a little elastane, medium a rib, a sweater or
 * a cloth with enough elastane to feel it, high presses on the body. The store's word is sure, its share of elastane is worked out.
 */
function stretchIn(category: CategoryId, words: Words, composition: string): { stretch: FitSigns['stretch']; said: string | null } {
  const { title, text } = words;
  const all = `${title} ¦ ${text}`;
  let stated: Level | null = null, said: string | null = null;
  if (/stretch|rigid|compress| give\b/i.test(all)) {
    const cloth = all.replace(STRETCH_PART, ' ');
    const firm = NO_STRETCH.exec(cloth);
    const hear = (pattern: RegExp, level: Level) => {
      const m = stated ? null : pattern.exec(cloth);
      if (m) { stated = level; said = short(m[0]); }
    };
    if (firm && !(/^rigid/i.test(firm[0]) && RIGID_OTHER.test(cloth.slice(Math.max(0, firm.index - 24), firm.index)))) { stated = 'none'; said = short(firm[0]); }
    // The inside of a pair of running shorts presses, the pair does not.
    if (!/\b(?:inner|liner?|2-in-1)\b/i.test(all)) hear(SQUEEZES, 'high');
    hear(CLEARLY, 'medium');
    hear(A_LITTLE, 'low');
  }
  const stretches = stated ? null : /stretch/i.test(all) ? STRETCHES.exec(all.replace(STRETCH_PART, ' ')) : null;
  // A fabric field without percentages, "Virgin Wool", names all there is.
  const share = elasticIn(composition || text) ?? (composition && !/%|blend/i.test(composition) && !SOME_ELASTIC.test(composition) ? 0 : null);
  const kind = clothOf(category, words);
  const byShare: Level | null = share === null ? null
    : category !== 'jeans' && (share >= 20 || (share >= 16 && kind !== 'woven')) ? 'high'
    : share >= 3 ? 'medium'
    : kind === 'open' ? 'medium'
    : share > 0 || kind === 'knit' ? 'low'
    : kind === 'woven' ? 'none' : null;

  if (stretches) {
    // The store says it stretches and not how far, which the elastane does. Without any, only the weave gives.
    stated = share !== null && share < 3 ? 'low' : 'medium';
    said = short(STRETCH_CLOTH.exec(all.replace(STRETCH_PART, ' ').slice(stretches.index))?.[0] ?? stretches[0]);
  }
  if (stated) {
    // "A hint of stretch" with 5% elastane is a good deal more than a hint, and a rigid cloth has none.
    const doubt = share !== null && ((stated === 'low' && share >= 5) || (stated === 'none' && share > 0));
    return { stretch: { level: doubt ? byShare! : stated, sure: !doubt }, said };
  }
  if (byShare) {
    const elastic = ELASTIC_SHARE.exec(composition || text);
    return { stretch: { level: byShare, sure: false }, said: elastic ? short(elastic[0]) : null };
  }
  const named = SOME_ELASTIC.exec(text) ?? (/flex/i.test(all) ? FLEX.exec(all) : null);
  if (named) return { stretch: { level: 'low', sure: false }, said: short(named[0]) };
  const blend = /\bblend/i.test(title);
  const guess: Level | null = kind === 'open' ? 'medium'
    : kind === 'knit' ? (category === 'tshirt' || category === 'polo' ? (!blend && /\b(?:cotton|jersey|pima|supima|slub|piqu[eé]|linen|silk|terry|towelling|sweatshirt)\b/i.test(all) && !/\bcotton[ -](?:[a-z]+[ -])?blend/i.test(text) ? 'low' : null) : 'low')
    : kind === 'woven' && (HIDE.test(title) || (category === 'shirt' || category === 'jacket' ? WOVEN.test(all) : category !== 'jeans' && FIRM_TROUSERS.test(title))) ? 'none' : null;
  return { stretch: guess ? { level: guess, sure: false } : null, said: null };
}

/** Reads the words of one piece. Nothing in here looks at measurements, sizes or a person. */
export function fitSigns(p: { title: string; text?: string; composition?: string; category: CategoryId; brand?: string }): FitSigns {
  const legs = LEGS.includes(p.category);
  const plain = (s: string) => (/[‐‑–—]|\s\s|[^\S ]/.test(s) ? s.slice(0, LONGEST).replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ') : s.slice(0, LONGEST));
  let title = plain(p.title), text = plain(p.text ?? '');
  // Skinny Water Culture makes wide T-shirts.
  if (p.brand && p.brand.length > 3 && /slim|skinny|loose|relax|oversize|crop|straight|regular|standard|classic/i.test(p.brand)) {
    title = title.split(p.brand).join(' ');
    text = text.split(p.brand).join(' ');
  }
  text = text.replace(WORN_WITH, '$1');
  const sized = /siz|runs?|fits|comes? up/i.test(text) || /true to|runs/i.test(title) ? adviceIn(`${title} ¦ ${text}`) : null;
  // "Size up for a regular fit" is not a regular fit.
  const about = sized?.sentence ? text.replace(sized.sentence, ' ') : text;
  const cut = fitIn({ title, text: about }, legs);
  const cropped = croppedIn({ title, text: about }, legs);
  const { stretch, said } = stretchIn(p.category, { title, text }, p.composition ?? '');
  const heard = [...cut.heard, cropped, sized?.said, said].filter((w): w is string => !!w).map(short);
  return { fit: cut.fit, cropped: cropped !== null, advice: sized?.advice ?? null, stretch, heard: [...new Set(heard.map((h) => h.toLowerCase()))].map((h) => heard.find((x) => x.toLowerCase() === h)!).slice(0, 6) };
}
