'use client';

// ============================================================
// Admin → WM-Tipp (Betreiber, 25.11.2026): Spielplan einfügen, Ergebnisse eintragen/berichtigen, Bonusfragen auflösen.
// Schreibt direkt über RLS (is_admin). Automatischer Abgleich mit einer öffentlichen Quelle folgt nach der Auslosung —
// bis dahin ist das hier der Weg, und auch danach die Kontrolle.
// ============================================================

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { AdminGuard } from '@/components/mdu/admin-guard';
import { supabase } from '@/lib/supabase/client';
import { RUNDEN, rundenName, spielplanLesen, tippGueltig, WM_TIPP_LIVE, WM_DEUTSCHE, besteDeutsche, type WmSpiel, type WmAuswertung } from '@/lib/wm-tipp';

const font = 'var(--font-manrope)';

export default function AdminWmTippPage() {
  const [spiele, setSpiele] = useState<WmSpiel[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [aw, setAw] = useState<WmAuswertung>({ n180: null, neun_darter: null, bester_deutscher: null });
  const [eingabe, setEingabe] = useState<Record<string, [string, string]>>({});

  async function laden() {
    if (!supabase) return;
    const [{ data, error }, { data: a }] = await Promise.all([
      supabase.from('wm_spiele').select('*').order('beginn', { ascending: true, nullsFirst: false }).order('nr'),
      supabase.from('wm_auswertung').select('n180, neun_darter, bester_deutscher').eq('id', 1).maybeSingle(),
    ]);
    if (error) { setFehler(/wm_spiele/.test(error.message) ? 'Migration 0075 fehlt noch.' : error.message); setSpiele([]); return; }
    setSpiele((data ?? []) as WmSpiel[]);
    if (a) setAw(a as WmAuswertung);
  }
  useEffect(() => { queueMicrotask(() => void laden()); }, []);

  const vorschau = useMemo(() => text.trim() ? spielplanLesen(text) : null, [text]);

  async function uebernehmen() {
    if (!supabase || !vorschau || vorschau.fehler.length || !vorschau.spiele.length) return;
    const vorhanden = new Set((spiele ?? []).map(s => `${s.runde}|${s.nr}`));
    const ueber = vorschau.spiele.filter(s => vorhanden.has(`${s.runde}|${s.nr}`)).length;
    if (!confirm(`${vorschau.spiele.length} Spiele übernehmen?${ueber ? `\n\n${ueber} davon gibt es schon (gleiche Runde + Nummer) – Spieler und Termin werden ersetzt, Ergebnisse und Tipps bleiben.` : ''}`)) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.from('wm_spiele').upsert(vorschau.spiele.map(s => ({ ...s, quelle: 'hand', updated_at: new Date().toISOString() })), { onConflict: 'runde,nr' });
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setText(''); setMsg(`${vorschau.spiele.length} Spiele übernommen.`); void laden();
  }

  async function ergebnis(s: WmSpiel, leeren = false) {
    if (!supabase) return;
    const [a, b] = eingabe[s.id] ?? [String(s.sets_a ?? ''), String(s.sets_b ?? '')];
    const sa = leeren ? null : parseInt(a, 10), sb = leeren ? null : parseInt(b, 10);
    if (!leeren && !tippGueltig(sa!, sb!, s.ziel)) { setMsg(`${s.spieler_a} – ${s.spieler_b}: Ergebnis ungültig (einer braucht genau ${s.ziel} Sätze).`); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from('wm_spiele').update({ sets_a: sa, sets_b: sb, quelle: 'hand', updated_at: new Date().toISOString() }).eq('id', s.id);
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setEingabe(e => { const x = { ...e }; delete x[s.id]; return x; });
    void laden();
  }

  async function loeschen(s: WmSpiel) {
    if (!supabase || !confirm(`${s.spieler_a} – ${s.spieler_b} löschen? Alle Tipps auf dieses Spiel gehen mit.`)) return;
    const { error } = await supabase.from('wm_spiele').delete().eq('id', s.id);
    if (error) setMsg(error.message); else void laden();
  }

  const [abgl, setAbgl] = useState<{ ok: boolean; fehler?: string; neu: number; geaendert: number; ergebnisse: number; abweichungen: string[]; details: string[] } | null>(null);
  async function abgleich() {
    if (!supabase) return;
    setBusy(true); setAbgl(null);
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const r = await fetch('/api/admin/wm-abgleich', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json().catch(() => null);
      setAbgl(d && typeof d.ok === 'boolean' ? d : { ok: false, fehler: d?.error ?? `Fehler ${r.status}`, neu: 0, geaendert: 0, ergebnisse: 0, abweichungen: [], details: [] });
      void laden();
    } finally { setBusy(false); }
  }

  async function auswertungSpeichern() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from('wm_auswertung').upsert({ id: 1, ...aw, bester_deutscher: aw.bester_deutscher?.trim() || null, updated_at: new Date().toISOString() });
    setBusy(false);
    setMsg(error ? error.message : 'Bonusfragen gespeichert.');
  }

  const offen = (spiele ?? []).filter(s => s.sets_a == null).length;

  return (
    <AdminGuard title="WM-Tipp" subtitle={`Spielplan, Ergebnisse und Bonusfragen. ${WM_TIPP_LIVE ? 'Die Seite ist öffentlich.' : 'Noch nicht live – nur die Ligaleitung sieht die Seite.'}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 820 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Link href="/wm-tipp" style={{ ...knopf, textDecoration: 'none' }}>Zur Tippseite</Link></div>
        {fehler && <div role="alert" style={{ ...karte, borderColor: 'var(--th-loss)', color: 'var(--th-loss)' }}>{fehler}</div>}
        {msg && <div role="status" style={{ ...karte, ...leise }}>{msg}</div>}

        <section style={karte}>
          <h2 style={h2}>Abgleich mit Sport1</h2>
          <p style={{ ...leise, margin: '0 0 8px' }}>Läuft während der WM alle 5 Minuten von selbst: neue Paarungen kommen dazu, Ergebnisse zählen sofort, Namen und Anfangszeiten folgen Sport1 (Tippschluss = Anpfiff des Spiels; meldet Sport1 ein Spiel schon als laufend, ist sofort zu). Ein schon eingetragenes Ergebnis wird nie überschrieben – weicht Sport1 ab, steht es hier.</p>
          <button type="button" disabled={busy} onClick={abgleich} style={knopf}>Jetzt abgleichen</button>
          {abgl && (
            <div style={{ marginTop: 10, ...leise }}>
              {!abgl.ok ? <span style={{ color: 'var(--th-loss)', fontWeight: 700 }}>Hat nicht geklappt: {abgl.fehler}</span>
                : <><strong>{abgl.neu} neu · {abgl.geaendert} geändert · {abgl.ergebnisse} Ergebnisse</strong>{!abgl.neu && !abgl.geaendert ? ' – alles aktuell.' : ''}</>}
              {!!abgl.abweichungen.length && <ul style={{ color: 'var(--th-loss)', margin: '6px 0 0', paddingLeft: 18 }}>{abgl.abweichungen.map(x => <li key={x}>{x}</li>)}</ul>}
              {!!abgl.details.length && <details style={{ marginTop: 6 }}><summary>Einzelheiten ({abgl.details.length})</summary><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{abgl.details.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
            </div>
          )}
        </section>

        <section style={karte}>
          <h2 style={h2}>Spielplan von Hand einfügen</h2>
          <p style={leise}>Je Zeile: <code>Runde; Datum Uhrzeit; Spieler A; Spieler B</code> – optional dahinter die Sätze zum Sieg (sonst R1/R2 = 3, R3/AF = 4, VF 5, HF 6, Finale 7). Runden: {RUNDEN.map(r => r.key).join(', ')}. Trenner ; oder Tab (aus Excel kopieren geht).</p>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={6} placeholder={'r1; 11.12.2026 20:00; Spieler A; Spieler B'} style={{ ...inp, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 13 }} />
          {vorschau && (
            <div style={{ marginTop: 8, ...leise }}>
              {vorschau.fehler.length ? <ul style={{ color: 'var(--th-loss)', margin: 0, paddingLeft: 18 }}>{vorschau.fehler.map(f => <li key={f}>{f}</li>)}</ul>
                : <>Erkannt: {vorschau.spiele.length} Spiele ({RUNDEN.map(r => [r, vorschau.spiele.filter(s => s.runde === r.key).length] as const).filter(([, n]) => n).map(([r, n]) => `${r.kurz} ${n}`).join(' · ')}). <button type="button" disabled={busy} onClick={uebernehmen} style={knopf}>Übernehmen</button></>}
            </div>
          )}
        </section>

        <section style={karte}>
          <h2 style={h2}>Spiele und Ergebnisse {spiele && <span style={leise}>· {spiele.length} Spiele, {offen} ohne Ergebnis</span>}</h2>
          {!spiele ? <p style={leise}>Lade …</p> : !spiele.length ? <p style={leise}>Noch kein Spielplan.</p> : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {spiele.map(s => {
                const [a, b] = eingabe[s.id] ?? [String(s.sets_a ?? ''), String(s.sets_b ?? '')];
                const setz = (i: 0 | 1, x: string) => setEingabe(e => ({ ...e, [s.id]: i === 0 ? [x, b] : [a, x] }));
                return (
                  <div key={s.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 0', borderTop: '1px solid var(--th-line-4)', fontFamily: font, fontSize: 13 }}>
                    <span style={leise}>{rundenName(s.runde)} · Spiel {s.nr} · {s.beginn ? new Date(s.beginn).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'ohne Termin'}</span>
                    <span style={{ fontWeight: 700 }}>{s.spieler_a} – {s.spieler_b}</span>
                    <span style={{ ...leise, fontWeight: 700 }}>Best of {s.ziel * 2 - 1} Sätze · {s.ziel} zum Sieg</span>
                    {/* Ergebnis und Knöpfe in EINER Zeile (Betreiber 09.12.2026: am Handy brach das Feld B um). */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                      <input value={a} onChange={e => setz(0, e.target.value)} inputMode="numeric" aria-label={`Sätze ${s.spieler_a}`} style={zahl} />
                      <span>:</span>
                      <input value={b} onChange={e => setz(1, e.target.value)} inputMode="numeric" aria-label={`Sätze ${s.spieler_b}`} style={zahl} />
                      </span>
                      <button type="button" disabled={busy} onClick={() => ergebnis(s)} style={{ ...knopf, marginLeft: 4 }}>Speichern</button>
                      {s.sets_a != null && <button type="button" disabled={busy} onClick={() => ergebnis(s, true)} style={geist}>Leeren</button>}
                      <button type="button" disabled={busy} onClick={() => loeschen(s)} style={{ ...geist, color: 'var(--th-loss)' }}>Löschen</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section style={karte}>
          <h2 style={h2}>Bonusfragen auflösen (nach dem Finale)</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontFamily: font, fontSize: 13 }}>
            <label>180er im ganzen Turnier <input type="number" min={0} value={aw.n180 ?? ''} onChange={e => setAw(o => ({ ...o, n180: e.target.value === '' ? null : parseInt(e.target.value, 10) }))} style={{ ...inp, maxWidth: 160, display: 'block', marginTop: 4 }} /></label>
            <div>Neun-Darter gefallen?{' '}
              {([[true, 'Ja'], [false, 'Nein'], [null, 'offen']] as [boolean | null, string][]).map(([w, t]) => <button key={t} type="button" onClick={() => setAw(o => ({ ...o, neun_darter: w }))} style={{ ...geist, ...(aw.neun_darter === w ? { background: 'var(--th-accent)', color: '#fff' } : {}) }}>{t}</button>)}
            </div>
            <label>Bester Deutscher <span style={{ fontWeight: 400 }}>– ermittelt die Seite selbst aus dem Spielplan, sobald kein Deutscher mehr drin ist (Gleichstand: alle bekommen die Punkte){(() => { const b = besteDeutsche(spiele ?? []); return b ? ` · jetzt: ${b.join(', ')}` : ' · steht noch nicht fest'; })()}. Nur bei Bedarf von Hand überschreiben:</span> <select value={aw.bester_deutscher ?? ''} onChange={e => setAw(o => ({ ...o, bester_deutscher: e.target.value || null }))} style={{ ...inp, display: 'block', marginTop: 4 }}><option value="">automatisch</option>{WM_DEUTSCHE.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
            <div><button type="button" disabled={busy} onClick={auswertungSpeichern} style={knopf}>Bonusfragen speichern</button></div>
          </div>
        </section>
      </div>
    </AdminGuard>
  );
}

const karte: CSSProperties = { background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 12, padding: '14px 16px' };
const leise: CSSProperties = { fontFamily: font, fontSize: 12.5, color: 'var(--th-text-muted)' };
const h2: CSSProperties = { fontFamily: font, fontSize: 15, fontWeight: 800, margin: '0 0 8px', color: 'var(--th-text-strong)' };
const inp: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, fontSize: 14, fontFamily: font, color: 'var(--th-text-strong)', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)' };
const zahl: CSSProperties = { ...inp, width: 46, padding: '7px 6px', textAlign: 'center' };
const knopf: CSSProperties = { padding: '7px 14px', borderRadius: 8, cursor: 'pointer', background: 'var(--th-accent)', color: '#fff', border: 'none', fontFamily: font, fontWeight: 700, fontSize: 12.5 };
const geist: CSSProperties = { padding: '7px 12px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--th-text-muted)', border: '1px solid var(--th-line-10)', fontFamily: font, fontWeight: 700, fontSize: 12.5, marginRight: 4 };
