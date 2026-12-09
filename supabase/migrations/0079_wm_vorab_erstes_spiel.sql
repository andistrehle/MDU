-- 0079: WM-Tipp — Vorab-Tipps schließen mit dem Anpfiff des ERSTEN Spiels (Betreiber 09.12.2026), nicht mehr fest
-- 11.12. 19:30. Ohne Spiel mit Beginn gilt weiter der feste Wert. Einzelne Spiele: bis zu ihrem eigenen Anpfiff
-- (wm_spiel_offen, unverändert — der Sport1-Abgleich trägt jetzt je Spiel dessen Anfangszeit ein).
create or replace function public.wm_vorab_offen() returns boolean
language sql stable security definer set search_path = public as $$
  select now() < coalesce((select min(beginn) from public.wm_spiele), timestamptz '2026-12-11 19:30:00+01');
$$;
