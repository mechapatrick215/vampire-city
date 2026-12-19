# Vampire City

A personal, ongoing pixel city-builder run by real WHOOP or Garmin data. Good sleep keeps vampires away and the town growing; workout minutes earn gold to build. The rules come from the design doc.

It is a web app (PWA) you add to your iPhone home screen from Chrome. No Mac or app store needed.

## What's in here

| Folder | What it is |
| --- | --- |
| `art/source/` | Your original Midjourney files, named as in the design doc |
| `public/art/` | Web-sized copies the game loads (made by `scripts/process_art.py`) |
| `src/engine/` | The game rules: nights, vampires, gold, buildings, disuse, the fall, weekly quests |
| `src/screens/` | The screens: Morning recap, Town, Build, Quests, Codex, Settings |
| `api/whoop/[action].ts` | The small backend that signs in to WHOOP and fetches sleeps and workouts |
| `api/garmin/[action].ts` | The same for Garmin, using each player's own Garmin Personal API key |
| `tests/`, `src/engine/*.test.ts` | Automated checks for the rules and the WHOOP sign-in |

## Put it online and on your iPhone (about 15 minutes)

You only do this once. After that, every change merged into `main` updates the app by itself.

### 1. Create the site on Vercel

1. Go to [vercel.com](https://vercel.com) and sign up with **Continue with GitHub**.
2. Click **Add New… → Project**, find **vampire-city** in the list and click **Import**. If it's not listed, click **Adjust GitHub App Permissions** and allow the repository.
3. Leave the settings as they are. Open **Environment Variables** and add two:
   - Name `WHOOP_CLIENT_ID`, value: the Client ID from your WHOOP developer dashboard.
   - Name `WHOOP_CLIENT_SECRET`, value: the Client Secret from the same page.

   In the WHOOP developer dashboard, the app must have the **read:sleep**, **read:workout**, **read:recovery** and **read:body_measurement** scopes ticked.

   Paste these only into Vercel. Never into a chat, an email or a file in the repository.
4. Click **Deploy**. When it finishes, Vercel shows your address, something like `https://vampire-city.vercel.app` (yours may have extra letters). Write it down.

### 2. Tell WHOOP about the new address

1. Open the [WHOOP developer dashboard](https://developer-dashboard.whoop.com) and open your app.
2. Under **Redirect URLs**, add a second one: your Vercel address followed by `/api/whoop/callback`, for example `https://vampire-city.vercel.app/api/whoop/callback`.
3. Keep `http://localhost:3000/callback` too, and save.

### 3. Install on your iPhone

1. Open your Vercel address in **Chrome** on the iPhone.
2. Tap the **Share** button (the square with an arrow, next to the address bar), then **Add to Home Screen**, then **Add**.
3. Open **Vampire City** from the home screen, go to **Settings → Connect WHOOP**, and approve.

If, after approving, the home-screen app still says "Not connected", the sign-in finished in a separate browser window. That window shows a **Copy key** button: tap it, open the home-screen app, go to **Settings**, open "Connected in Chrome but this app still says not connected?", paste, and tap **Use this key**.

## Playing with a Garmin instead of WHOOP

Garmin needs no setup on Vercel. Each player uses their own Garmin Personal API key:

1. Sign in to Garmin Connect on the web and open [Personal API Key](https://connect.garmin.com/app/settings/personalApiToken). Tap **Create Key**, accept the terms, pick how long it lasts (a year is easiest) and copy the key. Garmin shows it only once.
2. In Vampire City, open **Settings**, paste the key under **Garmin** and tap **Connect Garmin**.
3. Enter your height in Settings. Garmin doesn't share it, and the Watchtower's weight quests need it with your Garmin weight.

The key stays on the phone. The app sends it to its own backend, which swaps it for Garmin's day-long access token and fetches the data. Nothing is stored on the server. When the key expires, create a new one and paste it again.

Garmin measures things on different scales from WHOOP, so a Garmin phone uses its own numbers (all in `src/engine/device.ts`):

| WHOOP | Garmin | Garmin cut-offs |
| --- | --- | --- |
| Sleep performance (green 85%+, amber 70%+) | Sleep score | green 80+, amber 60+ |
| Recovery (green 67%+) | Body Battery when you wake | green 70+ |
| Workout strain (Barracks quests 9.5 / 11 / 12.5) | Aerobic Training Effect | 3.0 / 3.5 / 4.0 |
| Weight and height from WHOOP | Weight from Garmin Connect, height typed in Settings | |

Garmin's Personal API terms say a key is for the person who created it, for their own use.

## Playing

- Open the app in the morning. It checks WHOOP each time it opens and shows a recap for every new night.
- Tap any number or line in the recap to see the rule behind it.
- **Settings → Test tools** adds pretend nights and workouts (marked "test") so you can try things out. Use **Start a new game** when you're done experimenting.
- The town is saved on the phone. Use **Settings → Export backup** now and then.

## For developers

```bash
npm install
cp .env.example .env      # then fill in WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET
npm run dev               # http://localhost:3000, WHOOP redirect http://localhost:3000/callback
npm test                  # rules and backend tests
npm run build
```

After adding or replacing art in `art/source/`, run `pip install pillow numpy scipy` once, then `python3 scripts/process_art.py`.

Ordinary villagers come from `vc_sprite_villagers2_sheet.png` (men) and `vc_sprite_femalevillagers_sheet.png` (women), shown half and half. Building villagers (priests, fighters, watchmen, scholars, herbalists) come from `art/source/vc_sprite_<type>_sheet.png`; until a sheet exists, tinted ordinary villagers stand in. Which villagers wear a role is decided in `src/engine/villagers.ts`.

Questgivers' faces come from `art/source/vc_npc_<who>_portrait.png` (captain, mayor, watch, scholar, herbalist, priest, guard, otho); until one exists, a villager from that building stands in. Their names are in `src/engine/givers.ts`.

Weight quests read your height and weight from WHOOP, which needs the `read:body_measurement` permission. The Apothecary's green-mornings quest reads WHOOP recovery, which needs `read:recovery`. If you connected WHOOP before a permission was added, disconnect and connect again in Settings.

The endgame: the morning after all five special buildings are in use at once, Otho the miner arrives and the Mine (`vc_bldg_mine_active.png`) joins the build menu. Mine quests pay azurite, shown with `vc_icon_azurite.png` next to gold. Questgiver pop-up texts are in `src/engine/intros.ts`.

All tunable numbers are in `src/engine/rules.ts`. Dialogue is in `src/engine/dialogue.ts`; what villagers say on the Town screen is in `src/content/villager-comments.md` (plain text, edit it right on GitHub); codex pages and rule explanations are in `src/engine/codex.ts`.

### Notes

- The WHOOP client secret is only read by the backend from environment variables. WHOOP tokens are kept in an encrypted blob (AES-256-GCM, key derived from the client secret) stored in an httpOnly cookie and, as a fallback for the home-screen app, in the app's local storage.
- Random rolls are seeded by the night's date, so replaying a night (Settings → Replay the last night) gives the same result.
- New vampires start causing losses the night after they arrive. Building disuse counts only the five special buildings (Dock, Town Hall and Forest Edge have no disused art and never fall into disuse).
- The night map (`vc_map_town_night.png`) is a different view of the coast from the day map, so buildings can't sit on it. The town uses the day map with a night tint, and the night picture is the backdrop of the morning recap.
