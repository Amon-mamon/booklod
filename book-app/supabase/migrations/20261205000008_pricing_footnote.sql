-- ---------------------------------------------------------------------------
-- Settings: the pricing footnote is no longer a demo notice. Only replaces
-- the old default text, so an admin's own footnote is kept.
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('pricing_footnote', '"Prices are in Philippine pesos (PHP). Purchases are made in the Bookload mobile app through the App Store or Google Play."'::jsonb)
on conflict (key) do nothing;
update public.app_settings
set value = '"Prices are in Philippine pesos (PHP). Purchases are made in the Bookload mobile app through the App Store or Google Play."'::jsonb,
    updated_at = now()
where key = 'pricing_footnote'
  and value = '"This preview simulates purchases and subscriptions for demo purposes. No real payment is processed. Prices shown in Philippine pesos."'::jsonb;
