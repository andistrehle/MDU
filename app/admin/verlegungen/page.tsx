'use client';

// ============================================================
// Admin — Spielverlegungen (Migration 0050, lib/server/verlegung.ts)
// ============================================================
// Alle Anfragen der Saison. Freigeben muss die Ligaleitung nur Termine
// außerhalb der Saison ('freigabe'); alles andere läuft zwischen den TCs und
// steht hier zur Info. Klappte das Übernehmen in den Spielplan nicht (z. B.
// MDU_GITHUB_TOKEN fehlt), steht die Anfrage auf „bestätigt“ mit Hinweis und
// lässt sich hier erneut übernehmen.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminGuard } from '@/components/mdu/admin-guard';
import { team27, alleBegegnungen27, findLiga27, wochenendeText, LIGEN_2027, TERMIN_OFFEN_2027 } from '@/lib/data/saison-2027';
import { ladeVerlegungen, verlegungAktion, setzeTerminDirekt, type Verlegung } from '@/lib/supabase/verlegung';

const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const tag = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return `${WT[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`; };
const termin = (d: string | null, t: string | null) => (d ? `${tag(d)}${t ? ` ${t}` : ''}` : 'Spielwochenende');
const name = (id: string) => team27(id)?.name ?? id;
// Begegnung im Plan (auch nach einem Heimrechttausch, dann mit vertauschter Kennung).
const planVon = (v: Verlegung) => {
  const alle = alleBegegnungen27();
  return alle.find(b => b.key === v.match_key) ?? alle.find(b => b.home === v.away_team_id && b.away === v.home_team_id) ?? null;
};
/** Alter Termin: fester Termin, sonst das Plan-Wochenende (statt nur „Spielwochenende“). */
const alterTermin = (v: Verlegung) => {
  if (v.old_date) return termin(v.old_date, v.old_time);
  const b = planVon(v);
  return b ? `Spielwochenende ${wochenendeText(b.fri, b.sun)}` : 'Spielwochenende';
};
const planText = (v: Verlegung) => {
  const b = planVon(v);
  return b ? `${findLiga27(b.liga)?.name ?? b.liga} · ${b.spieltag}. Spieltag` : null;
};
const STATUS: Record<Verlegung['status'], [string, string]> = {
  offen: ['wartet auf Gegner', 'var(--th-text-muted)'], freigabe: ['Freigabe nötig', 'var(--th-gold)'],
  bestaetigt: ['bestätigt – nicht übernommen', 'var(--th-loss)'], uebernommen: ['erledigt', 'var(--th-win)'],
  abgelehnt: ['abgelehnt', 'var(--th-text-muted)'], zurueckgezogen: ['zurückgezogen', 'var(--th-text-faint)'],
};

export default function AdminVerlegungenPage() {
  const [rows, setRows] = useState<Verlegung[] | null>(null);
  const [nachhol, setNachhol] = useState<{ key: string; n: number } | null>(null);
  const [bereit, setBereit] = useState(true);
  const [filter, setFilter] = useState<'handeln' | 'alle'>('handeln');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const laden = useCallback(async () => { const r = await ladeVerlegungen(); setRows(r.rows); setBereit(r.bereit); }, []);
  useEffect(() => { queueMicrotask(() => { void laden(); }); }, [laden]);

  const liste = useMemo(() => (rows ?? []).filter(v => filter === 'alle' || v.status === 'freigabe' || v.status === 'bestaetigt' || v.status === 'offen'), [rows, filter]);

  async function aktion(v: Verlegung, a: 'freigeben' | 'ablehnen' | 'uebernehmen') {
    let grund: string | null = null;
    if (a === 'ablehnen') { grund = window.prompt('Grund für die Ablehnung (geht an beide Teams):', '') ?? null; if (grund === null) return; }
    setBusy(v.id); setMsg(null);
    const { data, error } = await verlegungAktion(v.id, a, grund, true);
    setBusy(null);
    if (error) { setMsg({ kind: 'err', text: error }); return; }
    setMsg({ kind: 'ok', text: data?.status === 'uebernommen' ? 'Übernommen – der neue Termin steht nach dem Neubau (wenige Minuten) im Spielplan.' : data?.status === 'abgelehnt' ? 'Abgelehnt – beide Teams wurden informiert.' : `Stand: ${STATUS[data!.status][0]}${data?.note ? ` – ${data.note}` : ''}` });
    void laden();
  }

  return (
    <AdminGuard title="Spielverlegungen" subtitle="Von den Teamcaptains angefragte Verlegungen – oder einen Termin direkt ändern. Freigeben musst du Termine außerhalb der Saison und Hinrundenspiele, die nach dem Ende der Hinrunde nachgeholt werden sollen.">
      {!bereit && rows !== null ? (
        <p style={txt}>Spielverlegungen sind noch nicht eingerichtet (Migration 0050).</p>
      ) : (
        <>
          <TerminOffenListe laufend={new Set((rows ?? []).filter(v => ['offen', 'freigabe', 'bestaetigt'].includes(v.status)).map(v => v.match_key))}
            onEintragen={k => setNachhol({ key: k, n: Date.now() })} />
          <TerminDirekt vorwahl={nachhol} onFertig={(text) => { setMsg({ kind: 'ok', text }); void laden(); }} />
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            {(['handeln', 'alle'] as const).map(f => (
              <button key={f} type="button" onClick={() => setFilter(f)} style={knopf(filter === f)}>{f === 'handeln' ? 'Offen' : 'Alle'}</button>
            ))}
          </div>
          {msg && <div role="status" style={{ ...txt, padding: '9px 12px', borderRadius: 8, marginBottom: 12, background: msg.kind === 'err' ? 'rgba(212,0,0,0.10)' : 'rgba(34,197,94,0.10)', color: msg.kind === 'err' ? '#E24B4A' : 'var(--th-win)' }}>{msg.text}</div>}
          {rows === null ? <p style={txt}>Lade …</p> : liste.length === 0 ? <p style={txt}>{filter === 'handeln' ? 'Keine offenen Anfragen.' : 'Noch keine Verlegungen.'}</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {liste.map(v => (
                <div key={v.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-8)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                    <div style={{ ...txt, fontWeight: 800, color: 'var(--th-text-strong)' }}>{name(v.home_team_id)} – {name(v.away_team_id)}</div>
                    {planText(v) && <div style={{ ...txt, fontSize: 12, color: 'var(--th-text-faint)' }}>{planText(v)}</div>}
                    <div style={txt}>{v.kind === 'heimrecht' ? <b style={{ color: 'var(--th-text-strong)' }}>Heimrecht tauschen (Hin- und Rückspiel, Termine bleiben)</b> : <><>vorher <s>{alterTermin(v)}</s></> → neu <b style={{ color: 'var(--th-text-strong)' }}>{v.new_date ? termin(v.new_date, v.new_time) : 'Termin offen'}</b></>} · angefragt von {name(v.requested_team)}{v.reason ? ` · „${v.reason}“` : ''}</div>
                    {/* Ein alter Fehlerhinweis („Noch nicht übernommen …“) gilt nicht mehr, sobald übernommen ist. */}
                    {v.note && !(v.status === 'uebernommen' && v.note.startsWith('Noch nicht übernommen')) && <div style={{ ...txt, fontSize: 12, color: v.status === 'bestaetigt' ? 'var(--th-loss)' : 'var(--th-text-faint)' }}>{v.note}</div>}
                  </div>
                  <span style={{ ...txt, fontWeight: 800, color: STATUS[v.status][1] }}>{STATUS[v.status][0]}</span>
                  {v.status === 'freigabe' && (
                    <span style={{ display: 'flex', gap: 6 }}>
                      <button type="button" disabled={busy === v.id} onClick={() => void aktion(v, 'freigeben')} style={knopf(true)}>Freigeben</button>
                      <button type="button" disabled={busy === v.id} onClick={() => void aktion(v, 'ablehnen')} style={knopf(false, 'var(--th-loss)')}>Ablehnen</button>
                    </span>
                  )}
                  {v.status === 'bestaetigt' && <button type="button" disabled={busy === v.id} onClick={() => void aktion(v, 'uebernehmen')} style={knopf(true)}>Erneut übernehmen</button>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </AdminGuard>
  );
}

/**
 * Termin direkt ändern (Betreiber 05.12.2026, Klick-Umfrage): ohne Anfrage der Kapitäne, auch rückwirkend (mit Rückfrage).
 * Glocke nur an die Kapitäne beider Teams, Zu-/Absagen bleiben (lib/server/verlegung.ts → setzeTerminDirekt).
 */
function TerminDirekt({ onFertig, vorwahl }: { onFertig: (text: string) => void; vorwahl?: { key: string; n: number } | null }) {
  const [offen, setOffen] = useState(false);
  const [liga, setLiga] = useState(LIGEN_2027[0]?.code ?? '');
  const [key, setKey] = useState('');
  const [datum, setDatum] = useState('');
  const [zeit, setZeit] = useState('20:00');
  const [grund, setGrund] = useState('');
  const [ohne, setOhne] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const spiele = useMemo(() => alleBegegnungen27().filter(b => b.liga === liga).sort((a, b) => a.spieltag - b.spieltag || a.key.localeCompare(b.key)), [liga]);
  const gewaehlt = spiele.find(b => b.key === key) ?? null;
  const heute = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

  // „Nachholtermin eintragen“ aus der Liste „Verlegt – neuer Termin fehlt“: Formular auf, Spiel vorgewählt.
  useEffect(() => {
    if (!vorwahl) return;
    const b = alleBegegnungen27().find(x => x.key === vorwahl.key);
    if (!b) return;
    setOffen(true); setLiga(b.liga); setKey(b.key); setDatum(''); setZeit('20:00'); setOhne(false); setFehler(null);
    requestAnimationFrame(() => document.getElementById('termin-direkt')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [vorwahl]);

  function waehle(k: string) {
    setKey(k); setFehler(null);
    const b = spiele.find(x => x.key === k);
    setDatum(b?.termin?.datum ?? ''); setZeit(b?.termin?.uhrzeit ?? '20:00');
  }

  async function speichern() {
    if (gewaehlt && ohne) {
      setBusy(true); setFehler(null);
      const { data, error } = await setzeTerminDirekt({ key: gewaehlt.key, datum: null, uhrzeit: null, grund: grund.trim() || null, offen: true });
      setBusy(false);
      if (error) { setFehler(error); return; }
      onFertig(data?.status === 'uebernommen'
        ? `${name(gewaehlt.home)} – ${name(gewaehlt.away)} steht nach dem Neubau als „Verlegt – neuer Termin folgt“ im Spielplan. Die Kapitäne haben eine Glocke bekommen und werden erinnert, bis ein Termin eingetragen ist.`
        : `Gespeichert, aber noch nicht übernommen${data?.note ? ` – ${data.note}` : ''}. Unten mit „Erneut übernehmen“ nachholen.`);
      setKey(''); setGrund(''); setOhne(false); setOffen(false);
      return;
    }
    if (!gewaehlt || !datum) { setFehler('Bitte Spiel und Datum wählen.'); return; }
    if (datum < heute && !window.confirm(`Der ${tag(datum)} liegt in der Vergangenheit. Trotzdem eintragen (z. B. weil das Spiel schon an dem Tag gespielt wurde)?`)) return;
    setBusy(true); setFehler(null);
    const { data, error } = await setzeTerminDirekt({ key: gewaehlt.key, datum, uhrzeit: zeit || null, grund: grund.trim() || null });
    setBusy(false);
    if (error) { setFehler(error); return; }
    onFertig(data?.status === 'uebernommen'
      ? `${name(gewaehlt.home)} – ${name(gewaehlt.away)} steht jetzt auf ${termin(datum, zeit || null)}. Der Spielplan ist nach dem Neubau (wenige Minuten) angepasst, die Kapitäne haben eine Glocke bekommen.`
      : `Gespeichert, aber noch nicht übernommen${data?.note ? ` – ${data.note}` : ''}. Unten mit „Erneut übernehmen“ nachholen.`);
    setKey(''); setDatum(''); setGrund(''); setOffen(false);
  }

  if (!offen) return <button type="button" onClick={() => setOffen(true)} style={{ ...knopf(false), marginBottom: 14 }}>✎ Termin direkt ändern</button>;
  return (
    <div id="termin-direkt" style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-8)', marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 10, scrollMarginTop: 90 }}>
      <div style={{ ...txt, fontWeight: 800, color: 'var(--th-text-strong)' }}>{gewaehlt?.terminOffen ? 'Nachholtermin eintragen' : 'Termin direkt ändern'}</div>
      <p style={{ ...txt, fontSize: 12 }}>Ohne Anfrage der Kapitäne. Beide Kapitäne bekommen eine Glocke, Zu- und Absagen bleiben stehen.</p>
      <label style={feld}>Liga
        <select value={liga} onChange={e => { setLiga(e.target.value as typeof liga); setKey(''); }} style={eingabe}>
          {LIGEN_2027.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
      </label>
      <label style={feld}>Spiel
        <select value={key} onChange={e => waehle(e.target.value)} style={eingabe}>
          <option value="">– bitte wählen –</option>
          {spiele.map(b => <option key={b.key} value={b.key}>{b.spieltag}. ST · {name(b.home)} – {name(b.away)} · {b.termin ? termin(b.termin.datum, b.termin.uhrzeit ?? null) : b.terminOffen ? 'Termin offen' : wochenendeText(b.fri, b.sun)}</option>)}
        </select>
      </label>
      {gewaehlt && (
        <>
          {!gewaehlt.terminOffen && (
            <label style={{ ...feld, flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={ohne} onChange={e => setOhne(e.target.checked)} />
              Verlegt, neuer Termin steht noch nicht fest
            </label>
          )}
          {!ohne && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ ...feld, flex: '1 1 160px' }}>Neues Datum
              <input type="date" value={datum} onChange={e => setDatum(e.target.value)} style={eingabe} />
              {datum && datum < heute && <span style={{ ...txt, fontSize: 12, color: 'var(--th-gold)' }}>Liegt in der Vergangenheit – beim Speichern fragt die Seite noch einmal nach.</span>}
            </label>
            <label style={{ ...feld, flex: '1 1 120px' }}>Uhrzeit
              <input type="time" value={zeit} onChange={e => setZeit(e.target.value)} style={eingabe} />
            </label>
          </div>}
          <label style={feld}>Grund (optional, steht in der Glocke)
            <input value={grund} maxLength={200} onChange={e => setGrund(e.target.value)} style={eingabe} placeholder="z. B. offiziell nicht mehr zu verlegen" />
          </label>
        </>
      )}
      {fehler && <div role="alert" style={{ ...txt, color: '#E24B4A' }}>{fehler}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setOffen(false)} style={knopf(false)}>Abbrechen</button>
        <button type="button" disabled={busy || !gewaehlt || (!datum && !ohne)} onClick={() => void speichern()} style={{ ...knopf(true), opacity: busy || !gewaehlt || (!datum && !ohne) ? 0.6 : 1 }}>{busy ? 'Speichern …' : ohne ? 'Als verlegt markieren' : gewaehlt?.terminOffen ? 'Nachholtermin speichern' : 'Termin speichern'}</button>
      </div>
    </div>
  );
}

/** Alle Spiele „verlegt – neuer Termin folgt“ (Betreiber 17.12.2026): damit die Ligaleitung sieht, wo der Nachholtermin noch fehlt. */
function TerminOffenListe({ laufend, onEintragen }: { laufend: Set<string>; onEintragen: (key: string) => void }) {
  const spiele = alleBegegnungen27().filter(b => b.terminOffen);
  if (!spiele.length) return null;
  return (
    <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(232,184,74,0.10)', border: '1px solid var(--th-gold)', marginBottom: 14 }}>
      <div style={{ ...txt, fontWeight: 800, color: 'var(--th-text-strong)', marginBottom: 6 }}>Verlegt – neuer Termin fehlt ({spiele.length})</div>
      {spiele.map(b => {
        const alt = TERMIN_OFFEN_2027.get(b.key);
        return (
          <div key={b.key} style={{ ...txt, padding: '4px 0', borderTop: '1px solid var(--th-line-4)' }}>
            <b style={{ color: 'var(--th-text-strong)' }}>{name(b.home)} – {name(b.away)}</b> · {findLiga27(b.liga)?.name ?? b.liga}, {b.spieltag}. Spieltag
            {alt ? ` · war ${tag(alt)}` : ''}{laufend.has(b.key) ? ' · Anfrage mit neuem Termin läuft' : ' · Captains werden erinnert'}
            {' '}<button type="button" onClick={() => onEintragen(b.key)} style={{ ...knopf(false), padding: '3px 10px', fontSize: 12, marginLeft: 4 }}>✎ Nachholtermin eintragen</button>
          </div>
        );
      })}
    </div>
  );
}

const feld: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontFamily: 'var(--font-manrope)', fontSize: 12, fontWeight: 700, color: 'var(--th-text-body)' };
const eingabe: React.CSSProperties = { padding: '9px 12px', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)', borderRadius: 8, color: 'var(--th-text-strong)', fontFamily: 'var(--font-manrope)', fontSize: 14 };
const txt: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', margin: 0 };
function knopf(voll: boolean, farbe = 'var(--th-accent)'): React.CSSProperties {
  return { padding: '8px 14px', borderRadius: 8, cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13, border: `1.5px solid ${farbe}`, background: voll ? farbe : 'transparent', color: voll ? '#fff' : farbe };
}
