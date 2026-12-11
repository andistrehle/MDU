-- 0082: WM-Tipp — Vorab-Tipps verlängert bis zum Beginn des Erstrundenspiels von Luke Littler (Betreiber 11.12.2026;
-- vorher: Anpfiff des ersten Spiels, 0079). Uhrzeit aus wm_spiele, nicht fest. Fehlt das Spiel, gilt wieder das erste Spiel,
-- ohne Spielplan der feste Wert. Gilt für wm_vorab UND wm_teilnahme (Tippname, „nur Team“), beide nutzen wm_vorab_offen().
-- Einzelne Spiele unverändert: wm_spiel_offen = bis zu ihrem eigenen Beginn. Vorhandene Tipps bleiben unberührt.
create or replace function public.wm_vorab_offen() returns boolean
language sql stable security definer set search_path = public as $$
  select now() < coalesce(
    (select min(beginn) from public.wm_spiele
      where runde = 'r1' and beginn is not null and 'Luke Littler' in (spieler_a, spieler_b)),
    (select min(beginn) from public.wm_spiele),
    timestamptz '2026-12-11 19:30:00+01');
$$;
