# LexiKalli

A visual English spelling, pronunciation, and French *faux-ami* pocket notebook built for MacBooks and iPhones (PWA).

## Highlights

- **16 curated French-to-English visual cards** — starting with **lose vs. loose** and **divergence vs. divorce**, plus classic spelling traps (*dessert/desert*, *quiet/quite*, *through/though*, *affect/effect*, *breath/breathe*, *stationary/stationery*), pronunciation contrasts (*live/leave*, *angry/hungry*, *word/world*, *bear/beer*, *recipe/receipt*, *clothes/close*), and *faux amis* (*actually/currently*, *sensible/sensitive*).
- **Hand-crafted visual mnemonics & stress skylines** — every starter card has a bespoke SVG illustration, highlighted trap letters (`l[oo]se`), silent-letter strikethroughs (`recei[~p]t`), and syllable stress towers.
- **One-tap spoken contrast** — compare both words back-to-back or listen at normal / slow speed in US or UK English via Safari & Chrome's built-in Web Speech API.
- **Visual & Ear-Check Practice mode** — test spelling context and spoken twin recognition, reveal visual hints on demand, and track mastery.
- **Easy Card Studio & link sharing** — tap **Add Card** to create custom cards (with live SVG templates or a quick sketch/photo from iPhone), share custom cards via a direct URL link, or export/import JSON.
- **MacBook & iPhone PWA** — offline-ready service worker, safe-area layout, touch-sized controls, keyboard shortcuts (`/` search, `N` new card, `←`/`→` navigate cards), and automatic light/dark appearance.

## Run Locally on MacBook

```bash
git clone https://github.com/Brian-McHugh/lexikalli.git
cd lexikalli
npm install
npm run dev
```

## Pin to iPhone Home Screen

1. Open the deployed GitHub Pages URL (or local network dev URL) in **Safari** on iPhone.
2. Tap the **Share** icon (`↑`).
3. Choose **Add to Home Screen** — LexiKalli launches full-screen like a native app and works offline.

## Adding Permanent Cards to the Repo

You can add cards directly in the app (**Add Card**), then open **Deck → Copy JS Snippet for GitHub Repo** and paste into [`src/data/starterCards.js`](src/data/starterCards.js). Pushing to `main` automatically rebuilds and deploys via `.github/workflows/deploy.yml` once GitHub Pages is enabled with **Source: GitHub Actions**.
