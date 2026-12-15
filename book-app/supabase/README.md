# Database migrations

The database is built from the files in [`migrations/`](migrations/), **in filename order**. Each file is one part. Nothing else is the source of truth (the old single `schema.sql` was split into these files on 5 Dec 2026; its history is in git).

| # | File | What it does |
|---|---|---|
| 1 | `20261101000000_core_tables.sql` | `profiles`, `libraries`, `shared_shelves`, RLS policies, `get_shared_shelf` |
| 2 | `20261107000001_plans_subscriptions_admins.sql` | `plans`, `subscriptions`, `admins` tables and policies |
| 3 | `20261107000002_helper_functions.sql` | `is_admin`, `plan_for_user` (v1), `my_plan`, sharing RPCs, `save_library_snapshot` (v1) |
| 4 | `20261107000003_rate_limits.sql` | `rate_limits` table + `rate_limit_hit` |
| 5 | `20261107000004_admin_list_users.sql` | `admin_list_users` (v1) |
| 6 | `20261107000005_catalogue_and_settings.sql` | plan `features`/`kind`, add-ons, `app_settings` |
| 7 | `20261107000006_review_fixes.sql` | shelf hidden when the owner's plan can't share |
| 8 | `20261205000001_plans_v2_catalogue.sql` | **Plans v2:** Free / Premium / slot packs, **deletes the old plans and their subscriptions**, subscription columns |
| 9 | `20261205000002_store_purchases.sql` | `store_purchases` table + RLS; revokes direct `delete` on `libraries` |
| 10 | `20261205000003_plan_for_user_v2.sql` | entitlement rules (Free period, Premium, slots, Read-Only); drops `set_my_plan` |
| 11 | `20261205000004_sharing_read_only.sql` | sharing blocked while read-only |
| 12 | `20261205000005_library_writes.sql` | `save_library_snapshot` v2 (Read-Only + book limit) |
| 13 | `20261205000006_admin_list_users_v2.sql` | admin user list with the new plan fields |
| 14 | `20261205000007_billing_functions.sql` | `billing_*` functions used by the RevenueCat sync (service role only) |
| 15 | `20261205000008_pricing_footnote.sql` | new pricing footnote text |
| 16 | `20261205000009_service_role_grants.sql` | gives the server key (service role) table access; this project was created without Supabase's default grants |
| 17 | `20261207000001_rename_to_booklod.sql` | corrects the name to Booklod in plans, store product ids (`booklod_…`), settings and function messages |
| 18 | `20261207000002_reports.sql` | `reports` table (bug reports, ideas) + `admin_list_reports`, `admin_set_report_status` (service role only) |
| 19 | `20261209000001_afterword.sql` | **Afterword:** `afterword_posts`, `afterword_comments`, trigger that limits discussions to comment → reply (two levels); service role only |
| 20 | `20261211000001_post_reports.sql` | reports about Afterword posts (`reports.post_id`) |
| 21 | `20261215000001_image_storage.sql` | **Image storage:** public `book-covers` / `profile-photos` buckets (no client policies; only the API writes), plus service-role-only `storage_image_refs`, `image_backfill_candidates`, `replace_profile_photo` for the backfill and cleanup routes |

Files 1–7 are what your Supabase project already has. Files 8–15 are the pricing and in-app purchase update. File 16 fixes server table access. File 17 corrects the app name. File 18 adds user reports. File 19 adds Afterword (community posts, comments and replies).

## Applying them

### New, empty Supabase project
Run **all** files, 1 → 21, in order.
- **CLI:** `supabase link` to the new project, then `supabase db push`. **Skip the `migration repair` command below**: it would mark files 1–7 as done without creating their tables.
- **SQL editor:** paste each file in order, starting with `20261101000000_core_tables.sql`. Stop at the first error.

Then sign up in the app and make yourself admin:
```sql
insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
```

The options below are for the original project, which already had files 1–7.

### Option A: Supabase CLI (recommended)

One-time setup, from `book-app/`:
```bash
npm install -g supabase            # or: brew install supabase/tap/supabase
supabase init                      # creates supabase/config.toml; keep the existing migrations/ folder
supabase login
supabase link --project-ref <your-project-ref>   # Project Settings → General
```

Your project already has files 1–7 (they were run by hand in the SQL editor), but the CLI doesn't know that yet. Mark them as applied **once**, so it doesn't try to run them again:
```bash
supabase migration repair --status applied 20261101000000 20261107000001 20261107000002 20261107000003 20261107000004 20261107000005 20261107000006
```

Then, every time:
```bash
supabase migration list    # shows which files are applied on the remote
supabase db push           # applies only the new ones, in order
```

### Option B: SQL editor (no CLI)
Open each new file in order (8 → 21), paste it into **Supabase → SQL Editor**, run it, and check for errors before the next one.

### Try it on a test project first
Files 8–18 delete the old plans and their subscriptions (test data) and rewrite several functions. Run them on a separate Supabase test project (or `supabase start` locally, which needs Docker) before production.

## Adding a new migration
```bash
supabase migration new short_description    # creates migrations/<timestamp>_short_description.sql
```
- **Never edit a file that has already been applied** to production. Add a new file instead.
- Keep each file safe to re-run where possible (`if not exists`, `drop policy if exists` before `create policy`, `create or replace function`).
- Every new table: `enable row level security` plus explicit policies. `security definer` functions: `set search_path = ''`, check the caller, revoke `execute` from `public`/`anon` unless intended.

## Email templates

[`templates/`](templates/) holds the emails Supabase Auth sends. Migrations don't install them. Paste each into **Supabase → Authentication → Emails** before releasing the apps, because both apps ask for the code (`{{ .Token }}`) and the default templates only contain a link.

| Supabase template | File | Subject |
|---|---|---|
| Confirm sign up | `confirm-signup.html` | Your Booklod confirmation code |
| Reset password | `reset-password.html` | Reset your Booklod password |

Also needed: custom SMTP, **Confirm email** on, a code length of 6 to 10, and "require current password when updating" off (confirming a sign-up sets the password).
