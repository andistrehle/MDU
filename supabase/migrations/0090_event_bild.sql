-- ============================================================
-- 0090 — Eventkalender: Bild je Event (Betreiber 25.12.2026, Klick-Umfrage)
-- ============================================================
-- Öffentliche Adresse des Bildes im Bucket `media` (Ordner events/). Hochgeladen wird NUR über
-- /api/events (service_role) — deshalb braucht der Bucket keine neue Policy.
-- ============================================================

alter table public.events add column if not exists bild_url text;
