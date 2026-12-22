# VERDE switchboard (SCRUM-31)

The public front door for WhatsApp, running on Cloudflare Workers (free plan).
Meta's webhook calls land here, not on the Raspberry Pi.

**Stage 1 (this version):** check Meta's signature, answer 200 quickly, pass the call on to the Pi bot unchanged.
Later stages add the phone path (safety check, checked facts, a live connection to the phone) and photos.

## What it never does
- Never stores messages, phone numbers or photos. The log only says `forward to pi: HTTP 200` or `not reachable`.
- Never accepts an unsigned or wrongly signed call.
- Never keeps secrets in this repo. They are set with `npx wrangler secret put NAME` and live only in Cloudflare.

## Secrets (type them yourself, never paste them in chat)
| Name | What it is |
| --- | --- |
| `WHATSAPP_APP_SECRET` | The Meta app secret (App settings, Basic). Signs every call from Meta. |
| `WHATSAPP_VERIFY_TOKEN` | The words typed in the Meta dashboard as the verify token. |
| `PI_WEBHOOK_URL` | The Pi bot's public webhook address, ending in `/webhook`. |

## Commands
- `npm install` (once)
- `npm test` runs the tests
- `npm run check` type-checks
- `npx wrangler login` signs the tool in to Cloudflare (once)
- `npm run deploy` publishes the Worker
- `npx wrangler tail` shows the live log (status lines only)

## Routes
- `GET /health` returns `{"status":"ok"}`
- `GET /webhook` is Meta's one-time address check
- `POST /webhook` is Meta's message calls
