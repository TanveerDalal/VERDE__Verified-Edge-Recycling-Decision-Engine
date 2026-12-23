# VERDE switchboard (SCRUM-31)

The public front door for WhatsApp, running on Cloudflare Workers (free plan). Meta's webhook calls land here, not on the
Raspberry Pi. The VERDE app chooses which side answers, and the two sides never stand in for each other.

| Mode  | What happens to a WhatsApp message | Needs |
| ----- | ---------------------------------- | ----- |
| `pi`    | Meta's signature is checked, then the call is passed to the Pi bot unchanged. | The Pi and its tunnel. The phone can be off. |
| `phone` | Checked here: safety words, then Verde's checked recycling facts. The phone's Llama 3.2 1B rewrites the answer and the Worker sends it. | The phone online with the app open. The Pi can be off. |

If the chosen side is down, the person is told so in WhatsApp (and the app shows it). Nothing falls back to the other side.
In phone mode, if the phone connects but takes longer than 60 seconds, the person gets the checked answer with a note saying so.

Photos in phone mode: the Worker fetches the picture from Meta with its own token (normal JPEG photos up to 3 MB), passes it
straight to the phone over the live line, and the scan model on the phone works out the item. The Worker writes the reply in the
same layout as the Pi's and ends it with "Scanned by the VERDE scan model, running on your phone". If the phone is not connected,
is too slow (60 seconds) or its scan model is not ready, the person is told that; the photo is never sent to the Pi.

Continue on WhatsApp in phone mode: the app sends the scan (photo and answer) or the Ask chat to `POST /api/handoff` and gets a
six-character one-time code back. The person sends "My scan: CODE" on WhatsApp, the Worker replies with the photo and the answer
(or picks up the chat), and the handoff is deleted at that moment. A code that is never used is deleted after 30 minutes, by an
alarm, whether or not anyone asks. At most 10 wait at once, and five wrong codes from one number pause that number for 10 minutes.
Verde also remembers what the chat is about (the item and its checked fact, never the messages) for two quiet hours, so a
follow-up like "what about the lid?" makes sense.

## What it never does
- Never stores message text or phone numbers. A photo sent on WhatsApp only passes through while it is handed to the phone. The only things kept are
  the mode, the last 200 message ids (so Meta's retries are not answered twice), up to 20 questions or photos that are waiting
  for the phone (just who to answer, never the picture; deleted when answered or timed out), and, for "Continue on WhatsApp",
  up to 10 scans or chats the app handed over. Those can include a photo the person chose to send. They are held for 30 minutes at
  most and deleted the moment the code is used. The chat topic (item and checked fact, no messages) is kept for two quiet hours.
- Never accepts an unsigned or wrongly signed call from Meta, or an app call without the device key.
- Never keeps secrets in this repo. They are set with `npx wrangler secret put NAME` and live only in Cloudflare.
- The log only has lines like `forward to pi: HTTP 200`. Never message text or numbers.

## Secrets (type them yourself, never paste them in chat)
| Name | What it is |
| --- | --- |
| `WHATSAPP_APP_SECRET` | The Meta app secret (App settings, Basic). Signs every call from Meta. |
| `WHATSAPP_VERIFY_TOKEN` | The words typed in the Meta dashboard as the verify token. |
| `PI_WEBHOOK_URL` | The Pi bot's public webhook address, ending in `/webhook`. |
| `DEVICE_TOKEN` | The key the VERDE app uses for `/api/*`. Make a long random one, and type the same one into the app. |
| `WHATSAPP_ACCESS_TOKEN` | Meta's access token, so the Worker can send phone-mode replies. |
| `WHATSAPP_PHONE_NUMBER_ID` | The WhatsApp phone number id (Meta dashboard, API setup). |
| `WHATSAPP_ALLOWED_NUMBERS` | Optional. Only answer these numbers (digits, comma separated). |

## Routes
- `GET /health` returns `{"status":"ok"}`
- `GET /webhook` is Meta's one-time address check; `POST /webhook` is Meta's message calls
- `GET /api/status`, `PUT /api/mode`, `POST /api/handoff`, `GET /api/ws` (WebSocket) are for the VERDE app, all with `Authorization: Bearer <DEVICE_TOKEN>`

## How it is built
- `router.ts` the front door. `meta.ts` signature and verify check. `flow.ts` phone mode, step by step.
- `facts.ts` + `knowledge.json` are a copy of the Pi's checked facts and safety check. `tests/shared-questions.json` is made from the
  Pi's own code, and both the switchboard tests and `Pi/test_shared_questions.py` check against it, so the copies cannot drift apart.
  If you change a fact on the Pi, copy `Pi/knowledge_uk.json` to `src/knowledge.json` and regenerate the shared file.
- `core.ts` the hub's logic (mode, phone connection, waiting questions, timeouts) as plain code with tests.
  `hub.ts` is the thin Cloudflare Durable Object around it, with a hibernating WebSocket so it costs nothing while quiet.

## Commands
- `npm install` (once), `npm test`, `npm run check`
- `npx wrangler login` (once), `npm run deploy`, `npx wrangler tail` (live log, status lines only)
