// ============================================================
// Route Handler: Turnier- und Eventkalender (Betreiber 20.12.2026, Klick-Umfrage)
// ============================================================
// GET  — Ligaleitung: alle Vorschläge + freigegebene ab heute + zuletzt abgelehnte; sonst: die eigenen Vorschläge.
// POST — aktion: vorschlagen (jeder mit Konto; Ligaleitung = sofort frei) · freigeben · ablehnen · aendern ·
//        loeschen (Ligaleitung; eigene offene Vorschläge auch selbst) · push (Glocke + Push an alle, einmal je Event).
// Tabelle `events` hat keine Policy — alles läuft hier über service_role. Regeln rein in lib/events.ts.
// Bild je Event (Migration 0090, Betreiber 25.12.2026): der Browser schickt es verkleinert als Daten-Adresse mit,
// der Server legt es in den öffentlichen Bucket `media` (events/…) und merkt sich die Adresse in `bild_url`.
// ============================================================

import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { alleVenues27, venue27 } from '@/lib/data/saison-2027';
import { heuteBerlin } from '@/lib/server/events';
import { pruefeBild, pruefeEvent, tagText, EVENT_VORSCHLAEGE_MAX, type EventEingabe, type EventZeile } from '@/lib/events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fehlt = (m?: string | null) => !!m && /events/.test(m) && /(does not exist|schema cache|Could not find)/i.test(m);
const neuBauen = () => { revalidatePath('/events'); revalidatePath('/'); };
const BUCKET = 'media', BILD_ORDNER = 'events';
const BILD_SPALTE_FEHLT = 'Das Bild konnte nicht gespeichert werden – die Migration 0090 fehlt in der Datenbank.';
/** Pfad im Bucket aus der öffentlichen Adresse — nur für Dateien im Event-Ordner (nie etwas anderes löschen). */
function bildPfad(url: string | null | undefined): string | null {
  const i = url ? url.indexOf(`/${BUCKET}/${BILD_ORDNER}/`) : -1;
  return i < 0 ? null : url!.slice(i + BUCKET.length + 2).split('?')[0];
}
const wannWo = (z: EventZeile) => `${tagText(z.datum, heuteBerlin())}${z.uhrzeit ? ` ${z.uhrzeit} Uhr` : ''} · ${venue27(z.venue_id)?.name ?? z.ort ?? ''}`;

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const db = supabaseAdmin;
  if (!db) return NextResponse.json({ error: 'Server-Datenbank fehlt.' }, { status: 500 });
  const admin = isAdminUser(auth.user);
  const q = db.from('events').select('*').order('datum').limit(500);
  const { data, error } = admin ? await q : await q.eq('erstellt_von', auth.user.id);
  if (error) return fehlt(error.message) ? NextResponse.json({ events: [], fehlt: true }) : NextResponse.json({ error: error.message }, { status: 500 });
  const heute = heuteBerlin();
  const events = ((data ?? []) as EventZeile[]).filter(z => z.status === 'vorschlag' || z.datum >= heute);
  return NextResponse.json({ events, admin });
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const db = supabaseAdmin;
  if (!db) return NextResponse.json({ error: 'Server-Datenbank fehlt.' }, { status: 500 });
  const admin = isAdminUser(auth.user);
  const b = await request.json().catch(() => ({})) as { aktion?: string; id?: string; event?: EventEingabe; grund?: string };
  const heute = heuteBerlin();
  const lokale = alleVenues27().map(v => v.id);
  const hole = async (): Promise<EventZeile | null> => {
    if (!b.id) return null;
    const { data } = await db.from('events').select('*').eq('id', b.id).maybeSingle();
    return (data as EventZeile | null) ?? null;
  };
  const glocke = (ids: string[], titel: string, text: string, url: string, id: string) => ids.length
    ? db.from('notifications').insert(ids.map(uid => ({ recipient_user_id: uid, type: 'event', title: titel, message: text, short_text: text, related_entity_type: 'event', related_entity_id: id, action_url: url })))
    : Promise.resolve({ error: null });

  const bildWeg = async (url: string | null | undefined) => { const p = bildPfad(url); if (p) await db.storage.from(BUCKET).remove([p]); };
  /** Legt das Bild ab und schreibt die Adresse ans Event. Liefert die Adresse oder einen Fehlertext. */
  const bildSetzen = async (id: string, bild: string, alt?: string | null): Promise<{ url: string } | { fehler: string }> => {
    const g = pruefeBild(bild);
    if ('fehler' in g) return g;
    const pfad = `${BILD_ORDNER}/${id}-${Date.now()}.${g.endung}`;
    const { error: up } = await db.storage.from(BUCKET).upload(pfad, Buffer.from(g.base64, 'base64'), { contentType: g.typ, upsert: true });
    if (up) return { fehler: `Das Bild konnte nicht gespeichert werden: ${up.message}` };
    const url = db.storage.from(BUCKET).getPublicUrl(pfad).data.publicUrl;
    const { error } = await db.from('events').update({ bild_url: url }).eq('id', id);
    if (error) { await db.storage.from(BUCKET).remove([pfad]); return { fehler: /bild_url/.test(error.message) ? BILD_SPALTE_FEHLT : error.message }; }
    await bildWeg(alt);
    return { url };
  };

  if (b.aktion === 'vorschlagen') {
    const p = pruefeEvent(b.event ?? {}, heute, { admin, lokale });
    if ('fehler' in p) return NextResponse.json({ error: p.fehler }, { status: 400 });
    const bild = typeof b.event?.bild === 'string' ? b.event.bild : null;
    if (bild) { const g = pruefeBild(bild); if ('fehler' in g) return NextResponse.json({ error: g.fehler }, { status: 400 }); }
    if (!admin) {
      const { count, error } = await db.from('events').select('id', { count: 'exact', head: true }).eq('erstellt_von', auth.user.id).eq('status', 'vorschlag');
      if (error) return NextResponse.json({ error: fehlt(error.message) ? 'Der Eventkalender ist noch nicht eingerichtet.' : error.message }, { status: 500 });
      if ((count ?? 0) >= EVENT_VORSCHLAEGE_MAX) return NextResponse.json({ error: `Du hast schon ${EVENT_VORSCHLAEGE_MAX} offene Vorschläge – bitte warte, bis die Ligaleitung sie geprüft hat.` }, { status: 429 });
    }
    const { data: prof } = await db.from('profiles').select('display_name').eq('id', auth.user.id).maybeSingle();
    const name = (prof as { display_name?: string | null } | null)?.display_name ?? null;
    const { data, error } = await db.from('events').insert({
      ...p.wert, status: admin ? 'frei' : 'vorschlag', erstellt_von: auth.user.id, erstellt_name: name,
      ...(admin ? { entschieden_von: auth.user.id, entschieden_am: new Date().toISOString() } : {}),
    }).select('*').single();
    if (error) return NextResponse.json({ error: fehlt(error.message) ? 'Der Eventkalender ist noch nicht eingerichtet.' : error.message }, { status: 500 });
    const z = data as EventZeile;
    // Das Event steht schon — scheitert nur das Bild, sagen wir das dazu, statt alles zu verwerfen.
    let hinweis: string | undefined;
    if (bild) { const r = await bildSetzen(z.id, bild); if ('fehler' in r) hinweis = r.fehler; else z.bild_url = r.url; }
    if (admin) neuBauen();
    else {
      const { data: leitung } = await db.from('profiles').select('id').in('role', ['league_admin', 'super_admin']);
      await glocke(((leitung ?? []) as { id: string }[]).map(x => x.id), 'Neuer Event-Vorschlag', `${name ?? 'Jemand'} schlägt vor: ${z.titel} (${wannWo(z)}). Bitte freigeben oder ablehnen.`, '/admin/events', z.id);
    }
    return NextResponse.json({ event: z, hinweis });
  }

  if (b.aktion === 'loeschen') {
    const z = await hole();
    if (!z) return NextResponse.json({ error: 'Event nicht gefunden.' }, { status: 404 });
    if (!admin && !(z.erstellt_von === auth.user.id && z.status === 'vorschlag')) return NextResponse.json({ error: 'Das darf nur die Ligaleitung.' }, { status: 403 });
    const { error } = await db.from('events').delete().eq('id', z.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await bildWeg(z.bild_url);
    if (z.status === 'frei') neuBauen();
    return NextResponse.json({ ok: true });
  }

  if (!admin) return NextResponse.json({ error: 'Nur für die Ligaleitung.' }, { status: 403 });
  const z = await hole();
  if (!z) return NextResponse.json({ error: 'Event nicht gefunden.' }, { status: 404 });
  const jetzt = new Date().toISOString();

  if (b.aktion === 'freigeben' || b.aktion === 'ablehnen') {
    if (z.status !== 'vorschlag') return NextResponse.json({ error: 'Über diesen Vorschlag ist schon entschieden.' }, { status: 409 });
    const frei = b.aktion === 'freigeben';
    const grund = (b.grund ?? '').trim().slice(0, 200) || null;
    const { data, error } = await db.from('events').update({ status: frei ? 'frei' : 'abgelehnt', notiz: frei ? z.notiz : grund, entschieden_von: auth.user.id, entschieden_am: jetzt, updated_at: jetzt })
      .eq('id', z.id).eq('status', 'vorschlag').select('*').maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (frei) neuBauen();
    if (z.erstellt_von && z.erstellt_von !== auth.user.id) {
      await glocke([z.erstellt_von], frei ? 'Dein Event steht im Kalender' : 'Dein Event-Vorschlag wurde abgelehnt',
        frei ? `${z.titel} (${wannWo(z)}) ist freigegeben und für alle sichtbar.` : `${z.titel} (${wannWo(z)})${grund ? ` – ${grund}` : ''}`, frei ? `/events#${z.id}` : '/events', z.id);
    }
    return NextResponse.json({ event: data });
  }

  if (b.aktion === 'aendern') {
    const p = pruefeEvent(b.event ?? {}, z.datum < heute ? z.datum : heute, { admin, lokale });
    if ('fehler' in p) return NextResponse.json({ error: p.fehler }, { status: 400 });
    const bild = b.event?.bild;
    if (typeof bild === 'string') { const g = pruefeBild(bild); if ('fehler' in g) return NextResponse.json({ error: g.fehler }, { status: 400 }); }
    const { data, error } = await db.from('events').update({ ...p.wert, updated_at: jetzt }).eq('id', z.id).select('*').maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    let hinweis: string | undefined;
    if (typeof bild === 'string') { const r = await bildSetzen(z.id, bild, z.bild_url); if ('fehler' in r) hinweis = r.fehler; }
    else if (bild === null && z.bild_url) {
      const { error: e2 } = await db.from('events').update({ bild_url: null }).eq('id', z.id);
      if (e2) hinweis = e2.message; else await bildWeg(z.bild_url);
    }
    if (z.status === 'frei') neuBauen();
    return NextResponse.json({ event: data, hinweis });
  }

  if (b.aktion === 'push') {
    if (z.status !== 'frei') return NextResponse.json({ error: 'Erst freigeben, dann pushen.' }, { status: 409 });
    if (z.push_am) return NextResponse.json({ ok: true, schonGesendet: true });
    // Sperre zuerst setzen: zwei Klicks kurz nacheinander schicken nur einmal.
    const { data: gesperrt } = await db.from('events').update({ push_am: jetzt }).eq('id', z.id).is('push_am', null).select('id');
    if (!gesperrt || gesperrt.length === 0) return NextResponse.json({ ok: true, schonGesendet: true });
    neuBauen();
    const ids: string[] = [];
    for (let von = 0; ; von += 1000) {
      const { data } = await db.from('profiles').select('id').order('id').range(von, von + 999);
      ids.push(...((data ?? []) as { id: string }[]).map(x => x.id));
      if (!data || data.length < 1000) break;
    }
    const text = `${wannWo(z)}${z.beschreibung ? ` – ${z.beschreibung}` : ''}`.slice(0, 300);
    for (let i = 0; i < ids.length; i += 500) {
      const { error } = await glocke(ids.slice(i, i + 500), `Neu im Eventkalender: ${z.titel}`, text, `/events#${z.id}`, z.id);
      if (error) return NextResponse.json({ error: `Nur teilweise gesendet (${i} von ${ids.length}): ${error.message}` }, { status: 500 });
    }
    return NextResponse.json({ ok: true, konten: ids.length });
  }

  return NextResponse.json({ error: 'Unbekannte Aktion.' }, { status: 400 });
}
