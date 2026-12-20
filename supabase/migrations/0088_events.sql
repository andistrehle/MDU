-- ============================================================
-- 0088 — Turnier- und Eventkalender (Betreiber 20.12.2026, Klick-Umfrage; Platz 1 der Website-Umfrage)
-- ============================================================
-- Jeder mit Konto schlägt ein Event vor (status 'vorschlag'), die Ligaleitung gibt frei ('frei') oder
-- lehnt ab. Öffentlich sind nur freigegebene Events. Tabelle OHNE Policy: gelesen und geschrieben wird
-- ausschließlich über /api/events und den Server (service_role).
-- ============================================================

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  art text not null default 'turnier' check (art in ('mdu', 'turnier')),
  titel text not null,
  beschreibung text,
  datum date not null,
  uhrzeit text,
  venue_id text,
  ort text,
  link text,
  status text not null default 'vorschlag' check (status in ('vorschlag', 'frei', 'abgelehnt')),
  notiz text,
  erstellt_von uuid references auth.users(id) on delete set null,
  erstellt_name text,
  entschieden_von uuid,
  entschieden_am timestamptz,
  push_am timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.events enable row level security;
create index if not exists events_status_datum_idx on public.events (status, datum);
