// What Llama 3.2 1B on the phone is told, and how its answer is tidied up.
// A 1B model is small, so it is only ever asked to put ONE checked fact into friendly words.
// It gets one worked example first (small models copy a pattern much better than they follow rules),
// and a fact is only ever sent when it really answers the question, so there is no "not sure" option.

export const SYSTEM_PROMPT =
  'You are Verde, a friendly UK recycling helper. ' +
  'You are given a checked FACT and a QUESTION. ' +
  'Answer the question by rewording the FACT in two to four short, plain sentences. ' +
  'Keep the bin, how to prepare the item and any warning from the FACT. Use only what the FACT says.';

export function userPrompt(question: string, fact: string): string {
  return `FACT: ${fact}\nQUESTION: ${question.trim()}`;
}

const EXAMPLE_FACT =
  'Cardboard and boxes → Mixed recycling bin. Flatten it and take off tape, labels and any plastic packaging. Keep it dry, because wet or greasy card spoils the paper in the load.';
const EXAMPLE_QUESTION = 'What do I do with a cardboard box?';
const EXAMPLE_ANSWER =
  'A cardboard box goes in your mixed recycling bin. Flatten it and peel off any tape or plastic first. Keep it dry, because wet or greasy card spoils the rest of the load.';

/** The chat history the model starts every question from. */
export const INITIAL_MESSAGES = [
  { role: 'system' as const, content: SYSTEM_PROMPT },
  { role: 'user' as const, content: userPrompt(EXAMPLE_QUESTION, EXAMPLE_FACT) },
  { role: 'assistant' as const, content: EXAMPLE_ANSWER },
];

const MAX_CHARS = 600;
// A short "I'm not sure" is never right here: a fact is only sent when it answers the question.
const GIVES_UP = /\b(i['’]?m not sure|i am not sure|not sure|i don['’]?t know|i do not know|i can['’]?t help|cannot help)\b/i;

/** Trim the model's text. An empty or "not sure" answer becomes the checked fact, so nobody gets a useless reply. */
export function cleanAnswer(raw: string, fact: string): string {
  let text = (raw ?? '')
    .replace(/^\s*(assistant|verde|answer)\s*:\s*/i, '')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!text) return fact;
  if (text.length < 90 && GIVES_UP.test(text)) return fact;
  if (text.length > MAX_CHARS) {
    const cut = text.slice(0, MAX_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    text = end > 120 ? cut.slice(0, end + 1) : cut.trimEnd() + '…';
  }
  return text;
}
