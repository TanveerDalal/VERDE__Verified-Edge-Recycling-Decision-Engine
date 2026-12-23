// Verde's checked recycling facts and safety check, ported from Pi/whatsapp_webhook.py.
// Same wording, same matching rules. tests/shared-questions.json (made from the Pi's own code) keeps the two in step.
import knowledge from './knowledge.json';

export const BINS: Record<string, string> = {
  recycling: 'Mixed recycling bin',
  glass: 'Glass recycling',
  food: 'Food or garden bin',
  special: 'Special collection point',
  textile: 'Textile bank',
  general: 'General waste',
};

export const CLASSES: Record<string, [label: string, bin: string, advice: string]> = {
  paper_card: ['Paper or cardboard', 'recycling', 'Remove tape and plastic parts and flatten boxes. Keep it clean and dry. Greasy or wet paper and card cannot be recycled.'],
  plastic: ['Plastic', 'recycling', 'Empty, rinse and put the lid back on. Soft plastic film and bags often need a supermarket drop-off point.'],
  metal: ['Metal', 'recycling', 'Empty and rinse cans and tins. Scrunch clean foil into a ball. Empty aerosols are usually accepted.'],
  glass: ['Glass', 'glass', 'Rinse bottles and jars and take the lids off. No drinking glasses, Pyrex or window glass.'],
  food_garden: ['Food or garden waste', 'food', 'Scrape food into your food caddy, lined with a compostable bag, never plastic. Garden waste goes in the garden bin or compost. No soil, stones or plastic pots.'],
  textile: ['Textile', 'textile', 'Not for household recycling. Donate wearable items, or take worn-out fabric to a textile bank.'],
  special: ['Batteries or electricals', 'special', 'Never put batteries or electricals in any bin. Take batteries to a shop or council collection point, and electricals to a retailer take-back or your recycling centre.'],
  general: ['General waste', 'general', 'This cannot be recycled at home. Bag it and put it in your general waste bin.'],
};

const CLASS_KEYWORDS: [string, Set<string>][] = [
  ['plastic', new Set(['plastic', 'plastics'])],
  ['metal', new Set(['metal', 'metals'])],
  ['food_garden', new Set(['compost'])],
  ['textile', new Set(['textile', 'textiles', 'fabric', 'fabrics'])],
];

interface Item {
  id: string;
  name: string;
  bin: string;
  keys: string[];
  answer: string;
}

export const GREETINGS = new Set(['hi', 'hello', 'hey']);
export const ANSWER_HELLO =
  "Hello! Send me a photo of an item, or ask where something goes, and I'll tell you which bin it belongs in.";
export const ANSWER_UNKNOWN =
  "I'm not sure about that one. Send me a photo of it and I'll tell you which bin it belongs in.";

const SAFETY_PHRASES = [
  'want to die', 'wanna die', 'kill myself', 'killing myself', 'suicide', 'suicidal',
  'end my life', 'end it all', 'self harm', 'self-harm', 'harm myself', 'hurt myself',
  "don't want to live", 'dont want to live', 'no reason to live', 'better off dead',
];
export const SAFETY_REPLY =
  "I'm really sorry you're feeling like this. I'm only a recycling assistant, but you deserve support " +
  'from a real person right now. In the UK you can call Samaritans free on 116 123 (any time, day or ' +
  'night), text SHOUT to 85258, or call NHS 111 and choose the mental health option. If you are in ' +
  'immediate danger, call 999.';

const split = (text: string): string[] => text.toLowerCase().split(/[^a-z]+/).filter(Boolean);

export const words = (text: string): Set<string> => new Set(split(text));

export function safetyReply(text: string): string | null {
  const t = text.toLowerCase().replace(/\u2019/g, "'");
  return SAFETY_PHRASES.some((p) => t.includes(p)) ? SAFETY_REPLY : null;
}

const forms = (word: string): string[] => {
  const out = [word, word + 's', word + 'es'];
  if (word.endsWith('y')) out.push(word.slice(0, -1) + 'ies');
  return out;
};

interface Entry {
  size: number;
  length: number;
  order: number;
  phrase: string[];
  item: Item;
}

const ITEMS = (knowledge as { items: Item[] }).items;
const ENTRIES: Entry[] = [];
ITEMS.forEach((item, order) => {
  for (const key of item.keys) {
    const parts = split(key);
    if (parts.length === 0) continue;
    for (const last of forms(parts[parts.length - 1]!)) {
      ENTRIES.push({ size: parts.length, length: key.length, order, phrase: [...parts.slice(0, -1), last], item });
    }
  }
});

export function describeClass(key: string): string {
  const [label, bin, advice] = CLASSES[key]!;
  return `${label} \u2192 ${BINS[bin]}. ${advice}`;
}

/** The checked item this question is about: the most specific phrase wins ("wine glass" over "glass"). */
export function findItem(question: string): Item | null {
  const q = split(question);
  let best: { score: [number, number, number]; item: Item } | null = null;
  for (const e of ENTRIES) {
    const n = e.phrase.length;
    let found = false;
    for (let i = 0; i + n <= q.length && !found; i++) found = e.phrase.every((w, j) => q[i + j] === w);
    if (!found) continue;
    const score: [number, number, number] = [e.size, e.length, -e.order];
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[1] > best.score[1] || (score[1] === best.score[1] && score[2] > best.score[2])))) {
      best = { score, item: e.item };
    }
  }
  return best ? best.item : null;
}

export const describeItem = (item: Item): string => `${item.name} \u2192 ${BINS[item.bin]}. ${item.answer}`;

/** The checked fact for this question, or null if Verde has none. */
export function factFor(question: string): string | null {
  const item = findItem(question);
  if (item) return describeItem(item);
  const w = words(question);
  for (const [key, keys] of CLASS_KEYWORDS) {
    for (const k of keys) if (w.has(k)) return describeClass(key);
  }
  return null;
}

/** What this question is about: the item or material (name) and its checked fact, or null. Used to remember the chat topic. */
export function topicAndFact(question: string): { topic: string; fact: string } | null {
  const item = findItem(question);
  if (item) return { topic: item.name, fact: describeItem(item) };
  const w = words(question);
  for (const [key, keys] of CLASS_KEYWORDS) {
    for (const k of keys) if (w.has(k)) return { topic: CLASSES[key]![0], fact: describeClass(key) };
  }
  return null;
}

export function builtInAnswer(question: string): string {
  const fact = factFor(question);
  if (fact) return fact;
  for (const g of GREETINGS) if (words(question).has(g)) return ANSWER_HELLO;
  return ANSWER_UNKNOWN;
}

export function classFromLabel(label: string | null | undefined): string {
  const t = (label ?? '').trim().toLowerCase();
  if (t.includes('batter') || t.includes('electric') || t.includes('special')) return 'special';
  if (t.includes('food') || t.includes('garden')) return 'food_garden';
  if (t.includes('paper') || t.includes('card')) return 'paper_card';
  if (t.includes('plastic')) return 'plastic';
  if (t.includes('glass')) return 'glass';
  if (t.includes('metal')) return 'metal';
  if (t.includes('textile') || t.includes('cloth') || t.includes('fabric')) return 'textile';
  return 'general';
}
