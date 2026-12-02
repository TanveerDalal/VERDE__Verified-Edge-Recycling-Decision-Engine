# VERDE: Smart Recycling and Waste Segregation Assistant

**Point a camera at an item, find out which UK bin it belongs in. All AI runs on-device on Arm hardware, with no cloud.**

VERDE identifies household waste from a photo and gives clear, UK-relevant disposal advice. The vision model and the language model run locally on a Raspberry Pi 5 and an Android phone using **ExecuTorch**, so user data stays private and the system works without an internet connection.

> MSc Artificial Intelligence team project, Anglia Ruskin University

<p align="center">
  <img src="images/app_home_pi_camera.jpg" width="220" alt="VERDE home screen with the live Pi camera">
  &nbsp;
  <img src="images/app_scan_result.jpg" width="220" alt="Scan result: food or garden waste, 91% match">
  &nbsp;
  <img src="images/pi_setup.jpg" width="250" alt="Raspberry Pi 5 with Camera Module 3">
</p>
<p align="center"><em>Scan an item with the Pi camera → VERDE names the class, shows its confidence and gives disposal advice</em></p>

---

## Why VERDE?

Recycling rules differ between UK local authorities, so people are often unsure which bin to use. Contaminated recycling is frequently sent to landfill. VERDE gives a quick, grounded answer at the moment of disposal, and shows how low-power edge AI can support sustainability goals.

## Features

- **Waste classification** into 8 UK disposal classes with EfficientNet-B0, running on the Raspberry Pi 5 (~31 ms per image) or directly on the phone
- **Disposal advice** from Llama 3.1 8B Instruct (4-bit) on the Pi CPU, grounded in a knowledge base built from UK government recycling guidance
- **Android app** (Kotlin) with phone-only and phone + Pi modes, live Pi camera feed, results with UK bin mapping, an Ask/chat screen, a Bin Guide, scan History and an Impact tab
- **On-phone Llama 3.2 1B** with a fallback chain: phone → Pi → built-in advice
- **WhatsApp access** via the Meta Cloud API: send a photo or a question and get advice back
- **Safety check** that redirects concerning messages to appropriate support resources

## The product

### Android app

<table>
  <tr>
    <td align="center"><img src="images/app_phone_camera.jpg" width="190"><br><b>Scan</b><br>Phone or Pi camera</td>
    <td align="center"><img src="images/app_scan_result.jpg" width="190"><br><b>Result</b><br>Class, confidence, bin</td>
    <td align="center"><img src="images/app_ask_pi_llama.jpg" width="190"><br><b>Ask (Pi)</b><br>Llama 3.1 8B on the Pi</td>
    <td align="center"><img src="images/app_ask_phone_llama.jpg" width="190"><br><b>Ask (phone)</b><br>Llama 3.2 1B on the phone</td>
  </tr>
  <tr>
    <td align="center"><img src="images/app_history.jpg" width="190"><br><b>History</b><br>Past scans and bins</td>
    <td align="center"><img src="images/app_impact.jpg" width="190"><br><b>Impact</b><br>Items kept out of landfill, CO₂ saved</td>
    <td align="center"><img src="images/whatsapp.jpg" width="190"><br><b>WhatsApp</b><br>Send a photo, get advice</td>
    <td align="center"><img src="images/app_home_pi_camera.jpg" width="190"><br><b>Live Pi feed</b><br>Raspberry Pi camera in the app</td>
  </tr>
</table>

### Raspberry Pi 5 edge device

<p align="center">
  <img src="images/pi_setup.jpg" width="300" alt="Raspberry Pi 5 with Camera Module 3">
</p>

<p align="center">
  <img src="images/pi_llama_terminal.png" width="760" alt="Llama 3.1 8B Instruct running on the Pi">
  <br><em>Llama 3.1 8B Instruct answering a disposal question on the Pi's Arm CPU through ExecuTorch (2.56 tokens/s)</em>
</p>

## Waste classes

| Class | Examples |
|---|---|
| Paper and card | Newspaper, cardboard boxes |
| Plastic | Bottles, tubs, packaging |
| Glass | Jars, bottles |
| Metal | Cans, tins, foil |
| Food and garden | Food scraps, vegetation |
| Textile | Clothing, shoes |
| Special | Batteries, electricals, light bulbs |
| General waste | Items that can't be recycled |

## System architecture

```
 Android app (Kotlin) ──Wi-Fi──► Raspberry Pi 5 server (Python)
   │  phone-only mode:              ├─ Camera Module 3 capture
   │  EfficientNet-B0 (.pte)        ├─ EfficientNet-B0 classifier (ExecuTorch + XNNPACK)
   │  Llama 3.2 1B                  ├─ Knowledge base lookup (JSON)
   │                                └─ Llama 3.1 8B Instruct, 4-bit (ExecuTorch, persistent server)
   │
 WhatsApp ──► Meta Cloud API ──► webhook server (Cloudflare tunnel) ──► classifier + advice
```

**Edge pipeline:** PyTorch model → `torch.export` → `to_edge_transform_and_lower` (XNNPACK partitioner) → `.pte` file → ExecuTorch runtime on the Pi and on Android. The deployed model file is identical on both devices (verified by file hash).

## Dataset

The dataset was built in three stages, each audited in its own analysis notebook:

| Version | Images | What changed |
|---|---|---|
| 1.0 | 4,752 | RealWaste only, 9 classes. Baseline analysis: class balance, image properties, duplicates, corrupt files, 70/15/15 split |
| 2.0 | 14,424 | Merged RealWaste with Garbage Classification v2 and a third source (audited; ~65% duplicates removed), relabelled into 8 UK disposal classes, imbalance cut from 2.90x to 2.24x, resized to 224×224 |
| **3.0** | **61,824** | Added GlobalWasteData (68 subclasses mapped to 8) and a Hugging Face waste dataset; exact + perceptual-hash deduplication; 2,131 test-set copies removed to prevent leakage; "special" class grown from 995 to 12,718 images |

The 2.0 train/validation/test split was kept frozen inside 3.0 so results stay comparable across versions. Only about 50% of the 94,439 candidate images survived mapping, deduplication and quality checks.

<p align="center">
  <img src="images/chart_dataset_size.png" width="420" alt="Dataset size by version">
  <img src="images/chart_special_class.png" width="420" alt="Special class growth">
</p>

## Results

### Model benchmark (3.0 dataset, test set)

| Model | Test accuracy | Notes |
|---|---|---|
| **EfficientNet-B0** | **93.0%** | Macro F1 0.927, 16.1 MB, 37.1 ms per image (CPU), **selected** |
| EfficientNet-B1 | 92.8% | Larger, no gain |
| EfficientNet-B2 | 92.8% | Larger, no gain |
| MobileNetV3-Large | 91.9% | Fastest alternative |
| EfficientNet-Lite0 | 91.3% | |
| ResNet-50 | 89.8% | 94.1 MB (~5.9× B0), ~2.4× slower per image |

<p align="center">
  <img src="images/chart_accuracy.png" width="420" alt="Test accuracy on Data 3.0">
  <img src="images/chart_speed.png" width="420" alt="CPU time per photo">
</p>

### Training-strategy ablation (EfficientNet-B0, mean over 3 seeds)

| Configuration | Test accuracy |
|---|---|
| Frozen backbone + resampling | 83.2% |
| Frozen backbone + class-weighted loss | 82.9% |
| **Fine-tuned + resampling** | **93.0%** |
| Fine-tuned + class-weighted loss | 93.0% |

Fine-tuning adds about 10 percentage points; the choice of imbalance handling makes no measurable difference. Model selection used validation results only. The same pattern held for MobileNetV3-Large and ResNet-50.

<p align="center">
  <img src="images/chart_ablation.png" width="520" alt="EfficientNet-B0 training strategies">
</p>

**Deployed model:** EfficientNet-B0, fine-tuned with resampling (seed 42), at **92.9%** test accuracy.

### Real-world validation

On 24 hand-labelled photos of real household items, models scoring 93–95% on the dataset test set reached only **42–62%**. The deployed model scored **50.0% (12/24)**. Four times more training data did not close this gap between clean dataset images and cluttered real photos, which is the main open problem.

<p align="center">
  <img src="images/chart_domain_gap.png" width="420" alt="Deployed B0: dataset test set vs real photos">
</p>

### Edge performance (Raspberry Pi 5)

| Metric | Result |
|---|---|
| Classifier inference | ~31 ms (median) |
| End-to-end classify request | ~0.17 s |
| Server memory | ~840 MB |
| Camera capture (after fix) | < 0.2 s (was 2.5 s) |
| Llama 3.1 8B Instruct model | 4.0 GB, 4-bit (8da4w), context 1024 |
| Llama load time | ~14 s |
| Llama generation speed | ~2.6 tokens/s |
| Full advice answer | 17.7 s with the model kept loaded (32.3 s when reloaded each time) |

## Hardware

- Raspberry Pi 5 (16 GB) with active cooling
- Raspberry Pi Camera Module 3
- Android phone (tested on a Samsung S26 Ultra)
- PC with WSL for model export
- Raspberry Pi AI HAT+ 2 (fitted, not yet used; see future work)

## Getting started (Raspberry Pi)

```bash
# Check the Pi's IP address
hostname -I

# Start the VERDE server
cd ~/projects/verde && source .venv/bin/activate
nohup python pi/server.py > ~/server.log 2>&1 &

# Check it is running
curl -s http://localhost:5000/health
```

Main endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /health` | Server status |
| `POST /classify` | Send a photo, receive the class, confidence and advice |

The Android app connects to the Pi over the same Wi-Fi network; enter the Pi's IP address in the app.

### Exporting Llama for the Pi

Llama was exported on a PC following the Arm Learning Path *"Run Llama 3 on a Raspberry Pi 5 using ExecuTorch"* (ExecuTorch 1.0), with KV cache, SDPA, XNNPACK, 8da4w quantisation (group size 128), 4-bit embeddings and a 1024-token context. The runner (`llama_main`) was built from source on the Pi.

## Future work

- **Close the real-world gap:** collect and train on cluttered real photos captured by the VERDE camera
- **AI HAT+ 2:** move vision and language workloads onto the Hailo-10H accelerator
- **VERDE smart bin:** a modular bin that classifies dropped items, checks for liquid, and sorts them into Recycle, Waste and Special compartments
- **Street robot mode:** a click-on drive base with LiDAR and a robotic arm that turns the smart bin into a litter-collecting robot
- **Industry dashboard:** fill levels and waste data for councils, campuses and recycling firms

<p align="center">
  <img src="images/future_smart_bin_design.png" width="820" alt="VERDE smart bin concept design">
  <br><em>Concept: the VERDE smart bin</em>
</p>
<p align="center">
  <img src="images/future_modular_smart_bin.png" width="820" alt="VERDE modular smart bin and street robot concept">
  <br><em>Concept: one product, two modes (wheels off = smart bin, wheels on = street robot)</em>
</p>

## Acknowledgements

- Datasets: RealWaste, Garbage Classification v2, GlobalWasteData (Ijaz et al., 2026) and a Hugging Face waste dataset
- PyTorch and ExecuTorch; Meta Llama 3.1 and 3.2
- Arm Learning Paths
- UK government recycling guidance, used for the knowledge base
- Anglia Ruskin University

## Licence

Add a licence before making the repository public. Dataset images keep the licences of their original sources, and Llama models are covered by Meta's Llama licence.
