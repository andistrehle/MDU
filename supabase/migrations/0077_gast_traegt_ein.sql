-- ============================================================
-- 0077 Auch der Gast darf den Spielbericht eintragen (Betreiber 03.12.2026, Klick-Umfrage)
-- ============================================================
-- Bisher: nur die Heimmannschaft trägt ein, der Gast bestätigt. Jetzt: Solange der Bericht
-- ENTWURF ist, dürfen Kapitän/Co-Captain (Recht „Spielberichte“) BEIDER Teams am selben
-- Bericht schreiben (plus Vertreter des Heimspiels und Ligaleitung). Wer absendet, setzt
-- `confirm_team_id` auf das ANDERE Team — das bestätigt dann. Ab dem Absenden gilt wieder
-- die alte Regel (`darf_eintragen`: die Seite, die nicht bestätigt).
-- Spielbedingungen Ziffer 15 („Eingabe durch den einen, Bestätigung durch den anderen“)
-- passen unverändert.
-- ============================================================

create or replace function public.darf_entwurf(p_home text, p_guest text)
returns boolean language sql security definer set search_path = public stable
as $$
  select public.is_admin()
      or public.tc_recht(p_home, 'spielberichte')
      or public.tc_recht(p_guest, 'spielberichte')
      or public.ist_vertreter(p_home, p_home || '|' || p_guest)
$$;

drop policy if exists "mr_update_own" on public.match_reports;
create policy "mr_update_own" on public.match_reports for update
  using (status in ('draft','submitted','changes_requested')
         and (public.darf_eintragen(home_team_id, guest_team_id, confirm_team_id)
              or (status = 'draft' and public.darf_entwurf(home_team_id, guest_team_id))))
  with check (status in ('draft','submitted','changes_requested') and forfeit is null
              and (public.darf_eintragen(home_team_id, guest_team_id, confirm_team_id)
                   or (status = 'draft' and public.darf_entwurf(home_team_id, guest_team_id))));

create or replace function public.guard_match_report_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or public.darf_eintragen(old.home_team_id, old.guest_team_id, old.confirm_team_id)
     or (old.status = 'draft' and public.darf_entwurf(old.home_team_id, old.guest_team_id)) then
    return new;
  end if;
  if new.spiele_home is distinct from old.spiele_home or new.spiele_guest is distinct from old.spiele_guest
     or new.legs_home is distinct from old.legs_home or new.legs_guest is distinct from old.legs_guest
     or new.points_home is distinct from old.points_home or new.points_guest is distinct from old.points_guest
     or new.home_team_id is distinct from old.home_team_id or new.guest_team_id is distinct from old.guest_team_id
     or new.season_id is distinct from old.season_id or new.forfeit is distinct from old.forfeit
     or new.home_captain_user_id is distinct from old.home_captain_user_id
     or new.confirm_team_id is distinct from old.confirm_team_id then
    raise exception 'Das Ergebnis ändert nur, wer den Spielbericht eingetragen hat — bitte einen Änderungsvorschlag schicken.';
  end if;
  if new.status not in ('confirmed', 'changes_requested') then
    raise exception 'Unzulässiger Status.';
  end if;
  return new;
end;
$$;

drop policy if exists "mrp_write" on public.match_report_players;
create policy "mrp_write" on public.match_report_players for all
  using (exists (select 1 from public.match_reports r where r.id = report_id
                 and (public.is_admin() or (r.status in ('draft','submitted','changes_requested') and r.forfeit is null
                      and (public.darf_eintragen(r.home_team_id, r.guest_team_id, r.confirm_team_id)
                           or (r.status = 'draft' and public.darf_entwurf(r.home_team_id, r.guest_team_id)))))))
  with check (exists (select 1 from public.match_reports r where r.id = report_id
                 and (public.is_admin() or (r.status in ('draft','submitted','changes_requested') and r.forfeit is null
                      and (public.darf_eintragen(r.home_team_id, r.guest_team_id, r.confirm_team_id)
                           or (r.status = 'draft' and public.darf_entwurf(r.home_team_id, r.guest_team_id)))))));

drop policy if exists "mrg_write" on public.match_report_games;
create policy "mrg_write" on public.match_report_games for all
  using (exists (select 1 from public.match_reports r where r.id = report_id
                 and (public.is_admin() or (r.status in ('draft','submitted','changes_requested') and r.forfeit is null
                      and (public.darf_eintragen(r.home_team_id, r.guest_team_id, r.confirm_team_id)
                           or (r.status = 'draft' and public.darf_entwurf(r.home_team_id, r.guest_team_id)))))))
  with check (exists (select 1 from public.match_reports r where r.id = report_id
                 and (public.is_admin() or (r.status in ('draft','submitted','changes_requested') and r.forfeit is null
                      and (public.darf_eintragen(r.home_team_id, r.guest_team_id, r.confirm_team_id)
                           or (r.status = 'draft' and public.darf_entwurf(r.home_team_id, r.guest_team_id)))))));
