// ============================================================
// /api/cron/wm-abgleich — alle 5 Minuten von der Datenbank angestoßen (pg_cron + pg_net wie
// /api/cron/postfach, Funktion private.wm_anstossen()). Holt Spielplan + Ergebnisse der Darts-WM
// von Sport1 (lib/server/wm-sport1.ts). Außerhalb des WM-Zeitraums passiert nichts.
// Zugang nur mit dem gemeinsamen Geheimnis aus private.push_config (PUSH_WEBHOOK_SECRET).
// ============================================================

import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { wmAbgleich, wmZeitraum } from '@/lib/server/wm-sport1';
import { wmErinnerung } from '@/lib/server/wm-tipp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const sauber = (s: string | null | undefined) => (s ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();

function geheimStimmt(roh: string | null): boolean {
  const soll = sauber(process.env.PUSH_WEBHOOK_SECRET), wert = sauber(roh);
  if (!soll || !wert) return false;
  const a = Buffer.from(wert), b = Buffer.from(soll);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!geheimStimmt(request.headers.get('x-push-secret'))) return NextResponse.json({ error: 'Kein Zugriff.' }, { status: 401 });
  if (!wmZeitraum()) return NextResponse.json({ status: 'ausserhalb' });
  const r = await wmAbgleich();
  // Danach die Erinnerung „Tipps fehlen“ (1 h vor dem ersten Spiel des Tages, je Konto und Tag einmal).
  let erinnert = 0;
  try { erinnert = (await wmErinnerung()).gesendet; } catch (e) { console.error('WM-Erinnerung fehlgeschlagen', e); }
  // Nur Zahlen zurück.
  return NextResponse.json({ ok: r.ok, neu: r.neu, geaendert: r.geaendert, ergebnisse: r.ergebnisse, abweichungen: r.abweichungen.length, erinnert }, { status: r.ok ? 200 : 500 });
}
