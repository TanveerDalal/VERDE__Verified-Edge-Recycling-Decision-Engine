"""
whatsapp_webhook.py - VERDE WhatsApp bot, ports 8080 and 8081 (SCRUM-18, SCRUM-19)

A person sends the VERDE WhatsApp number a photo or a question and gets the bin back.

  GET  /webhook   Meta checks the address once, when you save it in the Meta dashboard
  POST /webhook   every incoming WhatsApp message (signed by Meta)
  GET  /health    is the bot running

How a message is handled
  - Meta is answered with HTTP 200 straight away. The real reply is sent from a background
    thread, because Llama takes about 18 seconds and Meta gives up on a slow webhook.
  - Photo: downloaded from Meta, classified by the Pi classifier (port 5000), and the bin,
    steps and warnings are sent back. If the model is unsure, the person is told so.
  - Text: a safety check runs first (someone in danger gets support information, never
    recycling advice). Then Llama 3.1 8B (port 5001) explains a CHECKED fact. With no checked
    fact, or if Llama is busy or off, the built-in answer is sent instead.

Two brains, chosen in the VERDE app (Settings) and remembered across restarts
  - pi:    Llama 3.1 8B on this Pi explains the checked fact (the default).
  - phone: the question is handed to the VERDE app, which answers with Llama 3.2 1B running
           on the phone. If the phone is off or does not answer in time, the checked fact is
           sent with a short note. Safety checks and photos always run here on the Pi.

Two listeners
  - 127.0.0.1:8080  /webhook and /health. ngrok passes Meta's calls in here. This is the only
                    port that is ever on the internet.
  - 0.0.0.0:8081    the phone relay, on the home network only, every call needs the Llama token:
        GET  /phone/mode            current mode and whether the phone is connected
        PUT  /phone/mode            {"mode": "pi" | "phone"}
        GET  /phone/next?wait=25    the app waits here for the next question (long poll)
        POST /phone/reply           {"id": ..., "answer": ...} the app's answer
        POST /phone/handoff         the app's "WhatsApp chat" button (SCRUM-30), see below

WhatsApp chat from the app (SCRUM-29, SCRUM-30)
  The app posts a scan (photo + result) or a chat so far to /phone/handoff and gets a short
  one-time code back. It then opens WhatsApp with "My scan: CODE" ready for the person to send.
  When that message arrives, the code is claimed (it works once, expires after 30 minutes, and
  only a few wrong guesses are allowed), the photo goes back as a WhatsApp picture with the
  answer, and the Pi remembers what the chat is about for two hours, so a follow-up question
  such as "what about the lid?" is answered from the same checked fact. The memory holds the
  topic and its fact only, never the messages. All of this logic lives in handoff.py.
  Photos sent straight to the bot on WhatsApp set the same topic.

Settings come from environment variables (see ~/.verde_whatsapp.env on the Pi). Nothing
secret is ever written in this file, and message text is never written to the log.
"""
import hashlib
import hmac
import json
import logging
import os
import queue
import re
import threading
import time
import uuid
from collections import OrderedDict

import requests
from flask import Flask, jsonify, request

import handoff

# --- settings -------------------------------------------------------------------------
VERIFY_TOKEN = os.environ.get("WHATSAPP_VERIFY_TOKEN", "")
APP_SECRET = os.environ.get("WHATSAPP_APP_SECRET", "")
ACCESS_TOKEN = os.environ.get("WHATSAPP_ACCESS_TOKEN", "")
PHONE_NUMBER_ID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
LLAMA_TOKEN = os.environ.get("VERDE_LLAMA_TOKEN", "")
GRAPH_VERSION = os.environ.get("GRAPH_VERSION", "v23.0")
GRAPH_BASE = os.environ.get("GRAPH_BASE", "https://graph.facebook.com").rstrip("/") + "/" + GRAPH_VERSION
CLASSIFIER_URL = os.environ.get("CLASSIFIER_URL", "http://127.0.0.1:5000").rstrip("/")
LLAMA_URL = os.environ.get("LLAMA_URL", "http://127.0.0.1:5001").rstrip("/")
PORT = int(os.environ.get("WHATSAPP_PORT", "8080"))
# Optional: only answer these numbers (digits only, comma separated). Empty = anyone Meta allows.
ALLOWED = {n.strip() for n in os.environ.get("WHATSAPP_ALLOWED_NUMBERS", "").split(",") if n.strip()}
MAX_PHOTO_BYTES = 10 * 1024 * 1024
# Phone relay (SCRUM-19)
PHONE_HOST = os.environ.get("WHATSAPP_PHONE_HOST", "0.0.0.0")
PHONE_PORT = int(os.environ.get("WHATSAPP_PHONE_PORT", "8081"))
PHONE_WAIT = float(os.environ.get("WHATSAPP_PHONE_WAIT", "90"))                    # seconds to wait for the phone's answer
PHONE_ONLINE_WINDOW = float(os.environ.get("WHATSAPP_PHONE_ONLINE_WINDOW", "60"))  # phone counts as connected if seen this recently
MODE_FILE = os.path.expanduser(os.environ.get("WHATSAPP_MODE_FILE", "~/.verde_whatsapp_mode"))
MODES = ("pi", "phone")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("verde-whatsapp")

app = Flask(__name__)
llama_lock = threading.Lock()          # one Llama question at a time; others wait their turn
_seen = OrderedDict()                  # message ids already handled (Meta retries a slow webhook)
_seen_lock = threading.Lock()

phone_app = Flask("verde-phone-relay")  # second listener: home network only, token protected
_mode_lock = threading.Lock()
_phone_jobs = queue.Queue()            # questions waiting for the phone
_phone_pending = {}                    # job id -> {"event": Event, "answer": str | None}
_phone_lock = threading.Lock()
_phone_last_seen = float("-inf")       # last time the phone's app talked to the relay
phone_app.config["MAX_CONTENT_LENGTH"] = MAX_PHOTO_BYTES + 256 * 1024   # a handoff is one photo plus a little text

HANDOFFS = handoff.HandoffStore()      # scans the app handed over, waiting for "My scan: CODE" (SCRUM-30)
WRONG_CODES = handoff.WrongCodeLimiter()
SESSIONS = handoff.SessionStore()      # what each person's chat is about (topic + checked fact only)


# --- Verde's checked recycling facts (same wording as the phone app) -------------------
BINS = {
    "recycling": "Mixed recycling bin",
    "glass": "Glass recycling",
    "food": "Food or garden bin",
    "special": "Special collection point",
    "textile": "Textile bank",
    "general": "General waste",
}

CLASSES = {
    "paper_card": ("Paper or cardboard", "recycling",
                   "Remove tape and plastic parts and flatten boxes. Keep it clean and dry. Greasy or wet paper and card cannot be recycled."),
    "plastic": ("Plastic", "recycling",
                "Empty, rinse and put the lid back on. Soft plastic film and bags often need a supermarket drop-off point."),
    "metal": ("Metal", "recycling",
              "Empty and rinse cans and tins. Scrunch clean foil into a ball. Empty aerosols are usually accepted."),
    "glass": ("Glass", "glass",
              "Rinse bottles and jars and take the lids off. No drinking glasses, Pyrex or window glass."),
    "food_garden": ("Food or garden waste", "food",
                    "Scrape food into your food caddy, lined with a compostable bag, never plastic. Garden waste goes in the garden bin or compost. No soil, stones or plastic pots."),
    "textile": ("Textile", "textile",
                "Not for household recycling. Donate wearable items, or take worn-out fabric to a textile bank."),
    "special": ("Batteries or electricals", "special",
                "Never put batteries or electricals in any bin. Take batteries to a shop or council collection point, and electricals to a retailer take-back or your recycling centre."),
    "general": ("General waste", "general",
                "This cannot be recycled at home. Bag it and put it in your general waste bin."),
}

# Broad words ("plastic", "metal") for questions that name a material but no specific item.
CLASS_KEYWORDS = [
    ("plastic", {"plastic", "plastics"}),
    ("metal", {"metal", "metals"}),
    ("food_garden", {"compost"}),
    ("textile", {"textile", "textiles", "fabric", "fabrics"}),
]

# The checked facts for about 40 everyday items live in knowledge_uk.json, the same file the
# phone app uses (VERDE 2.0/src/logic/knowledge.json). Keep the two copies identical.
KNOWLEDGE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "knowledge_uk.json")


def _forms(word):
    out = [word, word + "s", word + "es"]
    if word.endswith("y"):
        out.append(word[:-1] + "ies")
    return out


def _load_knowledge(path):
    with open(path, encoding="utf-8") as f:
        items = json.load(f)["items"]
    entries = []
    for order, item in enumerate(items):
        for key in item["keys"]:
            parts = [w for w in re.split(r"[^a-z]+", key.lower()) if w]
            if not parts:
                continue
            for last in _forms(parts[-1]):
                entries.append((len(parts), len(key), order, tuple(parts[:-1]) + (last,), item))
    return items, entries


ITEMS, ENTRIES = _load_knowledge(KNOWLEDGE_FILE)

GREETINGS = {"hi", "hello", "hey"}
ANSWER_HELLO = "Hello! Send me a photo of an item, or ask where something goes, and I'll tell you which bin it belongs in."
ANSWER_UNKNOWN = "I'm not sure about that one. Send me a photo of it and I'll tell you which bin it belongs in."

SAFETY_PHRASES = [
    "want to die", "wanna die", "kill myself", "killing myself", "suicide", "suicidal",
    "end my life", "end it all", "self harm", "self-harm", "harm myself", "hurt myself",
    "don't want to live", "dont want to live", "no reason to live", "better off dead",
]
SAFETY_REPLY = (
    "I'm really sorry you're feeling like this. I'm only a recycling assistant, but you deserve support "
    "from a real person right now. In the UK you can call Samaritans free on 116 123 (any time, day or "
    "night), text SHOUT to 85258, or call NHS 111 and choose the mental health option. If you are in "
    "immediate danger, call 999."
)


def words(text):
    return set(w for w in re.split(r"[^a-z]+", text.lower()) if w)


def safety_reply(text):
    t = text.lower().replace("\u2019", "'")
    return SAFETY_REPLY if any(p in t for p in SAFETY_PHRASES) else None


def describe_class(key):
    label, bin_id, advice = CLASSES[key]
    return f"{label} \u2192 {BINS[bin_id]}. {advice}"


def find_item(question):
    """The checked item this question is about: the most specific phrase wins ("wine glass" over "glass")."""
    q = [w for w in re.split(r"[^a-z]+", question.lower()) if w]
    best = None   # (size, length, -order, item)
    for size, length, order, phrase, item in ENTRIES:
        n = len(phrase)
        if not any(tuple(q[i:i + n]) == phrase for i in range(len(q) - n + 1)):
            continue
        score = (size, length, -order)
        if best is None or score > best[0]:
            best = (score, item)
    return best[1] if best else None


def describe_item(item):
    return f"{item['name']} \u2192 {BINS[item['bin']]}. {item['answer']}"


def fact_for(question):
    """The checked fact for this question, or None if Verde has none."""
    item = find_item(question)
    if item:
        return describe_item(item)
    w = words(question)
    for key, keys in CLASS_KEYWORDS:
        if keys & w:
            return describe_class(key)
    return None


def built_in_answer(question):
    fact = fact_for(question)
    if fact:
        return fact
    return ANSWER_HELLO if GREETINGS & words(question) else ANSWER_UNKNOWN


def class_from_label(label):
    t = (label or "").strip().lower()
    if "batter" in t or "electric" in t or "special" in t:
        return "special"
    if "food" in t or "garden" in t:
        return "food_garden"
    if "paper" in t or "card" in t:
        return "paper_card"
    if "plastic" in t:
        return "plastic"
    if "glass" in t:
        return "glass"
    if "metal" in t:
        return "metal"
    if "textile" in t or "cloth" in t or "fabric" in t:
        return "textile"
    return "general"


# --- talking to the Pi servers ---------------------------------------------------------
PHOTO_FOOTER = "\U0001f353 Scanned by the VERDE classifier, running on a Raspberry Pi"
HANDOFF_SCAN_FOOTER = "\U0001f4f1 Scanned in the VERDE app on your phone, delivered by the Raspberry Pi"


def photo_reply(result, footer=PHOTO_FOOTER):
    """Turn the classifier's JSON into a WhatsApp message, ending with a line that says where it was scanned."""
    key = class_from_label(result.get("label"))
    label, bin_id, advice = CLASSES[key]
    confidence = result.get("confidence")
    pct = f"{round(confidence * 100)}%" if isinstance(confidence, (int, float)) else None

    if result.get("uncertain") is True:
        return (
            "I'm not very sure what this is"
            + (f" (my best guess is {label}, {pct})" if pct else "")
            + ".\n\nTry again with the item filling the photo, in good light. Or tell me what it is and "
              "I'll tell you the bin."
            + f"\n\n{footer}"
        )

    bin_name = result.get("bin") or BINS[bin_id]
    steps = [s for s in (result.get("steps") or []) if s] or [advice]
    lines = [f"\u267b\ufe0f {label}" + (f" ({pct} sure)" if pct else ""), f"Put it in: {bin_name}", "", "What to do:"]
    lines += [f"{i}. {s}" for i, s in enumerate(steps[:5], 1)]
    warnings = [w for w in (result.get("warnings") or []) if w]
    if warnings:
        lines += ["", "Watch out:"] + [f"\u2022 {w}" for w in warnings[:3]]
    why = result.get("why_it_matters")
    if why:
        lines += ["", why]
    lines += ["", "Ask me a question about it, or send another photo.", "", footer]
    return "\n".join(lines)


def ask_llama(question, fact):
    """Llama's answer, or None if it is busy, off, or has nothing to say."""
    if not LLAMA_TOKEN:
        return None
    with llama_lock:
        try:
            r = requests.post(
                f"{LLAMA_URL}/ask",
                headers={"X-Token": LLAMA_TOKEN},
                json={"question": question, "fact": fact},
                timeout=150,
            )
        except requests.RequestException:
            log.warning("llama: not reachable")
            return None
    if r.status_code != 200:
        log.warning("llama: HTTP %s", r.status_code)
        return None
    try:
        data = r.json()
    except ValueError:
        return None
    answer = (data.get("answer") or "").strip()
    if not answer:
        return None
    return f"{answer}\n\n\U0001f999 Llama 3.1 8B, running on a Raspberry Pi"


# --- which brain answers ------------------------------------------------------------------
def load_mode():
    try:
        with open(MODE_FILE, encoding="utf-8") as f:
            mode = f.read().strip()
    except OSError:
        return "pi"
    return mode if mode in MODES else "pi"


_mode = load_mode()


# Since SCRUM-31 the cloud switchboard decides whether the phone or the Pi answers WhatsApp. A message that reaches the Pi
# is one the Pi has to answer itself, so the Pi ignores an old "phone" mode left in its mode file. The old relay only
# works again if WHATSAPP_LEGACY_PHONE_RELAY=1 is set (used by the old tests).
LEGACY_PHONE_RELAY = os.environ.get("WHATSAPP_LEGACY_PHONE_RELAY") == "1"


def get_mode():
    with _mode_lock:
        return _mode if LEGACY_PHONE_RELAY else "pi"


def set_mode(mode):
    global _mode
    if mode not in MODES:
        raise ValueError("mode must be 'pi' or 'phone'")
    with _mode_lock:
        _mode = mode
        try:
            with open(MODE_FILE, "w", encoding="utf-8") as f:
                f.write(mode)
        except OSError:
            log.warning("could not save the mode file; the mode will reset to pi after a restart")


def phone_online():
    return time.monotonic() - _phone_last_seen < PHONE_ONLINE_WINDOW


def ask_phone(question, fact):
    """The phone's Llama 3.2 1B answer, or None if the phone is not connected or too slow."""
    if not phone_online():
        log.warning("phone mode: the phone is not connected")
        return None
    job_id = uuid.uuid4().hex
    slot = {"event": threading.Event(), "answer": None}
    with _phone_lock:
        _phone_pending[job_id] = slot
    _phone_jobs.put({"id": job_id, "question": question, "fact": fact})
    got = slot["event"].wait(PHONE_WAIT)
    with _phone_lock:
        _phone_pending.pop(job_id, None)         # a late reply or an old job is then ignored
    answer = (slot["answer"] or "").strip() if got else ""
    if not answer:
        log.warning("phone mode: no answer from the phone")
        return None
    return f"{answer}\n\n\U0001f4f1 Llama 3.2 1B, running on your phone"


PHONE_OFFLINE_NOTE = (
    "\U0001f4f1 Phone mode is on, but your phone didn't answer. "
    "Open the VERDE app and keep it on screen. This is the checked answer."
)


def topic_and_fact(question):
    """(topic name, checked fact) for what this question is about, or (None, None)."""
    item = find_item(question)
    if item:
        return item["name"], describe_item(item)
    w = words(question)
    for key, keys in CLASS_KEYWORDS:
        if keys & w:
            return CLASSES[key][0], describe_class(key)
    return None, None


def answer_text(question, session=None):
    """The answer to a text message. `session` is what this chat is about (a scan the person
    handed over, or an earlier question), so "what about the lid?" is answered about the glass."""
    danger = safety_reply(question)
    if danger:
        return danger
    fact = fact_for(question)
    asked = question
    if fact is None and session is not None and not (GREETINGS & words(question)):
        # A follow-up with no item of its own: use the checked fact for the topic we were on.
        # It is still a checked fact, so Llama is not left to guess.
        fact = session.fact
        asked = f"{question.strip()[:240]} (We are talking about: {session.topic}.)"
    if fact is None:
        return built_in_answer(question)       # no checked fact: don't let Llama guess
    if get_mode() == "phone":
        return ask_phone(asked, fact) or f"{fact}\n\n{PHONE_OFFLINE_NOTE}"
    return ask_llama(asked, fact) or fact


# --- talking to Meta -------------------------------------------------------------------
def auth_headers():
    return {"Authorization": f"Bearer {ACCESS_TOKEN}"}


def send_text(to, body):
    body = body[:4000]
    try:
        r = requests.post(
            f"{GRAPH_BASE}/{PHONE_NUMBER_ID}/messages",
            headers=auth_headers(),
            json={"messaging_product": "whatsapp", "to": to, "type": "text", "text": {"body": body}},
            timeout=20,
        )
    except requests.RequestException:
        log.error("send: could not reach Meta")
        return False
    if r.status_code >= 300:
        log.error("send: Meta answered HTTP %s %s", r.status_code, r.text[:200])
        return False
    return True


def send_image(to, photo, mime, caption):
    """Send a picture: upload it to Meta, then send an image message with the caption. True if sent."""
    try:
        up = requests.post(
            f"{GRAPH_BASE}/{PHONE_NUMBER_ID}/media",
            headers=auth_headers(),
            data={"messaging_product": "whatsapp", "type": mime},
            files={"file": ("photo.jpg" if mime == "image/jpeg" else "photo.png", photo, mime)},
            timeout=40,
        )
        if up.status_code >= 300:
            log.error("send image: upload HTTP %s", up.status_code)
            return False
        media_id = (up.json() or {}).get("id")
        if not media_id:
            log.error("send image: Meta gave no media id")
            return False
        r = requests.post(
            f"{GRAPH_BASE}/{PHONE_NUMBER_ID}/messages",
            headers=auth_headers(),
            json={"messaging_product": "whatsapp", "to": to, "type": "image",
                  "image": {"id": media_id, "caption": caption[:1000]}},
            timeout=20,
        )
    except (requests.RequestException, ValueError):
        log.error("send image: could not reach Meta")
        return False
    if r.status_code >= 300:
        log.error("send image: Meta answered HTTP %s", r.status_code)
        return False
    return True


def download_photo(media_id):
    """Photo bytes for a WhatsApp media id, or None."""
    info = requests.get(f"{GRAPH_BASE}/{media_id}", headers=auth_headers(), timeout=20)
    if info.status_code != 200:
        log.error("media: lookup HTTP %s", info.status_code)
        return None
    url = info.json().get("url")
    if not url:
        return None
    pic = requests.get(url, headers=auth_headers(), timeout=40)
    if pic.status_code != 200 or not pic.content or len(pic.content) > MAX_PHOTO_BYTES:
        log.error("media: download HTTP %s, %s bytes", pic.status_code, len(pic.content or b""))
        return None
    return pic.content


BAD_CODE_REPLY = (
    "That scan code didn't work. It may have been used already, or it ran out (they last 30 minutes). "
    "Please press the WhatsApp button in the VERDE app again."
)
TOO_MANY_CODES_REPLY = "Too many tries. Please wait a few minutes, then press the WhatsApp button in the VERDE app again."


def reply_text(sender, question):
    """Answer a text message, using what this chat is about if the app handed a scan over."""
    session = SESSIONS.get(sender)
    send_text(sender, answer_text(question, session))
    topic, fact = topic_and_fact(question)
    if fact:                                   # the person moved on to another item
        SESSIONS.start(sender, topic, fact)


def handle_handoff(sender, code):
    """The person sent "My scan: CODE": send back the photo and the answer from the app."""
    if WRONG_CODES.blocked(sender):
        send_text(sender, TOO_MANY_CODES_REPLY)
        return
    entry = HANDOFFS.claim(code)
    if entry is None:
        WRONG_CODES.record_wrong(sender)
        send_text(sender, BAD_CODE_REPLY)
        return
    WRONG_CODES.clear(sender)
    payload = entry["payload"]
    log.info("handoff claimed: %s", payload["kind"])
    if payload["kind"] == "scan":
        result = payload["result"]
        text = photo_reply(result, HANDOFF_SCAN_FOOTER)
        if result.get("uncertain") is not True:
            key = class_from_label(result.get("label"))
            SESSIONS.start(sender, CLASSES[key][0], describe_class(key))
        sent = False
        if entry["photo"]:
            head, _, rest = text.partition("\n\n")       # headline goes under the picture, the steps follow
            if send_image(sender, entry["photo"], entry["mime"], head):
                sent = True
                if rest:
                    send_text(sender, rest)
        if not sent:                                     # no photo, or Meta refused it: the words still go out
            send_text(sender, text)
        return
    messages = payload["messages"]
    for m in reversed(messages):                         # what was the last thing they asked about?
        if m["from"] == "user":
            topic, fact = topic_and_fact(m["text"])
            if fact:
                SESSIONS.start(sender, topic, fact)
                break
    last = next((m["text"] for m in reversed(messages) if m["from"] == "verde"), None)
    reply = "Picked up your chat from the VERDE app."
    if last:
        reply += f"\n\nMy last answer was:\n{last[:600]}"
    send_text(sender, reply + "\n\nWhat would you like to ask next?")


def handle_message(msg):
    mid, sender, kind = msg.get("id"), msg.get("from"), msg.get("type")
    log.info("message %s type=%s", mid, kind)
    try:
        if kind == "text":
            text = (msg.get("text") or {}).get("body", "")
            code = handoff.parse_code(text)
            if code:
                handle_handoff(sender, code)
            else:
                reply_text(sender, text)
        elif kind == "image":
            photo = download_photo((msg.get("image") or {}).get("id", ""))
            if photo is None:
                send_text(sender, "Sorry, I couldn't get that photo. Please try sending it again.")
                return
            try:
                r = requests.post(f"{CLASSIFIER_URL}/classify", files={"image": ("photo.jpg", photo, "image/jpeg")}, timeout=60)
            except requests.RequestException:
                r = None
            if r is None or r.status_code != 200:
                send_text(sender, "Sorry, my camera brain is offline right now. Please try again in a minute.")
                return
            result = r.json()
            send_text(sender, photo_reply(result))
            if result.get("uncertain") is not True:      # follow-up questions are about this item
                key = class_from_label(result.get("label"))
                SESSIONS.start(sender, CLASSES[key][0], describe_class(key))
        else:
            send_text(sender, "I can read text and photos. Send me a photo of an item, or ask where something goes.")
    except Exception:  # never let one bad message stop the bot
        log.exception("message %s failed", mid)
        send_text(sender, "Sorry, something went wrong on my side. Please try again.")


def already_seen(mid):
    with _seen_lock:
        if mid in _seen:
            return True
        _seen[mid] = True
        while len(_seen) > 500:
            _seen.popitem(last=False)
        return False


# --- web routes ------------------------------------------------------------------------
def signature_ok(raw):
    header = request.headers.get("X-Hub-Signature-256", "")
    if not header.startswith("sha256=") or not APP_SECRET:
        return False
    expected = hmac.new(APP_SECRET.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(header[len("sha256="):], expected)


@app.get("/health")
def health():
    return jsonify(status="ok")


@app.get("/webhook")
def verify():
    if request.args.get("hub.mode") == "subscribe" and hmac.compare_digest(
        request.args.get("hub.verify_token", "").encode(), VERIFY_TOKEN.encode()
    ):
        return request.args.get("hub.challenge", ""), 200
    return "forbidden", 403


@app.post("/webhook")
def incoming():
    raw = request.get_data()
    if not signature_ok(raw):
        log.warning("rejected a call with a missing or wrong signature")
        return "forbidden", 403
    data = request.get_json(silent=True) or {}
    if data.get("object") == "whatsapp_business_account":
        for entry in data.get("entry", []):
            for change in entry.get("changes", []):
                for msg in (change.get("value") or {}).get("messages", []) or []:
                    mid = msg.get("id")
                    if not mid or already_seen(mid):
                        continue
                    if ALLOWED and msg.get("from") not in ALLOWED:
                        log.info("ignored a message from a number that is not allowed")
                        continue
                    threading.Thread(target=handle_message, args=(msg,), daemon=True).start()
    return "ok", 200          # answer Meta at once; the reply goes out from the thread


# --- phone relay (home network only) ------------------------------------------------------
def phone_token_ok():
    sent = request.headers.get("X-Token", "")
    return bool(LLAMA_TOKEN) and hmac.compare_digest(sent.encode(), LLAMA_TOKEN.encode())


def mark_phone_seen():
    global _phone_last_seen
    _phone_last_seen = time.monotonic()


@phone_app.before_request
def phone_guard():
    if not phone_token_ok():
        return "forbidden", 403
    return None


@phone_app.get("/phone/mode")
def phone_mode_get():
    return jsonify(mode=get_mode(), phone_online=phone_online())


@phone_app.put("/phone/mode")
def phone_mode_put():
    mode = (request.get_json(silent=True) or {}).get("mode")
    try:
        set_mode(mode)
    except ValueError:
        return jsonify(error="mode must be 'pi' or 'phone'"), 400
    log.info("mode is now %s", mode)
    return jsonify(mode=get_mode(), phone_online=phone_online())


@phone_app.get("/phone/next")
def phone_next():
    """The app waits here. A question arrives as soon as someone sends one on WhatsApp."""
    try:
        wait = min(max(float(request.args.get("wait", "25")), 0.0), 30.0)
    except ValueError:
        wait = 25.0
    mark_phone_seen()
    deadline = time.monotonic() + wait
    while True:
        try:
            job = _phone_jobs.get(timeout=max(deadline - time.monotonic(), 0.0))
        except queue.Empty:
            return "", 204
        with _phone_lock:
            live = job["id"] in _phone_pending       # skip a question that already timed out
        if live:
            mark_phone_seen()
            return jsonify(job)


@phone_app.post("/phone/reply")
def phone_reply():
    data = request.get_json(silent=True) or {}
    answer = str(data.get("answer") or "").strip()[:2000]
    mark_phone_seen()
    with _phone_lock:
        slot = _phone_pending.get(data.get("id"))
    if slot is None:
        return jsonify(error="unknown or expired id"), 404
    slot["answer"] = answer
    slot["event"].set()
    return jsonify(ok=True)


@phone_app.post("/phone/handoff")
def phone_handoff():
    """The app's "WhatsApp chat" button (SCRUM-30). multipart/form-data:
         payload  JSON text: {"kind": "scan", "result": {...}} or {"kind": "chat", "messages": [...]}
         photo    optional JPEG or PNG file (scan only)
       Answers {"code": "...", "expires_in": seconds}. The token is checked by phone_guard()."""
    upload = request.files.get("photo")
    photo = upload.read(MAX_PHOTO_BYTES + 1) if upload else None
    try:
        clean, mime = handoff.validate_payload(request.form.get("payload", ""), photo, MAX_PHOTO_BYTES)
    except ValueError as err:
        return jsonify(error=str(err)), 400
    code = HANDOFFS.create(clean, photo, mime)
    log.info("handoff stored: %s, %s waiting", clean["kind"], len(HANDOFFS))
    return jsonify(code=code, expires_in=int(HANDOFFS.ttl))


if __name__ == "__main__":
    missing = [n for n, v in [("WHATSAPP_VERIFY_TOKEN", VERIFY_TOKEN), ("WHATSAPP_APP_SECRET", APP_SECRET),
                              ("WHATSAPP_ACCESS_TOKEN", ACCESS_TOKEN), ("WHATSAPP_PHONE_NUMBER_ID", PHONE_NUMBER_ID)] if not v]
    if missing:
        raise SystemExit("Missing settings: " + ", ".join(missing) + ". Put them in ~/.verde_whatsapp.env")
    if not LLAMA_TOKEN:
        log.warning("VERDE_LLAMA_TOKEN is not set: Pi Llama is off and the phone relay will refuse every call")
    threading.Thread(
        target=lambda: phone_app.run(host=PHONE_HOST, port=PHONE_PORT, threaded=True, use_reloader=False),
        daemon=True,
    ).start()
    log.info("mode: %s. Phone relay on %s:%s (home network, token needed)", get_mode(), PHONE_HOST, PHONE_PORT)
    app.run(host="127.0.0.1", port=PORT, threaded=True)
