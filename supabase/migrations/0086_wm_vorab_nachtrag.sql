-- 0086: WM-Tipp — Nachzügler dürfen Vorab-Tipps nachtragen (Betreiber 13.12.2026, Klick-Umfrage).
-- Nach dem Ende der Vorab-Tipps (wm_vorab_offen, 0082) bis zum Anpfiff der 2. Runde (wm_nachtrag_offen) darf jede/r
-- LEERE Felder füllen: wer noch gar nichts hat und wer Lücken hat. Schon Getipptes bleibt unveränderlich.
-- Wählbar sind alle Spieler, auch schon ausgeschiedene; die Bonusfragen zählen normal (auch „bester Deutscher“).
-- Halbfinale/Finale: vorhandene Namen bleiben, es darf nur dazukommen (höchstens 4 bzw. 2).
create or replace function public.wm_nachtrag_offen() returns boolean
language sql stable security definer set search_path = public as $$
  select now() < coalesce(
    (select min(beginn) from public.wm_spiele where runde = 'r2' and beginn is not null),
    timestamptz '2026-12-20 13:30:00+01');
$$;

drop policy if exists wm_vorab_neu on public.wm_vorab;
create policy wm_vorab_neu on public.wm_vorab for insert
  with check (user_id = auth.uid() and (public.wm_vorab_offen() or public.wm_nachtrag_offen()));
drop policy if exists wm_vorab_aendern on public.wm_vorab;
create policy wm_vorab_aendern on public.wm_vorab for update
  using (user_id = auth.uid() and (public.wm_vorab_offen() or public.wm_nachtrag_offen()))
  with check (user_id = auth.uid() and (public.wm_vorab_offen() or public.wm_nachtrag_offen()));

-- „bester Deutscher“ (0083): im Nachtrag darf das Feld gefüllt werden, wenn es leer war (prüft der Nachtrag-Auslöser).
create or replace function public.wm_vorab_deutscher_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- Server/Ligaleitung über service_role
  if public.wm_deutscher_offen() then return new; end if;
  if not public.wm_vorab_offen() and public.wm_nachtrag_offen() then return new; end if;
  if (tg_op = 'INSERT' and coalesce(btrim(new.bester_deutscher), '') <> '')
     or (tg_op = 'UPDATE' and new.bester_deutscher is distinct from old.bester_deutscher) then
    raise exception 'Die Frage „bester Deutscher“ ist schon geschlossen.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Im Nachtrag nur leere Felder füllen.
create or replace function public.wm_vorab_nachtrag_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.wm_vorab_offen() then return new; end if;
  if coalesce(array_length(new.hf, 1), 0) > 4 or coalesce(array_length(new.finale, 1), 0) > 2 then
    raise exception 'Zu viele Namen.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and (
       not (coalesce(old.hf, '{}') <@ coalesce(new.hf, '{}'))
    or not (coalesce(old.finale, '{}') <@ coalesce(new.finale, '{}'))
    or (coalesce(btrim(old.weltmeister), '') <> '' and new.weltmeister is distinct from old.weltmeister)
    or (coalesce(btrim(old.bester_deutscher), '') <> '' and new.bester_deutscher is distinct from old.bester_deutscher)
    or (old.n180 is not null and new.n180 is distinct from old.n180)
    or (old.neun_darter is not null and new.neun_darter is distinct from old.neun_darter)) then
    raise exception 'Nachtragen geht nur für leere Felder – deine bisherigen Vorab-Tipps bleiben, wie sie sind.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists wm_vorab_nachtrag on public.wm_vorab;
create trigger wm_vorab_nachtrag before insert or update on public.wm_vorab
  for each row execute function public.wm_vorab_nachtrag_pruefen();
