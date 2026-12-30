# VERDE project documents

This folder holds the project's logbook and the early architecture notes for VERDE (Verified Edge Recycling Decision Engine), an MSc Artificial Intelligence project at Anglia Ruskin University.

| File | What it is |
|---|---|
| [Log Book.pdf](Log%20Book.pdf) | The weekly logbook, Weeks 1–15, easiest to read on GitHub |
| [Log Book.docx](Log%20Book.docx) | The same logbook as an editable Word file |
| [architecture.md](architecture.md) | The first system design and the `/scan` JSON contract between the Pi and the app |

## The logbook

The logbook starts with the project brief (background, aim, objectives, scope and key outcomes), then has one page per week showing who did what. It ends with a summary table of every week.

### Team

VERDE started as a team of three over ten weeks:

- **Tanveer Dalal:** edge AI and the Raspberry Pi system
- **Sanjeev Katuwal:** the mobile app and WhatsApp integration
- **Smarika Shrestha:** data, the knowledge base and testing

All three worked on the model benchmarking. After Week 10, Sanjeev and Smarika did not continue with the project. From Week 11 onwards, Tanveer carried on alone, so all the work logged from Week 11 is his.

### Who worked on which version

| | Version 1 (Weeks 1–10) | VERDE 2.0 (Week 13 onwards) |
|---|---|---|
| **App** | Android app in Kotlin (Jetpack Compose) | New app in React Native and TypeScript (Expo) |
| **Built by** | Tanveer, Sanjeev and Smarika | Tanveer alone |
| **Tanveer** | Raspberry Pi system, ExecuTorch deployment, EfficientNet-B0 on the Pi and phone, Llama 3.1 8B on the Pi, Data Analysis 3.0, the EfficientNet benchmark and ablation, the first app and the Ask tab linked to Pi Llama | Everything: the new design, Scan and Result, Ask Verde with checked answers first, Llama 3.2 1B on the phone, the WhatsApp rebuild and Cloudflare switchboard, the Cambridge map with A* routing, Bin days, Profile, Shop and My devices |
| **Sanjeev** | A consumer version of the app, Llama 3.2 1B on the phone, the first WhatsApp integration, the ResNet benchmark and ablation | Did not continue |
| **Smarika** | Data analysis, the MobileNet benchmark and ablation, the 24 real test photos, the UK knowledge base, and the History and Impact tabs | Did not continue |

Both apps are kept in the repository under `Android Development`: Version 1 in `VERDE` and the new app in `VERDE 2.0`.

### Week by week

| Week | Focus |
|---|---|
| 1 | Research: ExecuTorch, Llama on Arm, waste datasets, Android setup |
| 2 | Dataset analysis, Raspberry Pi and camera setup, first app linked to the Pi |
| 3 | Baseline model, first ExecuTorch deployment on the Pi, domain gap found |
| 4 | Dataset 2.0 (8 UK classes), MobileNet, EfficientNet and ResNet benchmarks |
| 5 | Training-strategy ablation, EfficientNet-B0 chosen, phone-only mode |
| 6 | Real-photo validation (42–54%), planning more data |
| 7 | Dataset 3.0: 61,824 images, deduplication and leakage removal |
| 8 | Benchmarks on 3.0 (B0 at 93.0%), knowledge base, app and WhatsApp |
| 9 | Llama 3.1 8B running on the Pi through ExecuTorch |
| 10 | Llama 3.1 8B Instruct server on the Pi, connected to the app |
| 11 | Project README and future work planning |
| 12 | Final report, demo video and smart bin design |
| 13 | Jira, new UI design, VERDE 2.0 in React Native, WhatsApp rebuilt |
| 14 | Scanning on the phone, WhatsApp switchboard, Cambridge map, Bin days |
| 15 | Faster checked answers, knowledge base of 76 items, app polish (in progress) |

## About architecture.md

`architecture.md` was written in Week 2, before the classifier and Llama were added, so some stages are still marked as planned. It is kept as a record of the first design. For how VERDE works now, see the [main README](../README.md).
