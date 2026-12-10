-- 0081: WM-Tipp — freiwilliger Tippname (Betreiber 10.12.2026, Klick-Umfrage). Steht für ALLE statt des Kontonamens (auch im Team);
-- nur die Ligaleitung sieht klein den echten Namen. Ändern wie die Teilnahme bis zum ersten Anpfiff (Policies aus 0080). Eindeutig
-- ohne Groß-/Kleinschreibung, damit sich niemand als jemand anderes ausgibt.
alter table public.wm_teilnahme add column if not exists tippname text;
alter table public.wm_teilnahme drop constraint if exists wm_tippname_laenge;
alter table public.wm_teilnahme add constraint wm_tippname_laenge
  check (tippname is null or char_length(btrim(tippname)) between 2 and 24);
create unique index if not exists wm_tippname_eindeutig on public.wm_teilnahme (lower(btrim(tippname))) where tippname is not null;
