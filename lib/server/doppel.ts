// ============================================================
// Doppel-Paarungen eines Teams 2026/27 (Gegneranalyse) — nur lesend
// ============================================================
// Betreiber 21.12.2026. Quelle sind die zählenden Spielberichte der Saison
// (über `ladeErgebnisse27`, ohne Wertungen); die Paarungen stehen ohnehin
// öffentlich im Spielbogen jeder Begegnung. Rechnung: lib/doppel-statistik.ts.
// ============================================================

import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { alleZeilen } from '@/lib/supabase/alle-zeilen';
import { ladeErgebnisse27 } from '@/lib/server/ergebnisse-2027';
import { doppelAusBericht, doppelPaare, type DoppelPaar } from '@/lib/doppel-statistik';

type P = { report_id: string; side: 'home' | 'guest'; slot: number; name: string; player_id: string | null };
type G = { report_id: string; game_type: string; home_slot: number | null; guest_slot: number | null; home_slot2: number | null; guest_slot2: number | null; legs_home: number | null; legs_guest: number | null };

export async function ladeDoppelPaare(team: string): Promise<DoppelPaar[]> {
  const db = supabaseAdmin;
  if (!db) return [];
  const { byKey } = await ladeErgebnisse27();
  const eigene = Object.values(byKey).filter(e => !e.wertung && (e.home === team || e.away === team));
  if (!eigene.length) return [];
  const ids = eigene.map(e => e.reportId);
  const [pl, gm] = await Promise.all([
    alleZeilen((von, bis) => db.from('match_report_players').select('report_id, side, slot, name, player_id').in('report_id', ids).order('id').range(von, bis)),
    alleZeilen((von, bis) => db.from('match_report_games').select('report_id, game_type, home_slot, guest_slot, home_slot2, guest_slot2, legs_home, legs_guest').eq('game_type', 'double').in('report_id', ids).order('id').range(von, bis)),
  ]);
  if (pl.error || gm.error) return [];
  const spiele = eigene.flatMap(e => doppelAusBericht(e.home === team ? 'home' : 'guest',
    ((pl.data ?? []) as P[]).filter(p => p.report_id === e.reportId), ((gm.data ?? []) as G[]).filter(g => g.report_id === e.reportId)));
  return doppelPaare(spiele);
}
