# In-app purchases setup: RevenueCat, App Store, Google Play

Step-by-step setup for Booklod's real purchases. The code side is described in [plans-and-billing.md](plans-and-billing.md). This guide covers everything you configure **outside the code**: store accounts, products, RevenueCat, keys, and testing.

Follow the parts in order. Store screens change often, so if a menu name below differs slightly, look for the closest match.

## Status: Google Play internal testing (16 Dec 2026)

Backend: `booklod-dev.vercel.app` (Vercel, dev Supabase). App: EAS profile `internal`, versionCode 3, on the Play **internal testing** track (Philippines only).

Done and verified:
- Play Console: app, payments profile (personal), internal test with testers, license testing.
- Products **Active**, Philippines only: `booklod_premium_yearly` (base plan `yearly`, ₱149, auto-renewing, 1 year), `booklod_slots_15` (₱49), `booklod_slots_50` (₱99). Slot packs: purchase option `buy`, multi-quantity **off**.
- RevenueCat: app `booklod (Android)` (`com.booklod.app`), service account `revenuecat@booklod-dev.iam.gserviceaccount.com` → **Valid credentials** (all 3 checks). Products imported (slots as Consumable), entitlement `premium` → `booklod_premium_yearly:yearly` only, offering `default` (current) with Annual package.
- Vercel (Preview, branch `dev`): `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_AUTH`, `BILLING_SANDBOX_USER_IDS`. Webhook `booklod-dev` → `/api/v1/billing/webhook`, test event **200**.
- EAS `preview` env: `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (matches RevenueCat), `EXPO_PUBLIC_PLAY_STORE_URL`.
- Google sign-in on the Play build works. It needed an Android OAuth client with the SHA-1 Play **actually** signs with: `FF:7F:EC:63:FF:1E:A2:DA:71:D9:F3:85:77:EB:F6:E4:4F:30:6E:11`. Play Console's "In use" key (`E7:1D:B3:…`) is **not** the one on the APKs. Read it from Play Console → Latest releases and bundles → version → Downloads → **Signed, universal APK**.

**Open issue (to fix next):** the mobile **Premium** screen shows "There was a credentials issue. Check the underlying error for more details." (RevenueCat `INVALID_CREDENTIALS`) when loading products. Key, package name, products, entitlement, offering and service-account check are all correct. Most likely cause: Google is still activating the service account (can take up to 36 h after the Play Console invite). Next steps:
1. Force stop Booklod → Premium → **Retry**.
2. If it persists: get the underlying error from the device log (`adb logcat`, filter `Purchases`/`RevenueCat`/`BillingClient`). The Debian `adb` (34.0.5-debian) can't pair wirelessly with this Samsung (`protocol fault`) and USB debugging wasn't exposed (check Auto Blocker). Use Google's official platform-tools instead.
3. Then test a purchase with "Test card, always approves" and check Profile shows Premium · 100 books on phone and web.

The web `/app/premium` shows "Payment coming soon" on purpose (no web checkout). Set `NEXT_PUBLIC_PLAY_STORE_URL` in Vercel + redeploy to show a Play link instead.

---

## 0. How it fits together

```
 Phone (Booklod app)                    RevenueCat                    Apple / Google
 ─────────────────────                   ──────────                    ──────────────
 1. User taps "Get Premium"  ─────────►  SDK starts purchase  ───────► store payment sheet
 2. Store confirms           ◄─────────  receipt checked      ◄─────── receipt
 3. App calls our API: POST /api/v1/billing/sync
                                         ▲
 Our server (book-app)  ─────────────────┘ asks RevenueCat "what does user X own?"
   → saves Premium / slot packs in Supabase → app + web unlock

 Later (renewal, cancel, refund, expiry):
   RevenueCat ──webhook──► POST /api/v1/billing/webhook ──► server re-checks user ──► Supabase updated
```

- The **RevenueCat user id is the Supabase user id**, so purchases follow the account across phones and onto the web.
- The server never believes the phone. It always asks RevenueCat.

### Product ids (use these exact ids everywhere)

| What | Product id | Store type | Price |
|---|---|---|---|
| Premium | `booklod_premium_yearly` | Auto-renewable subscription, 1 year | ₱149 |
| +15 slots | `booklod_slots_15` | Consumable | ₱49 |
| +50 slots | `booklod_slots_50` | Consumable | ₱99 |

The slot packs are **consumables** because users can buy them more than once and the slots add up. Our database stores them permanently against the account, which is what makes them "permanent".

### App ids

| | Value |
|---|---|
| iOS Bundle ID | `com.booklod.app` |
| Android package | `com.booklod.app` |
| Deep-link scheme | `booklod://` |

---

## 1. Accounts and money (one-time)

### Apple
1. Join the **Apple Developer Program** as an Individual ($99/year): developer.apple.com/programs.
2. In **App Store Connect → Business** (Agreements, Tax, and Banking):
   - Accept the **Paid Apps Agreement**.
   - Add your **bank account** (Philippine account number + SWIFT code).
   - Fill in the **tax forms** (W-8BEN for a non-US individual).
   - Wait until the Paid Apps agreement shows **Active**. Products won't load in the app until it does.
3. Enrol in the **App Store Small Business Program** (free) so Apple takes 15% instead of 30%: developer.apple.com/app-store/small-business-program.

### Google
1. Create a **Google Play Console** personal account ($25 once) and complete identity verification.
2. **Settings → Payments profile**: create or link your payments (merchant) profile, tax info and bank account.
3. Personal accounts must run a **closed test** (currently about 12 testers opted in for 14 days) before you can publish to Production. Start it early.

### RevenueCat
1. Sign up at app.revenuecat.com (free until $2,500/month tracked revenue, then 1%).
2. Create a project named **Booklod**.

---

## 2. Apple: App Store Connect

### 2.1 Register the app
1. developer.apple.com → **Certificates, Identifiers & Profiles → Identifiers** → add App ID `com.booklod.app`. **In-App Purchase** is enabled by default.
2. App Store Connect → **Apps → +** → New App: platform iOS, name "Booklod", bundle ID `com.booklod.app`, SKU e.g. `booklod-ios`.

### 2.2 Premium subscription
1. Your app → **Monetization → Subscriptions** → create a **Subscription Group** called `Booklod Premium`.
2. Inside it → **Create** subscription:
   - Reference name: `Premium Yearly`
   - Product ID: `booklod_premium_yearly`
   - Duration: **1 year**
   - Price: Philippines **₱149**. If ₱149 isn't an available price point, pick the closest one and update `docs/01-pricing.md` and the `premium` plan's `price_cents` to match.
   - Localization: display name "Booklod Premium", description e.g. "100 books, cloud backup and sync".
   - Review information: a screenshot of the paywall plus a short note.
3. Add a group localization for the subscription group (required).

### 2.3 Slot packs
**Monetization → In-App Purchases → +** twice:

| Type | Reference name | Product ID | Price |
|---|---|---|---|
| Consumable | +15 Book Slots | `booklod_slots_15` | ₱49 |
| Consumable | +50 Book Slots | `booklod_slots_50` | ₱99 |

Add a localization and a review screenshot to each.

> Your **first** subscription and in-app purchases are reviewed together with an app version. When you submit the first build, attach all three products on the version page (In-App Purchases and Subscriptions section).

### 2.4 Keys for RevenueCat
1. **Users and Access → Integrations → In-App Purchase** → generate a key → download the `.p8` file (you can only download it once) and note the **Key ID** and **Issuer ID**.
2. Optional but handy: **Users and Access → Integrations → App Store Connect API** → create a key with **App Manager** access, so RevenueCat can import products for you.

### 2.5 Server notifications (faster renewals and refunds)
Once the iOS app is added in RevenueCat (step 4.2), RevenueCat shows an **Apple Server Notification URL**. Paste it into App Store Connect → your app → **App Information → App Store Server Notifications** (Production and Sandbox), **Version 2**.

### 2.6 Sandbox tester
**Users and Access → Sandbox → Test Accounts → +**. Use an email that is **not** a real Apple ID. On your iPhone: **Settings → App Store → Sandbox Account** → sign in with it.

---

## 3. Google: Play Console

### 3.1 Create the app and upload a first build
1. Play Console → **Create app**: name "Booklod", app (not game), free or paid → **Free** (purchases are in-app).
2. Google only lets you create products after an app bundle that includes billing has been uploaded. Build one (see part 6) and upload it to **Testing → Internal testing**. `react-native-purchases` already adds the billing permission.

### 3.2 Premium subscription
**Monetize with Play → Products → Subscriptions → Create subscription**:
- Product ID: `booklod_premium_yearly`, name "Booklod Premium"
- Add a **base plan**: ID `yearly`, **Auto-renewing**, billing period **1 year**, price **₱149** for the Philippines (set other countries or let Google convert) → **Activate**.

### 3.3 Slot packs
**Products → In-app products** (one-time products) → create:
- `booklod_slots_15`, "+15 Book Slots", ₱49 → **Activate**
- `booklod_slots_50`, "+50 Book Slots", ₱99 → **Activate**

### 3.4 Service account for RevenueCat
1. In Google Cloud Console (any project, e.g. "booklod"): enable **Google Play Android Developer API** and **Google Play Developer Reporting API**.
2. **IAM & Admin → Service Accounts → Create**, then on the account → **Keys → Add key → JSON** → download it.
3. Play Console → **Users and permissions → Invite new users** → paste the service account's email → under **App permissions** add Booklod with:
   - View app information and download bulk reports
   - View financial data, orders, and cancellation survey responses
   - Manage orders and subscriptions
4. It can take **up to 36 hours** before Google accepts the key. "Invalid credentials" in RevenueCat on day one is normal.

### 3.5 Real-time notifications
After adding the Android app in RevenueCat (step 4.2), open its **Google developer notifications** setting. RevenueCat creates a Pub/Sub topic and gives you its **topic name**. Paste it into Play Console → **Monetize with Play → Monetization setup → Real-time developer notifications** → Send test notification.

### 3.6 Testers
- **Settings → License testing**: add your Google account(s). Testers pay with test cards and nothing is charged.
- **Testing → Internal testing → Testers**: add the same accounts and open the opt-in link on the phone. Install the app from Play through that link for billing to work reliably.

---

## 4. RevenueCat dashboard

### 4.1 Apps
In project **Booklod → Apps & providers**:
- **App Store app**: bundle ID `com.booklod.app`, upload the `.p8` In-App Purchase key with its Key ID and Issuer ID (and the App Store Connect API key if you made one).
- **Play Store app**: package `com.booklod.app`, upload the service-account JSON.

### 4.2 Products, entitlement, offering
1. **Product catalog → Products**: import, or add by hand:
   - iOS: `booklod_premium_yearly`, `booklod_slots_15`, `booklod_slots_50`
   - Android: `booklod_premium_yearly:yearly` (subscription:base plan), `booklod_slots_15`, `booklod_slots_50`
2. **Entitlements → New** → identifier **`premium`** (exactly this) → attach **both** Premium subscription products (iOS and Android). Don't attach the slot packs.
3. **Offerings → New** → identifier **`default`**, mark it **current** → add a package of type **Annual** (`$rc_annual`) → put the iOS and Android Premium products in it.

### 4.3 API keys
**Project settings → API keys**:

| Key | Looks like | Goes in | Secret? |
|---|---|---|---|
| Apple public SDK key | `appl_…` | `book-mobile-app/.env.local` → `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` | No |
| Google public SDK key | `goog_…` | `book-mobile-app/.env.local` → `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` | No |
| Secret key (must work with the **v1** REST API) | `sk_…` | server env → `REVENUECAT_SECRET_API_KEY` | **Yes** |

The secret key goes **only** in the server environment (Vercel project settings and `book-app/.env.local`). Never put it in the mobile app, never prefix it `NEXT_PUBLIC_`/`EXPO_PUBLIC_`, never commit it.

### 4.4 Webhook
1. Make a long random secret: `openssl rand -hex 32`.
2. RevenueCat → **Integrations → Webhooks → Add**:
   - URL: `https://<your-booklod-domain>/api/v1/billing/webhook`
   - Authorization header value: the secret from step 1
   - Environment: **both** Production and Sandbox (App Review uses sandbox)
   - Events: all
3. Put the same secret in the server env as `REVENUECAT_WEBHOOK_AUTH`.
4. Click **Send test event**. It should return **200**. A 401 means the secret doesn't match.

---

## 5. Our own config

### Server (`book-app`)
**Vercel (current host).** Project **booklod-dev** → **Settings → Environment Variables** → add each line below for the **Preview** environment (the `dev` branch), then **redeploy**. Production values go in the prod project when you launch. Webhook URL for dev: `https://booklod-dev.vercel.app/api/v1/billing/webhook`.

**Cloudflare Worker (planned move).** The first three are **Worker secrets**, one per command (it asks for the value, so it never lands in your shell history):
```bash
cd book-app
npx wrangler secret put REVENUECAT_SECRET_API_KEY --env dev
npx wrangler secret put REVENUECAT_WEBHOOK_AUTH --env dev
npx wrangler secret put BILLING_SANDBOX_USER_IDS --env dev
```
The `NEXT_PUBLIC_*` store URLs are build-time values: put them in `.env.local` (local deploy) or the Worker's **Build variables** (git deploy). For local `npm run preview`, use `.dev.vars` (see `.dev.vars.example`).
```
REVENUECAT_SECRET_API_KEY=sk_...
REVENUECAT_WEBHOOK_AUTH=<random secret from 4.4>
BILLING_SANDBOX_USER_IDS=<your test accounts' Supabase user ids, comma-separated>
NEXT_PUBLIC_APP_STORE_URL=https://apps.apple.com/app/id<your app id>
NEXT_PUBLIC_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=com.booklod.app
```
Then **apply the new database migrations** (files `20261205…` and `20261207000001_rename_to_booklod.sql` in `book-app/supabase/migrations/`, see [its README](../book-app/supabase/README.md)) and redeploy.

### Mobile (`book-mobile-app/.env.local`, see `.env.example`)
```
EXPO_PUBLIC_REVENUECAT_IOS_API_KEY=appl_...
EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY=goog_...
EXPO_PUBLIC_APP_STORE_URL=...
EXPO_PUBLIC_PLAY_STORE_URL=...
```
For EAS builds, also add these as **EAS environment variables** (`eas env:create`), because `.env.local` isn't uploaded. The `internal` build profile (Play internal testing against the dev backend, `booklod-dev.vercel.app`) reads the **preview** environment:
```bash
eas env:create --environment preview --name EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY --value goog_... --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_PLAY_STORE_URL --value https://play.google.com/store/apps/details?id=com.booklod.app --visibility plaintext
```

### Supabase
**Authentication → URL Configuration → Redirect URLs**: add `booklod://auth/callback`. Remove `bookload://auth/callback` if it's there (an earlier typo).

---

## 6. Builds (no Expo Go)

In-app purchases need native code, so **Expo Go can't test them**. Use a development build:

```bash
cd book-mobile-app
npm install -g eas-cli          # once
eas login
eas build:configure             # creates eas.json (once)
npx expo install expo-dev-client

# development builds (install on a real device)
eas build --profile development --platform ios
eas build --profile development --platform android

# Play internal testing, against the dev backend (preview env vars)
eas build --profile internal --platform android     # .aab
# The FIRST .aab must be uploaded by hand in Play Console (Testing → Internal testing → Create release).
# After that:
eas submit --profile internal --platform android --latest

# store builds
eas build --profile production --platform ios       # then: eas submit -p ios
eas build --profile production --platform android   # .aab, then: eas submit -p android
```

EAS's free tier has a monthly build allowance. You can also build locally for free with `npx expo run:ios --device` (needs Xcode) or `npx expo run:android`.

---

## 7. Testing

Always test on **real devices**. The iOS Simulator and emulators aren't reliable for purchases.

### iPhone
1. Install the development or TestFlight build.
2. Sign in to Booklod, open Premium, buy. Use the **sandbox** account when asked.
3. Sandbox time is sped up: a **1-year subscription renews every hour**, up to 12 times, then expires. This is a quick way to test expiry and Read-Only Mode.

### Android
1. Install from the **internal testing** link with a license-tester account.
2. Buy with a **test card** ("Test card, always approves"). Test yearly subscriptions renew about **every 30 minutes**.

### What to check

| Scenario | Expected |
|---|---|
| Buy Premium | Profile shows Premium, limit 100, renewal date. Web shows the same after a refresh. |
| Buy +15 while Premium | Limit 115. Buy again → 130. |
| Sandbox slot pack with an account **not** in `BILLING_SANDBOX_USER_IDS` | Purchase goes through in the store, but the slots don't count (on purpose: stops free sandbox slots). |
| Buy a slot pack while Free | Not offered: "needs Premium". |
| Cancel in store settings | "Won't renew", still Premium until the end date. |
| Let it expire (sandbox ~1h × renewals) | Read-Only banner; can't add/edit/delete; shelf link stops working. |
| Renew after expiry | Editing works again; slots count again. |
| Delete app, reinstall, sign in | Premium and slots still there (server is the source of truth). |
| Restore Purchases on a new phone | Same as above. |
| Refund a slot pack (Play Console → Order management) | Slots removed after the webhook arrives. |
| RevenueCat webhook "Send test event" | 200 OK. |

When something looks wrong, check the **RevenueCat dashboard → Customers →** search the Supabase user id. It shows every purchase and webhook delivery.

---

## 8. Before submitting to the stores

- [ ] Paid Apps Agreement **Active** (Apple), payments profile complete (Google).
- [ ] Small Business Program enrolment (Apple).
- [ ] All three products created, **Active** (Google) / **Ready to Submit** and attached to the version (Apple).
- [ ] Paywall shows: price and period, "renews automatically unless cancelled…", **Restore Purchases**, links to **Terms** and **Privacy Policy**.
- [ ] Terms and Privacy Policy live on HTTPS (`/terms`, `/privacy`), with placeholders filled in ([02](02-terms-and-conditions.md), [03](03-privacy-policy.md)).
- [ ] App Store Connect: Privacy Policy URL; Terms/EULA link in the app description (or a custom EULA); App Privacy answers.
- [ ] Play Console: Privacy Policy URL, **Data safety** form, account-deletion web link.
- [ ] Privacy policy lists **RevenueCat** (purchase validation), **Supabase** (auth, database, storage) and **Apple/Google** as service providers.
- [ ] App Review notes: a demo account (email + password) so the reviewer can sign in and reach the paywall.
- [ ] Google: closed test requirement for personal accounts completed.
- [ ] Production env vars set on Vercel, schema section run in Supabase, webhook test returns 200.

---

## 9. Troubleshooting

| Problem | Likely cause |
|---|---|
| Play build: Google sign-in opens the browser instead of the account picker | The Android OAuth client's SHA-1 isn't the key Play signs with. Read it from the **Signed, universal APK** (see Status above), not from the "In use" key on the App signing page. |
| Paywall: "There was a credentials issue" | RevenueCat can't use the Google service account yet: permissions still activating (up to 36 h), wrong JSON, or missing Play Console permissions. Check RevenueCat → Apps → booklod (Android) → Check credentials. |
| Paywall shows no products / "Purchases aren't available" | Expo Go or missing `EXPO_PUBLIC_REVENUECAT_*` keys; Apple Paid Apps agreement not Active; product ids don't match exactly; Android build not uploaded to a track or not installed from Play; products not Active. |
| RevenueCat says Google credentials invalid | Service account permissions still propagating (up to 36h), or APIs not enabled in Google Cloud. |
| Purchase succeeded but app still says Free | `/billing/sync` failed: check `REVENUECAT_SECRET_API_KEY` on the server and server logs. Check the product is attached to the `premium` entitlement. Check the app logged in to RevenueCat with the Supabase user id (dashboard → Customers). |
| Renewals/expiry update late | Webhook not set or failing (check RevenueCat → Integrations → Webhooks → deliveries). Apple/Google server notifications not connected (2.5, 3.5). |
| Webhook returns 401 | `REVENUECAT_WEBHOOK_AUTH` differs from the header value in RevenueCat. |
| Mobile sign-in link opens nothing | `booklod://auth/callback` missing from Supabase redirect URLs. |
| Price shows something other than ₱149 | Prices come from the store. Fix them in App Store Connect / Play Console, not in code. |
