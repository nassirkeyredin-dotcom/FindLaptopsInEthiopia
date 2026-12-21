# Optional cloud schema

This version stores everything in the browser (`localStorage`). Use one of these if you add a backend
for multi-device sync, scheduled 5-hour checks, real connectors, or Telegram/email delivery.

Field names mirror `src/types.ts`.

## Supabase (Postgres)

```sql
-- Optional Supabase (Postgres) schema. Not used by this version, which stores everything in localStorage.
create table sellers (
  id text primary key, name text not null, platform text not null,
  handle text, phone text,
  trust text not null check (trust in ('Trusted','Regular Seller','New Seller','Needs Verification','Avoid')),
  notes text default '', history jsonb default '[]'
);
create table listings (
  id text primary key, title text not null, brand text not null, model text not null,
  cpu text, cpu_gen int, ram_gb int, storage_gb int, storage_type text, gpu text, screen_in numeric,
  condition text not null, price_etb int not null check (price_etb > 0),
  city text not null default 'Addis Ababa', sub_city text,
  platform text not null,
  source_type text not null check (source_type in ('LIVE_VERIFIED','WEB_SNIPPET','IMPORTED','MANUAL','DEMO')),
  seller_id text references sellers(id), post_url text, image_url text, description text,
  posted_at timestamptz not null, added_at timestamptz not null default now(), last_checked timestamptz,
  expected_resale_etb int, ai_estimated_fields text[] default '{}',
  saved boolean default false, stage text, notes text
);
create index on listings (posted_at desc);
create index on listings (brand, model);
create table alert_rules (
  id text primary key, name text not null, enabled boolean default true,
  max_price_etb int, min_ram_gb int, brand text, sub_city text, min_score int,
  fresh_only boolean default true, created_at timestamptz default now()
);
create table notifications (
  id text primary key, rule_id text references alert_rules(id) on delete set null,
  listing_id text references listings(id) on delete cascade,
  message text not null, created_at timestamptz default now(), read boolean default false
);
-- Enable Row Level Security and add per-user policies (user_id uuid column) before going multi-user.
```

## Firebase / Firestore

```
Firestore layout (optional):
/users/{uid}/listings/{listingId}   -> Listing document (same fields as src/types.ts)
/users/{uid}/sellers/{sellerId}
/users/{uid}/alertRules/{ruleId}
/users/{uid}/notifications/{id}
Security rules: allow read, write: if request.auth.uid == uid;
Scheduled scraping/alerts would run in a Cloud Function (onSchedule "every 5 hours"),
writing LIVE_VERIFIED only after fetching the post URL and confirming it responds.
```

## Backend jobs worth adding later

- **Scheduler (every 5 hours):** run alert rules server-side and push to Telegram (Bot API `sendMessage`) or email.
- **Link checker:** fetch each `post_url`, update `last_checked`, and only then set `source_type = 'LIVE_VERIFIED'`; mark dead links.
- **Connectors:** Telegram channels via a bot/MTProto client the channel owner allows; Jiji only through a permitted feed or within their terms of service.
- **Gemini proxy:** keep the API key server-side for public deployments.
