-- 0084 — Mannschaftswechsel erst zur Rückrunde (Betreiber 12.12.2026, Spielbedingungen 4.3).
-- Eine Nachmeldung für einen Spieler, der schon im Kader 2026/27 eines ANDEREN Teams steht, wird vor dem
-- ersten Rückrunden-Wochenende (29.01.2027, alle Ligen) abgelehnt. Gleiche Regel wie im Browser
-- (lib/mannschaftswechsel.ts, createNomination): nur bei GENAU EINEM Spieler mit diesem Namen.
-- Die Ligaleitung ist ausgenommen. Bestehende Nachmeldungen bleiben unberührt (nur INSERT).

create or replace function public.mdu_name_norm(t text) returns text
language sql immutable as $$
  select trim(regexp_replace(
    translate(replace(replace(replace(replace(lower(coalesce(t, '')), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
              'áàâãåéèêëíìîïóòôõøúùûýÿçñčšžćł', 'aaaaaeeeeiiiiooooouuuyycncszcl'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.nominierung_wechsel_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ziel text := public.mdu_name_norm(new.first_name || ' ' || new.last_name);
  treffer text[];
begin
  if (now() at time zone 'Europe/Berlin')::date >= date '2027-01-29' or public.is_admin() then
    return new;
  end if;
  select array_agg(p.id) into treffer from public.players p
   where public.mdu_name_norm(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) = ziel
      or (p.display_name is not null and public.mdu_name_norm(p.display_name) = ziel);
  if coalesce(array_length(treffer, 1), 0) = 1 and exists (
    select 1 from public.season_roster_assignments r
     where r.season_id = 'season-2027' and r.player_id = treffer[1] and r.status = 'active' and r.team_id <> new.team_id
  ) then
    raise exception 'Wechsel erst zur Rückrunde möglich.';
  end if;
  return new;
end $$;

drop trigger if exists nominierung_wechsel on public.player_nominations;
create trigger nominierung_wechsel before insert on public.player_nominations
  for each row execute function public.nominierung_wechsel_pruefen();
