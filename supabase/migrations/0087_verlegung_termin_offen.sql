-- ============================================================
-- 0087 — Spiel verlegen OHNE neuen Termin („verlegt – Termin offen“)
-- ============================================================
-- Betreiber 17.12.2026 (Klick-Umfrage, Anlass Würmtal Bazis):
--   • Ein TC kann ein Spiel als verlegt markieren, auch wenn der Nachholtermin
--     noch nicht feststeht. Der Gegner-TC bestätigt wie bei jeder Verlegung.
--   • Öffentlich steht dann „Verlegt – neuer Termin folgt“, das Spiel zählt
--     nicht als fehlender Spielbericht.
--   • Erinnerung an beide Captains am Tag nach dem alten Termin, dann alle 3 Tage,
--     bis ein Termin eingetragen ist (lib/server/verlegung.ts, täglicher Cron).
-- Dafür darf new_date leer sein (= Termin offen). Bestehendes bleibt unverändert.
-- ============================================================

alter table public.match_reschedules alter column new_date drop not null;

-- Nachtrag 17.12.2026: 0053 hatte zusätzlich eine Prüfung „Verlegung braucht ein Datum“ — die muss mit.
alter table public.match_reschedules drop constraint if exists match_reschedules_datum_check;
