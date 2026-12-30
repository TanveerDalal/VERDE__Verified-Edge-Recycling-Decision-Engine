# VERDE on the Raspberry Pi

Everything that runs on VERDE's Raspberry Pi 5 lives here: the camera and classifier server, the Llama server, the WhatsApp bot, the checked recycling facts, and their tests. The Pi uses its Arm CPU. The AI HAT+ 2 is fitted but not used yet.

## The three services

| Service | File | Port | What it does |
|---|---|---|---|
| Classifier | `server.py` | 5000 | Runs the Camera Module 3, classifies a photo with EfficientNet-B0 (ExecuTorch) and returns the bin and advice |
| Llama | `llama_server.py` | 5001 | Llama 3.1 8B Instruct (4-bit, ExecuTorch) puts a checked fact into plain words |
| WhatsApp bot | `whatsapp_webhook.py` | 8080 and 8081 | Answers WhatsApp photos and questions, and passes questions to the phone in phone mode |

On the Pi they can run as services: `verde-classifier`, `verde-llama`, `verde-whatsapp` and `verde-ngrok` (the tunnel that lets Meta reach port 8080).

## Files

| File | What it does |
|---|---|
| `server.py` | The classifier server. Endpoints: `GET /health`, `GET /stream` (live preview), `GET /snapshot`, `GET /last_scan`, `POST /scan` (Pi camera), `POST /classify` (photo from the phone) |
| `camera.py` | Keeps the camera running, so the live preview streams to the phone and a scan grabs a full-size frame straight away |
| `config.py` | Server, camera and preview settings in one place (port 5000, 2304×1296 capture, 720p preview, 224×224 model input) |
| `classifier.py` | Loads the ExecuTorch model once and classifies a 224×224 image. Run it on its own to time a scan |
| `advice.py` | The checked advice for each of the 8 UK classes: bin, steps, warnings and why it matters |
| `llama_server.py` | `POST /explain` (a scan result), `POST /ask` (a free question), `POST /prewarm` and `GET /health`. Scan explanations are stored, so a repeated item comes back in about 2 ms. Free questions are never stored |
| `whatsapp_webhook.py` | The WhatsApp bot. Checks Meta's signature on every message, runs a safety check first, classifies photos and answers questions from checked facts |
| `handoff.py` | "Continue on WhatsApp": one-time codes that carry a scan or chat from the app to WhatsApp. Kept in memory only, and dropped after use or 30 minutes |
| `knowledge_uk.json` | 76 checked UK recycling facts, with the Greater Cambridge rules. Must stay identical to the copies in the app and the Switchboard |
| `mem_compare.py` | Measures the model's memory and speed on the Pi |
| `requirements.txt` | Lists Flask. The servers also use picamera2, ExecuTorch, PyTorch, Pillow, NumPy and requests, which are installed on the Pi |
| `test_*.py` | 91 tests for the Llama prompts, stored explanations, handoff, WhatsApp replies and shared questions |

## How a question is answered

1. **Safety first.** Someone who sounds in danger gets support information, never recycling advice.
2. **The checked fact.** The question is matched against `knowledge_uk.json`.
3. **Llama's wording.** Llama rewrites only that fact in one or two short sentences. With no checked fact, or if Llama is busy or off, the built-in answer is sent instead.

Llama answers one request at a time. A second request while it is busy gets HTTP 429, so scans on port 5000 stay quick.

## WhatsApp: Pi mode and phone mode

The VERDE app chooses which side answers, and the Pi remembers the choice after a restart.

- **Pi mode:** Llama 3.1 8B on this Pi answers.
- **Phone mode:** Llama 3.2 1B on the phone answers, through the Cloudflare switchboard or the phone relay on port 8081.

Photos and safety checks always run on the Pi. The relay on port 8081 only works on the home network, and every call needs the Llama token.

## Starting the classifier

The Pi keeps these files in `~/projects/verde/pi` (small "p" on the Pi). Copy changes from this folder into it.

```bash
hostname -I
cd ~/projects/verde && source .venv/bin/activate && nohup python pi/server.py > ~/server.log 2>&1 &
curl -s http://localhost:5000/health
```

The classifier loads `~/projects/verde/models/model.pte` and `class_names.json`. The deployed model is EfficientNet-B0 (T3, seed 42), stored in the repo as [`models/model_b0_3_t3_seed42.pte`](../models).

## Settings and secrets

Tokens and keys are set as environment variables on the Pi (the WhatsApp ones live in `~/.verde_whatsapp.env`). They are never kept in this repository, and message text is never written to the logs.

| Variable | Used by |
|---|---|
| `VERDE_LLAMA_TOKEN` | Llama server, WhatsApp relay and the app (sent as `X-Token`) |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp bot |
| `LLAMA_MAIN`, `LLAMA_MODEL`, `LLAMA_TOKENIZER` | Where the Llama runner and model files are (defaults under the home folder) |

## Running the tests

From this folder:

```bash
python -m unittest discover -p "test_*.py" -v
```

The tests use no network and no real Llama.

## Speed on the Pi

| What | Time |
|---|---|
| Classifier, one photo | ~31 ms |
| Stored scan explanation | ~2 ms |
| Llama 3.1 8B generation | ~2.4–2.6 tokens/s, with about 8 s to read the prompt |

Free questions to the 8B model can take 15–20 seconds, so the next step is to switch the Pi's Llama to 3.2 1B and to start moving the classifier and Llama onto the AI HAT+ 2.

## History

The Pi files were once split between a `pi` and a `Pi` folder: Windows treats them as one folder, but GitHub showed two. They were merged here on 30 December 2026, and four unused backup copies were removed. Git history still has them.
