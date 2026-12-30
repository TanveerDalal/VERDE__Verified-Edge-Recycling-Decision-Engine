"""
llama_server.py - VERDE Pi backend, port 5001
Turns a scan result (class + confidence) into a short plain-English explanation written by
Llama 3.1 8B Instruct, using ONLY the checked facts from advice.py.

  POST /explain   {"label": "plastic", "confidence": 0.92}   header: X-Token: <token>
  POST /ask       {"question": "Can I recycle pizza boxes?", "fact": "..."}  (fact optional)
  GET  /health    (no token) - is the model there, is Llama busy

Scan explanations (/explain) are stored in a small JSON file once Llama has written them, so the same
item is explained instantly the next time (Llama runs at temperature 0, so the answer would be the same
anyway). Free questions (/ask) are people's own words and are never stored.
  POST /prewarm   (token) - fills the stored explanations in the background, one item at a time, once

The model is run with ExecuTorch's llama_main, one question at a time (a second request
while Llama is busy gets HTTP 429, so scans on port 5000 stay responsive).
Start:  export VERDE_LLAMA_TOKEN=<secret>  then  python pi/llama_server.py
"""
import hashlib
import hmac
import json
import os
import re
import select
import subprocess
import threading
import time

from flask import Flask, jsonify, request

from advice import ADVICE, UNCERTAIN_BELOW

HOME = os.path.expanduser("~")
LLAMA_MAIN = os.environ.get("LLAMA_MAIN", f"{HOME}/et-rel1/executorch/cmake-out/examples/models/llama/llama_main")
MODEL = os.environ.get("LLAMA_MODEL", f"{HOME}/llama3-files/llama31_instruct_ctx1024.pte")
TOKENIZER = os.environ.get("LLAMA_TOKENIZER", f"{HOME}/llama3-files/tokenizer.model")
THREADS = os.environ.get("LLAMA_THREADS", "4")
SEQ_LEN = os.environ.get("LLAMA_SEQ_LEN", "260")      # prompt + answer, in tokens
TIMEOUT_S = int(os.environ.get("LLAMA_TIMEOUT_S", "240"))
TOKEN = os.environ.get("VERDE_LLAMA_TOKEN", "")
# llama_serve = the same runner, but it stays loaded between questions (saves the ~14 s model load)
LLAMA_SERVE = os.environ.get("LLAMA_SERVE", os.path.join(os.path.dirname(LLAMA_MAIN), "llama_serve"))
DONE = b"<<<VERDE_DONE>>>"
CACHE_FILE = os.environ.get("LLAMA_CACHE_FILE", os.path.join(HOME, "llama_explain_cache.json"))

if not TOKEN:
    raise SystemExit("Set VERDE_LLAMA_TOKEN first, for example: export VERDE_LLAMA_TOKEN=$(python3 -c 'import secrets;print(secrets.token_urlsafe(16))')")

app = Flask(__name__)
busy = threading.Lock()          # one Llama question at a time

SYSTEM = (
    "You are VERDE, a friendly UK recycling assistant. Use ONLY the facts you are given. "
    "Do not add other rules, bin colours or council names. Answer in 2 or 3 short sentences "
    "in plain English. If the facts say the result is uncertain, say you are not sure and "
    "suggest checking with the local council."
)


# Free questions (/ask) use their own, shorter instructions. Llama writes about 2.4 words a second and reads the
# prompt before it starts, so a shorter prompt and a shorter answer both save seconds (SCRUM-50). SYSTEM above is
# left exactly as it was, because the stored scan explanations are keyed on it.
ASK_SYSTEM = (
    "You are VERDE, a UK recycling assistant. Use ONLY the facts given. Reply in one or two short sentences "
    "(under 35 words), bin first, and keep any 'never' warning. With no facts, say you are not sure "
    "and suggest the local council."
)


def find_key(label):
    """Accept 'plastic', 'food_garden', or the display name such as 'Food or garden waste'."""
    text = str(label or "").strip().lower()
    if text in ADVICE:
        return text
    text_us = text.replace(" ", "_").replace("-", "_")
    if text_us in ADVICE:
        return text_us
    for key, item in ADVICE.items():
        if item["name"].lower() == text:
            return key
    return None


def build_prompt(key, confidence):
    item = ADVICE[key]
    uncertain = confidence is not None and confidence < UNCERTAIN_BELOW
    facts = [
        f"Item type found by the camera: {item['name']}",
        f"Bin: {item['bin']}",
        "Steps: " + "; ".join(item["steps"]),
        "Warnings: " + "; ".join(item["warnings"]),
        "Why it matters: " + item["why"],
    ]
    # The exact percentage is left out on purpose: the answer then depends only on the item and on
    # "sure / not sure", so each of the few possible answers can be stored and reused.
    if uncertain:
        facts.append("The camera is NOT sure about this result.")
    user = "Facts:\n" + "\n".join(facts) + "\n\nExplain to the user where this item goes and what to do first."
    return wrap(user)


def build_ask_prompt(question, fact):
    """Free question from the Ask tab. 'fact' is the checked UK advice the app found, if any."""
    if fact:
        user = (f"Facts: {fact}\n\nUser question: {question}\n\n"
                "Answer in one or two short sentences using ONLY these facts.")
    else:
        user = (f"User question: {question}\n\n"
                "Answer in one or two short sentences. If you are not sure, say so and suggest checking with the local council.")
    return wrap(user, ASK_SYSTEM)


def wrap(user, system=None):
    system = SYSTEM if system is None else system   # looked up when called, so the scan prompt always follows SYSTEM
    return (
        f"<|start_header_id|>system<|end_header_id|>\n\n{system}<|eot_id|>"
        f"<|start_header_id|>user<|end_header_id|>\n\n{user}<|eot_id|>"
        f"<|start_header_id|>assistant<|end_header_id|>\n\n"
    )


def run_llama_oneshot(prompt):
    """Run llama_main once (loads the model every time) and return (answer text, stats dict)."""
    cmd = [LLAMA_MAIN, f"--model_path={MODEL}", f"--tokenizer_path={TOKENIZER}",
           f"--cpu_threads={THREADS}", f"--seq_len={SEQ_LEN}", "--temperature=0", f"--prompt={prompt}"]
    out = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=TIMEOUT_S)
    text = out.stdout
    marker = "assistant<|end_header_id|>"
    if marker not in text:
        raise RuntimeError("llama_main gave no answer (exit code %s): %s" % (out.returncode, text[-600:]))
    answer = text.rsplit(marker, 1)[1]
    answer = re.split(r"<\|eot_id\||<\|end_of_text\||PyTorchObserver", answer)[0].strip()
    stats = {}
    found = re.search(r"PyTorchObserver (\{.*\})", text)
    if found:
        s = json.loads(found.group(1))
        gen_ms = s["inference_end_ms"] - s["first_token_ms"]
        stats = {
            "load_s": round((s["model_load_end_ms"] - s["model_load_start_ms"]) / 1000, 1),
            "first_token_s": round((s["first_token_ms"] - s["inference_start_ms"]) / 1000, 2),
            "generated_tokens": s["generated_tokens"],
            "tokens_per_s": round(max(s["generated_tokens"] - 1, 0) / (gen_ms / 1000), 2) if gen_ms > 0 else None,
        }
    return answer, stats


class Worker:
    """Keeps one llama_serve process alive so the model is loaded only once."""

    def __init__(self):
        self.proc = None
        self.buffer = b""

    @property
    def warm(self):
        return self.proc is not None and self.proc.poll() is None

    def stop(self):
        if self.proc is not None:
            try:
                self.proc.kill()
                self.proc.wait(timeout=5)
            except Exception:
                pass
        self.proc = None
        self.buffer = b""

    def _read_until(self, marker, timeout):
        """Read the worker's output until `marker` followed by a newline, or raise on timeout."""
        deadline = time.time() + timeout
        fd = self.proc.stdout.fileno()
        while True:
            at = self.buffer.find(marker)
            if at >= 0:
                end = self.buffer.find(b"\n", at)
                if end >= 0:
                    chunk, self.buffer = self.buffer[:end], self.buffer[end + 1:]
                    return chunk
            left = deadline - time.time()
            if left <= 0:
                raise subprocess.TimeoutExpired("llama_serve", timeout)
            if not select.select([fd], [], [], min(left, 1.0))[0]:
                if self.proc.poll() is not None:
                    raise RuntimeError("llama_serve stopped (exit code %s)" % self.proc.returncode)
                continue
            data = os.read(fd, 65536)
            if not data:
                raise RuntimeError("llama_serve stopped (exit code %s)" % self.proc.poll())
            self.buffer += data

    def start(self):
        self.stop()
        cmd = [LLAMA_SERVE, f"--model_path={MODEL}", f"--tokenizer_path={TOKENIZER}",
               f"--cpu_threads={THREADS}", f"--seq_len={SEQ_LEN}", "--temperature=0"]
        log = open(os.path.join(HOME, "llama_serve.log"), "ab")
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, bufsize=0)
        try:
            self._read_until(b"READY", 120)
        except Exception:
            self.stop()
            raise

    def ask(self, prompt):
        if not self.warm:
            self.start()
        data = prompt.encode("utf-8")
        try:
            self.proc.stdin.write(str(len(data)).encode() + b"\n" + data)
            self.proc.stdin.flush()
            chunk = self._read_until(DONE, TIMEOUT_S)
        except Exception:
            self.stop()                      # start fresh next time
            raise
        text, _, tail = chunk.partition(DONE)
        info = json.loads(tail.decode("utf-8", "replace").strip())
        return text.decode("utf-8", "replace"), info


worker = Worker()


class ExplainCache:
    """Finished scan explanations, kept in a small JSON file so they survive a restart.
    The key is a hash of the model name, the length setting and the whole prompt, so changing the advice,
    the wording or the model makes the old answers unused on their own."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.items = {}
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                self.items = {k: v for k, v in data.items()
                              if isinstance(v, dict) and v.get("answer") and isinstance(v.get("stats"), dict)}
        except FileNotFoundError:
            pass
        except Exception as err:                     # a damaged file is ignored, not fatal
            print("explain cache ignored:", err, flush=True)

    @staticmethod
    def key(prompt):
        raw = f"{os.path.basename(MODEL)}|{SEQ_LEN}|{prompt}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get(self, prompt):
        with self.lock:
            return self.items.get(self.key(prompt))

    def put(self, prompt, answer, stats):
        with self.lock:
            self.items[self.key(prompt)] = {"answer": answer, "stats": stats, "saved": int(time.time())}
            try:
                tmp = self.path + ".tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(self.items, f)
                os.replace(tmp, self.path)           # all or nothing, never a half-written file
            except Exception as err:                 # not saving is fine, the answer still goes out
                print("explain cache not saved:", err, flush=True)

    def __len__(self):
        with self.lock:
            return len(self.items)


explain_cache = ExplainCache(CACHE_FILE)
prewarming = threading.Event()


def run_llama(prompt):
    """Answer one prompt. Uses the always-loaded worker if llama_serve exists, else llama_main."""
    if not os.path.exists(LLAMA_SERVE):
        return run_llama_oneshot(prompt)
    text, info = worker.ask(prompt)
    if not info.get("ok"):
        raise RuntimeError("llama_serve failed to generate")
    answer = re.split(r"<\|eot_id\||<\|end_of_text\|", text)[0].strip()
    if not answer:
        raise RuntimeError("llama_serve gave an empty answer")
    tokens = info.get("generated_tokens", 0)
    gen_s = info.get("total_s", 0) - max(info.get("first_token_s", 0), 0)
    stats = {
        "load_s": 0.0,                       # the model was already loaded
        "first_token_s": round(info.get("first_token_s", 0), 2),
        "generated_tokens": tokens,
        "tokens_per_s": round((tokens - 1) / gen_s, 2) if gen_s > 0 and tokens > 1 else None,
        "warm": True,
    }
    return answer, stats


def authorised():
    return hmac.compare_digest(request.headers.get("X-Token", ""), TOKEN)


@app.get("/health")
def health():
    return jsonify(ok=True, model_found=os.path.exists(MODEL), llama_found=os.path.exists(LLAMA_MAIN),
                   busy=busy.locked(), warm=worker.warm, fast_runner_found=os.path.exists(LLAMA_SERVE),
                   stored_explanations=len(explain_cache), prewarming=prewarming.is_set())


@app.post("/ask")
def ask():
    if not authorised():
        return jsonify(error="bad or missing X-Token"), 401
    body = request.get_json(silent=True) or {}
    question = str(body.get("question") or "").strip()[:300]
    if not question:
        return jsonify(error="question is empty"), 400
    fact = str(body.get("fact") or "").strip()[:600] or None
    if not busy.acquire(blocking=False):
        return jsonify(error="Llama is busy, try again in a moment", busy=True), 429
    started = time.time()
    try:
        answer, stats = run_llama(build_ask_prompt(question, fact))
    except subprocess.TimeoutExpired:
        return jsonify(error="Llama took too long"), 504
    except Exception as err:
        return jsonify(error=str(err)), 500
    finally:
        busy.release()
    return jsonify(answer=answer, engine="ExecuTorch", device="Raspberry Pi 5 · Llama 3.1 8B",
                   seconds=round(time.time() - started, 1), **stats)


@app.post("/explain")
def explain():
    if not authorised():
        return jsonify(error="bad or missing X-Token"), 401
    body = request.get_json(silent=True) or {}
    key = find_key(body.get("label"))
    if key is None:
        return jsonify(error="unknown label", known=sorted(ADVICE)), 400
    try:
        confidence = None if body.get("confidence") is None else float(body["confidence"])
    except (TypeError, ValueError):
        return jsonify(error="confidence must be a number from 0 to 1"), 400
    prompt = build_prompt(key, confidence)
    started = time.time()
    saved = explain_cache.get(prompt)
    if saved:                                        # stored earlier: instant, even while Llama is busy
        return jsonify(label=key, explanation=saved["answer"], seconds=round(time.time() - started, 2),
                       cached=True, **saved["stats"])
    if not busy.acquire(blocking=False):
        return jsonify(error="Llama is busy, try again in a moment", busy=True), 429
    started = time.time()
    try:
        answer, stats = run_llama(prompt)
        explain_cache.put(prompt, answer, stats)
    except subprocess.TimeoutExpired:
        return jsonify(error="Llama took too long"), 504
    except Exception as err:                       # keep the server alive whatever happens
        return jsonify(error=str(err)), 500
    finally:
        busy.release()
    return jsonify(label=key, explanation=answer, seconds=round(time.time() - started, 1), **stats)


def prewarm_worker():
    """Write and store every explanation that is missing (each item, sure and not sure), one at a time.
    A question that arrives meanwhile is told Llama is busy, as usual."""
    try:
        for key in sorted(ADVICE):
            for confidence in (1.0, 0.0):            # sure, then not sure
                prompt = build_prompt(key, confidence)
                if explain_cache.get(prompt):
                    continue
                with busy:
                    answer, stats = run_llama(prompt)
                explain_cache.put(prompt, answer, stats)
                print("stored explanation:", key, "sure" if confidence else "not sure", flush=True)
    except Exception as err:
        print("prewarm stopped:", err, flush=True)
    finally:
        prewarming.clear()


@app.post("/prewarm")
def prewarm():
    if not authorised():
        return jsonify(error="bad or missing X-Token"), 401
    total = len(ADVICE) * 2
    if prewarming.is_set():
        return jsonify(ok=True, already_running=True, stored=len(explain_cache), total=total)
    prewarming.set()
    threading.Thread(target=prewarm_worker, daemon=True).start()
    return jsonify(ok=True, started=True, stored=len(explain_cache), total=total)


def preload():
    """Load the model right at start-up (busy while loading, so early questions get 429, not a long wait)."""
    with busy:
        try:
            if os.path.exists(LLAMA_SERVE):
                worker.start()
        except Exception as err:
            print("preload failed:", err, flush=True)


if __name__ == "__main__":
    threading.Thread(target=preload, daemon=True).start()
    app.run(host="0.0.0.0", port=5001, threaded=True)
