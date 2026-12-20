// Startseite: Karte „Turniere & Events“ (Betreiber 20.12.2026) — die nächsten drei Events (ohne MDC) und der nächste MDC-Abend.
import Link from 'next/link';
import { startseite, tagText, type KalenderEintrag } from '@/lib/events';

const F = 'var(--font-manrope)';
const FARBE: Record<KalenderEintrag['art'], string> = { mdu: 'var(--th-accent)', turnier: '#B7791F', mdc: '#6B5BD6' };

export function EventsKarte({ eintraege, heute }: { eintraege: KalenderEintrag[]; heute: string }) {
  const { events, mdc } = startseite(eintraege, heute);
  if (events.length === 0 && !mdc) return null;
  const zeile = (e: KalenderEintrag) => (
    <Link key={e.id} href={`/events#${e.id}`} style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '8px 0', borderTop: '1px solid var(--th-line-4)', textDecoration: 'none', fontFamily: F, fontSize: 13.5, color: 'var(--th-text-body)' }}>
      <span style={{ fontWeight: 800, color: 'var(--th-text-strong)', whiteSpace: 'nowrap', minWidth: 92 }}>{e.datum === heute ? 'Heute' : tagText(e.datum, heute)}{e.uhrzeit ? ` · ${e.uhrzeit}` : ''}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ color: FARBE[e.art] }}>{e.titel}</b>{e.ort ? <span style={{ color: 'var(--th-text-muted)' }}> · {e.ort}</span> : null}
      </span>
    </Link>
  );
  return (
    <div style={{ maxWidth: 1200, margin: '12px auto 0', padding: '0 16px' }}>
      <div style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <span aria-hidden style={{ fontSize: 20 }}>📅</span>
          <strong style={{ flex: 1, fontFamily: F, fontSize: 15, color: 'var(--th-text-strong)' }}>Turniere & Events</strong>
          <Link href="/events" style={{ fontFamily: F, fontWeight: 800, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none', whiteSpace: 'nowrap' }}>Alle ansehen ›</Link>
        </div>
        {events.map(zeile)}
        {events.length === 0 && <div style={{ fontFamily: F, fontSize: 13, color: 'var(--th-text-muted)', padding: '6px 0' }}>Noch kein Turnier eingetragen – <Link href="/events" style={{ color: 'var(--th-accent)', fontWeight: 700, textDecoration: 'none' }}>schlag eins vor</Link>.</div>}
        {mdc && zeile(mdc)}
      </div>
    </div>
  );
}
