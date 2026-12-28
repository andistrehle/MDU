-- ============================================================
-- 0091 — Hinweis je Nachmeldung: ligaübergreifende Prüfung (Betreiber 28.12.2026, Klick-Umfrage)
-- ============================================================
-- Jede neue Nachmeldung wird automatisch geprüft: eigene Daten (Kader 2026/27, Team 2025/26,
-- MDC-Register) und eine Websuche nach anderen Ligen (BEDV, DSAB, SDM … im Raum München).
-- Das Ergebnis steht NUR für die Ligaleitung unter Admin → Nachmeldungen.
-- Bewusst eine eigene Tabelle OHNE Policy (nur service_role): Die Zeile in player_nominations
-- kann der einreichende Kapitän per RLS lesen — der Hinweis ist nicht für ihn gedacht.
-- ============================================================

create table if not exists public.nachmeldung_hinweise (
  nomination_id uuid primary key references public.player_nominations(id) on delete cascade,
  eigene        jsonb not null default '[]'::jsonb,   -- Funde in den eigenen Daten (Zeilen in Worten)
  text          text,                                 -- Einschätzung in Worten
  quellen       jsonb not null default '[]'::jsonb,   -- [{ titel, url }] aus der Websuche
  widerspruch   boolean not null default false,       -- Fund widerspricht der Angabe „letzte Liga“
  web           text not null default 'offen',        -- offen | ok | ohne (kein Schlüssel) | fehler
  arbeit_at     timestamptz,                          -- Sperre, solange eine Prüfung läuft
  geprueft_at   timestamptz,
  created_at    timestamptz not null default now()
);

alter table public.nachmeldung_hinweise enable row level security;
-- keine Policy: nur service_role (über /api/admin/nachmeldung-pruefung)
