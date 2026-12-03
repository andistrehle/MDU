// Start-Push „Der Live-Ticker läuft“ — einmal je Spieltag (Migration 0069).
// Gemeinsam für das Formular (/api/live/start) und das Tablet (/api/kiosk).
import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { pushAlle } from '@/lib/server/push';
import { LIVE_TICKER_AN, spieltagDatum } from '@/lib/live-ticker';
import { istNichtBesetzt } from '@/lib/nicht-besetzt';

export async function liveStartPush(reportId: string): Promise<boolean> {
  if (!LIVE_TICKER_AN || !supabaseAdmin) return false;
  const datum = spieltagDatum(new Date());
  // Nur ein echter Live-Stand des heutigen Spieltags löst aus: Entwurf, Spieldatum heute, mindestens ein Ergebnis.
  const { data: r } = await supabaseAdmin.from('match_reports').select('id, status, match_date').eq('id', reportId).maybeSingle();
  if (!r || (r as { status: string }).status !== 'draft' || (r as { match_date: string | null }).match_date !== datum) return false;
  // Kampflose Einzel gegen „nicht besetzt“ stehen schon mit der Aufstellung drin — die zählen nicht als Start.
  const [{ data: gs }, { data: ps }] = await Promise.all([
    supabaseAdmin.from('match_report_games').select('game_type, home_slot, guest_slot, legs_home').eq('report_id', reportId).not('legs_home', 'is', null),
    supabaseAdmin.from('match_report_players').select('side, slot, name').eq('report_id', reportId),
  ]);
  const leer = new Set(((ps ?? []) as { side: string; slot: number; name: string }[]).filter(p => istNichtBesetzt(p.name)).map(p => `${p.side}${p.slot}`));
  const echt = ((gs ?? []) as { game_type: string; home_slot: number | null; guest_slot: number | null }[])
    .some(g => g.game_type !== 'single' || !(leer.has(`home${g.home_slot}`) || leer.has(`guest${g.guest_slot}`)));
  if (!echt) return false;
  const { error } = await supabaseAdmin.from('live_ticker_push').insert({ datum });
  if (error) return false; // schon gepusht oder Migration fehlt
  await pushAlle({ titel: '🔴 Der Live-Ticker läuft', text: 'Die ersten Ergebnisse des Abends sind da – jetzt live mitverfolgen.', url: '/live', tag: `live-${datum}` });
  return true;
}
