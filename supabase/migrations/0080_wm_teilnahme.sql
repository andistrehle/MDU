-- 0080: WM-Tipp — Teilnahme „Gesamtranking + Team“ oder „nur im Team“ (Betreiber 09.12.2026, Klick-Umfrage).
-- Keine Zeile = noch nicht gewählt (zählt wie Gesamt + Team). nur_team = true: taucht weder in der Gesamt- noch in der
-- Liga-Rangliste auf und ist für alle außerhalb des eigenen Teams unsichtbar. Ändern bis zum ersten Anpfiff (wm_vorab_offen()).
create table if not exists public.wm_teilnahme (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nur_team    boolean not null default false,
  updated_at  timestamptz not null default now()
);
alter table public.wm_teilnahme enable row level security;

drop policy if exists wm_teilnahme_lesen on public.wm_teilnahme;
create policy wm_teilnahme_lesen on public.wm_teilnahme for select using (user_id = auth.uid());
drop policy if exists wm_teilnahme_neu on public.wm_teilnahme;
create policy wm_teilnahme_neu on public.wm_teilnahme for insert with check (user_id = auth.uid() and public.wm_vorab_offen());
drop policy if exists wm_teilnahme_aendern on public.wm_teilnahme;
create policy wm_teilnahme_aendern on public.wm_teilnahme for update using (user_id = auth.uid() and public.wm_vorab_offen())
  with check (user_id = auth.uid() and public.wm_vorab_offen());
