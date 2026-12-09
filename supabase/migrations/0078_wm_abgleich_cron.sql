-- 0078: WM-Tipp — Sport1-Abgleich alle 5 Minuten (Betreiber 09.12.2026: Ergebnisse direkt nach dem Spiel).
-- Gleiches Muster wie 0070 (postfach_anstossen): pg_net ruft die Route mit dem gemeinsamen Geheimnis auf.
-- Außerhalb des WM-Zeitraums (01.12.–06.01.) tut die Route nichts; nach der WM:
--   select cron.unschedule('wm-abgleich');

create or replace function private.wm_anstossen()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  c record;
begin
  select secret into c from private.push_config where id = 1;
  if c.secret is null then return; end if;
  perform net.http_post(
    url := 'https://www.mdudarts.de/api/cron/wm-abgleich',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', c.secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function private.wm_anstossen() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('wm-abgleich');
exception when others then null;
end $$;
select cron.schedule('wm-abgleich', '*/5 * * * *', $$ select private.wm_anstossen(); $$);
