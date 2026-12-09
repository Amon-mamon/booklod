-- ---------------------------------------------------------------------------
-- Server (service role) table access.
-- This project was created without Supabase's usual default grants, so the
-- API's service-role client got "permission denied" on every table (library
-- saves, billing sync, admin). service_role bypasses RLS and is only used on
-- the server (SUPABASE_SERVICE_ROLE_KEY_DEV / sb_secret_ key), never in clients.
-- Re-runnable.
-- ---------------------------------------------------------------------------
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Tables and sequences created later by the same role get the same access.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
