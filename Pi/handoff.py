"""
handoff.py - VERDE: carrying a scan or a chat from the app over to WhatsApp (SCRUM-30)

No Flask and no network in here, so it can be tested on its own. whatsapp_webhook.py uses it.

How it works
  1. The VERDE app sends the photo and the answer (or the chat so far) to the Pi and gets a
     short one-time code back.
  2. The app opens WhatsApp with "My scan: CODE" ready. The person presses send.
  3. When that message arrives the code is claimed (it works once). The Pi sends the photo and
     the answer back, and remembers what the chat is about for a while, so a follow-up such as
     "what about the lid?" makes sense.

Privacy
  - Everything lives in memory only. Nothing is written to disk.
  - A photo is dropped the moment its code is used, or after 30 minutes if it never is.
  - The chat memory keeps only the topic and its checked fact, never the messages.
  - Codes and message text are never logged (the webhook only logs counts).
"""
import json
import re
import secrets
import threading
import time
from collections import OrderedDict

# No 0/O/1/I/L, so a code can be read out loud without mix-ups.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6

HANDOFF_TTL = 30 * 60          # seconds a code stays valid
SESSION_TTL = 2 * 60 * 60      # seconds of quiet before the chat topic is forgotten
MAX_PENDING = 20               # codes waiting at once; the oldest is dropped first
MAX_SESSIONS = 200
MAX_WRONG = 5                  # wrong codes allowed per sender ...
WRONG_WINDOW = 10 * 60         # ... in this many seconds

_CODE_RE = re.compile(
    r"^\s*my\s+scan\s*[:\-]?\s*([" + CODE_ALPHABET + r"]{" + str(CODE_LENGTH) + r"})\s*[.!]?\s*$",
    re.IGNORECASE,
)


def parse_code(text):
    """The code in a 'My scan: CODE' message, upper-cased, or None if it is any other text."""
    found = _CODE_RE.match(text or "")
    return found.group(1).upper() if found else None


# --- the waiting scans --------------------------------------------------------------------
class HandoffStore:
    """Scans the app has handed over, waiting for the person to send their code on WhatsApp."""

    def __init__(self, ttl=HANDOFF_TTL, max_items=MAX_PENDING, clock=time.monotonic):
        self.ttl = ttl
        self._max = max_items
        self._clock = clock
        self._items = OrderedDict()      # code -> entry
        self._lock = threading.Lock()

    def _purge(self, now):
        for code in [c for c, e in self._items.items() if e["expires"] <= now]:
            del self._items[code]

    def create(self, payload, photo=None, mime=None):
        """Store a handoff and return its new code."""
        with self._lock:
            now = self._clock()
            self._purge(now)
            while len(self._items) >= self._max:
                self._items.popitem(last=False)
            while True:
                code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
                if code not in self._items:
                    break
            self._items[code] = {"payload": payload, "photo": photo, "mime": mime, "expires": now + self.ttl}
            return code

    def claim(self, code):
        """The handoff for this code, or None. A code works once: it is gone after this call."""
        with self._lock:
            self._purge(self._clock())
            return self._items.pop(code, None)

    def __len__(self):
        with self._lock:
            self._purge(self._clock())
            return len(self._items)


class WrongCodeLimiter:
    """Stops someone guessing codes: a few wrong ones, then a pause."""

    def __init__(self, max_wrong=MAX_WRONG, window=WRONG_WINDOW, clock=time.monotonic):
        self._max = max_wrong
        self._window = window
        self._clock = clock
        self._fails = {}                 # sender -> times of recent wrong codes
        self._lock = threading.Lock()

    def _recent(self, sender, now):
        times = [t for t in self._fails.get(sender, []) if now - t < self._window]
        if times:
            self._fails[sender] = times
        else:
            self._fails.pop(sender, None)
        return times

    def blocked(self, sender):
        with self._lock:
            return len(self._recent(sender, self._clock())) >= self._max

    def record_wrong(self, sender):
        with self._lock:
            now = self._clock()
            times = self._recent(sender, now)
            times.append(now)
            self._fails[sender] = times
            while len(self._fails) > 500:            # never grow without limit
                self._fails.pop(next(iter(self._fails)))

    def clear(self, sender):
        with self._lock:
            self._fails.pop(sender, None)


# --- what a chat is about -----------------------------------------------------------------
class Session:
    """What this person is talking about: a topic and the checked fact for it. No messages."""

    __slots__ = ("topic", "fact", "updated")

    def __init__(self, topic, fact, updated):
        self.topic = topic
        self.fact = fact
        self.updated = updated


class SessionStore:
    def __init__(self, ttl=SESSION_TTL, max_items=MAX_SESSIONS, clock=time.monotonic):
        self._ttl = ttl
        self._max = max_items
        self._clock = clock
        self._items = OrderedDict()      # sender -> Session, least recently used first
        self._lock = threading.Lock()

    def start(self, sender, topic, fact):
        """Remember what the chat is about now (replaces the old topic)."""
        with self._lock:
            self._items.pop(sender, None)
            self._items[sender] = Session(topic, fact, self._clock())
            while len(self._items) > self._max:
                self._items.popitem(last=False)

    def get(self, sender):
        """The session, or None if there is none or it went quiet. Asking keeps it alive."""
        with self._lock:
            session = self._items.get(sender)
            if session is None:
                return None
            now = self._clock()
            if now - session.updated >= self._ttl:
                del self._items[sender]
                return None
            session.updated = now
            self._items.move_to_end(sender)
            return session

    def drop(self, sender):
        with self._lock:
            self._items.pop(sender, None)


# --- checking what the app sends -----------------------------------------------------------
def _text(value, limit, what):
    if not isinstance(value, str):
        raise ValueError(f"{what} must be text")
    return value.strip()[:limit]


def _text_list(value, count, limit, what):
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"{what} must be a list")
    return [_text(v, limit, what) for v in value[:count] if isinstance(v, str) and v.strip()]


def _clean_result(result):
    """The scan result, cut down to the fields photo_reply() reads, each one checked."""
    if not isinstance(result, dict):
        raise ValueError("result must be an object")
    clean = {"label": _text(result.get("label") or "", 80, "label")}
    confidence = result.get("confidence")
    if confidence is not None:
        if isinstance(confidence, bool) or not isinstance(confidence, (int, float)) or not 0 <= confidence <= 1:
            raise ValueError("confidence must be a number from 0 to 1")
        clean["confidence"] = float(confidence)
    if result.get("uncertain") is not None:
        if not isinstance(result["uncertain"], bool):
            raise ValueError("uncertain must be true or false")
        clean["uncertain"] = result["uncertain"]
    if result.get("bin"):
        clean["bin"] = _text(result["bin"], 80, "bin")
    clean["steps"] = _text_list(result.get("steps"), 5, 300, "steps")
    clean["warnings"] = _text_list(result.get("warnings"), 3, 300, "warnings")
    if result.get("why_it_matters"):
        clean["why_it_matters"] = _text(result["why_it_matters"], 400, "why_it_matters")
    if not clean["label"]:
        raise ValueError("label is missing")
    return clean


def _clean_messages(messages):
    if not isinstance(messages, list) or not 1 <= len(messages) <= 6:
        raise ValueError("messages must be a list of 1 to 6 messages")
    clean = []
    for m in messages:
        if not isinstance(m, dict) or m.get("from") not in ("user", "verde"):
            raise ValueError("each message needs from: user or verde")
        text = _text(m.get("text"), 400, "message text")
        if text:
            clean.append({"from": m["from"], "text": text})
    if not clean:
        raise ValueError("messages are empty")
    return clean


def image_type(photo):
    """'image/jpeg' or 'image/png' judged from the first bytes, or None. The file name is never trusted."""
    if photo[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if photo[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return None


def validate_payload(raw, photo, max_photo_bytes):
    """Check what the app sent. Returns (clean payload, image type or None); raises ValueError.

    payload: {"kind": "scan", "result": {...scan result...}}   (+ optional photo)
          or {"kind": "chat", "messages": [{"from": "user" | "verde", "text": "..."}]}   (no photo)
    """
    try:
        data = json.loads(raw or "")
    except (TypeError, ValueError):
        raise ValueError("payload must be JSON")
    if not isinstance(data, dict):
        raise ValueError("payload must be an object")
    kind = data.get("kind")
    mime = None
    if photo is not None:
        if len(photo) == 0:
            raise ValueError("the photo is empty")
        if len(photo) > max_photo_bytes:
            raise ValueError("the photo is too big")
        mime = image_type(photo)
        if mime is None:
            raise ValueError("the photo must be a JPEG or PNG")
    if kind == "scan":
        return {"kind": "scan", "result": _clean_result(data.get("result"))}, mime
    if kind == "chat":
        if photo is not None:
            raise ValueError("a chat handoff has no photo")
        return {"kind": "chat", "messages": _clean_messages(data.get("messages"))}, None
    raise ValueError("kind must be scan or chat")
