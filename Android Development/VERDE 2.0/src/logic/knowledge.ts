// Verde's checked UK recycling facts, found by matching words in the question.
// Used two ways: as the answer when Llama isn't available, and as the FACT we send
// to Llama with every question, so the model explains correct advice instead of guessing.
//
// The facts live in knowledge.json (about 40 everyday items: bin, how to prepare it, what to avoid, why).
// The Pi's WhatsApp webhook reads the same file (Pi/knowledge_uk.json), so keep the two copies identical.

import { BINS, BinId, CLASSES, WasteClass, WasteClassId } from './waste';
import data from './knowledge.json';

export interface KnowledgeItem {
  id: string;
  name: string;
  bin: BinId;
  keys: string[];
  answer: string;
}

export const ITEMS: KnowledgeItem[] = data.items as KnowledgeItem[];

/** Broad words ("plastic", "metal") for questions that name a material but no specific item. */
const CLASS_KEYWORDS: [WasteClassId, string[]][] = [
  ['plastic', ['plastic', 'plastics']],
  ['metal', ['metal', 'metals']],
  ['food_garden', ['compost']],
  ['textile', ['textile', 'textiles', 'fabric', 'fabrics']],
];

const GREETINGS = ['hi', 'hello', 'hey'];

export const ANSWER_HELLO = 'Hello! Ask me about any item, or tap the camera to scan it.';
export const ANSWER_UNKNOWN = "I'm not sure about that one. Scan it and I'll tell you which bin it belongs in.";

function wordList(text: string): string[] {
  return text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

function words(text: string): Set<string> {
  return new Set(wordList(text));
}

/** "bottle" -> bottle, bottles; "battery" -> battery, batteries; "box" -> box, boxes. */
function forms(word: string): string[] {
  const out = [word, word + 's', word + 'es'];
  if (word.endsWith('y')) out.push(word.slice(0, -1) + 'ies');
  return out;
}

interface Entry {
  item: KnowledgeItem;
  order: number;
  size: number; // how many words the phrase has: "wine glass" beats "glass"
  length: number; // tie-break: longer, more specific words win
  phrase: string[];
}

/** Every key phrase of every item, with plural forms of its last word, built once. */
const ENTRIES: Entry[] = [];
ITEMS.forEach((item, order) => {
  for (const key of item.keys) {
    const parts = wordList(key);
    if (parts.length === 0) continue;
    const head = parts.slice(0, -1);
    for (const last of forms(parts[parts.length - 1])) {
      ENTRIES.push({ item, order, size: parts.length, length: key.length, phrase: [...head, last] });
    }
  }
});

function containsPhrase(question: string[], phrase: string[]): boolean {
  for (let i = 0; i + phrase.length <= question.length; i++) {
    if (phrase.every((p, j) => question[i + j] === p)) return true;
  }
  return false;
}

/** The checked item this question is about: the most specific phrase wins ("wine glass" over "glass"). */
export function findItem(question: string): KnowledgeItem | null {
  const q = wordList(question);
  let best: Entry | null = null;
  for (const e of ENTRIES) {
    if (!containsPhrase(q, e.phrase)) continue;
    if (
      best === null ||
      e.size > best.size ||
      (e.size === best.size && e.length > best.length) ||
      (e.size === best.size && e.length === best.length && e.order < best.order)
    ) {
      best = e;
    }
  }
  return best ? best.item : null;
}

/** "Glass bottles and jars → Glass recycling. Empty and rinse it…" */
export function describeItem(item: KnowledgeItem): string {
  return `${item.name} → ${BINS[item.bin].label}. ${item.answer}`;
}

/** "Glass → Glass recycling. Rinse bottles and jars…" (the eight camera classes) */
export function describeClass(c: WasteClass): string {
  return `${c.label} → ${c.bin.label}. ${c.advice}`;
}

/** The checked fact for this question, or null if Verde has none (then Llama answers alone). */
export function factFor(question: string): string | null {
  const item = findItem(question);
  if (item) return describeItem(item);

  const w = words(question);
  const hit = CLASS_KEYWORDS.find(([, keys]) => keys.some((k) => w.has(k)));
  if (hit) return describeClass(CLASSES[hit[0]]);

  return null;
}

/** Built-in answer (no Llama): the fact, else a greeting, else "not sure". */
export function builtInAnswer(question: string): string {
  const fact = factFor(question);
  if (fact) return fact;
  const w = words(question);
  return GREETINGS.some((g) => w.has(g)) ? ANSWER_HELLO : ANSWER_UNKNOWN;
}
