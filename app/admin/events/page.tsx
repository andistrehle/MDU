'use client';

// ============================================================
// Admin — Turnier- und Eventkalender (Migration 0088, /api/events)
// ============================================================
// Vorschläge freigeben/ablehnen, Events direkt eintragen, ändern, löschen. Glocke + Push an alle
// gibt es NUR auf Knopfdruck, einmal je Event (Betreiber 20.12.2026, Klick-Umfrage).
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { AdminGuard } from '@/components/mdu/admin-guard';
import { ArtMarke, EventBild, EventFormular, knopf } from '@/components/mdu/events';
import { venue27 } from '@/lib/data/saison-2027';
import { tagText, type EventZeile } from '@/lib/events';
import { ladeEvents, eventAktion } from '@/lib/supabase/events';

const F = 'var(--font-manrope)';
const karte: React.CSSProperties = { background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 12, padding: '14px 16px' };
const heuteIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const ortVon = (e: EventZeile) => (e.venue_id ? venue27(e.venue_id)?.name ?? e.venue_id : e.ort) ?? '';

export default function AdminEventsPage() {
  const [events, setEvents] = useState<EventZeile[] | null>(null);
  const [fehlt, setFehlt] = useState(false);
  const [neu, setNeu] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const laden = useCallback(async () => { const r = await ladeEvents(); setEvents(r.events); setFehlt(r.fehlt); }, []);
  useEffect(() => { queueMicrotask(() => { void laden(); }); }, [laden]);

  async function tu(aktion: Parameters<typeof eventAktion>[0], e: EventZeile, o: { grund?: string } = {}, okText?: string) {
    const r = await eventAktion(aktion, { id: e.id, ...o });
    setMeldung(r.error ?? (r.schonGesendet ? 'Für dieses Event ging schon eine Meldung raus.' : okText ?? null));
    void laden();
  }
  const heute = heuteIso();
  const alle = events ?? [];
  const vorschlaege = alle.filter(e => e.status === 'vorschlag');
  const frei = alle.filter(e => e.status === 'frei' && e.datum >= heute);
  const rest = alle.filter(e => e.status === 'abgelehnt' || (e.status === 'frei' && e.datum < heute));

  const zeile = (e: EventZeile) => (
    <div key={e.id} style={karte}>
      {edit === e.id
        ? <EventFormular admin start={e} knopfText="Änderung speichern" onAbbruch={() => setEdit(null)} onFertig={async ev => {
            const r = await eventAktion('aendern', { id: e.id, event: ev });
            if (r.error) return r.error;
            setEdit(null); setMeldung(r.hinweis ? `Gespeichert. Aber: ${r.hinweis}` : null); void laden(); return null;
          }} />
        : <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontFamily: F }}>
            <b style={{ fontSize: 15, color: 'var(--th-text-strong)' }}>{e.titel}</b><ArtMarke art={e.art} />
          </div>
          <div style={{ fontFamily: F, fontSize: 13, color: 'var(--th-text-muted)', marginTop: 3 }}>
            {tagText(e.datum, heute)}{e.uhrzeit ? ` · ${e.uhrzeit} Uhr` : ''}{ortVon(e) ? ` · ${ortVon(e)}` : ''}
            {e.erstellt_name ? ` · von ${e.erstellt_name}` : ''}{e.push_am ? ' · 🔔 gemeldet' : ''}
          </div>
          {e.beschreibung && <div style={{ fontFamily: F, fontSize: 13.5, color: 'var(--th-text-body)', marginTop: 6, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{e.beschreibung}</div>}
          {e.link && <a href={e.link} target="_blank" rel="noopener noreferrer" style={{ fontFamily: F, fontSize: 12.5, color: 'var(--th-accent)', overflowWrap: 'anywhere' }}>{e.link}</a>}
          {e.bild_url && <div style={{ marginTop: 8 }}><EventBild src={e.bild_url} titel={e.titel} groesse={96} /></div>}
          {e.status === 'abgelehnt' && <div style={{ fontFamily: F, fontSize: 12.5, color: 'var(--th-loss)', marginTop: 4 }}>Abgelehnt{e.notiz ? `: ${e.notiz}` : ''}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            {e.status === 'vorschlag' && <>
              <button type="button" style={knopf(true, 'var(--th-win)')} onClick={() => void tu('freigeben', e, {}, 'Freigegeben – steht im Kalender.')}>✓ Freigeben</button>
              <button type="button" style={knopf(false, 'var(--th-loss)')} onClick={() => {
                const g = window.prompt('Warum ablehnen? (steht in der Meldung an die Person, darf leer bleiben)');
                if (g !== null) void tu('ablehnen', e, { grund: g }, 'Abgelehnt.');
              }}>Ablehnen</button>
            </>}
            {e.status === 'frei' && e.datum >= heute && !e.push_am && <button type="button" style={knopf(false)} onClick={() => {
              if (window.confirm(`„${e.titel}“ jetzt per Glocke + Push an ALLE Konten melden? Das geht je Event nur einmal.`)) void tu('push', e, {}, 'Glocke + Push sind raus.');
            }}>🔔 Glocke + Push an alle</button>}
            <button type="button" style={knopf(false, 'var(--th-text-muted)')} onClick={() => setEdit(e.id)}>✎ Ändern</button>
            <button type="button" style={knopf(false, 'var(--th-text-muted)')} onClick={() => { if (window.confirm(`„${e.titel}“ wirklich löschen?`)) void tu('loeschen', e, {}, 'Gelöscht.'); }}>Löschen</button>
          </div>
        </>}
    </div>
  );
  const gruppe = (titel: string, liste: EventZeile[], leer: string) => (
    <section style={{ marginTop: 22 }}>
      <h2 style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 19, letterSpacing: '0.05em', textTransform: 'uppercase', margin: '0 0 8px', color: 'var(--th-text-strong)' }}>{titel} ({liste.length})</h2>
      {liste.length === 0 ? <div style={{ fontFamily: F, fontSize: 13.5, color: 'var(--th-text-muted)' }}>{leer}</div>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{liste.map(zeile)}</div>}
    </section>
  );

  return (
    <AdminGuard title="Turniere & Events" subtitle="Vorschläge aus den Teams freigeben, eigene Termine eintragen. Die Ranking-Abende der MDC kommen von selbst dazu.">
      {fehlt && <div role="alert" style={{ ...karte, borderColor: 'var(--th-gold)', fontFamily: F, fontSize: 14, marginBottom: 14 }}>Der Eventkalender ist noch nicht eingerichtet – die Migration 0088 fehlt in der Datenbank.</div>}
      {meldung && <div role="status" style={{ ...karte, fontFamily: F, fontSize: 13.5, marginBottom: 14 }}>{meldung}</div>}
      <a href="/events" style={{ fontFamily: F, fontSize: 13, fontWeight: 800, color: 'var(--th-accent)', textDecoration: 'none' }}>Öffentliche Seite ansehen ›</a>
      <div style={{ ...karte, marginTop: 12 }}>
        {neu
          ? <EventFormular admin knopfText="Eintragen" onAbbruch={() => setNeu(false)} onFertig={async ev => {
              const r = await eventAktion('vorschlagen', { event: ev });
              if (r.error) return r.error;
              setNeu(false); setMeldung(`Eingetragen – steht im Kalender.${r.hinweis ? ` Aber: ${r.hinweis}` : ''}`); void laden(); return null;
            }} />
          : <button type="button" style={knopf(true)} onClick={() => setNeu(true)}>+ Event eintragen</button>}
      </div>
      {events === null ? <p style={{ fontFamily: F, color: 'var(--th-text-muted)' }}>Lade …</p> : <>
        {gruppe('Vorschläge', vorschlaege, 'Keine offenen Vorschläge.')}
        {gruppe('Im Kalender', frei, 'Noch nichts eingetragen.')}
        {rest.length > 0 && gruppe('Vorbei / abgelehnt', rest, '')}
      </>}
    </AdminGuard>
  );
}
