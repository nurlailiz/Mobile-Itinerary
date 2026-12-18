# Swipe Itinerary 🧳

A mobile itinerary planner that works like a spreadsheet but reads like flashcards.

Each **row** (activity) holds:

| Field | Example |
|---|---|
| Time (+ optional end time) | 08:30 → 09:45 |
| Activity | Kansai Airport → Kyoto Station |
| Transportation (one or more legs, for transfers): type, line / bus no., From, To, details | 🚇 Line 4 Myeongdong Stn → Sadang Stn, 🚌 7800 Sadang Stn Exit 9 → Sungkyunkwan University |
| Transport fees (as many fares as you need, each in any currency) | Bus 206 ¥230 + JR Nara Line ¥150 → ≈ RM 11.02 |
| Remarks | Buy ICOCA & Haruka combo at ticket office |

Each **day** also has a **Spending** list, shown under the itinerary:

| Field | Example |
|---|---|
| Item | Matcha ice cream |
| Price (any currency) | ¥ 1,000 |
| Who paid | Aina |
| Price in RM (automatic) | RM 29.00 |

Before Day 1 there's a **📊 Overview** dashboard for the whole trip:

- **Trip costs**: flights, hotel bookings, hanbok rental, insurance… (item, category, price in any currency, who paid)
- **Budget allocations**: money set aside for meals, lodging, transport, shopping…, compared against what you've spent day by day
- **Estimated total trip cost** = trip costs + transport fees + allocations (plus any spending beyond the allocations), with a per-person amount (set the number of travellers)
- A list of the days with each day's fees and spending

## Features

- **Card view**: swipe left/right through the day's activities one at a time. Tap a card to edit it.
- **Sheet view**: the same day as a table, like Excel, with a total row. Tap a row to edit it.
- **Trips & days**: set a start date and the number of days. Each day shows its date and can have a title (e.g. "Arashiyama").
- Activities are **sorted by time** automatically. A new activity starts at the time the previous one ends.
- **Transport fees per activity**: one fare per bus/train if you like, each in its own currency. Activity costs (tickets, meals, shopping) go in the day's **Spending** list.
- **Daily spending** with item, price, who paid, and the price converted to RM. The day shows a total and a per-person breakdown.
- **Spending summary** (⋯ menu) lists the total for each day and how much each person paid over the whole trip.
- **Currencies & rates** (⋯ menu or 💱 Rates): rates fill in automatically when you're online (free daily market rates, similar to XE), with an **XE ↗** link next to each rate to compare. You can still type your own rate, e.g. your money changer's. Totals are converted to RM by default. You can change this under *Edit trip → Convert totals to*.
- **Share or copy a day as text**, and **JSON backup/restore**.
- **Works offline** and can be **installed on your home screen** (PWA). Light and dark mode.
- **⋯ → Update app to latest version** downloads the newest app files and reloads (trips are not affected). The version number (e.g. v1.0) is shown in the footer of every screen.
- **Save online & share** (optional): sign in with Google to keep trips online, then use **⋯ → Share trip** to add someone by their Google email. Everyone on the trip sees and edits the same itinerary, and changes sync within seconds. Without signing in, trips stay on the device only.

## Run it

It's plain HTML/CSS/JS with no build step.

```bash
python3 -m http.server 8000
# open http://localhost:8000 (or http://<your-computer-ip>:8000 on your phone)
```

### Put it on your phone

1. Host the folder anywhere static. For **GitHub Pages**: repo → Settings → Pages → Deploy from branch → pick the branch, root folder.
2. Open the URL on your phone:
   - **iPhone (Safari)**: Share → *Add to Home Screen*
   - **Android (Chrome)**: ⋮ menu → *Install app* / *Add to Home screen*
3. It opens full-screen like a native app and works offline.

> Note: data is stored per browser/device. Use **⋯ → Back up** to move trips to another phone.

## Online sync (Firebase)

`cloud.js` connects to the Firebase project `mobile-itinerary-ccdfc` (Google sign-in + Firestore).
Each trip is one document in the `trips` collection: `{ json, updatedAt, members: [emails], owner }`.
The Firestore security rules only let emails listed in `members` read or change a trip.
The Firebase config in `cloud.js` is not a secret; access is enforced by those rules.
Firebase → Authentication → Settings → Authorized domains must include the site's domain (e.g. `nurlailiz.github.io`).

## Versioning

The app starts at **v1.0** and goes up by **0.1 with every release** (1.1, 1.2, …).
The number lives in two places that must match: `APP_VERSION` in `app.js` and `CACHE` in `sw.js`
(`swipe-itinerary-v1.0`). Changing `sw.js` is what makes installed apps download the new files.

## Files

```
index.html            app shell + edit sheets (dialogs)
styles.css            mobile-first styles (light/dark)
app.js                all app logic (storage, views, swipe deck, sync & sharing)
cloud.js              Firebase sign-in and online storage
sw.js                 service worker for offline use
manifest.webmanifest  install metadata
icons/                app icons
```

## 📍 Places & map (Google Maps)

- When editing an activity, search a **Place / landmark** and pick a result; drag the small map to fine-tune the pin.
- **Map** view (next to Cards / Sheet) shows the day's pinned places, numbered and joined in order. The Overview has a **Trip map** with every day's places, one colour per day.
- Tapping 📍 on a card or sheet row opens the built-in map; each pin has **Directions ↗** (Google Maps) and **Edit**.
- The Maps key (`MAPS_KEY` in `app.js`) is a browser key: keep it restricted in Google Cloud to this app's website and to the
  *Maps JavaScript API* and *Places API (New)*. The map only loads when you open a map or search a place.
