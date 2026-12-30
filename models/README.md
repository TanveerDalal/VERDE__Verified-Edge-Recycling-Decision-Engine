# VERDE models

This folder holds VERDE's waste classifier, ready to run, and the scripts that turned the trained PyTorch models into ExecuTorch files for Arm devices.

| File | What it is |
|---|---|
| `model_b0_3_t3_seed42.pte` | **The deployed classifier.** EfficientNet-B0 as an ExecuTorch file (16.1 MB), used by the Raspberry Pi and by the VERDE 2.0 app on the phone |
| `export_b0.py` | Exports a trained EfficientNet-B0 checkpoint to ExecuTorch (the script used for the model above) |
| `export_vision.py` | Exports the first baseline, MobileNetV3-Small with 9 classes, from Week 3. Kept as a record |
| `export_llama.md` | A placeholder for the Llama export notes (see "Llama on the Pi" below) |

## The deployed classifier

| | |
|---|---|
| Model | EfficientNet-B0, ImageNet-pretrained, fine-tuned on the 3.0 dataset (61,824 images) |
| Training | Configuration T3 (fine-tuned backbone, resampling for class imbalance), seed 42, picked on validation results only |
| Test accuracy | 92.9% on the 3.0 test set |
| Real photos | 50.0% (12 of 24) on hand-labelled household photos, the main open problem |
| Format | ExecuTorch `.pte`, XNNPACK backend (Arm CPU), full precision |
| Speed | About 31 ms per photo on the Raspberry Pi 5 |
| SHA-256 | `900d8f5eccc6cdb5b509c38c3ba39974f9dd82c0da3911fb39b6f12fb04ae388` |

The training, benchmark and ablation notebooks behind this model are in [Analysis](../Analysis).

### Input and output

- **Input:** one RGB photo as a `1 × 3 × 224 × 224` tensor. Centre-crop to a square, resize to 224 × 224, scale to 0–1, then normalise with the ImageNet mean `[0.485, 0.456, 0.406]` and standard deviation `[0.229, 0.224, 0.225]`.
- **Output:** 8 scores, one per UK disposal class, in this order:

| # | Class | # | Class |
|---|---|---|---|
| 0 | `food_garden` | 4 | `paper_card` |
| 1 | `general` | 5 | `plastic` |
| 2 | `glass` | 6 | `special` |
| 3 | `metal` | 7 | `textile` |

The Pi and the app both show "Not sure" when the top score is below 60%.

### Where it is used

- **Raspberry Pi:** copied to `~/projects/verde/models/model.pte`, next to `class_names.json`, and loaded once by `Pi/classifier.py`.
- **VERDE 2.0 app:** downloaded once from this folder on GitHub (`master` branch) and kept on the phone. See `Android Development/VERDE 2.0/src/scan/model.ts`.

The app downloads the file from this exact path, so **don't rename or move `model_b0_3_t3_seed42.pte`**, or phone scanning will stop working for new installs. To ship a new model, add it under a new name and change `MODEL_URL` in `model.ts` in the same commit.

## Exporting a classifier

`export_b0.py` expects the checkpoint saved by the training notebook (`verde_model.pth`, holding `class_names` and the model weights) in the same folder:

```bash
python export_b0.py
```

It rebuilds EfficientNet-B0 with an 8-class head, exports it with a fixed `1 × 3 × 224 × 224` input, lowers it to XNNPACK and writes `model_b0.pte`. It prints the class names; save them as `class_names.json` next to the model on the Pi. After export, the outputs were checked against PyTorch on test images, and the file hashes on the Pi and the phone were checked to match.

## Llama on the Pi

The Llama model files are about 4 GB, so they are not in this repository. They live on the Pi under `~/llama3-files`.

Llama 3.1 8B Instruct was exported on a PC with WSL, following the Arm Learning Path *"Run Llama 3 on a Raspberry Pi 5 using ExecuTorch"* (ExecuTorch 1.0), with:

- KV cache and SDPA
- XNNPACK
- 8da4w quantisation (group size 128) and 4-bit embeddings
- a 1,024-token context. The default 128 tokens cut answers off.

The runner (`llama_main`) was built from source on the Pi. On the phone, VERDE 2.0 runs Llama 3.2 1B through react-native-executorch, so nothing here is needed for it.

**Next step:** switch the Pi's Llama to 3.2 1B, because free questions on the 8B model take 15–20 seconds, and start moving the classifier and Llama onto the AI HAT+ 2.
