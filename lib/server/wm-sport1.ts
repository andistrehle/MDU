// WM-Tipp: Abgleich mit Sport1 (Server, service_role). Stündlich aus /api/cron/postfach (pg_cron) und per Knopf
// unter Admin → WM-Tipp. Rechnung in lib/wm-sport1.ts.
import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { SPORT1_ANFRAGE, SPORT1_URL, abgleichen, sport1Lesen } from '@/lib/wm-sport1';
import type { WmSpiel } from '@/lib/wm-tipp';

export interface WmAbgleichErgebnis { ok: boolean; fehler?: string; geaendert: number; neu: number; ergebnisse: number; abweichungen: string[]; details: string[]; live: [string, number, number][] }

/** Nur im WM-Zeitraum (plus ein paar Tage davor) — sonst fragt der stündliche Lauf nicht unnötig bei Sport1. */
export const wmZeitraum = (jetzt = new Date()) => jetzt >= new Date('2026-12-01T00:00:00Z') && jetzt <= new Date('2027-01-06T00:00:00Z');

export async function wmAbgleich(wartenMs = 20_000): Promise<WmAbgleichErgebnis> {
  const leer = { geaendert: 0, neu: 0, ergebnisse: 0, abweichungen: [], details: [], live: [] };
  const db = supabaseAdmin;
  if (!db) return { ok: false, fehler: 'Server-Datenbank ist nicht konfiguriert.', ...leer };
  let quelle;
  try {
    const r = await fetch(SPORT1_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (MDU WM-Tipp)' },
      body: JSON.stringify(SPORT1_ANFRAGE), cache: 'no-store', signal: AbortSignal.timeout(wartenMs),
    });
    if (!r.ok) return { ok: false, fehler: `Sport1 antwortet mit ${r.status}`, ...leer };
    quelle = sport1Lesen(await r.json());
  } catch (e) {
    return { ok: false, fehler: e instanceof Error ? e.message : String(e), ...leer };
  }
  if (!quelle.length) return { ok: false, fehler: 'Sport1 liefert keine Spiele.', ...leer };

  const { data, error } = await db.from('wm_spiele').select('id, runde, nr, beginn, spieler_a, spieler_b, ziel, sets_a, sets_b');
  if (error) return { ok: false, fehler: error.message, ...leer };
  const vorher = (data ?? []) as WmSpiel[];
  const plan = abgleichen(vorher, quelle, new Date());
  const jetzt = new Date().toISOString();
  const details: string[] = [];
  let geaendert = 0;
  for (const a of plan.aendern) {
    const erg = a.felder.sets_a != null ? { quelle: 'sport1' } : {};
    const { error: e } = await db.from('wm_spiele').update({ ...a.felder, ...erg, updated_at: jetzt }).eq('id', a.id);
    if (e) { details.push(`Fehler: ${e.message}`); continue; }
    geaendert++;
    const s = vorher.find(x => x.id === a.id)!;
    details.push(`${s.spieler_a} – ${s.spieler_b}: ${a.text.join(', ')}`);
  }
  let neu = 0;
  if (plan.neu.length) {
    const { error: e } = await db.from('wm_spiele').insert(plan.neu.map(s => ({ ...s, quelle: 'sport1', updated_at: jetzt })));
    if (e) details.push(`Fehler beim Anlegen: ${e.message}`);
    else { neu = plan.neu.length; details.push(...plan.neu.map(s => `Neu: ${s.spieler_a} – ${s.spieler_b} (${s.runde})`)); }
  }
  return { ok: true, geaendert, neu, ergebnisse: plan.ergebnisse, abweichungen: plan.abweichungen, details, live: plan.live };
}
