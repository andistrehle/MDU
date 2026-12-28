// ============================================================
// Route Handler: Hinweis je Nachmeldung — ligaübergreifende Prüfung (Betreiber 28.12.2026)
// ============================================================
// GET  ?ids=a,b,c — NUR Ligaleitung: die Hinweise zu diesen Nachmeldungen.
// POST { id }              — direkt nach dem Nachmelden (wer eingereicht hat) : Prüfung anstoßen, läuft nach der Antwort.
// POST { id, neu: true }   — NUR Ligaleitung: neu prüfen (wartet auf das Ergebnis).
// Der Einreichende erfährt nichts über das Ergebnis — der Hinweis ist nur für die Ligaleitung.
// Tabelle `nachmeldung_hinweise` (Migration 0091) hat keine Policy; alles über service_role.
// ============================================================

import { NextResponse, after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { ladeHinweise, pruefeNachmeldung } from '@/lib/server/nachmeldung-pruefung';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  if (!isAdminUser(auth.user)) return NextResponse.json({ error: 'Nur für die Ligaleitung.' }, { status: 403 });
  const ids = (new URL(request.url).searchParams.get('ids') ?? '').split(',').filter(i => UUID.test(i));
  return NextResponse.json(await ladeHinweise(ids));
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const db = supabaseAdmin;
  if (!db) return NextResponse.json({ error: 'Server-Datenbank fehlt.' }, { status: 500 });
  const b = await request.json().catch(() => ({})) as { id?: string; neu?: boolean };
  const admin = isAdminUser(auth.user);
  if (b.id && !UUID.test(b.id)) return NextResponse.json({ error: 'Unbekannte Nachmeldung.' }, { status: 400 });

  if (b.neu) {
    if (!admin) return NextResponse.json({ error: 'Nur für die Ligaleitung.' }, { status: 403 });
    if (!b.id) return NextResponse.json({ error: 'Unbekannte Nachmeldung.' }, { status: 400 });
    const stand = await pruefeNachmeldung(b.id, true);
    if (stand === 'laeuft') return NextResponse.json({ error: 'Die Prüfung läuft gerade – gleich noch einmal schauen.' }, { status: 409 });
    if (stand !== 'geprueft') return NextResponse.json({ error: 'Die Prüfung hat nicht geklappt (fehlt die Migration 0091?).' }, { status: 500 });
    return NextResponse.json(await ladeHinweise([b.id]));
  }

  // Anstoß nach dem Nachmelden: ohne Kennung die jüngste eigene offene Nachmeldung der letzten 10 Minuten.
  let id = b.id ?? null;
  if (id && !admin) {
    const { data } = await db.from('player_nominations').select('id').eq('id', id).eq('submitted_by', auth.user.id).maybeSingle();
    if (!data) id = null;
  }
  if (!id) {
    const seit = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data } = await db.from('player_nominations').select('id').eq('submitted_by', auth.user.id).eq('status', 'pending').gte('created_at', seit).order('created_at', { ascending: false }).limit(1);
    id = ((data ?? []) as { id: string }[])[0]?.id ?? null;
  }
  if (id) { const ziel = id; after(async () => { await pruefeNachmeldung(ziel); }); }
  return NextResponse.json({ ok: true });
}
