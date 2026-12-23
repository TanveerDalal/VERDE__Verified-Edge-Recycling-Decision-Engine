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

export const HANDOFF_PHONE_MODE_REPLY =
  "Continuing from the app isn't ready in phone mode yet. Ask me your question here, or switch to Pi mode in the VERDE app.";

export const OTHER_TYPE_REPLY =
  'I can read text and photos. Send me a photo of an item, or ask where something goes.';

export const FAILED_REPLY = 'Sorry, something went wrong on my side. Please try again.';

/** "My scan: CODE" from the app's Continue on WhatsApp button (same shape as Pi/handoff.py). */
export const looksLikeScanCode = (text: string): boolean => /^\s*my\s+scan\s*[:\-]?\s*[a-z0-9]{4,10}\s*[.!]?\s*$/i.test(text);
