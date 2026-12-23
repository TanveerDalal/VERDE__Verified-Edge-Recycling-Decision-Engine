# VERDE app

This folder holds the two versions of the VERDE phone app. Version 1 is finished and working. Version 2 is the rebuild, and most of it already works.

| | Folder | Built with | Status |
|---|---|---|---|
| **Version 1** | [`VERDE`](VERDE) | Kotlin, native Android | Working, used for the demo |
| **Version 2: VERDE 2.0** | [`VERDE 2.0`](VERDE%202.0) | React Native, Expo, TypeScript | Working, still growing |

---

## Version 1: the first app

The first app is a native Android app written in Kotlin (`com.verde.app`). It was built to prove the whole idea end to end: take a photo of an item, find out which UK bin it goes in, and ask questions about it.

<p align="center">
  <img src="../images/app_home_pi_camera.jpg" width="180" alt="Home screen with the live Pi camera">
  &nbsp;
  <img src="../images/app_scan_result.jpg" width="180" alt="Scan result with bin and confidence">
  &nbsp;
  <img src="../images/app_ask_pi_llama.jpg" width="180" alt="Ask screen answered by Llama on the Pi">
  &nbsp;
  <img src="../images/app_impact.jpg" width="180" alt="Impact screen">
</p>

**What it does**

- **Scan** an item with the phone camera, or with the Raspberry Pi camera and its live feed.
- **Result** screen with the class, how sure the model is, the bin to use and the disposal steps.
- **Ask** screen, a chat with Verde. A switch picks the Llama that answers: Llama 3.2 1B on the phone, or Llama 3.1 8B on the Raspberry Pi over Wi-Fi.
- **Bin Guide**, **History** of past scans and an **Impact** tab.
- A built-in **safety check**, so a message that sounds like someone is in danger gets support information and never recycling advice.
- **WhatsApp** sharing through the Meta Cloud API.

**How it talks to the Pi**

- The classifier runs on port 5000 (`/health`, `/scan`, `/classify`).
- Llama 3.1 8B runs on port 5001 (`/ask`, protected by a token).
- The Pi's address and the token are typed into the app on the phone. They are not stored in the code.

**Why we are building a second version**

- Version 1 only runs on Android.
- It has one dark look and no theme setting.
- The new design concept (see [`design`](../design)) asks for a Light, Dark and System theme and a result screen that leads with the bin.

---

## Version 2: VERDE 2.0

VERDE 2.0 is a rebuild of the resident app in React Native, Expo and TypeScript. It follows the concept in [`design`](../design). It works on the phone alone, and the Raspberry Pi is optional. The full guide is in [`VERDE 2.0/README.md`](VERDE%202.0/README.md).

<p align="center">
  <img src="VERDE%202.0/docs/screenshots/home.jpg" width="150" alt="Home">
  &nbsp;
  <img src="VERDE%202.0/docs/screenshots/result.jpg" width="150" alt="Result: the bin comes first">
  &nbsp;
  <img src="VERDE%202.0/docs/screenshots/map.jpg" width="150" alt="Map of recycling points with a walking route">
  &nbsp;
  <img src="VERDE%202.0/docs/screenshots/bin-days.jpg" width="150" alt="Bin days">
</p>

*The cards marked "example" on Home are placeholders until there is real data behind them.*

**Where we are**

- [x] Expo + TypeScript project, Light / Dark / System themes, saved settings
- [x] Rules ported from version 1: the 8 waste classes, UK bins, checked recycling facts, safety reply
- [x] Scan with phone or Pi camera and phone or Pi model, and a Result screen that leads with the bin
- [x] Ask Verde with Llama 3.2 1B on the phone, Llama 3.1 8B on the Pi, or built-in checked answers
- [x] Scan history, activity score, help and tips, "Wrong answer? Tell us"
- [x] Continue on WhatsApp, and a choice of Pi or phone answering Verde's WhatsApp number
- [x] Map of Cambridge recycling points with walking routes (OpenStreetMap, works offline as street lines)
- [x] Bin days: council dates, each bin's own day, skip or move a collection, evening reminders, Google Calendar link
- [ ] Real GPS on the phone (needs the next build)
- [ ] Verde assistant: voice control for blind and low-vision users
- [ ] Live lens, home smart-bin screens and discounts from the design concept

**Run it**

VERDE 2.0 needs a development build, because Expo Go cannot load its native modules. The steps are in [`VERDE 2.0/README.md`](VERDE%202.0/README.md#run-it).
