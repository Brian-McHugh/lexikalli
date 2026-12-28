# LexiKalli

A visual English spelling, pronunciation, and French *faux-ami* pocket notebook built for MacBooks and iPhones (PWA).

## Highlights

- **Two-tab experience: Examples & Combos** — opens on **Examples** (63 individual single-word cards, each with its own cropped photo, A–Z / Shuffle / By-Combo ordering, a mobile right-side A–Z quick-jump rail, independent mastery tracking, solo Focus Detail modal, and Solo Flashcard Practice), with one-tap switching to **Combos** (33 side-by-side contrasts, including *to · too · two* and *its vs. it's*).
- **33 curated French-to-English visual cards** — starting with **lose vs. loose** (4–0 soccer scoreboard), **divergence vs. divorce** (`"DIVE"` cliff divers vs. usual `"DIH-"`), **dessert vs. desert**, **12 Homophones** (including 3-panel triptychs for *there · their · they're* and *to · too · two*, plus *your/you're*, *its/it's*, *peace/piece*, American alveolar-flapping *metal/medal*, *complement/compliment*, *principle/principal*, *brake/break*, *weather/whether*, *flour/flower*, *waist/waste*), **7 Rule-Breakers** (*tough/rough vs. dough*, *tear*, *read*, *choir/chore*, *colonel/kernel*, *queue/cue*, *island/aisle*), plus spelling traps (incl. *advice/advise*), pronunciation contrasts, and *faux amis* (*actually/currently*, *sensible/sensitive*, *personal/personable*, *attend/assist*).
- **Photorealistic split-scene photography & stress skylines** — every starter card pairs a custom photorealistic diptych or 3-panel triptych with highlighted trap letters (`l[o]se`, `[dive]rgence`, `t[here]`), silent-letter strikethroughs (`recei[~p]t`, `q[~ueue]`), and syllable stress towers.
- **Studio-quality Gemini 3.8 Flash TTS + Browser fallback** — choose **Gemini 3.8 Flash TTS** (or **Flash-Lite TTS**) in **Deck & Preferences** with a Google AI Studio API key (free tier available!) for crystal-clear pronunciation of tricky words like *divergence* (`DIE-vur-jəns`) vs. *divorce* (`DIH-vors`). Generated WAV clips are cached locally in IndexedDB for instant offline replay on MacBook and iPhone, with automatic Browser Web Speech fallback when no key is configured.
- **Visual & Ear-Check Practice mode** — test spelling context, rule-breakers, and spoken twin recognition, reveal visual hints on demand, and track mastery.
- **Quick-add Card Requests & link sharing** — tap **Add Card** to jot down two tricky words, an optional category, and a comment in seconds; share requests via a direct URL link or JSON export so new cards can be refined with full visual tricks & photos later.
- **MacBook & iPhone PWA** — offline-ready service worker, Apple Touch icons, safe-area layout, touch-sized controls, keyboard shortcuts (`/` search, `N` new card, `←`/`→` navigate cards), and automatic light/dark appearance.

## Run Locally on MacBook

```bash
git clone https://github.com/Brian-McHugh/lexikalli.git
cd lexikalli
npm install
npm run dev
```

## Enable Gemini 3.8 AI Voice

### Option 1: Live in the App (works for starter & custom cards)
1. Open **Deck & Preferences** (gear icon or the **Voice** pill at the top).
2. Switch **Voice Model** to **Gemini 3.8 AI**.
3. Paste your Google AI Studio API key and click **Save Key** (kept strictly in your browser's `localStorage` — never uploaded to GitHub).
4. Pick a studio voice (e.g. **Sulafat**, **Erinome**, **Aoede**, or **Kore**) and tap **Test "divergence vs. divorce"**.

### Option 2: Pre-generate Bundled Starter Audio via GitHub Actions Secret (zero key needed for Kalli!)
Add your AI Studio API key once under **GitHub → Settings → Secrets and variables → Actions → New repository secret** named `GEMINI_API_KEY`. When **Deploy LexiKalli to GitHub Pages** runs, it automatically generates Gemini 3.8 studio `.wav` clips for the starter deck, caches them across deploys so daily quota resets resume seamlessly, and bakes them into the published site so Kalli hears studio pronunciation immediately on her iPhone with zero setup.

You can also run the generator locally on your MacBook:

```bash
GEMINI_API_KEY="your-ai-studio-key" npm run generate-audio
```

## Pin to iPhone Home Screen

1. Open the deployed GitHub Pages URL (or local network dev URL) in **Safari** on iPhone.
2. Tap the **Share** icon (`↑`).
3. Choose **Add to Home Screen** — LexiKalli launches full-screen like a native app and works offline.
