-- WM-Tipp: einzelner Tipp „nur Team" (Betreiber 01.01.2027). Ein von der Ligaleitung nach Tippschluss nachgetragener Tipp
-- zählt nur in der Team-Wertung und ist nur fürs eigene Team sichtbar — nicht in Gesamt-/Liga-Wertung.
-- Gesetzt wird das Häkchen nur von Hand (service_role); ohne die Spalte läuft alles wie bisher.
alter table public.wm_tipps add column if not exists nur_team boolean not null default false;
