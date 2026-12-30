# IronCrew

Obsidian-dark, zero-cost Android-first PWA for a 5-member gym crew.

## Free-Forever Stack
- **Private GitHub Repo** (`$0` unlimited private repos)
- **GitHub Actions** (`$0` — 2,000 free minutes/month)
- **Firebase Spark Plan** (`$0` — Auth, Firestore JSON sync, Hosting at `https://arcane-reality-b3zd3.web.app`)
- **100% On-Device Privacy** — Transformation photos (IndexedDB), meal diary, protein powders, and supplements stay strictly on the user's device and never appear on Firestore or social posters.

## Built-In Offline Libraries
- **246+ Exercises** (Gym + Bodyweight/Travel, form cues, equipment swaps, smart rest durations, progressive overload nudges, auto warm-up ramp)
- **320+ Indian & Travel Foods** (Homemade, South Indian, Punjabi, Street, Restaurant, Drinks/Tea/Coffee, Packaged Indian brands, Basics — Hindi/English alias search)
- **Private Supplements Stack** (Protein powders + Creatine with daily streak + recovery vitamins/minerals)

## Automated GitHub Actions Setup (One-Time)
1. Push this project to a **private GitHub repository**.
2. In Firebase Console → **Project Settings → Service Accounts**, generate a JSON key (or initialize locally with `firebase init hosting:github`).
3. Add it to your GitHub repo under **Settings → Secrets and variables → Actions** as:
   - `FIREBASE_SERVICE_ACCOUNT_ARCANE_REALITY_B3ZD3`
4. *Fallback if your Google-hosted project restricts JSON key downloads:* deploy Hosting anytime from your machine with:
   ```bash
   npm run build
   npx firebase-tools deploy --only hosting
   ```
5. In Firebase Console → **Authentication → Settings → Authorized domains**, ensure `arcane-reality-b3zd3.web.app` is listed.

## Local Development
```bash
npm install
npm run dev
npm run lint
npm run build
```

## Install on Android
Open `https://arcane-reality-b3zd3.web.app` in Chrome → tap **Install IronCrew** (or menu → **Add to Home screen**).

> Periodic reminder: review `firestore.rules` occasionally as your crew grows.
