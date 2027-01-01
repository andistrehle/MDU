'use client';

// ============================================================
// WM-Tipp — Seite zum Tippen (Betreiber, 25.11.2026). Rechnung: lib/wm-tipp.ts, Stand: /api/wm-tipp.
// Eigene Tipps schreibt der Browser direkt (RLS: nur eigene, nur bis Spielbeginn bzw. WM-Start).
// Solange WM_TIPP_LIVE = false, sieht nur die Ligaleitung die Seite.
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { canManageLeague } from '@/lib/auth/roles';
import { supabase } from '@/lib/supabase/client';
import { findLiga27, team27 } from '@/lib/data/saison-2027';
import {
  WM_TIPP_LIVE, WM_DEUTSCHE, PUNKTE, RUNDEN, rundenName, moeglicheErgebnisse, punkteSpiel, fertig, tippOffen, vorabOffen, vorabSchluss, vorabVerlaengert, VORAB_BIS_SPIELER, deutscherOffen, deutscherSchluss, deutscherSchlussSpieler, ausschnitt, punkteVorab,
  spieltage, aktuellerSpieltag, vorabVollstaendig, spieltagZeilen, bonusStatus, bonusZaehlung, kuerzelFuer, tagesStand, nachtragOffen, nachtragSchluss, nachtragFrei,
  type WmBonusZeile, type BonusStatus, type WmSpiel, type WmVorab, type WmZeile, type WmAuswertung, type WmSpieltag, type WmTipp,
  tippsFuerWertung, type WmSichtbar,
} from '@/lib/wm-tipp';

type Stand = { spiele: WmSpiel[]; zeilen: WmZeile[]; zeilenLiga: WmZeile[]; zeilenTeam: WmZeile[]; auswertung: WmAuswertung; teilnehmer: number; sichtbar: WmSichtbar[]; bonus?: WmBonusZeile[]; bonusGesperrt?: boolean; teilnahmeAn: boolean; tippnameAn?: boolean; echt?: Record<string, string>; live?: [string, number, number][]; ich: { id: string; teamId: string | null; liga: string | null } };
type Reiter = 'tippen' | 'vorab' | 'uebersicht' | 'rangliste' | 'regeln';
type Sicht = 'gesamt' | 'liga' | 'team';

const font = 'var(--font-manrope)';
const karte: CSSProperties = { background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 12, padding: '14px 16px' };
const leise: CSSProperties = { fontFamily: font, fontSize: 12.5, color: 'var(--th-text-muted)' };
const tagText = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' })
  : 'Termin offen';
const zeitText = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) : '';
/** „Sa 12.12.“ aus JJJJ-MM-TT (Mittag, damit die Zeitzone den Tag nicht verschiebt). */
const datumText = (d: string | null) => d ? tagText(`${d}T12:00:00+01:00`) : 'Termin offen';
const nachname = (n: string) => n.trim().split(/\s+/).slice(-1)[0] ?? n;
function restText(bis: string, jetzt: Date) {
  const min = Math.max(0, Math.round((new Date(bis).getTime() - jetzt.getTime()) / 60_000));
  const t = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return t ? `noch ${t} Tag${t === 1 ? '' : 'e'} ${h} Std.` : h ? `noch ${h} Std. ${m} Min.` : `noch ${m} Min.`;
}

async function token() { return (await supabase?.auth.getSession())?.data.session?.access_token ?? null; }

export function WmTipp() {
  const { user, loading } = useAuth();
  const admin = canManageLeague(user);
  const [stand, setStand] = useState<Stand | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [tipps, setTipps] = useState<Map<string, [number, number]>>(new Map());
  const [vorab, setVorab] = useState<WmVorab | null>(null);
  /** Teilnahme (Migration 0080): null = noch nicht gewählt, true = nur im Team, false = Gesamt + Team. */
  const [zeile, setZeile] = useState<{ nur_team: boolean; tippname?: string | null } | null>(null);
  /** Tippname-Frage ohne Team übersprungen (nur auf diesem Gerät gemerkt). */
  const [uebersprungen, setUebersprungen] = useState(() => { try { return typeof window !== 'undefined' && !!localStorage.getItem('mdu-wm-tippname-frage'); } catch { return false; } });
  const [reiter, setReiter] = useState<Reiter | null>(null);
  const [tagIdx, setTagIdx] = useState(0);
  // „jetzt“ zieht bei jedem Laden mit (Aktualisieren-Knopf), sonst blieben Tippschluss/„live“ beim Öffnen der Seite stehen.
  const [jetzt, setJetzt] = useState(() => new Date());
  const [aktualisiert, setAktualisiert] = useState<Date | null>(null);
  const [laedt, setLaedt] = useState(false);
  const erstesLaden = useRef(true);
  const darf = !!user && (WM_TIPP_LIVE || admin);

  const laden = useCallback(async () => {
    const t = await token();
    if (!t || !supabase) return;
    const r = await fetch('/api/wm-tipp', { headers: { Authorization: `Bearer ${t}` } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setFehler(j.error ?? 'Laden fehlgeschlagen.'); return; }
    const st = j as Stand;
    const [{ data: ti }, { data: vo }, tn] = await Promise.all([
      supabase.from('wm_tipps').select('spiel_id, sets_a, sets_b'),
      supabase.from('wm_vorab').select('*').maybeSingle(),
      st.teilnahmeAn ? supabase.from('wm_teilnahme').select(st.tippnameAn ? 'nur_team, tippname' : 'nur_team').maybeSingle() : Promise.resolve({ data: null }),
    ]);
    setZeile((tn.data as { nur_team: boolean; tippname?: string | null } | null) ?? null);
    const v = (vo as WmVorab | null) ?? null;
    setTipps(new Map(((ti ?? []) as { spiel_id: string; sets_a: number; sets_b: number }[]).map(x => [x.spiel_id, [x.sets_a, x.sets_b]])));
    setVorab(v); setStand(st); setFehler(null);
    const nun = new Date(); setJetzt(nun); setAktualisiert(nun);
    // Beim ersten Laden: Spieltag aus ?tag= (Link aus der Erinnerung) bzw. heute/nächster; Reiter: erst die Vorab-Tipps,
    // solange sie offen und nicht vollständig sind (Betreiber 09.12.2026), sonst Tippen.
    if (erstesLaden.current) {
      erstesLaden.current = false;
      const tage = spieltage(st.spiele);
      const gewuenscht = new URLSearchParams(window.location.search).get('tag');
      const i = gewuenscht ? tage.findIndex(x => x.datum === gewuenscht) : -1;
      setTagIdx(i >= 0 ? i : aktuellerSpieltag(tage, new Date()));
      // ?reiter=regeln (Link aus der News) öffnet direkt einen Reiter.
      const r = new URLSearchParams(window.location.search).get('reiter');
      if (r === 'regeln' || r === 'rangliste' || r === 'uebersicht' || r === 'vorab') { setReiter(r); return; }
      const n = new Date();
      setReiter(i < 0 && ((vorabOffen(n, st.spiele) && !vorabVollstaendig(v, !deutscherOffen(n, st.spiele))) || (nachtragOffen(n, st.spiele) && !vorabVollstaendig(v))) ? 'vorab' : 'tippen');
    }
  }, []);
  useEffect(() => { if (darf) queueMicrotask(() => void laden()); }, [darf, laden]);
  // Knopf „Aktualisieren“ (Betreiber 13.12.2026): holt Stand, Ergebnisse und Tipps neu, ohne die Seite neu zu laden.
  const neuLaden = async () => { if (laedt) return; setLaedt(true); try { await laden(); } finally { setLaedt(false); } };
  // Läuft ein Spiel (oder beginnt in den nächsten Minuten), lädt die Seite jede Minute von selbst nach (Betreiber 19.12.2026,
  // Klick-Umfrage) — nur solange sie sichtbar ist; kommt man zurück und der Stand ist älter als eine Minute, sofort.
  const imSpiel = useMemo(() => (stand?.spiele ?? []).some(s => {
    if (s.sets_a != null || !s.beginn) return false;
    const ab = new Date(s.beginn).getTime() - jetzt.getTime();
    return ab < 10 * 60_000 && ab > -5 * 3600_000;
  }), [stand, jetzt]);
  useEffect(() => {
    if (!darf || !imSpiel) return;
    let zuletzt = Date.now();
    const holen = () => { if (document.visibilityState !== 'visible') return; zuletzt = Date.now(); void laden(); };
    const takt = setInterval(holen, 60_000);
    const zurueck = () => { if (Date.now() - zuletzt > 60_000) holen(); };
    document.addEventListener('visibilitychange', zurueck);
    return () => { clearInterval(takt); document.removeEventListener('visibilitychange', zurueck); };
  }, [darf, imSpiel, laden]);

  const tage = useMemo(() => spieltage(stand?.spiele ?? []), [stand]);

  if (loading) return <p style={leise}>Lade …</p>;
  if (!user) return (
    <div style={karte}>
      <p style={{ fontFamily: font, fontSize: 15, margin: '0 0 12px', color: 'var(--th-text-strong)' }}>Mittippen kannst du mit deinem MDU-Konto – gewertet wird gesamt, in deiner Liga und in deinem Team.</p>
      <Link href="/login?next=/wm-tipp" style={knopf(true)}>Anmelden</Link>{' '}
      <Link href="/registrieren" style={knopf(false)}>Konto anlegen</Link>
    </div>
  );
  if (!darf) return <div style={karte}><p style={{ ...leise, margin: 0, fontSize: 15 }}>Der WM-Tipp startet bald. Schau in ein paar Tagen wieder vorbei!</p></div>;

  const vOffen = vorabOffen(jetzt, stand?.spiele ?? []);
  const vFehlt = vOffen && !vorabVollstaendig(vorab, !deutscherOffen(jetzt, stand?.spiele ?? []));
  // Nachzügler (Betreiber 13.12.2026): bis zur 2. Runde leere Vorab-Felder nachtragen — Reiter dann vorn mit Punkt.
  const nFehlt = nachtragOffen(jetzt, stand?.spiele ?? []) && !vorabVollstaendig(vorab);
  const reiterListe: [Reiter, string][] = [
    ...(vOffen ? [['vorab', vFehlt ? 'Vorab-Tipps ●' : 'Vorab-Tipps ✓'] as [Reiter, string]] : []),
    ...(nFehlt ? [['vorab', 'Vorab nachtragen ●'] as [Reiter, string]] : []),
    ['tippen', 'Tippen'], ['uebersicht', 'Tippübersicht'], ['rangliste', 'Rangliste'],
    ...(!vOffen && !nFehlt ? [['vorab', 'Vorab & Bonus'] as [Reiter, string]] : []),
    ['regeln', 'Regeln'],
  ];
  const tag = tage[Math.min(tagIdx, Math.max(0, tage.length - 1))] ?? null;
  const teilnahme: Teilnahme | null = stand && stand.teilnahmeAn
    ? { team: !!stand.ich.teamId, nurTeam: zeile ? zeile.nur_team : null, hatZeile: !!zeile, tippname: zeile?.tippname ?? null, tippnameAn: !!stand.tippnameAn, offen: vOffen,
        speichern: async (patch) => {
          if (!supabase) return 'Keine Verbindung.';
          const { error } = await supabase.from('wm_teilnahme').upsert({ user_id: stand.ich.id, ...patch, updated_at: new Date().toISOString() });
          if (error) return error.code === '23505' ? 'Den Tippnamen hat schon jemand – nimm bitte einen anderen.'
            : vOffen ? 'Speichern fehlgeschlagen.' : 'Seit dem Ende der Vorab-Tipps steht das fest.';
          await laden(); return null;
        } }
    : null;
  // Startfrage (Betreiber 09.12./10.12.2026): einmal, bevor es losgeht, solange sich noch etwas ändern lässt — mit Team die Teilnahme
  // (Pflicht) samt freiwilligem Tippnamen, ohne Team nur der Tippname (überspringbar).
  const nameFrage = !!teilnahme && teilnahme.tippnameAn && !teilnahme.tippname && !uebersprungen;
  const frage = !!teilnahme && vOffen && nameFrage;
  const ueberspringen = () => { try { localStorage.setItem('mdu-wm-tippname-frage', '1'); } catch { /* egal */ } setUebersprungen(true); };
  const mitLeiste = reiter === 'tippen' || reiter === 'uebersicht' || reiter === 'rangliste';

  const aktLeiste = (gross: boolean) => {
    const uhr = aktualisiert?.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
    return (
      <div style={gross
        ? { ...karte, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px 10px 14px', borderColor: 'var(--th-accent)' }
        : { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: -6 }}>
        {gross ? (
          <span style={{ fontFamily: font, fontSize: 13, color: 'var(--th-text-body)', lineHeight: 1.35 }}>
            <strong style={{ color: 'var(--th-text-strong)' }}>Stand {uhr ?? '–'} Uhr</strong><br />
            <span style={{ ...leise, fontSize: 11.5 }}>{imSpiel ? 'Lädt jede Minute von selbst nach – oder gleich hier:' : 'Neue Ergebnisse? Hier nachladen:'}</span>
          </span>
        ) : uhr && <span style={{ ...leise, fontSize: 11.5 }}>Stand {uhr} Uhr</span>}
        <button type="button" onClick={() => void neuLaden()} disabled={laedt}
          style={{ ...(gross ? { ...knopf(true), cursor: 'pointer', flexShrink: 0, fontSize: 14, padding: '11px 16px' } : chip), display: 'inline-flex', alignItems: 'center', gap: 6, opacity: laedt ? 0.6 : 1 }}>
          <span aria-hidden="true" style={{ display: 'inline-block', animation: laedt ? 'mdu-wm-dreh 0.8s linear infinite' : undefined }}>↻</span>{laedt ? 'Lädt …' : 'Aktualisieren'}
        </button>
        <style>{'@keyframes mdu-wm-dreh { to { transform: rotate(360deg); } }'}</style>
      </div>
    );
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!WM_TIPP_LIVE && <div style={{ ...karte, borderColor: 'var(--th-gold)', ...leise }}>Vorschau – nur für die Ligaleitung sichtbar. Live geht es mit <code>WM_TIPP_LIVE</code> in lib/wm-tipp.ts.</div>}
      {fehler && <div role="alert" style={{ ...karte, borderColor: 'var(--th-loss)', color: 'var(--th-loss)', fontFamily: font, fontSize: 13 }}>{fehler}</div>}
      <nav style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {reiterListe.map(([k, t]) => (
          <button key={k} type="button" onClick={() => setReiter(k)} style={{ ...chip, ...(reiter === k ? chipAn : {}) }}>{t}</button>
        ))}
      </nav>
      {/* Aktualisieren: in Tippübersicht und Rangliste als eigene Leiste DIREKT ÜBER DER TABELLE (`aktLeiste(true)`, Betreiber
          19.12.2026), sonst klein rechts. Lädt bei laufendem Spiel ohnehin jede Minute von selbst nach. */}
      {stand && reiter !== 'uebersicht' && reiter !== 'rangliste' && aktLeiste(false)}
      {!stand || !reiter ? <p style={leise}>Lade …</p> : frage && teilnahme ? <StartFrage t={teilnahme} mitName={nameFrage} ueberspringen={ueberspringen} /> : (
        <>
          {mitLeiste && tage.length > 0 && <SpieltagLeiste tage={tage} idx={tagIdx} setIdx={setTagIdx} tipps={tipps} jetzt={jetzt} />}
          {reiter === 'tippen' ? <>
              {vFehlt && <div style={{ ...karte, borderColor: 'var(--th-accent)', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: font, fontSize: 13.5, color: 'var(--th-text-strong)' }}><strong>Deine Vorab-Tipps fehlen noch</strong> – Abgabe bis {tagText(vorabSchluss(stand.spiele))}, {zeitText(vorabSchluss(stand.spiele))} Uhr ({restText(vorabSchluss(stand.spiele), jetzt)}).</span>
                <button type="button" onClick={() => setReiter('vorab')} style={{ ...knopf(true), border: 'none', cursor: 'pointer' }}>Jetzt tippen</button>
              </div>}
              <Spiele live={stand.live} tag={tag} tipps={tipps} setTipps={setTipps} ich={stand.ich.id} jetzt={jetzt} weiter={tagIdx < tage.length - 1 ? () => { setTagIdx(tagIdx + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); } : null} />
            </>
            : reiter === 'vorab' ? <Vorab spiele={stand.spiele} vorab={vorab} setVorab={nv => { setVorab(nv); if (stand.bonusGesperrt && vorabVollstaendig(nv)) void laden(); }} ich={stand.ich.id} jetzt={jetzt} weiter={() => { setReiter('tippen'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            : reiter === 'uebersicht' ? <Uebersicht stand={stand} tag={tag} jetzt={jetzt} leiste={aktLeiste(true)} />
            : reiter === 'rangliste' ? <Rangliste stand={stand} tag={tag} teilnahme={teilnahme} leiste={aktLeiste(true)} />
            : <Regeln teilnahme={teilnahme} />}
        </>
      )}
    </div>
  );
}

// ── Spieltag-Leiste (wie Kicktipp: ‹ Spieltag › plus alle Tage zum Antippen) ──

function SpieltagLeiste({ tage, idx, setIdx, tipps, jetzt }: { tage: WmSpieltag[]; idx: number; setIdx: (i: number) => void; tipps: Map<string, [number, number]>; jetzt: Date }) {
  const leiste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = leiste.current?.querySelector<HTMLElement>(`[data-tag="${idx}"]`);
    if (el && leiste.current) leiste.current.scrollTo({ left: el.offsetLeft - leiste.current.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
  }, [idx]);
  const t = tage[idx];
  const runden = t ? [...new Set(t.spiele.map(s => rundenName(s.runde)))].join(' / ') : '';
  const pfeil = (an: boolean): CSSProperties => ({ ...chip, padding: '8px 12px', fontSize: 16, opacity: an ? 1 : 0.35, cursor: an ? 'pointer' : 'default' });
  return (
    <div style={{ ...karte, padding: '10px 10px 8px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" aria-label="Spieltag davor" disabled={idx === 0} onClick={() => setIdx(idx - 1)} style={pfeil(idx > 0)}>‹</button>
        <div style={{ flex: 1, textAlign: 'center', fontFamily: font }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)' }}>{t?.nr}. Spieltag · {datumText(t?.datum ?? null)}</div>
          <div style={{ ...leise, fontSize: 11.5 }}>{runden} · {t?.spiele.length} Spiel{t?.spiele.length === 1 ? '' : 'e'}</div>
        </div>
        <button type="button" aria-label="Nächster Spieltag" disabled={idx >= tage.length - 1} onClick={() => setIdx(idx + 1)} style={pfeil(idx < tage.length - 1)}>›</button>
      </div>
      <div ref={leiste} style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 2 }}>
        {tage.map((x, i) => {
          const offen = x.spiele.filter(s => tippOffen(s, jetzt));
          const fehlt = offen.filter(s => !tipps.has(s.id)).length;
          const alles = x.spiele.every(s => tipps.has(s.id));
          const an = i === idx;
          return (
            <button key={i} type="button" data-tag={i} onClick={() => setIdx(i)} aria-pressed={an}
              title={fehlt ? `${fehlt} Tipp${fehlt === 1 ? '' : 's'} offen` : alles ? 'Alles getippt' : undefined}
              style={{ ...chip, padding: '5px 8px', minWidth: 52, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, position: 'relative', ...(an ? chipAn : {}) }}>
              <span style={{ fontSize: 13 }}>{x.nr}</span>
              <span style={{ fontSize: 10, fontWeight: 600, opacity: 0.8 }}>{x.datum ? datumText(x.datum).replace(/\.$/, '') : '?'}</span>
              {fehlt > 0 ? <span aria-hidden style={{ position: 'absolute', top: 3, right: 4, width: 7, height: 7, borderRadius: 4, background: an ? '#fff' : 'var(--th-accent)' }} />
                : alles ? <span aria-hidden style={{ position: 'absolute', top: 1, right: 4, fontSize: 10, color: an ? '#fff' : 'var(--th-win)' }}>✓</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Tippen ────────────────────────────────────────────────

function Spiele({ tag, tipps, setTipps, ich, jetzt, weiter, live }: { live?: [string, number, number][]; tag: WmSpieltag | null; tipps: Map<string, [number, number]>; setTipps: (m: Map<string, [number, number]>) => void; ich: string; jetzt: Date; weiter: (() => void) | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [fehler, setFehler] = useState<{ id: string; text: string } | null>(null);
  if (!tag) return <div style={karte}><p style={{ ...leise, margin: 0 }}>Der Spielplan kommt nach der Auslosung. Bis dahin kannst du schon die Vorab-Tipps abgeben.</p></div>;

  const offen = tag.spiele.filter(s => tippOffen(s, jetzt));
  const getippt = offen.filter(s => tipps.has(s.id)).length;

  async function setze(s: WmSpiel, a: number, b: number) {
    if (!supabase) return;
    setBusy(s.id); setFehler(null);
    const { error } = await supabase.from('wm_tipps').upsert({ user_id: ich, spiel_id: s.id, sets_a: a, sets_b: b, updated_at: new Date().toISOString() });
    setBusy(null);
    if (error) { setFehler({ id: s.id, text: /row-level|policy/i.test(error.message) ? 'Das Spiel hat schon begonnen – Tipp nicht mehr möglich.' : error.message }); return; }
    const m = new Map(tipps); m.set(s.id, [a, b]); setTipps(m);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {offen.length > 0 && <p style={{ ...leise, margin: 0, fontWeight: 700, color: getippt === offen.length ? 'var(--th-win)' : 'var(--th-accent)' }}>
        {getippt === offen.length ? `Alle ${offen.length} offenen Spiele getippt ✓` : `${getippt} von ${offen.length} offenen Spielen getippt`} · tippen bis zum Anpfiff, ein Tipp ist sofort gespeichert
      </p>}
      {tag.spiele.map(s => {
        const t = tipps.get(s.id);
        const auf = tippOffen(s, jetzt);
        const p = t && fertig(s) ? punkteSpiel({ sets_a: t[0], sets_b: t[1] }, s) : null;
        return (
          <div key={s.id} style={karte}>
            <div style={{ ...leise, fontSize: 11.5, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>{zeitText(s.beginn)}{s.beginn ? ' Uhr' : ''} · {rundenName(s.runde)} · Best of {s.ziel * 2 - 1}</span>
              {fertig(s) ? <strong style={{ color: 'var(--th-text-strong)' }}>Ergebnis {s.sets_a}:{s.sets_b}</strong> : !auf ? <span style={{ color: 'var(--th-loss)', fontWeight: 700 }}>● läuft{(() => { const l = live?.find(x => x[0] === s.id); return l ? ` · ${l[1]}:${l[2]}` : ''; })()}</span> : null}
            </div>
            <div style={{ fontFamily: font, fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)', margin: '6px 0 10px' }}>{s.spieler_a} <span style={{ color: 'var(--th-text-faint)', fontWeight: 500 }}>–</span> {s.spieler_b}</div>
            {auf ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {moeglicheErgebnisse(s.ziel).map(([a, b]) => {
                  const an = t?.[0] === a && t?.[1] === b;
                  return <button key={`${a}:${b}`} type="button" disabled={busy === s.id} onClick={() => setze(s, a, b)} aria-pressed={an}
                    style={{ ...chip, padding: '8px 11px', minWidth: 48, fontFamily: 'var(--font-jetbrains-mono)', ...(an ? chipAn : {}) }}>{a}:{b}</button>;
                })}
              </div>
            ) : (
              <div style={leise}>
                Dein Tipp: <strong style={{ color: 'var(--th-text-strong)' }}>{t ? `${t[0]}:${t[1]}` : '—'}</strong>
                {p != null && <> · <strong style={{ color: p ? 'var(--th-win)' : 'var(--th-text-muted)' }}>{p} Punkte</strong></>}
              </div>
            )}
            {fehler?.id === s.id && <div role="alert" style={{ ...leise, color: 'var(--th-loss)', marginTop: 6 }}>{fehler.text}</div>}
          </div>
        );
      })}
      {weiter && <button type="button" onClick={weiter} style={{ ...knopf(getippt === offen.length), cursor: 'pointer', alignSelf: 'flex-end', ...(getippt === offen.length ? { border: 'none' } : {}) }}>Nächster Spieltag ›</button>}
    </div>
  );
}

// ── Tippübersicht (Tipps aller ab Anpfiff) ────────────────

function SichtWahl({ ich, sicht, setSicht }: { ich: Stand['ich']; sicht: Sicht; setSicht: (s: Sicht) => void }) {
  const ligaName = ich.liga ? findLiga27(ich.liga)?.name ?? ich.liga : null;
  const teamName = ich.teamId ? team27(ich.teamId)?.name ?? null : null;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {teamName && <button type="button" onClick={() => setSicht('team')} style={{ ...chip, ...(sicht === 'team' ? chipAn : {}) }}>{teamName}</button>}
      {ligaName && <button type="button" onClick={() => setSicht('liga')} style={{ ...chip, ...(sicht === 'liga' ? chipAn : {}) }}>{ligaName}</button>}
      <button type="button" onClick={() => setSicht('gesamt')} style={{ ...chip, ...(sicht === 'gesamt' ? chipAn : {}) }}>Gesamt-MDU</button>
    </div>
  );
}
const filtern = (zeilen: WmZeile[], sicht: Sicht, ich: Stand['ich']) => sicht === 'gesamt' ? zeilen
  : sicht === 'liga' ? ausschnitt(zeilen, z => !!ich.liga && z.liga === ich.liga)
  : ausschnitt(zeilen, z => !!ich.teamId && z.teamId === ich.teamId);
/** Grundliste je Sicht: im Team auch, wer „nur im Team“ mitspielt; Gesamt/Liga ohne sie. */
const basis = (st: Stand, sicht: Sicht) => sicht === 'team' ? st.zeilenTeam : st.zeilen;
/** Tipps der gewählten Wertung: „nur Team“-Tipps (0092) zählen und erscheinen allein in der Team-Ansicht. */
const tippsAus = (st: Stand, sicht: Sicht): WmTipp[] => tippsFuerWertung(st.sichtbar.map(([spiel_id, user_id, sets_a, sets_b, nt]) => ({ spiel_id, user_id, sets_a, sets_b, nur_team: nt === 1 })), sicht === 'team');

/** Tippübersicht: Umschalter „Spiele“ · „Bonus-Tipps“ (Betreiber 12.12.2026, Klick-Umfrage). */
function Uebersicht({ stand, tag, jetzt, leiste }: { stand: Stand; tag: WmSpieltag | null; jetzt: Date; leiste: ReactNode }) {
  const [art, setArt] = useState<'spiele' | 'alle' | 'bonus'>('spiele');
  // „Alle Spiele“ (Betreiber 13.12.2026, Klick-Umfrage): dieselbe Tabelle über jedes bisher begonnene Spiel der WM.
  const ganzeWm = useMemo<WmSpieltag>(() => ({ nr: 0, datum: null, spiele: stand.spiele.filter(s => !tippOffen(s, jetzt)) }), [stand, jetzt]);
  const [sicht, setSicht] = useState<Sicht>(stand.ich.teamId ? 'team' : 'gesamt');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setArt('spiele')} style={{ ...chip, ...(art === 'spiele' ? chipAn : {}) }}>Spiele</button>
        <button type="button" onClick={() => setArt('alle')} style={{ ...chip, ...(art === 'alle' ? chipAn : {}) }}>Alle Spiele</button>
        <button type="button" onClick={() => setArt('bonus')} style={{ ...chip, ...(art === 'bonus' ? chipAn : {}) }}>Bonus-Tipps</button>
      </div>
      {art === 'spiele'
        ? <SpieleUebersicht key="tag" leiste={leiste} stand={stand} tag={tag} jetzt={jetzt} sicht={sicht} setSicht={setSicht} />
        : art === 'alle' ? <SpieleUebersicht key="alle" leiste={leiste} stand={stand} tag={ganzeWm} jetzt={jetzt} sicht={sicht} setSicht={setSicht} ganz />
        : <BonusUebersicht leiste={leiste} stand={stand} jetzt={jetzt} sicht={sicht} setSicht={setSicht} />}
    </div>
  );
}

const statusStil = (st: BonusStatus): CSSProperties => st === 'treffer'
  ? { color: 'var(--th-win)', fontWeight: 800 }
  : st === 'raus' ? { color: 'var(--th-text-faint)', textDecoration: 'line-through' } : { color: 'var(--th-text-strong)' };

function BonusUebersicht({ stand, jetzt, sicht, setSicht, leiste }: { leiste: ReactNode; stand: Stand; jetzt: Date; sicht: Sicht; setSicht: (s: Sicht) => void }) {
  const { ich, spiele, auswertung } = stand;
  const vonUser = useMemo(() => new Map((stand.bonus ?? []).map(b => [b[0], b])), [stand.bonus]);
  if (stand.bonusGesperrt) return <div style={karte}><p style={{ ...leise, margin: 0 }}>Die Bonus-Tipps der anderen siehst du, sobald du deine Vorab-Tipps nachgetragen hast (Reiter „Vorab nachtragen“) – spätestens mit dem Anpfiff der 2. Runde am {new Date(nachtragSchluss(spiele)).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr.</p></div>;
  if (vorabOffen(jetzt, spiele)) return <div style={karte}><p style={{ ...leise, margin: 0 }}>Die Bonus-Tipps der anderen siehst du, sobald die Vorab-Tipps geschlossen sind ({new Date(vorabSchluss(spiele)).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr).</p></div>;
  const zeilen = filtern(basis(stand, sicht), sicht, ich).filter(z => vonUser.has(z.user_id));
  const daten = zeilen.map(z => vonUser.get(z.user_id)!);
  const zl = bonusZaehlung(daten);
  // Ohne Vornamen, aber mit „van“/„de“: „van Veen“, „de Decker“.
  const kurz = (n: string) => { const w = n.trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : n; };
  const liste = (x: [string, number][], max = 6) => x.length ? x.slice(0, max).map(([n, k]) => `${kurz(n)} ${k}`).join(' · ') + (x.length > max ? ' · …' : '') : '–';
  const namen = (l: string[], art: 'hf' | 'finale') => l.filter(Boolean).length
    ? l.filter(Boolean).map((n, i) => <span key={i}>{i > 0 && ', '}<span style={statusStil(bonusStatus(n, art, spiele, auswertung))}>{kurz(n)}</span></span>)
    : <span style={{ color: 'var(--th-text-faint)' }}>–</span>;
  const einer = (n: string | null, art: 'weltmeister' | 'deutscher') => n?.trim()
    ? <span style={statusStil(bonusStatus(n, art, spiele, auswertung))}>{kurz(n)}</span> : <span style={{ color: 'var(--th-text-faint)' }}>–</span>;
  const zelle: CSSProperties = { padding: '8px 8px', borderTop: '1px solid var(--th-line-4)', textAlign: 'left', fontFamily: font, fontSize: 12.5, whiteSpace: 'nowrap', verticalAlign: 'top' };
  const kopf: CSSProperties = { ...zelle, fontSize: 10.5, fontWeight: 700, color: 'var(--th-text-muted)', borderTop: 'none', textTransform: 'uppercase', letterSpacing: '0.04em' };
  const links: CSSProperties = { position: 'sticky', left: 0, background: 'var(--th-bg-card)', zIndex: 1 };
  const neun = (x: boolean | null) => x == null ? <span style={{ color: 'var(--th-text-faint)' }}>–</span>
    : <span style={auswertung.neun_darter != null ? (x === auswertung.neun_darter ? statusStil('treffer') : statusStil('raus')) : undefined}>{x ? 'Ja' : 'Nein'}</span>;
  const zaehlZeile = (titel: string, inhalt: string) => (
    <div style={{ display: 'flex', gap: 8, fontFamily: font, fontSize: 13, lineHeight: 1.45 }}>
      <span style={{ ...leise, minWidth: 108, flexShrink: 0 }}>{titel}</span><span style={{ color: 'var(--th-text-strong)' }}>{inhalt}</span>
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <SichtWahl ich={ich} sicht={sicht} setSicht={setSicht} />
      {leiste}
      {!daten.length ? <div style={karte}><p style={{ ...leise, margin: 0 }}>Hier hat niemand Bonus-Tipps abgegeben.</p></div> : <>
        <div style={{ ...karte, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: font, fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)', marginBottom: 2 }}>So wurde getippt <span style={{ ...leise, fontWeight: 400 }}>({daten.length} Tipper)</span></div>
          {zaehlZeile('Weltmeister', liste(zl.weltmeister))}
          {zaehlZeile('Finale', liste(zl.finale))}
          {zaehlZeile('Halbfinale', liste(zl.hf, 8))}
          {zaehlZeile('Bester Deutscher', liste(zl.deutscher))}
          {zaehlZeile('Neun-Darter', `Ja ${zl.neunJa} · Nein ${zl.neunNein}`)}
          {zaehlZeile('180er', zl.n180 ? `${zl.n180.min.toLocaleString('de-DE')} bis ${zl.n180.max.toLocaleString('de-DE')} · Mitte ${zl.n180.mitte.toLocaleString('de-DE')}` : '–')}
        </div>
        <p style={{ ...leise, margin: 0 }}>Grün = getroffen, durchgestrichen = schon ausgeschieden.</p>
        <div style={{ ...karte, padding: 0, overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <th style={{ ...kopf, ...links, paddingLeft: 12 }}>Tipper</th>
              <th style={kopf}>Weltmeister</th><th style={kopf}>Finale</th><th style={kopf}>Halbfinale</th>
              <th style={kopf}>Bester Deutscher</th><th style={kopf}>180er</th><th style={kopf}>9-Darter</th>
            </tr></thead>
            <tbody>
              {zeilen.map(z => {
                const b = vonUser.get(z.user_id)!;
                const meins = z.user_id === ich.id;
                return (
                  <tr key={z.user_id} style={{ background: meins ? 'var(--th-accent-a07)' : undefined }}>
                    <td style={{ ...zelle, ...links, paddingLeft: 12, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', background: meins ? 'var(--th-accent-a07)' : 'var(--th-bg-card)' }}>
                      <span style={{ fontWeight: 700, color: 'var(--th-text-strong)' }}>{z.name}</span>
                      {stand.echt?.[z.user_id] && <span style={{ display: 'block', ...leise, fontSize: 10.5 }}>{stand.echt[z.user_id]}</span>}
                    </td>
                    <td style={zelle}>{einer(b[3], 'weltmeister')}</td>
                    <td style={zelle}>{namen(b[2], 'finale')}</td>
                    <td style={zelle}>{namen(b[1], 'hf')}</td>
                    <td style={zelle}>{einer(b[6], 'deutscher')}</td>
                    <td style={{ ...zelle, fontFamily: 'var(--font-jetbrains-mono)' }}>{b[4] != null ? b[4].toLocaleString('de-DE') : '–'}</td>
                    <td style={zelle}>{neun(b[5])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  );
}

/**
 * Tippübersicht im Aufbau wie bei Kicktipp (Betreiber 13.12.2026, Vorbild-Screenshot): Spalten Pos · +/- · Name ·
 * je Spiel ein Kürzelpaar mit Ergebnis · P (Punkte des Spieltags) · G (Gesamt nach dem Spieltag). Die Spiele des Tages
 * blättert man mit ◀ ▶, so viele wie aufs Bild passen. Tipps anderer gibt der Server erst ab Anpfiff heraus.
 */
/** Spaltenbreiten der Tippübersicht in px (ohne Name); `rest` = alles außer Name und Spielen. */
const BREITE = { pos: 30, diff: 28, p: 26, g: 40, spiel: 46, rest: 30 + 28 + 26 + 40 + 24 };
function SpieleUebersicht({ stand, tag, jetzt, sicht, setSicht, ganz = false, leiste }: { leiste: ReactNode; stand: Stand; tag: WmSpieltag | null; jetzt: Date; sicht: Sicht; setSicht: (s: Sicht) => void; ganz?: boolean }) {
  const { ich } = stand;
  const alle = useMemo(() => tippsAus(stand, sicht), [stand, sicht]);
  const [proSeite, setProSeite] = useState(3);
  const [seite, setSeite] = useState(0);
  // So viele Spiele, wie neben Pos/+/-/P/G und mindestens 80 px Name in die Karte passen — aber IMMER mindestens 3 wie bei
  // Kicktipp (Betreiber 19.12.2026; am schmalen Handy wird dann der Name kürzer). Auch die letzte Seite zeigt volle 3.
  const kasten = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = kasten.current;
    if (!el) return;
    const messen = () => setProSeite(Math.max(3, Math.min(8, Math.floor((el.clientWidth - BREITE.rest + (ganz ? BREITE.diff : 0) - 80) / BREITE.spiel))));
    messen();
    const ro = new ResizeObserver(messen); ro.observe(el);
    return () => ro.disconnect();
  }, [tag?.nr, ganz]);
  const spiele = useMemo(() => [...(tag?.spiele ?? [])].sort((x, y) => (x.beginn ?? '').localeCompare(y.beginn ?? '') || x.nr - y.nr), [tag]);
  // Immer zum aktuellen Spiel springen (Betreiber 15.12.2026): das laufende (bei mehreren das früheste), sonst das zuletzt
  // begonnene; hat am Tag noch keines begonnen, die erste Seite. Springt neu, sobald ein anderes Spiel „aktuell“ wird —
  // von Hand geblättert bleibt es solange, wie es ist.
  const aktuellIdx = useMemo(() => {
    const begonnen = spiele.map((s, i) => ({ s, i })).filter(({ s }) => !tippOffen(s, jetzt));
    const laeuft = begonnen.find(({ s }) => !fertig(s));
    return (laeuft ?? begonnen[begonnen.length - 1])?.i ?? 0;
  }, [spiele, jetzt]);
  useEffect(() => { setSeite(Math.floor(aktuellIdx / proSeite)); }, [tag?.nr, ganz, aktuellIdx, proSeite]);
  if (!tag) return null;
  const seiten = Math.max(1, Math.ceil(spiele.length / proSeite));
  const s0 = Math.min(seite, seiten - 1);
  const ab = Math.max(0, Math.min(s0 * proSeite, spiele.length - proSeite));
  const sichtbar = spiele.slice(ab, ab + proSeite);
  const kz = kuerzelFuer(spiele);
  const grund = sicht === 'liga' ? stand.zeilenLiga : sicht === 'team' ? stand.zeilenTeam : stand.zeilen;
  const zeilen = tagesStand(grund, stand.spiele, tag, alle);
  const tippVon = new Map(alle.map(t => [`${t.user_id}|${t.spiel_id}`, t]));
  const zelle: CSSProperties = { padding: '9px 3px', borderTop: '1px solid var(--th-line-4)', textAlign: 'center', fontFamily: 'var(--font-jetbrains-mono)', fontSize: 13, whiteSpace: 'nowrap' };
  const kopf: CSSProperties = { ...zelle, fontFamily: font, fontSize: 13, fontWeight: 600, color: 'var(--th-text-body)', borderTop: 'none', verticalAlign: 'bottom', lineHeight: 1.5, padding: '4px 4px 8px' };
  const pfeil = (an: boolean): CSSProperties => ({ background: 'none', border: 'none', lineHeight: 0, padding: 6, cursor: an ? 'pointer' : 'default', color: an ? 'var(--th-text-strong)' : 'var(--th-line-8)' });
  // Als SVG, nicht als ◀ ▶ — iPhones malen die Zeichen sonst als bunte Emoji-Knöpfe.
  const dreieck = (rechts: boolean) => <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path d={rechts ? 'M1 1 L13 8 L1 15 Z' : 'M13 1 L1 8 L13 15 Z'} fill="currentColor" /></svg>;
  // Name nimmt den Rest, abgeschnitten mit „…“ (Breite 100 % + maxWidth 0 ist der Tabellen-Trick dafür).
  const nameZelle: CSSProperties = { width: '100%', maxWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <SichtWahl ich={ich} sicht={sicht} setSicht={setSicht} />
      <p style={{ ...leise, margin: 0 }}>Die Tipps der anderen siehst du ab dem Anpfiff des jeweiligen Spiels. Grün = genaues Ergebnis ({PUNKTE.genau}), hellgrün = richtiger Sieger ({PUNKTE.sieger}). {ganz
        ? <>Alle bisher begonnenen Spiele der WM, geöffnet beim aktuellen – mit ◀ zurückblättern. P = Punkte aus allen Spieltipps, G = gesamt (mit Vorab- und Bonuspunkten).</>
        : <>P = Punkte an diesem Spieltag, G = gesamt, +/- = Plätze gegenüber vor dem Spieltag.</>}</p>
      {leiste}
      {ganz && !spiele.length ? <div style={karte}><p style={{ ...leise, margin: 0 }}>Es hat noch kein Spiel begonnen.</p></div>
        : !zeilen.length ? <div style={karte}><p style={{ ...leise, margin: 0 }}>Hier tippt noch niemand mit.</p></div> : (
        <div ref={kasten} style={{ ...karte, padding: '6px 0 0', overflow: 'hidden' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontFamily: font, fontSize: 13, tableLayout: 'auto' }}>
            <thead>
              <tr>
                <th colSpan={ganz ? 2 : 3} style={{ ...kopf, textAlign: 'left', paddingLeft: 8 }}>
                  <button type="button" aria-label="Vorige Spiele" disabled={s0 === 0} onClick={() => setSeite(s0 - 1)} style={pfeil(s0 > 0)}>{dreieck(false)}</button>
                </th>
                {sichtbar.map(s => (
                  <th key={s.id} title={`${s.spieler_a} – ${s.spieler_b}`} style={{ ...kopf, width: BREITE.spiel, minWidth: BREITE.spiel, letterSpacing: '0.02em' }}>
                    {kz.get(s.spieler_a)}<br />{kz.get(s.spieler_b)}
                  </th>
                ))}
                <th colSpan={2} style={{ ...kopf, textAlign: 'right', paddingRight: 8 }}>
                  <button type="button" aria-label="Weitere Spiele" disabled={s0 >= seiten - 1} onClick={() => setSeite(s0 + 1)} style={pfeil(s0 < seiten - 1)}>{dreieck(true)}</button>
                </th>
              </tr>
              <tr style={{ borderBottom: '2px solid var(--th-line-8)' }}>
                <th style={{ ...kopf, paddingLeft: 8, textAlign: 'right', minWidth: BREITE.pos }}>Pos</th>
                {!ganz && <th style={{ ...kopf, minWidth: BREITE.diff }}>+/-</th>}
                <th style={{ ...kopf, ...nameZelle }}>Name</th>
                {sichtbar.map(s => {
                  const laeuft = !fertig(s) && !tippOffen(s, jetzt);
                  const zw = laeuft ? stand.live?.find(x => x[0] === s.id) : undefined;
                  // Anwurfzeit über dem Live-Ergebnis bzw. über „-:-“, solange das Spiel nicht fertig ist (Betreiber 19.12.2026).
                  const uhr = !fertig(s) && s.beginn ? new Date(s.beginn).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) : null;
                  return <th key={s.id} title={zw ? 'Zwischenstand, Spiel läuft' : undefined} style={{ ...kopf, verticalAlign: 'bottom', fontFamily: 'var(--font-jetbrains-mono)', fontSize: laeuft && !zw ? 11 : 13, color: laeuft ? 'var(--th-loss)' : 'var(--th-text-strong)', whiteSpace: 'nowrap' }}>
                    {uhr && <span title={`Anwurf ${uhr} Uhr`} style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--th-text-muted)', lineHeight: 1.3 }}>{uhr}</span>}
                    {fertig(s) ? `${s.sets_a}:${s.sets_b}` : zw ? `●${zw[1]}:${zw[2]}` : laeuft ? '● live' : '-:-'}
                  </th>;
                })}
                <th style={{ ...kopf, minWidth: BREITE.p }}>P</th>
                <th style={{ ...kopf, minWidth: BREITE.g, paddingRight: 10, fontWeight: 800, color: 'var(--th-text-strong)' }}>G</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map(z => {
                const meins = z.user_id === ich.id;
                const diff = z.vorher - z.platz;
                return (
                  <tr key={z.user_id} style={{ background: meins ? 'color-mix(in srgb, var(--th-gold) 30%, transparent)' : undefined }}>
                    <td style={{ ...zelle, fontFamily: font, textAlign: 'right', paddingLeft: 8, color: 'var(--th-text-body)' }}>{z.platz}.</td>
                    {!ganz && <td style={{ ...zelle, fontFamily: font, fontSize: 11.5, fontWeight: 700, color: diff > 0 ? 'var(--th-win)' : 'var(--th-loss)' }}>{diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : ''}</td>}
                    <td style={{ ...zelle, ...nameZelle, fontFamily: font, color: 'var(--th-text-strong)', fontWeight: meins ? 800 : 500 }}>
                      {z.name}
                      {stand.echt?.[z.user_id] && <span style={{ display: 'block', ...leise, fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>{stand.echt[z.user_id]}</span>}
                    </td>
                    {sichtbar.map(s => {
                      const t = tippVon.get(`${z.user_id}|${s.id}`);
                      const p = t && fertig(s) ? punkteSpiel(t, s) : null;
                      return <td key={s.id} style={{ ...zelle, background: p === PUNKTE.genau ? 'var(--th-win)' : p === PUNKTE.sieger ? 'color-mix(in srgb, var(--th-win) 22%, transparent)' : undefined, color: p === PUNKTE.genau ? '#fff' : 'var(--th-text-strong)', fontWeight: p ? 800 : 500 }}>{t ? `${t.sets_a}:${t.sets_b}` : ''}</td>;
                    })}
                    <td style={{ ...zelle, fontFamily: font, color: 'var(--th-text-body)' }}>{z.punkteTag}</td>
                    <td style={{ ...zelle, fontFamily: font, fontSize: 17, fontWeight: 800, color: 'var(--th-text-strong)', paddingRight: 10 }}>{z.gesamt}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {seiten > 1 && <p style={{ ...leise, fontSize: 11.5, margin: 0, padding: '8px 12px', textAlign: 'center' }}>Spiele {ab + 1}–{Math.min(spiele.length, ab + proSeite)} von {spiele.length}</p>}
        </div>
      )}
    </div>
  );
}

// ── Vorab & Bonus ─────────────────────────────────────────

function Vorab({ spiele, vorab, setVorab, ich, jetzt, weiter }: { spiele: WmSpiel[]; vorab: WmVorab | null; setVorab: (v: WmVorab) => void; ich: string; jetzt: Date; weiter: () => void }) {
  const offen = vorabOffen(jetzt, spiele);
  const schluss = vorabSchluss(spiele);
  const dOffen = deutscherOffen(jetzt, spiele), dSchluss = deutscherSchluss(spiele), dSpieler = deutscherSchlussSpieler(spiele);
  // Nachtrag (Migration 0086): nach dem Vorab-Schluss bis zur 2. Runde nur noch leere Felder (gespeicherter Stand).
  const nach = nachtragOffen(jetzt, spiele), nSchluss = nachtragSchluss(spiele), nFrei = nachtragFrei(vorab);
  const bearbeitbar = offen || nach;
  const nZu = (feld: boolean) => nach && !feld;
  const nochFrei = nFrei.hf.some(Boolean) || nFrei.finale.some(Boolean) || nFrei.weltmeister || nFrei.n180 || nFrei.neun_darter || nFrei.bester_deutscher;
  const leer: WmVorab = { user_id: ich, vf: [], hf: Array(4).fill(''), finale: ['', ''], weltmeister: '', n180: null, neun_darter: null, bester_deutscher: '' };
  const [v, setV] = useState<WmVorab>(() => vorab ? { ...leer, ...vorab, vf: [], hf: fuellen(vorab.hf, 4), finale: fuellen(vorab.finale, 2) } : leer);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const namen = useMemo(() => [...new Set(spiele.flatMap(s => [s.spieler_a, s.spieler_b]))].sort((a, b) => a.localeCompare(b, 'de')), [spiele]);
  const ergebnis = vorab && !offen ? punkteVorab(vorab, spiele) : null;

  async function speichern() {
    if (!supabase) return;
    const doppelt = (l: string[]) => { const x = l.map(n => n.trim().toLowerCase()).filter(Boolean); return x.length !== new Set(x).size; };
    if (doppelt(v.hf) || doppelt(v.finale)) { setMsg({ ok: false, text: 'Ein Spieler steht in einer Runde doppelt.' }); return; }
    const zeile = {
      user_id: ich, vf: [], hf: v.hf.map(s => s.trim()).filter(Boolean), finale: v.finale.map(s => s.trim()).filter(Boolean),
      weltmeister: v.weltmeister?.trim() || null, n180: v.n180, neun_darter: v.neun_darter, bester_deutscher: v.bester_deutscher?.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('wm_vorab').upsert(zeile);
    if (error) { setMsg({ ok: false, text: /row-level|policy/i.test(error.message) ? 'Die Vorab-Tipps sind gesperrt.' : error.message }); return; }
    setVorab(zeile as WmVorab); setMsg({ ok: true, text: vorabVollstaendig(zeile as WmVorab, offen && !dOffen) ? 'Gespeichert ✓' : `Gespeichert ✓ – es fehlen noch Felder, du kannst sie bis ${offen ? 'zum Anpfiff' : 'zur 2. Runde'} ergänzen.` });
  }

  // Aufbauende Auswahl (Betreiber 09.12.2026, Klick-Umfrage; Viertelfinale gestrichen): HF aus allen Spielern,
  // Finale aus den HF-Tipps, Weltmeister aus den Finalisten. Fällt jemand weiter vorn heraus, wird er dahinter geleert.
  const aufraeumen = (o: WmVorab): WmVorab => {
    const drin = (l: string[], erlaubt: string[]) => l.map(n => (n && erlaubt.includes(n) ? n : ''));
    const hf = o.hf, finale = drin(o.finale, hf);
    return { ...o, hf, finale, weltmeister: o.weltmeister && finale.includes(o.weltmeister) ? o.weltmeister : '' };
  };
  const setL = (k: 'hf' | 'finale', i: number, x: string) => setV(o => { const l = [...o[k]]; l[i] = x; return aufraeumen({ ...o, [k]: l }); });
  const auswahl = (liste: string[], wert: string, optionen: string[], aendern: (x: string) => void, ph: string, leerText: string, zu = false) => {
    const frei = optionen.filter(n => n && (n === wert || !liste.includes(n)));
    return (
      <select value={wert} disabled={!bearbeitbar || zu || !frei.length} onChange={e => aendern(e.target.value)} style={eingabe} aria-label={ph}>
        <option value="">{frei.length ? `${ph} wählen …` : leerText}</option>
        {wert && !frei.includes(wert) && <option value={wert}>{wert}</option>}
        {frei.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
    );
  };
  const hfGewaehlt = v.hf.filter(Boolean), finaleGewaehlt = v.finale.filter(Boolean);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {offen ? (
        <div style={{ ...karte, borderColor: 'var(--th-accent)' }}>
          <div style={{ fontFamily: font, fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)' }}>Zuerst deine Vorab-Tipps</div>
          {vorabVerlaengert(spiele) && <p style={{ margin: '6px 0 0', fontSize: 13.5, fontWeight: 700, color: 'var(--th-accent)' }}>Vortipps verlängert bis zum Beginn des Spiels von {VORAB_BIS_SPIELER}.</p>}
          <p style={{ ...leise, margin: '4px 0 0' }}>Wer kommt ins Halbfinale, wer wird Weltmeister, dazu drei Bonusfragen. Abgabe bis {tagText(schluss)} um {zeitText(schluss)} Uhr – <strong>{restText(schluss, jetzt)}</strong>. Bis dahin kannst du alles ändern. Danach geht’s zu den Spielen.</p>
        </div>
      ) : nach && nochFrei ? (
        <div style={{ ...karte, borderColor: 'var(--th-accent)' }}>
          <div style={{ fontFamily: font, fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)' }}>Später eingestiegen? Vorab-Tipps nachtragen</div>
          <p style={{ ...leise, margin: '4px 0 0' }}>Leere Felder kannst du noch bis {tagText(nSchluss)} um {zeitText(nSchluss)} Uhr füllen (Anpfiff der 2. Runde) – <strong>{restText(nSchluss, jetzt)}</strong>. Was du schon getippt hast, bleibt, wie es ist. Gewertet wird ganz normal.</p>
        </div>
      ) : <p style={{ ...leise, margin: 0 }}>Die WM läuft – die Vorab-Tipps sind gesperrt.</p>}
      <Block titel={`Halbfinalisten · je ${PUNKTE.hf} Punkte`}>
        {v.hf.map((n, i) => <div key={i}>{auswahl(v.hf, n, namen, x => setL('hf', i, x), `Halbfinalist ${i + 1}`, 'Noch kein Spielplan', nZu(nFrei.hf[i]))}</div>)}
      </Block>
      <Block titel={`Finalisten · je ${PUNKTE.finale} Punkte`}>
        <p style={{ ...leise, margin: 0 }}>Aus deinen Halbfinalisten.</p>
        {v.finale.map((n, i) => <div key={i}>{auswahl(v.finale, n, hfGewaehlt, x => setL('finale', i, x), `Finalist ${i + 1}`, 'Erst die Halbfinalisten wählen', nZu(nFrei.finale[i]))}</div>)}
      </Block>
      <Block titel={`Weltmeister · ${PUNKTE.weltmeister} Punkte`}>{auswahl([], v.weltmeister ?? '', finaleGewaehlt, x => setV(o => ({ ...o, weltmeister: x })), 'Weltmeister', 'Erst die Finalisten wählen', nZu(nFrei.weltmeister))}</Block>
      <Block titel={`Bonusfragen`}>
        <label style={leise}>Wie viele 180er fallen im ganzen Turnier? <span style={{ color: 'var(--th-text-faint)' }}>(am nächsten dran {PUNKTE.n180[0]}, Platz 2 und 3 je {PUNKTE.n180[1]} – in jeder Wertung eigens: im Team, in der Liga und MDU-weit)</span>
          <input type="number" min={0} inputMode="numeric" value={v.n180 ?? ''} disabled={!bearbeitbar || nZu(nFrei.n180)} onChange={e => setV(o => ({ ...o, n180: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) }))} style={{ ...eingabe, marginTop: 6 }} />
        </label>
        <div style={leise}>Gibt es einen Neun-Darter? <span style={{ color: 'var(--th-text-faint)' }}>({PUNKTE.neunDarter} Punkte)</span>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {([[true, 'Ja'], [false, 'Nein']] as [boolean, string][]).map(([w, t]) => <button key={t} type="button" disabled={!bearbeitbar || nZu(nFrei.neun_darter)} onClick={() => setV(o => ({ ...o, neun_darter: w }))} style={{ ...chip, ...(v.neun_darter === w ? chipAn : {}) }}>{t}</button>)}
          </div>
        </div>
        <label style={leise}>Welcher deutsche Spieler kommt am weitesten? <span style={{ color: 'var(--th-text-faint)' }}>({PUNKTE.besterDeutscher} Punkte)</span>
          <div style={{ marginTop: 6 }}>{auswahl([], v.bester_deutscher ?? '', WM_DEUTSCHE, x => setV(o => ({ ...o, bester_deutscher: x })), 'Deutschen Spieler', 'Keine Auswahl', offen ? !dOffen : nZu(nFrei.bester_deutscher))}</div>
          {offen && dSchluss !== schluss && <span style={{ display: 'block', marginTop: 4, fontSize: 12 }}>{dOffen
            ? <>Diese Frage schließt schon mit dem Anpfiff{dSpieler ? ` von ${dSpieler}` : ''} am {tagText(dSchluss)} um {zeitText(dSchluss)} Uhr.</>
            : <>Gesperrt: {dSpieler ?? 'Ein deutscher Spieler'} hat schon gespielt.</>}</span>}
        </label>
      </Block>
      {(offen || (nach && (nochFrei || msg))) && <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {(offen || nochFrei) && <button type="button" onClick={speichern} style={{ ...knopf(true), border: 'none', cursor: 'pointer' }}>{offen ? 'Vorab-Tipps speichern' : 'Nachtrag speichern'}</button>}
        {msg && <span style={{ ...leise, color: msg.ok ? 'var(--th-win)' : 'var(--th-loss)', fontWeight: 700 }}>{msg.text}</span>}
      </div>}
      {bearbeitbar && msg?.ok && <button type="button" onClick={weiter} style={{ ...knopf(false), cursor: 'pointer', alignSelf: 'flex-start' }}>Weiter zu den Spielen ›</button>}
      {ergebnis && <div style={karte}><span style={leise}>Bisher aus Vorab-Tipps: </span><strong style={{ fontFamily: font }}>{ergebnis.summe} Punkte</strong> <span style={leise}>(HF {ergebnis.hf} · Finale {ergebnis.finale} · Weltmeister {ergebnis.weltmeister}; Bonusfragen kommen am Ende dazu)</span></div>}
    </div>
  );
}
const fuellen = (l: string[], n: number) => [...l, ...Array(Math.max(0, n - l.length)).fill('')].slice(0, n);
function Block({ titel, children }: { titel: string; children: React.ReactNode }) {
  return <div style={{ ...karte, display: 'flex', flexDirection: 'column', gap: 8 }}><div style={{ fontFamily: font, fontWeight: 800, fontSize: 13, color: 'var(--th-text-strong)' }}>{titel}</div>{children}</div>;
}

// ── Rangliste ─────────────────────────────────────────────

/** Zweite Zeile der Gesamtwertung (Betreiber 13.12.2026: „Spiele 37“ las sich wie eine Anzahl). */
const zusammensetzung = (z: WmZeile) => [
  `${z.genau}× genau`,
  `${z.sieger - z.genau}× richtiger Sieger`,
  z.vorab ? `+${z.vorab} Halbfinale/Finale/Weltmeister` : '',
  z.bonus ? `+${z.bonus} Bonusfragen` : '',
].filter(Boolean).join(' · ');

function Rangliste({ stand, tag, teilnahme, leiste }: { leiste: ReactNode; stand: Stand; tag: WmSpieltag | null; teilnahme: Teilnahme | null }) {
  const { ich } = stand;
  const [sicht, setSicht] = useState<Sicht>(ich.teamId ? 'team' : 'gesamt');
  const [art, setArt] = useState<'gesamt' | 'tag'>('gesamt');
  const alle = useMemo(() => tippsAus(stand, sicht), [stand, sicht]);
  // Gesamtwertung: Liga/Team kommen fertig vom Server (180er-Frage dort je Gruppe neu vergeben); Spieltag: nur Spielpunkte, Ausschnitt reicht.
  const liste = art === 'tag' && tag ? filtern(spieltagZeilen(basis(stand, sicht), tag.spiele, alle), sicht, ich)
    : sicht === 'liga' ? stand.zeilenLiga : sicht === 'team' ? stand.zeilenTeam : stand.zeilen;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setArt('gesamt')} style={{ ...chip, ...(art === 'gesamt' ? chipAn : {}) }}>Gesamtwertung</button>
        <button type="button" onClick={() => setArt('tag')} disabled={!tag} style={{ ...chip, ...(art === 'tag' ? chipAn : {}) }}>Spieltagssieger{tag ? ` · ${tag.nr}. Spieltag` : ''}</button>
      </div>
      <SichtWahl ich={ich} sicht={sicht} setSicht={setSicht} />
      <p style={{ ...leise, margin: 0 }}>{art === 'tag'
        ? 'Nur die Spiele dieses Spieltags (oben umschalten). Gleichstand: mehr genaue Ergebnisse, dann mehr richtige Sieger.'
        : `${stand.teilnehmer} tippen mit. Punkte je Spiel: genaues Ergebnis ${PUNKTE.genau}, richtiger Sieger ${PUNKTE.sieger}. Halbfinale, Finale und Weltmeister aus den Vorab-Tipps zählen, sobald die Runde erreicht ist; die Bonusfragen (180er, Neun-Darter, bester Deutscher), sobald sie feststehen. Gleichstand: mehr genaue Ergebnisse, dann mehr richtige Sieger.`}</p>
      {sicht === 'team' && <p style={{ ...leise, margin: 0 }}>{WM_TEAM_HINWEIS}</p>}
      {sicht !== 'team' && teilnahme?.nurTeam && <p style={{ ...leise, margin: 0, color: 'var(--th-text-strong)' }}>Du spielst nur im Team mit – hier tauchst du deshalb nicht auf.</p>}
      {leiste}
      {!liste.length ? <p style={leise}>{art === 'tag' ? 'Für diesen Spieltag gibt es noch keine gewerteten Tipps.' : 'Hier tippt noch niemand.'}</p> : (
        <div style={{ ...karte, padding: 0, overflow: 'hidden' }}>
          {liste.map(z => (
            <div key={z.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderTop: '1px solid var(--th-line-4)', background: z.user_id === ich.id ? 'var(--th-accent-a07)' : undefined, fontFamily: font, fontSize: 13.5 }}>
              <span style={{ width: 26, textAlign: 'right', fontWeight: 800, color: 'var(--th-text-muted)' }}>{art === 'tag' && z.platz === 1 && z.punkte > 0 ? '👑' : `${z.platz}.`}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 700, color: 'var(--th-text-strong)' }}>{z.name}</span>
                {stand.echt?.[z.user_id] && <span style={{ ...leise, fontSize: 11 }}> ({stand.echt[z.user_id]})</span>}
                {sicht !== 'team' && z.teamId && !stand.echt?.[z.user_id] && <span style={{ ...leise, fontSize: 11.5 }}> · {team27(z.teamId)?.name ?? ''}</span>}
                <span style={{ display: 'block', ...leise, fontSize: 11 }}>{art === 'tag' ? `${z.genau}× genau · ${z.sieger}× richtiger Sieger` : zusammensetzung(z)}</span>
              </span>
              <strong style={{ fontSize: 16, color: 'var(--th-text-strong)' }}>{z.punkte}</strong>
            </div>
          ))}
        </div>
      )}
      {teilnahme && <TeilnahmeWahl t={teilnahme} />}
    </div>
  );
}

// ── Regeln & Preise ───────────────────────────────────────

/** Preise (Betreiber 09.12.2026): KEIN Einsatz, KEINE Sachpreise über die Plattform — die MDU hat kein Geld dafür, und mit Einsatz
 *  und Ausschüttung wäre es eine Sportwette. Die MDU bietet übergreifend NUR die Gesamtwertung mit der Krönung des WM-Tippkönigs;
 *  was eine Mannschaft intern ausmacht, ist ihre Sache (Filter „Team“ in der Rangliste), die Plattform sammelt/verwaltet dafür nichts. */
export const WM_PREISE: string[] = [
  'Den Titel „WM-Tippkönig 2027“ – vergeben nach der Gesamtwertung über die ganze MDU',
  'Einen Ehrenplatz in den News',
]
export const WM_TEAM_HINWEIS = 'Mannschaftsintern könnt ihr ausmachen, was ihr wollt – in der Rangliste filtert ihr dafür auf euer Team. Das läuft aber komplett unter euch: Über die Plattform wird dafür nichts gesammelt, verwaltet oder ausgezahlt.';

type Teilnahme = {
  team: boolean; nurTeam: boolean | null; hatZeile: boolean; tippname: string | null; tippnameAn: boolean; offen: boolean;
  speichern: (patch: { nur_team?: boolean; tippname?: string | null }) => Promise<string | null>;
};

/** Tippname prüfen: leer = keiner (Kontoname), sonst 2–24 Zeichen. */
function tippnamePruefen(roh: string): { wert: string | null; fehler?: string } {
  const w = roh.trim().replace(/\s+/g, ' ');
  if (!w) return { wert: null };
  if (w.length < 2 || w.length > 24) return { wert: null, fehler: 'Der Tippname braucht 2 bis 24 Zeichen.' };
  return { wert: w };
}

/** Teilnahme „Gesamtranking + Team“ / „nur im Team“ (Betreiber 09.12.2026) und freiwilliger Tippname (10.12.2026):
 *  als Startfrage und als Einstellung in Rangliste/Regeln. Beides bis zum Ende der Vorab-Tipps änderbar. */
function TeilnahmeWahl({ t, start = false, ueberspringen }: { t: Teilnahme; start?: boolean; ueberspringen?: () => void }) {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [name, setName] = useState(t.tippname ?? '');
  const geaendert = (name.trim() || null) !== (t.tippname ?? null);
  const speichern = async (patch: { nur_team?: boolean }, mitName: boolean) => {
    const n = tippnamePruefen(name);
    if (mitName && n.fehler) { setFehler(n.fehler); return; }
    setLaeuft(true);
    setFehler(await t.speichern({ ...patch, ...(mitName && t.tippnameAn ? { tippname: n.wert } : {}) }));
    setLaeuft(false);
  };
  const optionen: [boolean, string, string][] = [
    [false, 'Gesamtranking + Team', 'Du zählst MDU-weit, in deiner Liga und in deinem Team – und kannst WM-Tippkönig werden.'],
    [true, 'Nur im Team', 'Du tauchst nur in der Rangliste und Tippübersicht deines Teams auf, für alle anderen bist du unsichtbar.'],
  ];
  const titel = start ? (t.team ? 'Wo willst du mitspielen?' : 'Willst du unter einem Tippnamen mitspielen?') : (t.team ? 'Deine Teilnahme' : 'Dein Tippname');
  return (
    <div style={{ ...karte, display: 'flex', flexDirection: 'column', gap: 10, ...(start ? { borderColor: 'var(--th-accent)' } : {}) }}>
      <div style={{ fontFamily: font, fontWeight: 800, fontSize: start ? 17 : 14, color: 'var(--th-text-strong)' }}>{titel}</div>
      {t.tippnameAn && <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontFamily: font, fontSize: 13, fontWeight: 700, color: 'var(--th-text-strong)' }}>
        Tippname (freiwillig)
        <span style={{ display: 'flex', gap: 8 }}>
          <input value={name} onChange={e => { setName(e.target.value); setFehler(null); }} maxLength={24} disabled={!t.offen || laeuft} placeholder="z. B. Bull's Eye Bernd" style={{ ...eingabe, flex: 1 }} />
          {!start && t.offen && <button type="button" disabled={laeuft || !geaendert} onClick={() => void speichern({}, true)} style={{ ...knopf(true), border: 'none', cursor: geaendert ? 'pointer' : 'default', opacity: geaendert ? 1 : 0.5 }}>Speichern</button>}
        </span>
        <span style={{ ...leise, fontSize: 12, fontWeight: 400 }}>Steht in allen Ranglisten und in der Tippübersicht statt deines Namens – auch für dein Team. Leer lassen = Vorname und erster Buchstabe des Nachnamens, z. B. „Andreas S.“. Die Ligaleitung sieht, wer dahintersteckt.</span>
      </label>}
      {t.team && optionen.map(([wert, ti, text]) => {
        const an = t.nurTeam === wert || (!start && t.nurTeam === null && !wert);
        return (
          <button key={ti} type="button" disabled={laeuft || !t.offen} onClick={() => void speichern({ nur_team: wert }, start)}
            style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 10, cursor: t.offen ? 'pointer' : 'default', fontFamily: font, background: an ? 'var(--th-accent-a07)' : 'var(--th-bg-card)', border: `1.5px solid ${an ? 'var(--th-accent)' : 'var(--th-line-8)'}` }}>
            <span style={{ display: 'block', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)' }}>{an ? '● ' : '○ '}{ti}</span>
            <span style={{ display: 'block', ...leise, fontSize: 12.5, marginTop: 2 }}>{text}</span>
          </button>
        );
      })}
      {start && !t.team && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" disabled={laeuft || !name.trim()} onClick={() => void speichern({}, true)} style={{ ...knopf(true), border: 'none', cursor: 'pointer', opacity: name.trim() ? 1 : 0.5 }}>Tippnamen speichern</button>
        <button type="button" onClick={ueberspringen} style={{ ...knopf(false), cursor: 'pointer', background: 'transparent' }}>Ohne Tippnamen weiter</button>
      </div>}
      {fehler && <p role="alert" style={{ margin: 0, fontFamily: font, fontSize: 12.5, color: 'var(--th-loss)' }}>{fehler}</p>}
      <p style={{ ...leise, margin: 0, fontSize: 12 }}>{t.offen ? 'Ändern kannst du das bis zum Ende der Vorab-Tipps, danach steht es fest.' : 'Seit dem Ende der Vorab-Tipps steht das fest.'}</p>
    </div>
  );
}

/** Startfrage (Betreiber 10.12.2026): nur noch „Wie heißt du?“ (Tippname, überspringbar). Den Schritt „Wo willst du mitspielen?“
 *  hat der Betreiber am selben Tag gestrichen — alle zählen überall, „Nur im Team“ gibt es unter Regeln/Rangliste (TeilnahmeWahl). */
function StartFrage({ t, mitName, ueberspringen }: { t: Teilnahme; mitName: boolean; ueberspringen: () => void }) {
  const [schritt, setSchritt] = useState<'name' | 'teilnahme'>(mitName ? 'name' : 'teilnahme');
  const [name, setName] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  // „Wo willst du mitspielen?“ fragt der Start nicht mehr (Betreiber 10.12.2026): alle zählen überall, „Nur im Team“ unter Regeln.
  const teilnahmeFehlt = false;
  const speichern = async (patch: { nur_team?: boolean; tippname?: string | null }) => {
    setLaeuft(true); const f = await t.speichern(patch); setFehler(f); setLaeuft(false);
    if (f && /Tippnamen/.test(f)) setSchritt('name');
  };
  const weiter = async () => {
    const n = tippnamePruefen(name);
    if (n.fehler) { setFehler(n.fehler); return; }
    if (!n.wert) { ueberspringen(); setSchritt('teilnahme'); return; }
    if (teilnahmeFehlt) { setFehler(null); setSchritt('teilnahme'); return; }
    await speichern({ tippname: n.wert });
  };
  const optionen: [boolean, string, string][] = [
    [false, 'Gesamtranking + Team', 'Du zählst MDU-weit, in deiner Liga und in deinem Team – und kannst WM-Tippkönig werden.'],
    [true, 'Nur im Team', 'Du tauchst nur in der Rangliste und Tippübersicht deines Teams auf, für alle anderen bist du unsichtbar.'],
  ];
  return (
    <div style={{ ...karte, display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--th-accent)' }}>
      {schritt === 'name' ? <>
        <div style={{ fontFamily: font, fontWeight: 800, fontSize: 17, color: 'var(--th-text-strong)' }}>Wie heißt du?</div>
        <p style={{ ...leise, margin: 0, fontSize: 13 }}>Gib dir einen Tippnamen – der steht dann in allen Ranglisten und in der Tippübersicht statt deines Namens, auch für dein Team. Freiwillig: Ohne Tippnamen stehst du mit Vorname und erstem Buchstaben des Nachnamens drin, z. B. „Andreas S.“.</p>
        <input value={name} onChange={e => { setName(e.target.value); setFehler(null); }} maxLength={24} autoFocus placeholder="z. B. Bull's Eye Bernd" style={eingabe}
          onKeyDown={e => { if (e.key === 'Enter') void weiter(); }} />
        {fehler && <p role="alert" style={{ margin: 0, fontFamily: font, fontSize: 12.5, color: 'var(--th-loss)' }}>{fehler}</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" disabled={laeuft || !name.trim()} onClick={() => void weiter()} style={{ ...knopf(true), border: 'none', cursor: 'pointer', opacity: name.trim() ? 1 : 0.5 }}>Weiter</button>
          <button type="button" disabled={laeuft} onClick={() => { setName(''); ueberspringen(); setSchritt('teilnahme'); }} style={{ ...knopf(false), cursor: 'pointer', background: 'transparent' }}>Ohne Tippnamen weiter</button>
        </div>
        <p style={{ ...leise, margin: 0, fontSize: 12 }}>2 bis 24 Zeichen. Die Ligaleitung sieht, wer dahintersteckt. Ändern kannst du ihn bis zum Ende der Vorab-Tipps unter „Regeln“.</p>
      </> : <>
        <div style={{ fontFamily: font, fontWeight: 800, fontSize: 17, color: 'var(--th-text-strong)' }}>Wo willst du mitspielen?</div>
        {name.trim() && <p style={{ ...leise, margin: 0, fontSize: 13 }}>Dein Tippname: <strong style={{ color: 'var(--th-text-strong)' }}>{name.trim()}</strong> · <button type="button" onClick={() => setSchritt('name')} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--th-accent)', cursor: 'pointer', fontFamily: font, fontSize: 13 }}>ändern</button></p>}
        {optionen.map(([wert, ti, text]) => (
          <button key={ti} type="button" disabled={laeuft} onClick={() => void speichern({ nur_team: wert, ...(name.trim() ? { tippname: tippnamePruefen(name).wert } : {}) })}
            style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 10, cursor: 'pointer', fontFamily: font, background: 'var(--th-bg-card)', border: '1.5px solid var(--th-line-8)' }}>
            <span style={{ display: 'block', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)' }}>○ {ti}</span>
            <span style={{ display: 'block', ...leise, fontSize: 12.5, marginTop: 2 }}>{text}</span>
          </button>
        ))}
        {fehler && <p role="alert" style={{ margin: 0, fontFamily: font, fontSize: 12.5, color: 'var(--th-loss)' }}>{fehler}</p>}
        <p style={{ ...leise, margin: 0, fontSize: 12 }}>Ändern kannst du das bis zum Ende der Vorab-Tipps, danach steht es fest.</p>
      </>}
    </div>
  );
}

function Regeln({ teilnahme }: { teilnahme: Teilnahme | null }) {
  const zeile = (a: string, b: string) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: '1px solid var(--th-line-4)' }}><span>{a}</span><strong>{b}</strong></div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontFamily: font, fontSize: 13.5, color: 'var(--th-text-body)', lineHeight: 1.55 }}>
      <div style={karte}>
        <div style={{ fontWeight: 800, marginBottom: 6, color: 'var(--th-text-strong)' }}>Jedes Spiel</div>
        {zeile('Richtiger Sieger', `${PUNKTE.sieger} Punkte`)}
        {zeile('Genaues Ergebnis (z. B. 3:1)', `${PUNKTE.genau} Punkte`)}
        <p style={{ ...leise, margin: '8px 0 0' }}>Tippen bis zum Spielbeginn. Ein genaues Ergebnis ist zugleich die richtige Satzdifferenz – deshalb keine eigene Stufe dafür.</p>
      </div>
      <div style={karte}>
        <div style={{ fontWeight: 800, marginBottom: 6, color: 'var(--th-text-strong)' }}>Vorab bis zum Beginn des Spiels von {VORAB_BIS_SPIELER}</div>
        {zeile('je richtiger Halbfinalist', `${PUNKTE.hf} Punkte`)}
        {zeile('je richtiger Finalist', `${PUNKTE.finale} Punkte`)}
        {zeile('Weltmeister', `${PUNKTE.weltmeister} Punkte`)}
        {zeile('Anzahl 180er: am nächsten dran', `${PUNKTE.n180[0]} Punkte`)}
        {zeile('Anzahl 180er: Platz 2 und 3', `je ${PUNKTE.n180[1]} Punkte`)}
        <p style={{ ...leise, margin: '6px 0 0' }}>Wer bei den 180ern am nächsten dran ist, wird in jeder Wertung eigens ermittelt – im Team, in der Liga und MDU-weit.</p>
        {zeile('Neun-Darter ja/nein', `${PUNKTE.neunDarter} Punkte`)}
        {zeile('Bester Deutscher', `${PUNKTE.besterDeutscher} Punkte`)}
      </div>
      <div style={karte}>
        <div style={{ fontWeight: 800, marginBottom: 6, color: 'var(--th-text-strong)' }}>Wertungen und Preise</div>
        <p style={{ margin: 0 }}>Die MDU bietet eine Gesamtwertung über alle Tipper. Mitmachen ist kostenlos, es geht um die Ehre:</p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>{WM_PREISE.map(p => <li key={p}>{p}</li>)}</ul>
        <p style={{ margin: '10px 0 0' }}>{WM_TEAM_HINWEIS}</p>
        <p style={{ ...leise, margin: '8px 0 0' }}>Die Rangliste lässt sich auch auf deine Liga oder dein Team filtern – mit einem Tipp zählst du überall mit. Wer lieber nur im Team mitspielt, kann das wählen (bis zum Ende der Vorab-Tipps) und taucht dann in Gesamt- und Liga-Wertung nicht auf. Bei Gleichstand zählen mehr genaue Ergebnisse, dann mehr richtige Sieger.</p>
      </div>
      {teilnahme && <TeilnahmeWahl t={teilnahme} />}
      <p style={{ ...leise, margin: 0 }}>Die Runden: {RUNDEN.map(r => r.name).join(' · ')}.</p>
    </div>
  );
}

const chip: CSSProperties = { padding: '8px 14px', borderRadius: 8, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: font, fontWeight: 700, fontSize: 13, background: 'var(--th-bg-card)', color: 'var(--th-text-body)', border: '1px solid var(--th-line-8)' };
const chipAn: CSSProperties = { background: 'var(--th-accent)', color: '#fff', borderColor: 'var(--th-accent)' };
const eingabe: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, fontSize: 16, fontFamily: font, color: 'var(--th-text-strong)', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)' };
const knopf = (voll: boolean): CSSProperties => ({ display: 'inline-block', padding: '10px 18px', borderRadius: 8, textDecoration: 'none', fontFamily: font, fontWeight: 800, fontSize: 13.5, background: voll ? 'var(--th-accent)' : 'transparent', color: voll ? '#fff' : 'var(--th-accent)', border: voll ? 'none' : '1.5px solid var(--th-accent)' });
