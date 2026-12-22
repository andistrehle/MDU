-- 0089 — Wertung „nicht angetreten – ohne Punktabzug“ (Betreiber 22.12.2026)
-- Ausnahmefall (kurzfristige Absage, Missverständnis): 0:3 / 0:18 wie beim
-- Nichtantritt, aber ohne die 3 Punkte Abzug. Der Abzug wird in
-- lib/tabelle-2027.ts aus `forfeit` gerechnet; hier nur die erlaubten Werte.
alter table public.match_reports drop constraint if exists match_reports_forfeit_check;
alter table public.match_reports add constraint match_reports_forfeit_check
  check (forfeit is null or forfeit in ('home_no_show', 'guest_no_show', 'no_report', 'home_no_show_kulant', 'guest_no_show_kulant'));
