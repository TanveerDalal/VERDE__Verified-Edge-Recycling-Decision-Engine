// The Pi's phone relay (whatsapp_webhook.py, port 8081). Since SCRUM-31 the Pi no longer hands WhatsApp questions to
// the phone: the cloud switchboard does that. What is left here is the port that "Continue on WhatsApp" uses to
// hand a scan or chat to the Pi (see handoff.ts), in Pi mode.

export const RELAY_PORT = 8081;
