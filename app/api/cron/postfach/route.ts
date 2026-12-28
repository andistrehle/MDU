// ============================================================
// /api/cron/postfach — stündlich von der Datenbank angestoßen (Migration 0070,
// pg_cron + pg_net; Vercel-Crons laufen nur täglich). Holt neue Mails an
// kontakt@mdudarts.de bei Strato ab. Zugang nur mit dem gemeinsamen Geheimnis
// aus private.push_config (PUSH_WEBHOOK_SECRET) — dasselbe wie /api/push/senden.
// ============================================================

import { NextResponse, after } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { abholen } from '@/lib/server/postfach';
import { anfragenErinnern } from '@/lib/server/verlegung';
import { nachziehen } from '@/lib/server/begegnung-bericht';
import { entwuerfeSchreiben } from '@/lib/server/postfach-entwurf';
import { wmAbgleich, wmZeitraum } from '@/lib/server/wm-sport1';
import { nachmeldungenPruefen } from '@/lib/server/nachmeldung-pruefung';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const sauber = (s: string | null | undefined) => (s ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();

function geheimStimmt(roh: string | null): boolean {
  const soll = sauber(process.env.PUSH_WEBHOOK_SECRET), wert = sauber(roh);
  if (!soll || !wert) return false;
  const a = Buffer.from(wert), b = Buffer.from(soll);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!geheimStimmt(request.headers.get('x-push-secret'))) return NextResponse.json({ error: 'Kein Zugriff.' }, { status: 401 });
  // Nebenbei (nach der Antwort): fehlende/veraltete Einzelberichte je Begegnung nachziehen (Migration 0076) —
  // holt Fehlgeschlagenes und die älteren Begegnungen nach, höchstens 4 je Stunde.
  after(async () => { try { await nachziehen(4); } catch (e) { console.error('Einzelberichte nachziehen fehlgeschlagen', e); } });
  // WM-Tipp: Spielplan + Ergebnisse von Sport1 (Betreiber 09.12.2026), nur im WM-Zeitraum. Rückfall, falls der
  // 5-Minuten-Lauf (/api/cron/wm-abgleich, Migration 0078) noch nicht eingerichtet ist.
  if (wmZeitraum()) after(async () => {
    try { const r = await wmAbgleich(); if (!r.ok) console.error('WM-Abgleich:', r.fehler); }
    catch (e) { console.error('WM-Abgleich fehlgeschlagen', e); }
  });
  // Offene Verlegungsanfragen: Gegner erinnern, Ligaleitung 48 h vor Anwurf warnen (Betreiber 19.12.2026).
  after(async () => { try { await anfragenErinnern(); } catch (e) { console.error('Verlegungs-Erinnerung fehlgeschlagen', e); } });
  // Offene Nachmeldungen ohne Hinweis ligaübergreifend prüfen (Betreiber 28.12.2026) — holt nach, was der
  // Anstoß beim Nachmelden nicht geschafft hat, höchstens 2 je Stunde.
  after(async () => { try { await nachmeldungenPruefen(2); } catch (e) { console.error('Nachmeldungen prüfen fehlgeschlagen', e); } });
  const r = await abholen();
  // Antwort-Entwurf + Notiz für neue Mails (Betreiber 14.12.2026) — nach der Antwort, holt auch Gescheitertes nach.
  after(async () => { try { await entwuerfeSchreiben(); } catch (e) { console.error('Postfach-Entwürfe fehlgeschlagen', e); } });
  // Nur Zahlen und Zustand zurück — nie Inhalte.
  return NextResponse.json({ status: r.status, neu: r.neu }, { status: r.status === 'fehler' ? 500 : 200 });
}
