# VERDE app design

Concept design for the VERDE resident app. It covers scanning, disposal advice, finding a bin in Cambridge, voice use for blind and low-vision users, bin days, settings, and controlling a home smart bin.

![All eight screens of the VERDE app](verde-app-overview.png)

> This is a concept. Numbers such as 92%, the 12-day streak and the bin days are example data, not real results.

## Interactive prototype

The clickable version lives on a Claude design canvas (first page, "Full app prototype"). Press Play on the app and tap around. The theme set under Me changes every screen.

Prototype link: https://claude.ai/artifact/X4nBKrqShRkJeG7NBLMqxe

The link only opens for people it has been shared with.

## Screens

| # | Screen | What it does | Jira |
|---|---|---|---|
| 1 | [Home](screens/01-home.png) | Scan button, tomorrow's bin day, progress, nearest recycling point. Buttons for the home bin and voice. | SCRUM-15, SCRUM-16 |
| 2 | [Live lens](screens/02-live-lens.png) | Finds several items in one photo and groups them by bin. | SCRUM-13 |
| 3 | [Result](screens/03-result.png) | Big bin answer, prep tip, Hear it, Find nearest bin, Ask VERDE. | SCRUM-5 |
| 4 | [Map](screens/04-map.png) | Bins near you with filters and the shortest walking route. | SCRUM-6 |
| 5 | [Voice](screens/05-voice.png) | Talk to VERDE hands-free, large text and buttons. | SCRUM-7 |
| 6 | [Bin days](screens/06-bin-days.png) | Next collection and reminders. | SCRUM-5 |
| 7 | [Me and settings](screens/07-me-settings.png) | Impact, Light / Dark / System theme, read aloud, vibrate per bin. | SCRUM-17 |
| 8 | [Home bin control](screens/08-home-bin-control.png) | Bin mode (Recycle / General / Food), Come to me, catch throws, talk, fun mode, battery and fill level. | SCRUM-8, SCRUM-12 |

## How the app flows

- Home → **Scan an item** → Live lens → tap a bin → Result
- Result → **Find nearest blue bin** → Map
- Result or Home mic → **Voice**
- Home bin button, or Me → Kitchen bin → **Home bin control**
- Bottom tabs: Home, Map, Bin days, Me

## Look and feel

**Fonts:** Space Grotesk for headings, Inter for everything else.

**Colours**

| Use | Light | Dark |
|---|---|---|
| Background | `#F6F5F1` | `#0E100F` |
| Cards | `#FFFFFF` | `#171A18` |
| Text | `#161616` | `#F0F2F0` |
| Secondary text | `#5A5A55` | `#A5ACA7` |
| Brand green | `#1F7A4D` | `#5BC48D` |

**Bin colours** follow Greater Cambridge Shared Waste:

| Bin | Colour | For |
|---|---|---|
| Blue | `#2F6FD6` | Mixed recycling |
| Black | `#1E1E1E` | General waste |
| Green | `#2E8B57` | Food and garden waste |

## Accessibility

- Every screen works in light and dark themes.
- Touch targets are at least 44 px; key actions on Result and Voice are 60 px tall.
- Answers can be read aloud, and each bin can have its own vibration pattern.
- Bin colours always come with a written bin name, so colour is never the only clue.

## Files

- `verde-app-overview.png`: all eight screens in one image
- `screens/`: one image per screen (390 × 844)
- `source/verde-app-prototype.dc.html`: source of the interactive prototype (opens in the Claude design canvas, not on its own in a browser)
