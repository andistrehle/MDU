-- 0085 — Mannschaftswechsel: EIN Fenster zum Rückrundenstart (Betreiber 12.12.2026, Klick-Umfrage; ersetzt die Sperre aus 0084).
-- Vor dem Rückrundenstart (29.01.2027) darf die neue Mannschaft einen Spieler aus einem anderen Kader nachmelden (vorgemerkt).
-- Ab dem Rückrundenstart bis Saisonende (09.05.2027) wird so eine Nachmeldung abgelehnt. Ligaleitung ausgenommen.
-- Gleiche Regel wie lib/mannschaftswechsel.ts / createNomination; nur bei GENAU EINEM Spieler mit diesem Namen.

create or replace function public.nominierung_wechsel_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  heute date := (now() at time zone 'Europe/Berlin')::date;
  ziel text := public.mdu_name_norm(new.first_name || ' ' || new.last_name);
  treffer text[];
begin
  if heute < date '2027-01-29' or heute > date '2027-05-09' or public.is_admin() then
    return new;
  end if;
  select array_agg(p.id) into treffer from public.players p
   where public.mdu_name_norm(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) = ziel
      or (p.display_name is not null and public.mdu_name_norm(p.display_name) = ziel);
  if coalesce(array_length(treffer, 1), 0) = 1 and exists (
    select 1 from public.season_roster_assignments r
     where r.season_id = 'season-2027' and r.player_id = treffer[1] and r.status = 'active' and r.team_id <> new.team_id
  ) then
    raise exception 'Ein Wechsel ist nur zum Rückrundenstart möglich – jetzt erst wieder zur nächsten Saison.';
  end if;
  return new;
end $$;
