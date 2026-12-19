// GET /api/wm-tipp — Spielplan, Ergebnisse und Ranglisten des WM-Tipps (nur mit Konto; solange nicht live nur Ligaleitung).
import { NextResponse, after } from 'next/server';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { ladeWmStand } from '@/lib/server/wm-tipp';
import { WM_TIPP_LIVE } from '@/lib/wm-tipp';
import { team27 } from '@/lib/data/saison-2027';
import { wmAbgleich, wmZeitraum } from '@/lib/server/wm-sport1';

// Wer die Tipp-Seite öffnet, stößt nebenbei den Sport1-Abgleich an — höchstens alle 2 Minuten je
// Server-Instanz (Ergebnisse direkt nach dem Spiel; der 5-Minuten-Lauf der DB bleibt die Grundlage).
// Läuft gerade ein WM-Spiel (Betreiber 19.12.2026, Klick-Umfrage „jede Minute“): Abgleich höchstens jede Minute und
// VOR der Antwort (kurz gewartet), damit Ergebnis und Zwischenstand gleich mitkommen. Der Zwischenstand steht nicht
// in der DB, nur im Speicher dieser Instanz.
let letzterAbgleich = 0;
let live: { zeit: number; werte: [string, number, number][] } = { zeit: 0, werte: [] };
const ABGLEICH_ABSTAND = 2 * 60_000;
const LIVE_ABSTAND = 55_000;
/** Älter als das zeigt die Seite keinen Zwischenstand mehr an (lieber „live“ als ein alter Stand). */
const LIVE_GILT = 2 * 60_000;
const SPIEL_HOECHSTENS = 5 * 3600_000;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  if (!WM_TIPP_LIVE && !isAdminUser(auth.user)) return NextResponse.json({ error: 'Der WM-Tipp startet bald.' }, { status: 403 });
  try {
    const teamId = auth.user.teamId;
    const liga = teamId ? team27(teamId)?.league ?? null : null;
    const ich = { id: auth.user.id, teamId, liga, admin: isAdminUser(auth.user) };
    let stand = await ladeWmStand(ich);
    if (!stand) return NextResponse.json({ error: 'Server-Datenbank ist nicht konfiguriert.' }, { status: 500 });
    const jetzt = Date.now();
    const laeuft = (st: NonNullable<typeof stand>) => st.spiele.some(s => s.sets_a == null && !!s.beginn
      && new Date(s.beginn).getTime() <= jetzt && jetzt - new Date(s.beginn).getTime() < SPIEL_HOECHSTENS);
    if (wmZeitraum()) {
      if (laeuft(stand) && jetzt - letzterAbgleich > LIVE_ABSTAND) {
        letzterAbgleich = jetzt;
        try {
          const r = await wmAbgleich(6_000);
          if (r.ok) {
            live = { zeit: Date.now(), werte: r.live };
            if (r.geaendert || r.neu) stand = (await ladeWmStand(ich)) ?? stand;
          }
        } catch (e) { console.error('WM-Abgleich fehlgeschlagen', e); }
      } else if (jetzt - letzterAbgleich > ABGLEICH_ABSTAND) {
        letzterAbgleich = jetzt;
        after(async () => { try { const r = await wmAbgleich(); if (r.ok) live = { zeit: Date.now(), werte: r.live }; } catch (e) { console.error('WM-Abgleich fehlgeschlagen', e); } });
      }
    }
    const offen = new Set(stand.spiele.filter(s => s.sets_a == null).map(s => s.id));
    const zwischen = Date.now() - live.zeit < LIVE_GILT ? live.werte.filter(([id]) => offen.has(id)) : [];
    return NextResponse.json({ ...stand, live: zwischen, ich: { id: auth.user.id, teamId, liga } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: /wm_spiele/.test(msg) ? 'Migration 0075 fehlt noch.' : msg }, { status: 500 });
  }
}
