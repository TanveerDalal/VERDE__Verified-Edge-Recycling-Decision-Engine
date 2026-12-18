# VERDE app

This folder holds the two versions of the VERDE phone app. Version 1 is finished and working. Version 2 is the rebuild we have just started.

| | Folder | Built with | Status |
|---|---|---|---|
| **Version 1** | [`VERDE`](VERDE) | Kotlin, native Android | Working, used for the demo |
| **Version 2: VERDE 2.0** | [`VERDE 2.0`](VERDE%202.0) | React Native, Expo, TypeScript | In progress |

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

VERDE 2.0 is a rebuild of the resident app with a cleaner design. It follows the concept in [`design`](../design) and the Jira tickets SCRUM-5, SCRUM-15, SCRUM-16 and SCRUM-17.

**Goals**

- **Answer first.** The Result screen opens with the bin, in the bin's colour, before any steps.
- **Light, Dark and System themes**, remembered between launches (SCRUM-17).
- **One shared set of colours** for the whole app, so the design stays consistent (SCRUM-16).
- **The same Pi, unchanged.** VERDE 2.0 uses the same classifier and Llama servers as version 1, so nothing on the Pi has to change.
- **Easier to read and use:** large touch targets and screen-reader labels.
- **Written in TypeScript**, so one codebase can later run on iPhone as well as Android.

**First version of the core screens**

| Screen | What it will do |
|---|---|
| Scan | Pi camera, phone photo or a photo from the gallery, with a Pi online/offline indicator |
| Result | Bin banner first, then steps, warnings and "not sure" alternatives |
| Ask | Chat with Verde, switching between Llama on the Pi and built-in answers on the phone |
| Settings | Theme, Pi address, Llama token and a connection test |

**Where we are**

- [x] Expo + TypeScript project created
- [x] Rules ported from version 1: the 8 waste classes, UK bins, checked recycling facts, safety reply
- [x] Theme (Light, Dark, System) and saved settings
- [x] Settings screen with a connection test for the Pi classifier and Llama
- [x] Scan screen (Pi camera, phone photo or gallery photo) and Result screen with the bin first
- [x] Bottom tabs: Scan, Ask and Settings
- [x] Ask screen: chat with a switch between Llama on the Pi and built-in answers on the phone, with the safety check first

The app is being built step by step, so the checklist above is the best guide to what works today.

**Not in VERDE 2.0 yet**

- Running Llama 3.2 1B on the phone. This needs a native build, so for now "on phone" means the built-in checked answers.
- History, Impact, Bin Guide and WhatsApp, which are still only in version 1.
- The map, voice mode, bin days and smart-bin screens from the design concept.

**Run it**

```
cd "VERDE 2.0"
npm install
npx expo install --fix
npx expo start
```

Scan the QR code with the Expo Go app on a phone that is on the same Wi-Fi as the Pi. Then open Settings and enter the Pi address and token.
