// Verde's checked UK recycling facts, found by keywords in the question.
// Used two ways: as the answer when Llama isn't available, and as the FACT we send
// to Llama with every question, so the model explains correct advice instead of guessing.

import { CLASSES, WasteClass, WasteClassId } from './waste';

/** Special items first, so "pizza box" isn't answered as plain cardboard. */
const SPECIAL_ANSWERS: { keys: string[]; answer: string }[] = [
  {
    keys: ['battery', 'batteries'],
    answer:
      'Never put batteries in a bin, they can start fires. Take them to a battery drop-off point; most supermarkets have one.',
  },
  {
    keys: ['pizza'],
    answer: 'Only the clean parts. Tear off the greasy bits for food or general waste, then recycle the clean lid.',
  },
  {
    keys: ['coffee', 'cup', 'cups'],
    answer:
      'Most takeaway cups have a plastic lining, so they need a cup recycling point, not your home bin. The plastic lid can usually go in recycling.',
  },
  {
    keys: ['crisp', 'crisps', 'wrapper', 'wrappers'],
    answer: 'Not in most household recycling. Many supermarkets have soft-plastic drop-off points instead.',
  },
  {
    keys: ['phone', 'charger', 'cable', 'cables', 'electronics', 'laptop'],
    answer:
      "Electronics and cables shouldn't go in any bin. Take them to a household recycling centre or an electrical drop-off point.",
  },
];

const CLASS_KEYWORDS: [WasteClassId, string[]][] = [
  ['paper_card', ['cardboard', 'box', 'boxes', 'carton', 'paper', 'newspaper', 'magazine', 'envelope', 'envelopes']],
  ['plastic', ['plastic', 'bottle', 'bottles', 'tub', 'tubs', 'tray', 'trays']],
  ['metal', ['metal', 'can', 'cans', 'tin', 'tins', 'foil', 'aerosol']],
  ['glass', ['glass', 'jar', 'jars']],
  [
    'food_garden',
    ['food', 'peel', 'peels', 'leftovers', 'banana', 'apple', 'garden', 'grass', 'leaves', 'plant', 'plants', 'branches'],
  ],
  ['textile', ['clothes', 'textile', 'textiles', 'fabric', 'shoes', 'towel']],
];

const GREETINGS = ['hi', 'hello', 'hey'];

export const ANSWER_HELLO = 'Hello! Ask me about any item, or tap the camera to scan it.';
export const ANSWER_UNKNOWN = "I'm not sure about that one. Scan it and I'll tell you which bin it belongs in.";

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z]+/).filter(Boolean));
}

/** "Glass → Glass recycling. Rinse bottles and jars…" */
export function describeClass(c: WasteClass): string {
  return `${c.label} → ${c.bin.label}. ${c.advice}`;
}

/** The checked fact for this question, or null if Verde has none (then Llama answers alone). */
export function factFor(question: string): string | null {
  const w = words(question);

  const special = SPECIAL_ANSWERS.find((s) => s.keys.some((k) => w.has(k)));
  if (special) return special.answer;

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