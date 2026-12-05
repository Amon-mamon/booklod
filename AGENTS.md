# AGENTS.md

Guide for coding agents (Claude Code, Codex, Cursor, …) working in this repo. Read it before changing code.

## What Bookload is

A personal reading tracker: users log books (status, dates, rating, notes), see a yearly reading digest, share a public shelf by code, and have a subscription plan. Admins manage users, plans and app settings.

Two apps, one backend:

| Folder | What | Stack |
|---|---|---|
| `book-app/` | Web app **and the only API** (`app/api/v1`) | Next.js 16 (App Router), React 19, Tailwind 4, Supabase, Vitest |
| `book-mobile-app/` | iOS/Android app | Expo 58, expo-router, React Native 0.88, TanStack Query, Jest |
| `book-app/supabase/migrations/` | Database, one file per change: tables, RLS, RPCs ([README](book-app/supabase/README.md)) | Postgres (Supabase) |
| `docs/` | Planning docs and specs | Markdown |

Both clients sign in with **Supabase Auth directly**, then call the API with `Authorization: Bearer <access_token>`.

## Commands

Run them from the app's folder, not the repo root.

```bash
# web + API
cd book-app
npm run dev            # next dev
npm run lint
npx tsc --noEmit       # typecheck (no script for it)
npm test               # vitest: lib/api/__tests__

# mobile
cd book-mobile-app
npm start              # expo start
npm run typecheck
npm run lint
npm test               # jest
```

Before calling a change done, run lint + typecheck + tests for **every app you touched**.

## Architecture

### API (`book-app/app/api/v1/**/route.ts`)
Every route follows the same shape. Copy an existing route rather than inventing a new one:

```ts
export const OPTIONS = options;
export const PUT = handler(async (request: Request, context: Context) => {
  const { user } = await requireUserForWrite(request);   // auth + write rate limit
  const body = await readJson(request);                  // 2 MB cap, also for chunked bodies
  const book = parseBook(body?.book, id);                // validate in lib/api/validation.ts
  const result = await mutateLibrary(createServiceClient(), user.id, replaceBookOp(book));
  return json({ ... });
});
```

- `lib/api/http.ts`: `handler`, `json`, `ApiError` (fixed codes → status), `readJson`, `fromDatabaseError`. Throw `ApiError`; never return raw DB errors.
- `lib/api/auth.ts`: `requireUser` (user-scoped client, RLS applies), `requireUserForWrite`, `requireAdmin` (adds a service-role `admin` client).
- `lib/api/rate-limit.ts`: limits shared through the `rate_limit_hit` RPC, with an in-memory fallback.
- `lib/api/services/*`: business logic. Routes stay thin.
- `lib/api/validation.ts` and `admin-validation.ts`: every body and query is parsed here into a typed value. Never spread a request body into a DB write.
- Routes use **relative imports** (`../../../lib/api/...`). Follow that.

### Data model
- The library is **one JSON array per user** (`libraries.books`) plus a `revision` integer. Writes go through `mutateLibrary`, which loads the array, applies one book op and saves with `save_library_snapshot` (optimistic concurrency, retries on conflict). Don't write `libraries.books` any other way.
- The web reads the library straight from Supabase (RLS-protected). All writes go through the API.
- `supabase/migrations/` (applied in filename order) is the single source of truth. **Never edit an applied migration; add a new file** (`supabase migration new <name>`). Keep files **re-runnable** (`create … if not exists`, `drop policy if exists` before `create policy`). Every new table gets RLS enabled and explicit policies.

### Web frontend (`book-app/`)
- `app/**/page.tsx` files are thin route wrappers. The real UI lives in `features/<area>/{pages,components,data}`.
- `features/*/data/*-repository.ts` is the only place that talks to Supabase or the API (`features/shared/api-client.ts` → `apiFetch`).
- Shared UI: `app/components/ui/*`, colors: `app/components/theme.ts`.
- Security headers and CSP are in `next.config.ts`. A new external host (images, API) must be added there or it gets blocked in production.

### Mobile (`book-mobile-app/src/`)
- `app/` holds expo-router routes, each a one-line re-export of a screen from `features/<area>/screens`.
- Data: `api/endpoints.ts` → `api/client.ts` (`apiRequest`), wrapped in TanStack Query hooks in `features/*/hooks` (query keys in `useLibrary.ts`).
- Session is stored in Keychain/Keystore via `lib/secure-storage.ts`. Never move tokens to AsyncStorage.
- Config comes only from `EXPO_PUBLIC_*` in `config/env.ts`. Those are baked into the app bundle, so **no secrets** there.
- UI primitives are in `components/ui`, tokens in `theme/index.ts`. The palette must stay identical to the web `theme.ts`.

## Rules

1. **Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `REVENUECAT_SECRET_API_KEY` and `REVENUECAT_WEBHOOK_AUTH` are server-only. Never prefix it `NEXT_PUBLIC_`/`EXPO_PUBLIC_`, never import `service-client.ts` from client code, never commit `.env*`.
2. **Service-role queries bypass RLS.** Scope each one by `user.id` (or admin check) by hand.
3. **Changing an API contract means changing both clients**: web `features/*/data`, mobile `api/endpoints.ts` + `types/bookload.ts`, in the same change.
4. New endpoints need auth, validation, a rate limit on writes, and a test in `lib/api/__tests__`.
5. Keep changes scoped. No new dependencies or infrastructure without saying why the current stack can't do it.
6. Git: work on `dev` or a feature branch. Don't commit or push unless asked.

## Agents

Specialist subagents live in `.claude/agents/`:

| Agent | Use for |
|---|---|
| `frontend` | Web UI (`book-app/app`, `features`) and mobile UI (`book-mobile-app/src`) |
| `backend` | API routes, services, validation, migrations, RLS, RPCs |
| `security-reviewer` | Read-only review of a diff or area before merge. Reports findings, changes nothing |

Typical flow: `backend` for the API/schema part → `frontend` for both clients → `security-reviewer` on the full diff.

## Docs

`docs/` holds the pricing, terms and privacy drafts. Start at [`docs/README.md`](docs/README.md).
- [`docs/01-pricing.md`](docs/01-pricing.md) is the **spec for plans, book limits, expansions and Read-Only Mode**. Read it before touching plans, subscriptions or library limits.
- [`docs/plans-and-billing.md`](docs/plans-and-billing.md) is how plans, Read-Only Mode and in-app purchases (RevenueCat) are built. The server decides entitlements; never trust the client about purchases.
- Terms and privacy are legal drafts: don't reword them or fill in `[PLACEHOLDERS]` without the owner. If you change what data the app collects or shares, flag that the privacy policy needs updating.
