// ============================================================
// /api/begegnung-bericht — Einzelbericht einer Begegnung bearbeiten (Migration 0076)
// ============================================================
// NUR Ligaleitung (Betreiber, 29.11.2026: „direkt auf der Seite“).
//   GET  ?key=Heim|Gast                     → Stand inkl. ausgeblendet
//   POST { key, aktion: 'speichern', titel, inhalt }  → von Hand (quelle 'hand', wird nicht mehr automatisch überschrieben)
//   POST { key, aktion: 'neu' }             → Claude schreibt neu (auch über einen von Hand bearbeiteten)
//   POST { key, aktion: 'ausblenden' | 'einblenden' }
// ============================================================

import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { alleBegegnungen27 } from '@/lib/data/saison-2027';
import { berichtPfad } from '@/lib/spieltag';
import { schreiben } from '@/lib/server/begegnung-bericht';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function pruefen(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return { fehler: NextResponse.json({ error: auth.message }, { status: auth.status }) };
  if (!isAdminUser(auth.user)) return { fehler: NextResponse.json({ error: 'Nur für die Ligaleitung.' }, { status: 403 }) };
  if (!supabaseAdmin) return { fehler: NextResponse.json({ error: 'Datenbank nicht eingerichtet.' }, { status: 500 }) };
  return { user: auth.user, db: supabaseAdmin };
}
const gueltig = (key: unknown): key is string => typeof key === 'string' && alleBegegnungen27().some(b => b.key === key);

export async function GET(request: Request) {
  const p = await pruefen(request);
  if ('fehler' in p) return p.fehler;
  const key = new URL(request.url).searchParams.get('key');
  if (!gueltig(key)) return NextResponse.json({ error: 'Unbekannte Begegnung.' }, { status: 400 });
  const { data } = await p.db.from('begegnung_berichte').select('titel, inhalt, quelle, ausgeblendet, updated_at').eq('match_key', key).maybeSingle();
  return NextResponse.json({ bericht: data && data.titel ? data : null });
}

export async function POST(request: Request) {
  const p = await pruefen(request);
  if ('fehler' in p) return p.fehler;
  const body = await request.json().catch(() => ({})) as { key?: unknown; aktion?: unknown; titel?: unknown; inhalt?: unknown };
  if (!gueltig(body.key)) return NextResponse.json({ error: 'Unbekannte Begegnung.' }, { status: 400 });
  const key = body.key;
  const jetzt = new Date().toISOString();

  if (body.aktion === 'neu') {
    const s = await schreiben(key, { erzwingen: true });
    if (s === 'kein_bericht') return NextResponse.json({ error: 'Zu dieser Begegnung gibt es keinen zählenden Spielbericht.' }, { status: 400 });
    if (s === 'gesperrt') return NextResponse.json({ error: 'Der Bericht wird gerade schon geschrieben – bitte in ein paar Minuten noch einmal.' }, { status: 409 });
  } else if (body.aktion === 'speichern') {
    const titel = typeof body.titel === 'string' ? body.titel.trim().slice(0, 140) : '';
    const inhalt = Array.isArray(body.inhalt) ? body.inhalt.filter((x): x is string => typeof x === 'string').map(x => x.trim()).filter(Boolean).slice(0, 60) : [];
    if (!titel || !inhalt.length) return NextResponse.json({ error: 'Überschrift und Text dürfen nicht leer sein.' }, { status: 400 });
    const { data, error } = await p.db.from('begegnung_berichte')
      .update({ titel, inhalt, quelle: 'hand', bearbeitet_von: p.user.id, updated_at: jetzt }).eq('match_key', key).select('match_key');
    if (error || !data?.length) return NextResponse.json({ error: 'Speichern fehlgeschlagen.' }, { status: 500 });
  } else if (body.aktion === 'ausblenden' || body.aktion === 'einblenden') {
    const { error } = await p.db.from('begegnung_berichte').update({ ausgeblendet: body.aktion === 'ausblenden', updated_at: jetzt }).eq('match_key', key);
    if (error) return NextResponse.json({ error: 'Speichern fehlgeschlagen.' }, { status: 500 });
  } else {
    return NextResponse.json({ error: 'Unbekannte Aktion.' }, { status: 400 });
  }
  revalidatePath(berichtPfad(key));
  const { data } = await p.db.from('begegnung_berichte').select('titel, inhalt, quelle, ausgeblendet, updated_at').eq('match_key', key).maybeSingle();
  return NextResponse.json({ ok: true, bericht: data });
}
