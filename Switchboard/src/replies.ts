// Every message Verde sends from the switchboard itself. Plain, honest, and the same wording the Pi uses where they overlap.

export const PHONE_FOOTER = '\n\n\u{1F4F1} Llama 3.2 1B, running on your phone';

export const NOT_CONNECTED_REPLY =
  "Verde's phone isn't connected right now. Open the VERDE app, or switch to Pi mode in the app.";

export const TIMEOUT_NOTE =
  "\u{1F4F1} Phone mode is on, but your phone didn't answer in time. Open the VERDE app and keep it on screen. This is the checked answer.";

export const SCAN_TIMEOUT_REPLY =
  "\u{1F4F1} Phone mode is on, but your phone didn't scan the photo in time. Open the VERDE app and keep it on screen, then send the photo again.";

export const SCAN_FAILED_REPLY =
  "\u{1F4F1} Your phone couldn't scan that photo. Open the VERDE app and wait for the scan model to finish loading, then send it again.";

export const PHOTO_FORMAT_REPLY = 'I can only read normal photos. Please send it as a photo, not a file.';
export const PHOTO_TOO_BIG_REPLY = 'That photo is too big for me. Please send a smaller one.';
export const PHOTO_DOWNLOAD_REPLY = "I couldn't download that photo from WhatsApp. Please send it again.";

export const BAD_CODE_REPLY =
  "That scan code didn't work. It may have been used already, or it ran out (they last 30 minutes). Please press the WhatsApp button in the VERDE app again.";
export const TOO_MANY_CODES_REPLY = 'Too many tries. Please wait a few minutes, then press the WhatsApp button in the VERDE app again.';
export const HANDOFF_SCAN_FOOTER = '\u{1F4F1} Scanned in the VERDE app on your phone, delivered by the switchboard';

/** The message that picks up a chat from the app, like the Pi's. */
export const chatPickedUp = (lastAnswer: string | null): string =>
  'Picked up your chat from the VERDE app.' +
  (lastAnswer ? `\n\nMy last answer was:\n${lastAnswer.slice(0, 600)}` : '') +
  '\n\nWhat would you like to ask next?';

export const OTHER_TYPE_REPLY =
  'I can read text and photos. Send me a photo of an item, or ask where something goes.';

export const FAILED_REPLY = 'Sorry, something went wrong on my side. Please try again.';
