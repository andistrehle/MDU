'use client';

// ============================================================
// Turnier- und Eventkalender — Liste, Vorschlag, Formular (Betreiber 20.12.2026, Klick-Umfrage)
// ============================================================
// Öffentlich /events: `EventListe` (Server liefert die Einträge) + `EventVorschlag` (jeder mit Konto schlägt ein
// Turnier in einer MDU-Spielstätte vor, die Ligaleitung gibt frei). `EventFormular` nutzt auch Admin → Events.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { alleVenues27 } from '@/lib/data/saison-2027';
import { nachTagen, tagText, EVENT_BILD_MAX_BYTES, EVENT_BILD_SEITE, EVENT_TEXT_MAX, EVENT_TITEL_MAX, type EventEingabe, type EventZeile, type KalenderEintrag } from '@/lib/events';
import { ladeEvents, eventAktion } from '@/lib/supabase/events';

const F = 'var(--font-manrope)';
export const ART: Record<KalenderEintrag['art'], { name: string; farbe: string; grund: string }> = {
  mdu: { name: 'MDU', farbe: 'var(--th-accent)', grund: 'var(--th-accent-a12)' },
  turnier: { name: 'Turnier', farbe: '#B7791F', grund: 'rgba(232,184,74,0.16)' },
  mdc: { name: 'MDC-Ranking', farbe: '#6B5BD6', grund: 'rgba(107,91,214,0.12)' },
};
const karte: React.CSSProperties = { background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '16px 18px' };
const feld: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, fontSize: 14, fontFamily: F, background: 'var(--th-bg-card3)', border: '1px solid var(--th-line-18)', color: 'var(--th-text-strong)' };
const lab: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontFamily: F, fontSize: 12, fontWeight: 800, color: 'var(--th-text-muted)', minWidth: 0 };
export function knopf(voll: boolean, farbe = 'var(--th-accent)'): React.CSSProperties {
  return { padding: '9px 14px', borderRadius: 8, cursor: 'pointer', fontFamily: F, fontWeight: 800, fontSize: 13, border: `1.5px solid ${farbe}`, background: voll ? farbe : 'transparent', color: voll ? '#fff' : farbe };
}
const heuteIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

export function ArtMarke({ art }: { art: KalenderEintrag['art'] }) {
  const a = ART[art];
  return <span style={{ fontFamily: F, fontWeight: 800, fontSize: 10.5, letterSpacing: '0.08em', textTransform: 'uppercase', color: a.farbe, background: a.grund, borderRadius: 5, padding: '3px 7px', whiteSpace: 'nowrap' }}>{a.name}</span>;
}

/**
 * Bild im Browser verkleinern (lange Seite `EVENT_BILD_SEITE`, JPEG) und als Daten-Adresse liefern — so geht es mit
 * den übrigen Angaben in EINER Anfrage an /api/events. JPEG, weil es jeder Browser schreiben kann (WebP nicht).
 */
async function bildVerkleinern(f: File): Promise<string | null> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const faktor = Math.min(1, EVENT_BILD_SEITE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * faktor)), h = Math.max(1, Math.round(img.naturalHeight * faktor));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparente PNGs nicht schwarz werden lassen
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.82, 0.65, 0.45]) {
      const d = canvas.toDataURL('image/jpeg', q);
      if (d.startsWith('data:image/jpeg') && d.length * 0.75 < EVENT_BILD_MAX_BYTES) return d;
    }
    return null;
  } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/** Kleines Vorschaubild; ein Tipp öffnet es groß (Betreiber 25.12.2026, Klick-Umfrage). */
export function EventBild({ src, titel, groesse = 68 }: { src: string; titel: string; groesse?: number }) {
  const [gross, setGross] = useState(false);
  useEffect(() => {
    if (!gross) return;
    const zu = (e: KeyboardEvent) => { if (e.key === 'Escape') setGross(false); };
    window.addEventListener('keydown', zu);
    return () => window.removeEventListener('keydown', zu);
  }, [gross]);
  return (
    <>
      <button type="button" onClick={() => setGross(true)} aria-label={`Bild zu „${titel}“ vergrößern`} style={{ flexShrink: 0, width: groesse, height: groesse, padding: 0, border: '1px solid var(--th-line-10)', borderRadius: 10, overflow: 'hidden', cursor: 'zoom-in', background: 'var(--th-bg-card3)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </button>
      {gross && (
        <div role="dialog" aria-modal="true" aria-label={`Bild zu „${titel}“`} onClick={() => setGross(false)} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, cursor: 'zoom-out' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Bild zu „${titel}“`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8 }} />
          <button type="button" autoFocus onClick={() => setGross(false)} aria-label="Schließen" style={{ position: 'absolute', top: 12, right: 12, width: 44, height: 44, borderRadius: 999, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.16)', color: '#fff', fontSize: 22, fontWeight: 800 }}>×</button>
        </div>
      )}
    </>
  );
}

/** Ein Eintrag der Liste. */
export function EventZeileAnzeige({ e }: { e: KalenderEintrag }) {
  const maps = e.adresse ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.ort ?? ''} ${e.adresse}`)}` : null;
  return (
    <div id={e.id} style={{ ...karte, scrollMarginTop: 150, display: 'flex', gap: 14, alignItems: 'flex-start', opacity: e.abgesagt ? 0.6 : 1 }}>
      <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 20, color: 'var(--th-text-strong)', minWidth: 52, textDecoration: e.abgesagt ? 'line-through' : 'none' }}>{e.uhrzeit ?? '–'}</div>
      <div style={{ flex: 1, minWidth: 0, fontFamily: F }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 15, color: 'var(--th-text-strong)', textDecoration: e.abgesagt ? 'line-through' : 'none' }}>{e.titel}</b>
          <ArtMarke art={e.art} />
          {e.abgesagt && <span style={{ fontWeight: 800, fontSize: 11.5, color: 'var(--th-loss)' }}>FÄLLT AUS</span>}
        </div>
        {e.ort && <div style={{ fontSize: 13, color: 'var(--th-text-muted)', marginTop: 3 }}>
          {e.ort}{e.adresse && maps ? <> · <a href={maps} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--th-win)', textDecoration: 'none' }}>{e.adresse}</a></> : null}
        </div>}
        {e.text && <div style={{ fontSize: 13.5, color: 'var(--th-text-body)', marginTop: 6, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{e.text}</div>}
        {e.link && <a href={e.link} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 6, fontSize: 13, fontWeight: 800, color: 'var(--th-accent)', textDecoration: 'none' }}>{e.art === 'mdc' ? 'Zur Munich Darts Challenge ›' : 'Mehr Infos ›'}</a>}
      </div>
      {e.bild && <EventBild src={e.bild} titel={e.titel} />}
    </div>
  );
}

type Filter = 'alle' | 'events' | 'mdc';
/** Öffentliche Liste, nach Tagen gruppiert, mit Filter. `heute` vom Server; der Browser blendet Vergangenes selbst aus. */
export function EventListe({ eintraege, heute, mdcTage }: { eintraege: KalenderEintrag[]; heute: string; mdcTage: number }) {
  const [filter, setFilter] = useState<Filter>('alle');
  const [jetzt, setJetzt] = useState(heute);
  useEffect(() => { queueMicrotask(() => setJetzt(heuteIso())); }, []);
  const sicht = useMemo(() => eintraege.filter(e => e.datum >= jetzt && (filter === 'alle' || (filter === 'mdc') === (e.art === 'mdc'))), [eintraege, jetzt, filter]);
  const zahl = (f: Filter) => eintraege.filter(e => e.datum >= jetzt && (f === 'alle' || (f === 'mdc') === (e.art === 'mdc'))).length;
  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {([['alle', 'Alle'], ['events', 'MDU & Turniere'], ['mdc', 'MDC-Rankings']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} type="button" onClick={() => setFilter(k)} style={{
            padding: '8px 14px', borderRadius: 999, cursor: 'pointer', fontFamily: F, fontWeight: 800, fontSize: 13,
            border: `1.5px solid ${filter === k ? 'var(--th-accent)' : 'var(--th-line-18)'}`, background: filter === k ? 'var(--th-accent)' : 'transparent', color: filter === k ? '#fff' : 'var(--th-text-muted)',
          }}>{l} <span style={{ fontWeight: 600, opacity: 0.8 }}>({zahl(k)})</span></button>
        ))}
      </div>
      {sicht.length === 0 && <div style={{ ...karte, fontFamily: F, fontSize: 14, color: 'var(--th-text-muted)' }}>
        {filter === 'mdc' ? 'In den nächsten Tagen steht kein MDC-Ranking im Plan.' : 'Noch keine Turniere oder Events eingetragen. Kennst du eins? Schlag es unten vor.'}
      </div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {nachTagen(sicht).map(t => (
          <section key={t.datum}>
            <h2 style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 20, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--th-text-strong)', margin: '0 0 8px' }}>
              {t.datum === jetzt ? 'Heute · ' : ''}{tagText(t.datum, jetzt)}
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{t.eintraege.map(e => <EventZeileAnzeige key={e.id} e={e} />)}</div>
          </section>
        ))}
      </div>
      {filter !== 'events' && <p style={{ fontFamily: F, fontSize: 12.5, color: 'var(--th-text-faint)', marginTop: 16 }}>
        Die Ranking-Abende der Munich Darts Challenge stehen hier für die nächsten {mdcTage} Tage, automatisch aus deren Wochenplan.
      </p>}
    </div>
  );
}

/** Formular für Vorschlag (alle) bzw. Eintrag/Änderung (Ligaleitung: auch MDU-Termin und freier Ort). */
export function EventFormular({ admin, start, knopfText, onFertig, onAbbruch }: {
  admin: boolean; start?: EventZeile | null; knopfText: string; onFertig: (e: EventEingabe) => Promise<string | null>; onAbbruch?: () => void;
}) {
  const lokale = useMemo(() => alleVenues27().sort((a, b) => a.name.localeCompare(b.name, 'de')), []);
  const [art, setArt] = useState(start?.art ?? 'turnier');
  const [titel, setTitel] = useState(start?.titel ?? '');
  const [datum, setDatum] = useState(start?.datum ?? '');
  const [uhrzeit, setUhrzeit] = useState(start?.uhrzeit ?? '');
  const [venueId, setVenueId] = useState(start?.venue_id ?? '');
  const [ort, setOrt] = useState(start?.ort ?? '');
  const [text, setText] = useState(start?.beschreibung ?? '');
  const [link, setLink] = useState(start?.link ?? '');
  // Bild: `neu` = frisch gewählte Daten-Adresse, `weg` = vorhandenes Bild entfernen; sonst bleibt es, wie es ist.
  const [bildNeu, setBildNeu] = useState<string | null>(null);
  const [bildWeg, setBildWeg] = useState(false);
  const [bildFehler, setBildFehler] = useState<string | null>(null);
  const bildJetzt = bildNeu ?? (bildWeg ? null : start?.bild_url ?? null);
  async function bildWaehlen(f: File | undefined) {
    if (!f) return;
    setBildFehler(null);
    const d = await bildVerkleinern(f);
    if (!d) { setBildFehler('Das Bild konnte nicht gelesen werden – bitte ein Foto oder Bild (JPG, PNG) wählen.'); return; }
    setBildNeu(d); setBildWeg(false);
  }
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  async function senden() {
    setLaeuft(true); setFehler(null);
    const f = await onFertig({ art, titel, datum, uhrzeit: uhrzeit || null, venueId: venueId || null, ort: venueId ? null : ort, beschreibung: text, link: link || null, ...(bildNeu ? { bild: bildNeu } : bildWeg ? { bild: null } : {}) });
    setLaeuft(false);
    if (f) { setFehler(f); return; }
    if (!start) { setTitel(''); setDatum(''); setUhrzeit(''); setVenueId(''); setOrt(''); setText(''); setLink(''); setBildNeu(null); }
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
      {admin && <label style={{ ...lab, gridColumn: '1 / -1' }}>Art
        <select value={art} onChange={e => setArt(e.target.value as 'mdu' | 'turnier')} style={feld}>
          <option value="turnier">Turnier / Event in einem Lokal</option>
          <option value="mdu">MDU-Termin (Sitzung, Siegerehrung, Meldeschluss …)</option>
        </select>
      </label>}
      <label style={{ ...lab, gridColumn: '1 / -1' }}>Titel<input value={titel} maxLength={EVENT_TITEL_MAX} onChange={e => setTitel(e.target.value)} placeholder="z. B. Neujahrsturnier Doppel" style={feld} /></label>
      <label style={lab}>Datum<input type="date" value={datum} min={heuteIso()} onChange={e => setDatum(e.target.value)} style={feld} /></label>
      <label style={lab}>Beginn (freiwillig)<input type="time" value={uhrzeit} onChange={e => setUhrzeit(e.target.value)} style={feld} /></label>
      <label style={{ ...lab, gridColumn: '1 / -1' }}>Spielstätte
        <select value={venueId} onChange={e => setVenueId(e.target.value)} style={feld}>
          <option value="">{admin ? '— anderer Ort (unten eintragen) —' : '— Spielstätte wählen —'}</option>
          {lokale.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </label>
      {admin && !venueId && <label style={{ ...lab, gridColumn: '1 / -1' }}>Ort<input value={ort} maxLength={120} onChange={e => setOrt(e.target.value)} placeholder="z. B. Vereinsheim, Musterstr. 1" style={feld} /></label>}
      <label style={{ ...lab, gridColumn: '1 / -1' }}>Beschreibung (freiwillig)
        <textarea value={text} maxLength={EVENT_TEXT_MAX} rows={3} onChange={e => setText(e.target.value)} placeholder="Modus, Startgeld, Anmeldung …" style={{ ...feld, resize: 'vertical' }} />
      </label>
      <label style={{ ...lab, gridColumn: '1 / -1' }}>Link zur Ausschreibung (freiwillig)<input value={link} maxLength={300} onChange={e => setLink(e.target.value)} placeholder="https://…" inputMode="url" style={feld} /></label>
      <div style={{ ...lab, gridColumn: '1 / -1' }}>Bild (freiwillig)
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {bildJetzt && <EventBild src={bildJetzt} titel={titel || 'Event'} />}
          <label style={{ ...knopf(false), display: 'inline-block', position: 'relative' }}>
            {bildJetzt ? 'Anderes Bild wählen' : 'Bild wählen'}
            <input type="file" accept="image/*" onChange={e => { void bildWaehlen(e.target.files?.[0]); e.target.value = ''; }} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} />
          </label>
          {bildJetzt && <button type="button" onClick={() => { setBildNeu(null); setBildWeg(true); }} style={knopf(false, 'var(--th-text-muted)')}>Bild entfernen</button>}
        </div>
        <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--th-text-faint)' }}>Zum Beispiel euer Plakat. Das Bild ist für alle sichtbar – bitte nur eines, das ihr zeigen dürft.</span>
        {bildFehler && <span role="alert" style={{ fontWeight: 600, fontSize: 13, color: '#E24B4A' }}>{bildFehler}</span>}
      </div>
      {fehler && <div role="alert" style={{ gridColumn: '1 / -1', fontFamily: F, fontSize: 13, color: '#E24B4A' }}>{fehler}</div>}
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" disabled={laeuft} onClick={() => void senden()} style={{ ...knopf(true), opacity: laeuft ? 0.6 : 1 }}>{laeuft ? 'Sende …' : knopfText}</button>
        {onAbbruch && <button type="button" onClick={onAbbruch} style={knopf(false, 'var(--th-text-muted)')}>Abbrechen</button>}
      </div>
    </div>
  );
}

const STATUS: Record<EventZeile['status'], { text: string; farbe: string }> = {
  vorschlag: { text: 'wartet auf die Ligaleitung', farbe: 'var(--th-gold)' },
  frei: { text: 'steht im Kalender', farbe: 'var(--th-win)' },
  abgelehnt: { text: 'abgelehnt', farbe: 'var(--th-loss)' },
};

/** Unter der Liste: Event vorschlagen (mit Konto) + Stand der eigenen Vorschläge. */
export function EventVorschlag() {
  const [stand, setStand] = useState<Awaited<ReturnType<typeof ladeEvents>> | null>(null);
  const [offen, setOffen] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const laden = useCallback(async () => setStand(await ladeEvents()), []);
  useEffect(() => { queueMicrotask(() => { void laden(); }); }, [laden]);
  if (!stand || stand.fehlt) return null;
  const kopf = <div style={{ fontFamily: F, fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)', marginBottom: 4 }}>Turnier oder Event vorschlagen</div>;
  if (!stand.angemeldet) return (
    <div style={{ ...karte, marginTop: 28 }}>
      {kopf}
      <p style={{ fontFamily: F, fontSize: 13.5, color: 'var(--th-text-muted)', margin: '0 0 10px' }}>Ihr veranstaltet ein Turnier in eurem Lokal? Mit deinem MDU-Konto kannst du es hier vorschlagen – die Ligaleitung gibt es frei.</p>
      <Link href="/login" style={{ ...knopf(true), display: 'inline-block', textDecoration: 'none' }}>Einloggen</Link>
    </div>
  );
  const eigene = stand.events.filter(e => !stand.admin || e.status === 'vorschlag');
  return (
    <div style={{ ...karte, marginTop: 28 }}>
      {kopf}
      <p style={{ fontFamily: F, fontSize: 13.5, color: 'var(--th-text-muted)', margin: '0 0 12px', lineHeight: 1.55 }}>
        {stand.admin ? 'Als Ligaleitung steht dein Eintrag sofort im Kalender. Vorschläge anderer prüfst du unter Admin → Events.'
          : 'Für Turniere und Events in einer Spielstätte der MDU. Die Ligaleitung prüft den Vorschlag und gibt ihn frei – du bekommst Bescheid.'}
      </p>
      {ok && <div role="status" style={{ padding: '9px 12px', borderRadius: 8, marginBottom: 12, fontFamily: F, fontSize: 13, background: 'rgba(34,197,94,0.10)', border: '1px solid rgba(34,197,94,0.35)', color: 'var(--th-win)' }}>{ok}</div>}
      {offen
        ? <EventFormular admin={stand.admin} knopfText={stand.admin ? 'Eintragen' : 'Vorschlag abschicken'} onAbbruch={() => setOffen(false)} onFertig={async e => {
            const r = await eventAktion('vorschlagen', { event: e });
            if (r.error) return r.error;
            setOffen(false); setOk((stand.admin ? 'Eingetragen – in wenigen Sekunden steht es im Kalender (Seite neu laden).' : 'Danke! Dein Vorschlag liegt bei der Ligaleitung.') + (r.hinweis ? ` Aber: ${r.hinweis}` : '')); void laden();
            return null;
          }} />
        : <button type="button" onClick={() => { setOffen(true); setOk(null); }} style={knopf(true)}>+ Event vorschlagen</button>}
      {!stand.admin && eigene.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontFamily: F, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--th-text-faint)', marginBottom: 4 }}>Deine Vorschläge</div>
          {eigene.map(e => (
            <div key={e.id} style={{ fontFamily: F, fontSize: 13, color: 'var(--th-text-muted)', padding: '7px 0', borderTop: '1px solid var(--th-line-4)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ flex: '1 1 200px' }}><b style={{ color: 'var(--th-text-strong)' }}>{e.titel}</b> · {tagText(e.datum, heuteIso())} · <b style={{ color: STATUS[e.status].farbe }}>{STATUS[e.status].text}</b>{e.status === 'abgelehnt' && e.notiz ? ` („${e.notiz}“)` : ''}</span>
              {e.status === 'vorschlag' && <button type="button" onClick={async () => { await eventAktion('loeschen', { id: e.id }); void laden(); }} style={{ ...knopf(false, 'var(--th-text-muted)'), padding: '5px 10px', fontSize: 12 }}>Zurückziehen</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
