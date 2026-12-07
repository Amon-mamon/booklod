# Plans and billing: implementation spec

How the pricing in [01-pricing.md](01-pricing.md) is built. Decisions (owner, 5 Dec 2026):

- Every library is stored in Supabase (cloud) on every plan. There is no device-only storage.
- Real purchases go through **App Store / Google Play in-app purchases via RevenueCat**, in the mobile app only. The web shows plans and status. Its "Upgrade to Premium" button opens `/app/premium`; web payment is planned but not built, so that page shows store links, or "Payment coming soon" when none are set.
- The server is the source of truth. It never trusts the client about purchases; it asks RevenueCat.
- The 3-month Free period starts at the user's signup (`auth.users.created_at`). Existing users are test data, so no migration grace period is needed.

## Products

| Plan row id | Kind | Store product id (same on both stores) | Store type | Price | Effect |
|---|---|---|---|---|---|
| `free` | plan | none | none | ₱0 | 5 books, 3 months from signup |
| `premium` | plan | `booklod_premium_yearly` | Auto-renewing subscription, 1 year | ₱149 | 100 books + purchased slots |
| `slots_15` | addon | `booklod_slots_15` | Consumable (stackable) | ₱49 | +15 permanent slots |
| `slots_50` | addon | `booklod_slots_50` | Consumable (stackable) | ₱99 | +50 permanent slots |

RevenueCat: one entitlement **`premium`** attached to `booklod_premium_yearly`; offering `default` with the subscription package. The slot packs are fetched as store products by id.

On Google Play, RevenueCat reports subscriptions as `productId:basePlanId` (`booklod_premium_yearly:yearly`), so the server matches on the part before `:`. Premium status comes from the store-agnostic `premium` entitlement. Sandbox **subscriptions** grant Premium, because Apple's App Review buys in sandbox against the production server, and sandbox subscriptions expire within hours on their own. Sandbox **slot packs** are permanent, so they only count for user ids listed in `BILLING_SANDBOX_USER_IDS` (your test accounts). Otherwise any TestFlight tester could stack free slots.

The real price is whatever the store charges. `plans.price_cents` is display-only (pricing page, web). Keep them in sync by hand.

Slot packs are consumables, so the stores won't "restore" them. Our database records each purchase permanently against the Booklod account (RevenueCat app user id = Supabase user id), and that is what makes them permanent.

## Entitlement rules (computed in `plan_for_user`)

```
premium_active = subscription(plan premium) and (current_period_end > now() or (source = 'admin' and current_period_end is null))
free_active    = now() < users.created_at + 3 months

if premium_active: plan premium, bookLimit = 100 + sum(active slot purchases), readOnly false
elif free_active:  plan free,    bookLimit = 5,                               readOnly false
else:              readOnly true, plan = premium if they ever had it else free, planStatus 'expired',
                   retentionEndsAt = accessEndsAt + 1 year, canShare false
```

- Free and Premium both include sharing. An expired account can't share (its shelf disappears automatically).
- Slots only count while Premium is active. They stay recorded forever and apply again on renewal.
- **Read-Only Mode:** no add, edit or delete of books, enforced in the API and again in `save_library_snapshot`. Profile edits, sign-out and account deletion still work.
- Over the limit (e.g. after a refund): growth is blocked, edits and deletes are still allowed (existing behaviour).
- The 1-year purge after Read-Only is **not built yet**. It will be tracked in the part 4 checklist.

## API contract

### Profile (`GET /api/v1/me`, and every endpoint returning `{ profile }`)
Server-owned fields on `BooklodProfile` (never written to `profiles.data`):

```ts
plan: "free" | "premium";
planName: string;
canShare: boolean;
bookLimit: number;          // effective limit
baseLimit: number;          // 5 or 100
extraSlots: number;         // purchased slots (shown even if not active)
planStatus: "active" | "canceled" | "expired";  // canceled = won't renew, still active until accessEndsAt
readOnly: boolean;
accessEndsAt: string | null;      // ISO; end of free period or paid period
retentionEndsAt: string | null;   // ISO; only when readOnly
willRenew: boolean;
billingSource: "default" | "admin" | "payment";
```

`PATCH /api/v1/me` no longer accepts `plan`. The demo self-upgrade is removed: `set_my_plan` is dropped or revoked, and `self_service` is false for all rows.

### `GET /api/v1/plans`
`Plan` gains `slots: number | null` (addons) and `storeProductId: string | null`.

### `POST /api/v1/billing/sync` (signed-in user, write rate limit)
The client calls this after a purchase, after a restore, and on app start when signed in. The server fetches `GET https://api.revenuecat.com/v1/subscribers/{user.id}` with `REVENUECAT_SECRET_API_KEY`, then upserts the subscription and the slot purchases. Returns `{ profile }`. RevenueCat down → `upstream_error` (502). It never reads purchase data from the request body.

### `POST /api/v1/billing/webhook` (RevenueCat only)
- Auth: `Authorization` header must equal `REVENUECAT_WEBHOOK_AUTH` (constant-time compare). Otherwise 401.
- Reads `event.app_user_id`. If it's not a UUID of an existing user, return 200 and ignore it (so RevenueCat doesn't retry forever).
- Does the same sync as above for that user (the payload is a trigger only; data comes from the REST API).
- Refund of a slot pack (`CANCELLATION` event on a non-subscription product with a `transaction_id`): mark that purchase refunded.
- Idempotent: replays change nothing. Respond 200 fast.

### New error codes (`ApiErrorCode`)
- `read_only` → 403: "Your library is read-only. Get Booklod Premium in the Booklod app to edit it again."
- `book_limit_reached` → 403: "You've reached your plan's limit of N books."

Clients branch on these codes to show the upgrade prompt.

### Account deletion
`DELETE /api/v1/me` also calls RevenueCat `DELETE /v1/subscribers/{id}`, best effort: log and continue on failure. The UI must tell users that deleting the account does **not** cancel the store subscription.

## Database (`book-app/supabase/migrations/20261205*.sql`, re-runnable)

- `plans`: add `slots integer null check (slots between 1 and 1000)` and `store_product_id text null unique`. Insert/upsert `free`, `premium`, `slots_15`, `slots_50` (features text from 01-pricing.md). Delete subscriptions on the old plans, then delete the old plans (`starter`, `plus`, `plus_yearly`, `capacity_pack`). They are test data.
- `subscriptions.source` gains `'payment'` (already allowed). Add `store text null check (store in ('app_store','play_store'))` and `will_renew boolean not null default true`.
- New `store_purchases`: `id uuid pk`, `user_id → auth.users on delete cascade`, `plan_id → plans`, `slots int not null`, `store text`, `transaction_id text not null unique`, `purchased_at timestamptz`, `refunded_at timestamptz null`, `created_at`. RLS on, users `select` their own rows, no client writes. Index on `user_id`.
- `plan_for_user`: rewrite per the rules above, returning every profile field listed.
- `save_library_snapshot`: when `readOnly`, raise a dedicated SQLSTATE that the API maps to `read_only`.
- All `'starter'` fallbacks (`plan_for_user`, `admin_list_users`) → the computed plan.

## Env vars

| Var | Where | Secret? |
|---|---|---|
| `REVENUECAT_SECRET_API_KEY` | book-app server | **Yes**, server only |
| `REVENUECAT_WEBHOOK_AUTH` | book-app server | **Yes**, server only |
| `BILLING_SANDBOX_USER_IDS` | book-app server | No, but server only. Comma-separated Supabase user ids whose sandbox slot packs count |
| `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` | mobile | No (public SDK key) |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` | mobile | No (public SDK key) |
| `EXPO_PUBLIC_APP_STORE_URL`, `EXPO_PUBLIC_PLAY_STORE_URL` / `NEXT_PUBLIC_*` equivalents | clients | No |

## Client behaviour

**Mobile:** `react-native-purchases`. Configure with the platform key, `Purchases.logIn(user.id)` after sign-in and `logOut` on sign-out. The paywall shows store-localized prices, the period, auto-renew wording, and links to Terms and Privacy (store requirement). It has Restore Purchases and Manage Subscription buttons. After any purchase or restore → `POST /billing/sync` → refresh profile and library. Without keys (Expo Go / unconfigured): show "Purchases aren't available in this build", don't crash.

**Web:** pricing page from `/plans`. Profile shows plan, limit usage, renewal/expiry, Read-Only banner with `retentionEndsAt`, and an "Upgrade to Premium" button that opens `/app/premium`. No web checkout yet.

**Both:** library shows `n / bookLimit`; add/edit/delete are disabled with an explanation when `readOnly`; on `read_only` / `book_limit_reached` show the upgrade prompt. Terms and Privacy pages/links are always reachable, including in the app and on the paywall.
