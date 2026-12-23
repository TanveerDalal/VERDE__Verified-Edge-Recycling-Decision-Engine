<p align="center">
  <img src="assets/verde-logo.png" width="96" alt="VERDE logo">
</p>

# VERDE 2.0

VERDE 2.0 is the resident app for the VERDE recycling project: point the phone at an item, find out which UK bin it goes in, ask Verde about it, find the nearest recycling point in Cambridge and keep track of your bin days. It is a rebuild of the first Kotlin app ([`../VERDE`](../VERDE)) in React Native, Expo and TypeScript, following the design concept in [`design`](../../design).

Most of it works on the phone alone. The Raspberry Pi is optional: it can take the photo, classify it or answer questions, but the phone can do all three by itself.

## What it looks like

Screenshots from a phone running VERDE 2.0. The cards marked "example" on Home and Profile are placeholders until there is real data behind them.

<p align="center">
  <img src="docs/screenshots/home.jpg" width="170" alt="Home: scan card, Ask Verde, bin day and nearest recycling point">
  &nbsp;
  <img src="docs/screenshots/scan.jpg" width="170" alt="Scan: choose the camera and the model, works offline">
  &nbsp;
  <img src="docs/screenshots/result.jpg" width="170" alt="Result: the bin comes first, then the steps">
  &nbsp;
  <img src="docs/screenshots/ask.jpg" width="170" alt="Ask Verde answered by Llama 3.2 1B on the phone">
</p>
<p align="center">
  <img src="docs/screenshots/map.jpg" width="170" alt="Map: nearest battery points with a walking route">
  &nbsp;
  <img src="docs/screenshots/bin-days.jpg" width="170" alt="Bin days: tomorrow, the next collections and each bin">
  &nbsp;
  <img src="docs/screenshots/profile.jpg" width="170" alt="Profile: scan history, activity score, help and feedback">
</p>

The design concept these screens follow is in [`design`](../../design). It also shows the voice screen and the home smart-bin screens, which are not built yet.

## What works today

| Part | What it does |
|---|---|
| **Scan** | Photograph an item, or pick one from the gallery. The camera and the model are chosen separately, so there are four pairs: phone camera or Pi camera, phone model or Pi model. The default is phone and phone, which needs no Wi-Fi. |
| **Result** | The answer comes first: a big banner in the bin's colour, then the steps. If the model is not sure it says so and shows the likeliest classes. |
| **Ask Verde** | A chat. Llama 3.2 1B runs on the phone by default. Llama 3.1 8B on the Pi, or the built-in checked answers, are one tap away. A safety check runs before anything else, so a message that sounds like someone is in danger gets support information, never recycling advice. |
| **Map** | Recycling points around Cambridge from OpenStreetMap, with walking distances and routes along real streets. Tap the map to say where you are. There is an offline street-lines view, and opening hours say "open now" only when they can be read with certainty. |
| **Bin days** | Say your collection day once, or paste the council's own "Your next …" lines. Each bin (black, blue, green, food caddy) has its own date, and bins on the same day are grouped. Skip or move a single collection. Optional reminder the evening before at a time you pick, and an "Add to Google Calendar" button. |
| **Continue on WhatsApp** | One tap hands a scan or a chat to the Pi, then opens WhatsApp with a short code ready to send. |
| **WhatsApp answers** | Choose which side answers Verde's WhatsApp number: the Pi, or this phone. |
| **Profile** | Scan history, an activity score, help and tips, "Wrong answer? Tell us" and feedback. The Account page holds personal information (kept on the phone), every setting and the legal pages. |
| **Themes** | Light, Dark and System, remembered between launches. |

Discounts and Inbox are in the design but have no real data yet, so they are clearly labelled as examples.

## How the map and bin days work

- **Map data.** `tools/map/build_map_data.py` turns the Geofabrik Cambridgeshire extract of OpenStreetMap into one file, `src/data/cambridge-map.json`, that ships inside the app. There is no map server, and the app never sends your position anywhere.
- **Routing.** Routes are found on the phone with A\*. On a phone it took 4.33 ms per trip against 12.22 ms for Dijkstra, with the same answers.
- **Route check.** `tools/map/check_routes.py` compared 8 fixed walks around Cambridge with the public FOSSGIS OSRM foot router. The median difference was 0.8%, all 8 were within 10%, and the worst was 8.3% away. The results are in `tools/map/evidence/route_check.json`.
- **Location.** "Use my location" needs a build that includes the location module. It asks first, explains why, and uses the position only to find the nearest points. Development builds without the module show a clearly labelled pretend spot in Cambridge.
- **Bin days.** The dates are worked out from the council's pattern: black one week, blue (and green) the next, green only every four weeks in winter, food caddy every week. Dates are plain calendar days, so the clocks changing cannot move a collection. Holiday changes are not known unless you edit them in, and the screen says so.
- **Reminders and calendar.** Reminders are set on the phone with local notifications. The calendar button opens Google Calendar's own add-event screen with the details filled in. You press Save there, so Verde never sees your Google account.

Map data is © OpenStreetMap contributors.

## Privacy

- Scan history, bin days, reminders, your name and email, and your location stay on the phone.
- There is no sign-in.
- The Pi's address, the Llama token and the switchboard key are typed into the app on the phone. They are not in this repository.
- The privacy page inside the app is a plain-words draft. It needs a proper privacy notice before other people use VERDE.

## Not built yet

- **Verde assistant** (voice): talk to the app, have it do everything a person can do by hand, and hear exactly what Llama answered. Planned for blind and low-vision users first (Jira SCRUM-7). The talk button comes first, a "Hey Verde" wake phrase later.
- **Real GPS** on the phone (SCRUM-32) and reading the council's dates inside the app (SCRUM-35). Both need the next build.
- Live lens (several items in one photo), the home smart-bin screens and discounts from the design concept.
- An iPhone build. The code is TypeScript, but only Android is built and tested.

## Run it

VERDE 2.0 uses native modules (the on-phone model, notifications, the camera feed), so Expo Go cannot run it. It needs a development build.

```
cd "Android Development/VERDE 2.0"
npm ci
npx expo run:android          # builds and installs a development build (Android Studio needed)
npx expo start --dev-client   # then open the Verde app on the phone
```

Use `npm ci`, not `npm install`, so the lock file stays exactly as committed. In Settings, enter the Pi address and token if you want to use the Pi. The phone does not need it.

## Tests

The logic that has no React Native in it (bin days, reminders, map, routing, safety, settings) is covered by plain Node tests in `tests/`, over 160 of them.

```
npx tsc --noEmit
npx tsc --ignoreConfig --outDir /tmp/vt --module commonjs --target es2022 --moduleResolution node10 --ignoreDeprecations 6.0 --esModuleInterop --skipLibCheck --strict --resolveJsonModule --types node tests/*.test.ts
node --test $(find /tmp/vt/tests -name "*.test.js")
```

## Folder guide

| Folder | What is in it |
|---|---|
| `src/screens` | One file per screen |
| `src/logic` | Rules and calculations with no React Native, so they can be tested |
| `src/map` | The map view and the location step |
| `src/phone` | Llama 3.2 1B on the phone and the background service that keeps it alive |
| `src/scan` | The on-phone scan model |
| `src/reminders` | Bin day reminders |
| `src/api` | Talking to the Pi and to the switchboard |
| `tools/map` | Map building and checking scripts, with their evidence |
| `tests` | The Node tests |
