-- 0083: WM-Tipp — Bonusfrage „bester Deutscher“ schließt mit dem Anpfiff des ersten Spiels eines deutschen Starters
-- (Betreiber 11.12.2026, Klick-Umfrage; heute Max Hopp, Spiel 2), spätestens mit den übrigen Vortipps (wm_vorab_offen, 0082).
-- Sonst wüsste, wer nach Hopps Spiel tippt, schon, ob er raus ist. Der Rest der Vortipps bleibt bis Littler offen.
-- Liste der Deutschen = WM_DEUTSCHE in lib/wm-tipp.ts (beide gleich halten). Vorhandene Tipps bleiben unberührt.
create or replace function public.wm_deutscher_offen() returns boolean
language sql stable security definer set search_path = public as $$
  select public.wm_vorab_offen() and now() < coalesce(
    (select min(beginn) from public.wm_spiele
      where beginn is not null and (spieler_a = any(array['Gabriel Clemens','Max Hopp','Daniel Klose','Paul Krohne','Ricardo Pietreczko',
        'Martin Schindler','Niko Springer','Leon Weber','Lukas Wenig']) or spieler_b = any(array['Gabriel Clemens','Max Hopp','Daniel Klose',
        'Paul Krohne','Ricardo Pietreczko','Martin Schindler','Niko Springer','Leon Weber','Lukas Wenig']))),
    'infinity'::timestamptz);
$$;

-- Wer tippt (Browser, RLS), darf „bester Deutscher“ danach nicht mehr setzen oder ändern; alles andere wie bisher.
create or replace function public.wm_vorab_deutscher_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- Server/Ligaleitung über service_role
  if public.wm_deutscher_offen() then return new; end if;
  if (tg_op = 'INSERT' and coalesce(btrim(new.bester_deutscher), '') <> '')
     or (tg_op = 'UPDATE' and new.bester_deutscher is distinct from old.bester_deutscher) then
    raise exception 'Die Frage „bester Deutscher“ ist schon geschlossen.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists wm_vorab_deutscher on public.wm_vorab;
create trigger wm_vorab_deutscher before insert or update on public.wm_vorab
  for each row execute function public.wm_vorab_deutscher_pruefen();
