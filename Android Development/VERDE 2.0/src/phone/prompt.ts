// What Llama 3.2 1B on the phone is told, and how its answer is tidied up.
// A 1B model is small, so it is only ever asked to put ONE checked fact into friendly words.

export const SYSTEM_PROMPT =
  'You are Verde, a friendly UK recycling helper. ' +
  'Answer using ONLY the CHECKED FACT you are given. Do not add anything that is not in it. ' +
  'Reply in one to three short, plain sentences. ' +
  "If the fact does not answer the question, say you're not sure.";

export function userPrompt(question: string, fact: string): string {
  return `CHECKED FACT: ${fact}\n\nQUESTION: ${question.trim()}`;
}

const MAX_CHARS = 600;

/** Trim the model's text. An empty answer becomes the checked fact, so nobody gets a blank reply. */
export function cleanAnswer(raw: string, fact: string): string {
  let text = (raw ?? '')
    .replace(/^\s*(assistant|verde)\s*:\s*/i, '')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!text) return fact;
  if (text.length > MAX_CHARS) {
    const cut = text.slice(0, MAX_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    text = end > 120 ? cut.slice(0, end + 1) : cut.trimEnd() + '…';
  }
  return text;
}