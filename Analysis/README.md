# VERDE analysis notebooks

These Kaggle notebooks hold all the data and model work behind VERDE's waste classifier: building the dataset, benchmarking ten CNNs, testing training strategies and checking the models on real photos. The work ran in three rounds, each in its own folder. Each round was started by what the last one found.

| Round | Weeks | Dataset | Why it was needed |
|---|---|---|---|
| [V1](Analysis%20and%20Investigation%20V1) | 2–3 | 4,752 images, 9 classes (RealWaste) | First look at the data and a baseline model |
| [V2](Analysis%20and%20Investigation%20V2) | 4–6 | 14,424 images, 8 UK classes | The V1 model scored 89% on its test set but failed on live Pi photos |
| [V3](Analysis%20and%20Investigation%20V3) | 7–8 | 61,824 images, 8 UK classes | V2 models scored 93–95% on the test set but only 42–54% on our own photos |

## V1: first dataset and baseline (Weeks 2–3)

| Notebook | What it does | Result | Run by |
|---|---|---|---|
| `verde-data-analysis.ipynb` | Analyses the Kaggle "Waste Classification" dataset: class balance, image sizes, duplicates, corrupt files, similar-looking classes, and a 70/15/15 split | The split used by the baseline | Smarika |
| `verde-baseline-model.ipynb` | Trains MobileNetV3-Small on that exact split | 89.1% test accuracy, macro F1 0.898 | Smarika |

## V2: merged UK dataset, benchmark and ablation (Weeks 4–6)

| Notebook | What it does | Result | Run by |
|---|---|---|---|
| `verde-data-analysis-V2.ipynb` | Audits four candidate datasets, removes duplicates and label conflicts, merges the labels into 8 UK disposal classes and resizes everything to 224×224 | 14,424 images; class imbalance cut from 2.90x to 2.24x | Smarika, with Tanveer |
| `10 CNN Benchmark/verde-mobilenet-benchmark.ipynb` | MobileNetV3-Small, MobileNetV3-Large and MobileNetV2 | V3-Large best at 93.0% | Smarika |
| `10 CNN Benchmark/verde-efficientnet-benchmark.ipynb` | EfficientNet-B0, B1, B2 and Lite0 against MobileNetV3-Large | B0, B1, B2 and V3-Large within about 1 point (93.6–94.5%); B0 chosen for its size and accuracy | Tanveer |
| `10 CNN Benchmark/verde-restnet-benchmark.ipynb` | ResNet-18, 34 and 50 against EfficientNet-B0 and MobileNetV3-Large | ResNet-50 best at 93.5%, still behind B0 and 5.9× larger | Sanjeev |
| `Frozen_Unfrozen_Imblance/verde-efficientnet-b0-training-strategy-ablation.ipynb` | Frozen vs fine-tuned backbone, resampling vs class weights, three seeds each | Fine-tuning is essential (94.5% vs 87%); imbalance handling makes no difference | Tanveer |
| `Frozen_Unfrozen_Imblance/verde-mobilenetv3-large-training-strategy-abla.ipynb` | The same ablation on MobileNetV3-Large | Same pattern (macro F1 0.933 fine-tuned vs 0.863 frozen) | Smarika |
| `Frozen_Unfrozen_Imblance/verde-resnet-50-training-strategy-ablation.ipynb` | The same ablation on ResNet-50 | Same pattern (92.7% vs 84%); still behind B0 | Sanjeev |
| `verde-final-models-real-photo-check.ipynb` | Tests the three final models on 24 hand-labelled photos of real household items | Only 42–54% on real photos, against 93–95% on the test set | Tanveer (photos by Smarika) |

## V3: wider dataset and re-benchmark (Weeks 7–8)

| Notebook | What it does | Result | Run by |
|---|---|---|---|
| `verde-data-analysis-V3.ipynb` | Adds GlobalWasteData and a Hugging Face waste dataset to the frozen 2.0 dataset, with exact and perceptual-hash deduplication and leakage checks | 61,824 images; 2,131 test-set copies removed; "special" class grown from 995 to 12,718 | Tanveer and Smarika |
| `10 CNN benchmark/verde-mobilenet-benchmark-v3 (1).ipynb` | MobileNet benchmark on the 3.0 data | V3-Large still best at 91.5%; 42–46% on our real photos | Smarika |
| `10 CNN benchmark/verde-efficientnet-benchmark-v3.ipynb` | EfficientNet benchmark on the 3.0 data | **B0 best at 93.0% (macro F1 0.928), 16.1 MB, 37 ms per photo** | Tanveer |
| `10 CNN benchmark/verde-restnet-benchmark-v3.ipynb` | ResNet benchmark on the 3.0 data | ResNet-50 at 90.0%, 3 points behind B0, 5.9× larger and 2.4× slower | Sanjeev |
| `verde-efficientnet-b0-ablation-v3.ipynb` | The training-strategy ablation repeated on the 3.0 data | Fine-tuned 93.0% vs frozen 82.9–83.2%; T3 seed 42 chosen and deployed | Tanveer |

## What the three rounds showed

- **EfficientNet-B0 is the model VERDE runs**, on both the Raspberry Pi and the phone. It was the best mix of accuracy, size and speed in both V2 and V3.
- **Fine-tuning matters; imbalance handling doesn't.** Fine-tuning added about 10 points in every model family. Resampling and class weights tied.
- **Bigger models don't help.** B1, B2 and the ResNets cost more time and memory for no gain.
- **The real-photo gap is the open problem.** Four times more training data didn't move real-photo accuracy (42–62%), so real photos from the VERDE camera matter more than model choice.

## Who did the analysis

The analysis was done during Version 1 of VERDE (Weeks 1–10), when the project had three people. Sanjeev and Smarika did not continue after Week 10. Later work, including VERDE 2.0, was done by Tanveer alone, and none of it changed these notebooks. See [Docs](../Docs) for the full logbook.

## Running the notebooks

They were written for Kaggle. Turn on a GPU and Internet before running: Internet is needed once to download the pretrained weights. Each notebook explains its sections, and the benchmark and ablation notebooks use the same split as their round's data-analysis notebook, so results stay comparable.
