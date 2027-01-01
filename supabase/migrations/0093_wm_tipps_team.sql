-- WM-Tipp: ZWEITER Tipp je Spiel, der nur im eigenen Team gilt (Betreiber 01.01.2027). Der normale Tipp in wm_tipps
-- bleibt für Gesamt- und Liga-Wertung und für alle außerhalb des Teams sichtbar; in der Team-Wertung ersetzt ihn dieser.
-- Nur von Hand durch die Ligaleitung (service_role) — bewusst KEINE Policy, niemand kann so einen Tipp selbst abgeben.
create table if not exists public.wm_tipps_team (
  user_id uuid not null references auth.users(id) on delete cascade,
  spiel_id uuid not null references public.wm_spiele(id) on delete cascade,
  sets_a int not null,
  sets_b int not null,
  created_at timestamptz not null default now(),
  primary key (user_id, spiel_id)
);
alter table public.wm_tipps_team enable row level security;
