// GET /api/wm-tipp — Spielplan, Ergebnisse und Ranglisten des WM-Tipps (nur mit Konto; solange nicht live nur Ligaleitung).
import { NextResponse, after } from 'next/server';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { ladeWmStand } from '@/lib/server/wm-tipp';
import { WM_TIPP_LIVE } from '@/lib/wm-tipp';
import { team27 } from '@/lib/data/saison-2027';
import { wmAbgleich, wmZeitraum } from '@/lib/server/wm-sport1';

// Wer die Tipp-Seite öffnet, stößt nebenbei den Sport1-Abgleich an — höchstens alle 2 Minuten je
// Server-Instanz (Ergebnisse direkt nach dem Spiel; der 5-Minuten-Lauf der DB bleibt die Grundlage).
let letzterAbgleich = 0;
const ABGLEICH_ABSTAND = 2 * 60_000;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  if (!WM_TIPP_LIVE && !isAdminUser(auth.user)) return NextResponse.json({ error: 'Der WM-Tipp startet bald.' }, { status: 403 });
  if (wmZeitraum() && Date.now() - letzterAbgleich > ABGLEICH_ABSTAND) {
    letzterAbgleich = Date.now();
    after(async () => { try { await wmAbgleich(); } catch (e) { console.error('WM-Abgleich fehlgeschlagen', e); } });
  }
  try {
    const teamId = auth.user.teamId;
    const liga = teamId ? team27(teamId)?.league ?? null : null;
    const stand = await ladeWmStand({ id: auth.user.id, teamId, liga, admin: isAdminUser(auth.user) });
    if (!stand) return NextResponse.json({ error: 'Server-Datenbank ist nicht konfiguriert.' }, { status: 500 });
    return NextResponse.json({ ...stand, ich: { id: auth.user.id, teamId, liga } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: /wm_spiele/.test(msg) ? 'Migration 0075 fehlt noch.' : msg }, { status: 500 });
  }
}
