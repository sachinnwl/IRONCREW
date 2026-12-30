# IronCrew

Obsidian-dark, zero-cost-forever Android app (**Capacitor APK**) + web companion for a 5-member gym crew, ready for a clean **January 1** launch.

## Free-Forever Stack ($0/mo)
- **Private GitHub Repo** (`$0` unlimited private repos)
- **GitHub Actions** (`$0` — 2,000 free build minutes/month)
- **GitHub Releases** (`$0` — downloadable signed APK + in-app update banner)
- **Firebase Spark Plan** (`$0` — Auth, Firestore JSON sync with offline queue, Hosting at `https://arcane-reality-b3zd3.web.app`)
- **Android Health Connect** (`$0` — native read-only on-device wearable sync)
- **100% On-Device Privacy** — HRV, steps, distance, active calories, SpO2, sleep stages, meals, protein powders, supplements, and transformation photos (IndexedDB) stay strictly on your phone and never upload to Firestore or social posters.

## Built-In Features
- **Recovery & Biometrics Command Center** — Read-only Health Connect sync (plus manual slider override) for steps, distance, active energy, sleep duration & stages (`Deep · REM · Light · Awake`), resting HR, HRV, SpO2, auto-computed Recovery Readiness % and Daily Effort / Strain (0–21), plus 7-day trend tabs.
- **Native Android Polish** — Background smart rest-timer alert, repeating evening pre-sleep streak audit notification (auto-skips Sundays), hardware back-button stack, matching obsidian `#0A0A0F` status bar, and dark splash screen.
- **Unlimited Multi-Year Vault** — Full IndexedDB storage (`app_kv_store`) with zero 5 MB `localStorage` limit and optional local JSON backup **v3** including progress photos for phone switches.
- **246+ Exercises & 320+ Indian/Travel Foods** — Fully offline with smart rest, warm-up ramp, overload nudges, Hindi/English food search, and private supplements/creatine stack.
- **Live Crew Sync + Offline Queue** — Real-time Firestore `onSnapshot` listeners with `persistentLocalCache`, deterministic toggle hype reactions, confirmed local+cloud workout delete, and clean midnight date rollover.

## One-Time Signed Android APK Setup
1. **Generate a persistent release keystore** (keep this file safe! Reusing the same keystore lets updates install over existing builds without wiping your local IndexedDB history or photos):
   ```bash
   keytool -genkey -v -keystore ironcrew-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias ironcrew
   base64 -w 0 ironcrew-release.jks > keystore.b64.txt
   ```
2. **Add encrypted GitHub Secrets** (Repo → **Settings → Secrets and variables → Actions**):
   - `ANDROID_KEYSTORE_BASE64` — contents of `keystore.b64.txt`
   - `ANDROID_KEYSTORE_PASSWORD` — your keystore password
   - `ANDROID_KEY_ALIAS` — `ironcrew`
   - `ANDROID_KEY_PASSWORD` — your key password
   - `FIREBASE_SERVICE_ACCOUNT_ARCANE_REALITY_B3ZD3` — optional, for auto-deploying updated `version.json` & Hosting
3. **Firebase Auth & SHA-1 Setup**:
   - In Firebase Console → **Authentication → Settings → Authorized domains**, ensure both `arcane-reality-b3zd3.web.app` and `localhost` are listed.
   - To inspect your keystore SHA-1 (required if you later add native Google Sign-In via `@capacitor-firebase/authentication`):
     ```bash
     keytool -list -v -keystore ironcrew-release.jks -alias ironcrew
     ```
4. **Build & download your APK**:
   - Push a tag (`git tag v1.0.0 && git push origin v1.0.0`) or open **Actions → Build & Release Signed Android APK → Run workflow**.
   - Download `IronCrew-v1.0.0.apk` from **Releases** (or workflow artifacts). Future tagged releases automatically trigger the in-app **Update Available** banner via Firebase-hosted `version.json`.

## Health Connect Setup on Android
1. Install **Health Connect** from Google Play (built into Android 14+).
2. Sync your wearable companion app (NoiseFit, Fitbit, Garmin, Samsung Health, Wear OS, etc.) to write data into Health Connect.
3. Open **IronCrew → Recovery → Sync** and grant read-only permissions. IronCrew only reads metrics locally and never writes or uploads your private wearable vitals.

## Local Development
```bash
npm install
npm run dev
npm run lint
npm run build
```

> Periodic reminder: review `firestore.rules` occasionally as your crew grows.
