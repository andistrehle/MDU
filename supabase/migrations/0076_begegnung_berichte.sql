-- ============================================================
-- 0076 Einzelbericht je Begegnung (Betreiber 29.11.2026)
-- ============================================================
-- Je Begegnung 2026/27 (Kennung Heim|Gast) ein Text, den Claude beim Einreichen
-- aus den Zahlen des Spielberichts schreibt (lib/server/begegnung-bericht.ts).
-- Öffentlich auf /spielbericht/<heim>--<gast> im Reiter „Bericht“.
-- Lesen und schreiben NUR service_role (Tabelle ohne Policy): die Seite wird
-- auf dem Server gebaut, Bearbeiten läuft über /api/begegnung-bericht.
-- ============================================================

create table if not exists public.begegnung_berichte (
  match_key     text primary key,
  report_id     uuid references public.match_reports(id) on delete set null,
  titel         text not null,
  inhalt        text[] not null default '{}',
  -- claude | vorlage | hand (von der Ligaleitung bearbeitet → wird nicht mehr automatisch überschrieben)
  quelle        text not null default 'claude' check (quelle in ('claude', 'vorlage', 'hand')),
  -- Fakten, aus denen der Text entstand; ändert sich der Spielbericht, wird neu geschrieben
  fakten_hash   text not null,
  ausgeblendet  boolean not null default false,
  bearbeitet_von uuid references auth.users(id) on delete set null,
  -- Sperre gegen doppeltes Schreiben (zwei Aufrufe gleichzeitig)
  arbeit_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.begegnung_berichte enable row level security;
