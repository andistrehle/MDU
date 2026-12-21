'use client';

// ============================================================
// Team Manager → Statistiken (/mein-team/statistik), Betreiber 30.10.2026
// ============================================================
// Vier Reiter, alle für das ganze Team sichtbar:
//   • Teilnahme — Spieler × vergangene Termine. Grundlage ist die Zu-/Absage;
//     steht jemand im Spielbericht, wird unterschieden: zugesagt UND gespielt
//     zählt er als gespielt (auch ohne Zusage). Teilnahme = zugesagt oder gespielt.
//   • Spielberichte — je Spieler aus den Berichten (/api/team-statistik/detail):
//     Einsätze, Einzel, Doppel, Legs, 180er, 171er, High Finishes, Short Legs.
//   • Doppel (Betreiber 21.12.2026) — Paarungen des Teams: häufigstes und
//     erfolgreichstes Doppel, alle Paarungen, Doppel-Bilanz je Spieler
//     (Rechnung lib/doppel-statistik.ts).
//   • Aufgaben — erledigte Aufgaben je Bezeichnung, wer sie wie oft übernommen hat.
// Filter: Terminart (MDU-Spiel, andere Spiele, Training, Event, Sonstiges),
// Zeitraum (Saison, Hin-/Rückrunde, letzte 30 Tage), Heim/Auswärts.
// Eigene Symbole (keine Emojis, nicht SpielerPlus).
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { zusagenFreigeschaltet } from '@/lib/features';
import { mitAnmeldung } from '@/lib/auth/mit-anmeldung';
import { NEUE_SAISON, alleBegegnungen27, team27 } from '@/lib/data/saison-2027';
import { ladeKader, type KaderOption } from '@/lib/supabase/season-teams';
import { ladeZusagen, ladeAufgaben, type Zusage, type Aufgabe } from '@/lib/supabase/zusagen';
import { ladeTermine, terminKey, terminTitel, type TeamTermin } from '@/lib/supabase/termine';
import type { SpielStat } from '@/lib/team-statistik';
import { doppelPaare, doppelJeSpieler, haeufigstesDoppel, erfolgreichstesDoppel, quote, DOPPEL_MIN, type DoppelPaar } from '@/lib/doppel-statistik';
import { MemberShell, Notice, Muted, LoginLink } from './member-area';
import { karte } from './zusagen-ui';
import { Icon } from './icon';
import { ZurueckLink } from './zurueck-link';
import { profilPfad, spieltagPfad } from '@/lib/spieltag';
import { TeamManagerFehlt } from '@/components/mdu/team-manager-fehlt';

type Typ = 'mdu' | 'spiel' | 'training' | 'event' | 'sonstiges';
const TYPEN: { typ: Typ; name: string; mehrzahl: string; kurz: string }[] = [
  { typ: 'mdu', name: 'MDU-Spiel', mehrzahl: 'MDU-Spiele', kurz: 'Liga' },
  { typ: 'spiel', name: 'anderes Spiel', mehrzahl: 'andere Spiele', kurz: 'Spiel' },
  { typ: 'training', name: 'Training', mehrzahl: 'Trainings', kurz: 'Train.' },
  { typ: 'event', name: 'Event', mehrzahl: 'Events', kurz: 'Event' },
  { typ: 'sonstiges', name: 'Sonstiges', mehrzahl: 'Sonstige', kurz: 'Sonst.' },
];
type Zeitraum = 'saison' | 'hin' | 'rueck' | '30';
type Ort = 'alle' | 'heim' | 'aus';
type Reiter = 'teilnahme' | 'berichte' | 'doppel' | 'aufgaben';

export interface Termin { key: string; datum: string; typ: Typ; heim: boolean | null; titel: string; half: 'hin' | 'rueck' }

/** Alle VERGANGENEN Termine eines Teams (MDU + eigene, heute eingeschlossen), neueste zuerst. */
export function baueTermine(teamId: string, termine: TeamTermin[]): Termin[] {
  const h = heuteIso();
  const eigene = alleBegegnungen27().filter(b => b.home === teamId || b.away === teamId);
  const rueckStart = eigene.filter(b => b.half === 'rueck').map(b => b.fri).sort()[0] ?? '9999';
  const mdu: Termin[] = eigene.filter(b => !b.terminOffen).map(b => { // verlegt ohne Termin: (noch) kein Termin gewesen
    const heim = b.home === teamId, gegner = heim ? b.away : b.home;
    return { key: b.key, datum: b.termin?.datum ?? b.fri, typ: 'mdu', heim, titel: `${heim ? 'gegen' : 'bei'} ${team27(gegner)?.name ?? gegner}`, half: b.half };
  });
  const ext: Termin[] = termine.map(t => ({
    key: terminKey(t.id), datum: t.event_date, typ: (t.kind === 'spiel' ? 'spiel' : t.kind) as Typ,
    heim: t.kind === 'spiel' ? t.is_home : null, titel: terminTitel(t), half: t.event_date >= rueckStart ? 'rueck' : 'hin',
  }));
  return [...mdu, ...ext].filter(t => t.datum <= h).sort((a, b) => b.datum.localeCompare(a.datum));
}

const heuteIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const tagMonat = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const minusTage = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const prozent = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// ── Teilnahme-Symbole ──────────────────────────────────────

type Stand = 'dabei' | 'zugesagt' | 'abgesagt' | 'unsicher' | 'offen';
const GRUEN = '#16A34A', ROT = '#DC2626', GOLD = '#D97706';
const STAND_TEXT: Record<Stand, string> = {
  dabei: 'Zugesagt und gespielt', zugesagt: 'Zugesagt',
  abgesagt: 'Abgesagt', unsicher: 'Unsicher', offen: 'Keine Antwort',
};

// Feine Linien-Daumen (Betreiber, 30.10.2026: Stil „J“ — lean, keine Emojis/Comic).
const DAUMEN_HOCH = <><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></>;
const DAUMEN_RUNTER = <><path d="M17 14V2" /><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" /></>;

export function TeilnahmeSymbol({ s, size = 20 }: { s: Stand; size?: number }) {
  const linie = (farbe: string, fuellung = 'none') => ({ fill: fuellung, stroke: farbe, strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={STAND_TEXT[s]}>
      <title>{STAND_TEXT[s]}</title>
      {s === 'dabei' && <><g {...linie(GRUEN, `${GRUEN}33`)}>{DAUMEN_HOCH}</g><circle cx={20} cy={4} r={3} fill={GRUEN} /></>}
      {s === 'zugesagt' && <g {...linie(GRUEN)}>{DAUMEN_HOCH}</g>}
      {s === 'abgesagt' && <g {...linie(ROT)}>{DAUMEN_RUNTER}</g>}
      {s === 'unsicher' && <g {...linie(GOLD)}><circle cx={12} cy={12} r={8} /><path d="M10 10a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.3" /><path d="M12 15.8h.01" /></g>}
      {s === 'offen' && <circle cx={12} cy={12} r={8} fill="none" stroke="var(--th-text-faint)" strokeWidth={1.5} />}
    </svg>
  );
}

// ── Seite ──────────────────────────────────────────────────

export function TeamStatistiken() {
  const { user, loading } = useAuth();
  const teamId = user?.teamId ?? null;
  const [kader, setKader] = useState<KaderOption[]>([]);
  const [zusagen, setZusagen] = useState<Zusage[]>([]);
  const [termine, setTermine] = useState<TeamTermin[]>([]);
  const [aufgaben, setAufgaben] = useState<Aufgabe[]>([]);
  const [berichte, setBerichte] = useState<Record<string, SpielStat> | null>(null);
  const [geladen, setGeladen] = useState(false);
  const [reiter, setReiterRoh] = useState<Reiter>('teilnahme');
  // Reiter steht als #anker in der Adresse: „Zurück“ landet im selben Reiter (Betreiber 16.11.2026).
  useEffect(() => { queueMicrotask(() => { const h = window.location.hash.slice(1); if (h === 'berichte' || h === 'doppel' || h === 'aufgaben') setReiterRoh(h); }); }, []);
  const setReiter = (r: Reiter) => { setReiterRoh(r); window.history.replaceState(window.history.state, '', `${window.location.pathname}#${r}`); };
  const [typen, setTypen] = useState<Set<Typ>>(new Set(TYPEN.map(t => t.typ)));
  const [zeitraum, setZeitraum] = useState<Zeitraum>('saison');
  const [ort, setOrt] = useState<Ort>('alle');
  const [filterOffen, setFilterOffen] = useState(false);

  useEffect(() => {
    if (!teamId) return;
    let weg = false;
    queueMicrotask(() => {
      void Promise.all([ladeKader(NEUE_SAISON.id, teamId), ladeZusagen(teamId), ladeTermine(teamId), ladeAufgaben(teamId)]).then(([k, z, t, a]) => {
        if (weg) return;
        setKader(k); setZusagen(z.rows); setTermine(t.rows); setAufgaben(a); setGeladen(true);
      });
      mitAnmeldung(`/api/team-statistik/detail?team=${encodeURIComponent(teamId)}`)
        .then(r => (r.ok ? r.json() : null)).then(j => { if (!weg) setBerichte((j?.spiele as Record<string, SpielStat>) ?? {}); }).catch(() => { if (!weg) setBerichte({}); });
    });
    return () => { weg = true; };
  }, [teamId]);

  const alleTermine = useMemo(() => (teamId ? baueTermine(teamId, termine) : []), [teamId, termine]);

  const gefiltert = useMemo(() => {
    const ab = minusTage(heuteIso(), 30);
    return alleTermine.filter(t => typen.has(t.typ)
      && (zeitraum === 'saison' || (zeitraum === '30' ? t.datum >= ab : t.half === zeitraum))
      && (ort === 'alle' || (t.heim !== null && t.heim === (ort === 'heim'))));
  }, [alleTermine, typen, zeitraum, ort]);

  // Personen: Kader + wer in Zusagen/Berichten vorkommt.
  const personen = useMemo(() => {
    const m = new Map(kader.map(k => [k.id, k.name]));
    for (const z of zusagen) if (!m.has(z.player_id)) m.set(z.player_id, z.player_name);
    for (const s of Object.values(berichte ?? {})) for (const [k, p] of Object.entries(s.spieler)) if (!m.has(k)) m.set(k, p.name);
    return [...m].map(([id, name]) => ({ id, name }));
  }, [kader, zusagen, berichte]);

  const filterAktiv = typen.size !== TYPEN.length || zeitraum !== 'saison' || ort !== 'alle';

  return (
    <MemberShell title="Statistiken">
      {loading ? <Muted>Lade …</Muted>
        : !user ? <Notice title="Bitte einloggen">Die Statistiken sind nur für dein Team sichtbar.{' '}<LoginLink /></Notice>
        : !zusagenFreigeschaltet(user) ? <TeamManagerFehlt was="Die Statistik" />
        : !teamId ? <Notice title="Kein Team verknüpft">Deinem Konto ist noch kein Team zugeordnet.</Notice>
        : !geladen ? <Muted>Lade …</Muted>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <ZurueckLink href="/mein-team/zusagen" text="Team Manager" />
            <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13.5, color: 'var(--th-text-muted)' }}>Teilnahme, Spielberichte, Doppel und Aufgaben deines Teams in der {NEUE_SAISON.kurz}.</div>

            <div role="tablist" style={{ display: 'flex', gap: 4, background: 'var(--th-bg-card3)', border: '1px solid var(--th-line-6)', borderRadius: 999, padding: 4 }}>
              {([['teilnahme', 'Teilnahme'], ['berichte', 'Berichte'], ['doppel', 'Doppel'], ['aufgaben', 'Aufgaben']] as [Reiter, string][]).map(([r, n]) => (
                <button key={r} role="tab" aria-selected={reiter === r} type="button" onClick={() => setReiter(r)} style={{
                  flex: 1, padding: '9px 4px', borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5,
                  background: reiter === r ? 'var(--th-accent)' : 'transparent', color: reiter === r ? '#fff' : 'var(--th-text-muted)',
                }}>{n}</button>
              ))}
            </div>

            <button type="button" onClick={() => setFilterOffen(o => !o)} aria-expanded={filterOffen} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
              border: 'none', background: 'var(--th-text-strong)', color: 'var(--th-bg-card)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14,
            }}>
              <Icon name="settings" size={16} stroke={2.2} /> Statistiken filtern{filterAktiv ? ' · aktiv' : ''}
            </button>
            {filterOffen && (
              <div style={{ ...karte, gap: 12 }}>
                <FilterZeile titel="Terminart">
                  {TYPEN.map(t => (
                    <Chip key={t.typ} an={typen.has(t.typ)} onClick={() => setTypen(s => { const n = new Set(s); if (n.has(t.typ)) { if (n.size > 1) n.delete(t.typ); } else n.add(t.typ); return n; })}>{t.mehrzahl}</Chip>
                  ))}
                </FilterZeile>
                <FilterZeile titel="Zeitraum">
                  {([['saison', 'Ganze Saison'], ['hin', 'Hinrunde'], ['rueck', 'Rückrunde'], ['30', 'Letzte 30 Tage']] as [Zeitraum, string][]).map(([z, n]) => <Chip key={z} an={zeitraum === z} onClick={() => setZeitraum(z)}>{n}</Chip>)}
                </FilterZeile>
                <FilterZeile titel="Heim / Auswärts">
                  {([['alle', 'Alle'], ['heim', 'Heim'], ['aus', 'Auswärts']] as [Ort, string][]).map(([o, n]) => <Chip key={o} an={ort === o} onClick={() => setOrt(o)}>{n}</Chip>)}
                </FilterZeile>
                {ort !== 'alle' && <div style={klein}>Heim/Auswärts gibt es nur bei Spielen – Trainings und Events fallen dabei weg.</div>}
                {filterAktiv && <button type="button" onClick={() => { setTypen(new Set(TYPEN.map(t => t.typ))); setZeitraum('saison'); setOrt('alle'); }} style={{ ...textKnopf, alignSelf: 'flex-start' }}>Filter zurücksetzen</button>}
              </div>
            )}

            <div style={{ ...klein, padding: '10px 12px', borderRadius: 10, background: 'var(--th-bg-card3)', border: '1px solid var(--th-line-6)' }}>
              {TYPEN.filter(t => typen.has(t.typ)).map((t, i) => (
                <span key={t.typ}>{i > 0 && <span style={{ color: 'var(--th-text-faint)' }}>{'  |  '}</span>}<b style={{ color: 'var(--th-text-strong)' }}>{gefiltert.filter(x => x.typ === t.typ).length}</b> {t.mehrzahl}</span>
              ))}
            </div>

            {reiter === 'teilnahme' && <TeilnahmeTabelle teamId={teamId ?? undefined} termine={gefiltert} personen={personen} zusagen={zusagen} berichte={berichte ?? {}} ichId={user.playerId ?? null} />}
            {reiter === 'berichte' && (berichte === null ? <Muted>Lade Spielberichte …</Muted> : <Spielberichte termine={gefiltert} berichte={berichte} ichId={user.playerId ?? null} />)}
            {reiter === 'doppel' && (berichte === null ? <Muted>Lade Spielberichte …</Muted> : <Doppel termine={gefiltert} berichte={berichte} ichId={user.playerId ?? null} />)}
            {reiter === 'aufgaben' && <Aufgaben termine={gefiltert} aufgaben={aufgaben} />}
          </div>
        )}
    </MemberShell>
  );
}

// ── Teilnahme ──────────────────────────────────────────────

export type TeilnahmeZeile = { id: string; name: string; st: Stand[]; n: number };

/** Teilnahme je Person: Stand je Termin und Zahl (zugesagt oder laut Spielbericht gespielt), beste zuerst. */
export function teilnahmeZeilen(termine: Termin[], personen: { id: string; name: string }[], zusagen: Zusage[], berichte: Record<string, SpielStat>): TeilnahmeZeile[] {
  const z = new Map(zusagen.map(x => [`${x.match_key}|${x.player_id}`, x.status]));
  const stand = (t: Termin, p: string): Stand => {
    if (berichte[t.key]?.spieler[p]) return 'dabei';
    const s = z.get(`${t.key}|${p}`);
    return s === 'yes' ? 'zugesagt' : s === 'no' ? 'abgesagt' : s === 'maybe' ? 'unsicher' : 'offen';
  };
  return personen.map(p => {
    const st = termine.map(t => stand(t, p.id));
    return { ...p, st, n: st.filter(s => s === 'dabei' || s === 'zugesagt').length };
  }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de'));
}

/** Teilnahme-Tabelle. `kompakt` (Dashboard): ohne Kartenrahmen, kurze Legende. */
/** Name als Verweis aufs Spielerprofil (nur mit echter Spieler-Kennung). */
function ProfilName({ id, name }: { id: string; name: string }) {
  const pfad = profilPfad(id);
  return pfad ? <Link href={pfad} title="Spielerprofil ansehen" style={{ color: 'inherit', textDecoration: 'none' }}>{name}</Link> : <>{name}</>;
}

/** Terminspalte → Spielseite (MDU) bzw. Terminseite (eigener Termin, Kennung „ext:<id>“). */
function TerminLink({ t, teamId, children }: { t: Termin; teamId?: string; children: React.ReactNode }) {
  if (!teamId) return <>{children}</>;
  const pfad = t.typ === 'mdu' ? spieltagPfad(teamId, t.key) : `/termin/${t.key.replace(/^ext:/, '')}`;
  return <Link href={pfad} style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>{children}</Link>;
}

export function TeilnahmeTabelle({ termine, personen, zusagen, berichte, ichId, teamId, kompakt = false }: {
  /** Mit Team: Termine im Kopf führen zur Spiel-/Terminseite (Querverweise, Betreiber 16.11.2026). */
  teamId?: string;
  termine: Termin[]; personen: { id: string; name: string }[]; zusagen: Zusage[]; berichte: Record<string, SpielStat>; ichId: string | null; kompakt?: boolean;
}) {
  const zeilen = useMemo(() => teilnahmeZeilen(termine, personen, zusagen, berichte), [termine, personen, zusagen, berichte]);
  const name = kompakt ? 112 : 128;

  if (!termine.length) return <div style={{ ...(kompakt ? {} : karte), ...klein }}>Für diese Auswahl gibt es noch keine vergangenen Termine.</div>;
  return (
    <div style={kompakt ? { margin: '0 -4px' } : { ...karte, padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-manrope)', fontSize: 13, minWidth: '100%' }}>
          <thead>
            <tr>
              <th style={{ ...kopf, ...links, left: 0, minWidth: name }}>Spieler</th>
              <th style={{ ...kopf, ...links, left: name, minWidth: 92, borderRight: '1px solid var(--th-line-8)' }}>Teilnahme</th>
              {termine.map(t => (
                <th key={t.key} title={`${t.titel} · ${TYPEN.find(x => x.typ === t.typ)?.name}`} style={{ ...kopf, textAlign: 'center', minWidth: 54 }}>
                  <TerminLink t={t} teamId={teamId}>
                  <div style={{ fontWeight: 800, color: 'var(--th-text-strong)' }}>{tagMonat(t.datum)}</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: t.typ === 'mdu' ? (t.heim ? GRUEN : '#4E7DBD') : 'var(--th-text-faint)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {TYPEN.find(x => x.typ === t.typ)?.kurz}{t.heim !== null ? (t.heim ? ' · H' : ' · A') : ''}
                  </div>
                  </TerminLink>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {zeilen.map(p => (
              <tr key={p.id}>
                <td style={{ ...zelle, ...links, left: 0, fontWeight: p.id === ichId ? 800 : 700, color: 'var(--th-text-strong)', maxWidth: name, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProfilName id={p.id} name={p.name} /></td>
                <td style={{ ...zelle, ...links, left: name, borderRight: '1px solid var(--th-line-8)', whiteSpace: 'nowrap' }}>
                  <b style={{ color: 'var(--th-text-strong)' }}>{p.n}</b> <span style={{ color: 'var(--th-text-muted)' }}>({prozent(p.n, termine.length)} %)</span>
                </td>
                {p.st.map((s, i) => <td key={termine[i].key} style={{ ...zelle, textAlign: 'center' }}><TeilnahmeSymbol s={s} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', padding: kompakt ? '10px 4px 0' : '12px 14px', borderTop: kompakt ? 'none' : '1px solid var(--th-line-6)' }}>
        {(Object.keys(STAND_TEXT) as Stand[]).map(s => (
          <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, ...klein }}><TeilnahmeSymbol s={s} size={18} /> {STAND_TEXT[s]}</span>
        ))}
        {!kompakt && <span style={{ ...klein, flexBasis: '100%' }}>Teilnahme = zugesagt oder laut Spielbericht gespielt. „Gespielt“ gibt es nur bei MDU-Spielen mit Spielbericht.</span>}
      </div>
    </div>
  );
}

// ── Spielberichte ──────────────────────────────────────────

function Spielberichte({ termine, berichte, ichId }: { termine: Termin[]; berichte: Record<string, SpielStat>; ichId: string | null }) {
  const spiele = termine.filter(t => t.typ === 'mdu' && berichte[t.key]);
  const zeilen = useMemo(() => {
    const m = new Map<string, { id: string; name: string; sp: number; eS: number; eN: number; dS: number; dN: number; lp: number; lm: number; b180: number; b171: number; hf: number[]; sl: number[] }>();
    for (const t of spiele) for (const [k, p] of Object.entries(berichte[t.key].spieler)) {
      const z = m.get(k) ?? { id: k, name: p.name, sp: 0, eS: 0, eN: 0, dS: 0, dN: 0, lp: 0, lm: 0, b180: 0, b171: 0, hf: [], sl: [] };
      z.sp += 1; z.eS += p.eS; z.eN += p.eN; z.dS += p.dS; z.dN += p.dN; z.lp += p.lp; z.lm += p.lm; z.b180 += p.b180; z.b171 += p.b171;
      z.hf.push(...p.hf); z.sl.push(...p.sl); z.name = p.name;
      m.set(k, z);
    }
    return [...m.values()].sort((a, b) => b.sp - a.sp || b.eS - a.eS || a.name.localeCompare(b.name, 'de'));
  }, [spiele, berichte]);

  if (!spiele.length) return <div style={{ ...karte, ...klein }}>Für diese Auswahl gibt es noch keine Spielberichte. Sie zählen nur bei MDU-Spielen.</div>;
  const spalten: [string, string][] = [['Spiele', 'Einsätze'], ['Einzel', 'Einzel Siege:Niederlagen'], ['Doppel', 'Doppel Siege:Niederlagen'], ['Legs', 'Legs im Einzel'], ['180', '180er'], ['171', '171er'], ['HF', 'High Finishes (Anzahl, höchstes)'], ['SL', 'Short Legs (Anzahl, kürzestes)']];
  return (
    <div style={{ ...karte, padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-manrope)', fontSize: 13, minWidth: '100%' }}>
          <thead>
            <tr>
              <th style={{ ...kopf, ...links, left: 0, minWidth: 128, borderRight: '1px solid var(--th-line-8)' }}>Spieler</th>
              {spalten.map(([k, t]) => <th key={k} title={t} style={{ ...kopf, textAlign: 'center', minWidth: 54 }}>{k}</th>)}
            </tr>
          </thead>
          <tbody>
            {zeilen.map(z => {
              const dl = z.lp - z.lm;
              return (
                <tr key={z.id}>
                  <td style={{ ...zelle, ...links, left: 0, borderRight: '1px solid var(--th-line-8)', fontWeight: z.id === ichId ? 800 : 700, color: 'var(--th-text-strong)', maxWidth: 128, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProfilName id={z.id} name={z.name} /></td>
                  <Zahl>{z.sp}</Zahl>
                  <Zahl>{z.eS}:{z.eN}</Zahl>
                  <Zahl>{z.dS}:{z.dN}</Zahl>
                  <Zahl farbe={dl > 0 ? GRUEN : dl < 0 ? ROT : undefined}>{dl > 0 ? `+${dl}` : dl}</Zahl>
                  <Zahl hell={!z.b180}>{z.b180}</Zahl>
                  <Zahl hell={!z.b171}>{z.b171}</Zahl>
                  <Zahl hell={!z.hf.length}>{z.hf.length ? <>{z.hf.length}<small style={{ color: 'var(--th-text-muted)' }}> ({Math.max(...z.hf)})</small></> : 0}</Zahl>
                  <Zahl hell={!z.sl.length}>{z.sl.length ? <>{z.sl.length}<small style={{ color: 'var(--th-text-muted)' }}> ({Math.min(...z.sl)})</small></> : 0}</Zahl>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ ...klein, padding: '10px 14px', borderTop: '1px solid var(--th-line-6)' }}>
        Aus {spiele.length} {spiele.length === 1 ? 'Spielbericht' : 'Spielberichten'}{spiele.some(t => !berichte[t.key].bestaetigt) ? ' (auch noch nicht bestätigte)' : ''}. Legs zählen nur aus den Einzeln.
      </div>
    </div>
  );
}

// ── Doppel ─────────────────────────────────────────────────

function Doppel({ termine, berichte, ichId }: { termine: Termin[]; berichte: Record<string, SpielStat>; ichId: string | null }) {
  const spiele = termine.filter(t => t.typ === 'mdu' && berichte[t.key]);
  const { paare, leute } = useMemo(() => {
    const alle = spiele.flatMap(t => berichte[t.key].doppel ?? []);
    return { paare: doppelPaare(alle), leute: doppelJeSpieler(alle) };
  }, [spiele, berichte]);

  if (!paare.length) return <div style={{ ...karte, ...klein }}>Für diese Auswahl gibt es noch keine Doppel. Sie kommen aus den Spielberichten der MDU-Spiele.</div>;
  const oft = haeufigstesDoppel(paare), top = erfolgreichstesDoppel(paare);
  const pz = (p: DoppelPaar) => `${Math.round(quote(p) * 100)} %`;
  const kachel = (titel: string, p: DoppelPaar | null, zeile: string) => (
    <div style={{ ...karte, flex: '1 1 220px', gap: 4 }}>
      <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 10.5, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--th-text-muted)' }}>{titel}</div>
      {p ? <>
        <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 21, lineHeight: 1.15, color: 'var(--th-text-strong)' }}>{p.namen[0]} / {p.namen[1]}</div>
        <div style={klein}>{zeile}</div>
      </> : <div style={klein}>{zeile}</div>}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {kachel('Häufigstes Doppel', oft, oft ? `${oft.spiele}× zusammen · ${oft.siege}:${oft.niederlagen}` : '')}
        {kachel('Erfolgreichstes Doppel', top, top ? `${pz(top)} gewonnen · ${top.siege}:${top.niederlagen} in ${top.spiele} Doppeln` : `Noch keine Paarung mit ${DOPPEL_MIN} gemeinsamen Doppeln.`)}
      </div>

      <div style={{ ...karte, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-manrope)', fontSize: 13, minWidth: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...kopf, ...links, left: 0, minWidth: 170, borderRight: '1px solid var(--th-line-8)' }}>Paarung</th>
                {([['Doppel', 'gemeinsame Doppel'], ['S:N', 'Siege:Niederlagen'], ['Quote', 'Anteil gewonnener Doppel'], ['Legs', 'Legdifferenz']] as [string, string][]).map(([k, t]) => <th key={k} title={t} style={{ ...kopf, textAlign: 'center', minWidth: 54 }}>{k}</th>)}
              </tr>
            </thead>
            <tbody>
              {paare.map(p => {
                const dl = p.lf - p.la, ich = !!ichId && p.ids.includes(ichId);
                return (
                  <tr key={p.key}>
                    <td style={{ ...zelle, ...links, left: 0, borderRight: '1px solid var(--th-line-8)', fontWeight: ich ? 800 : 700, color: 'var(--th-text-strong)', maxWidth: 190 }}>
                      <ProfilName id={p.ids[0]} name={p.namen[0]} /> / <ProfilName id={p.ids[1]} name={p.namen[1]} />
                      {p.key === top?.key && <small style={{ display: 'block', color: GRUEN, fontWeight: 800 }}>erfolgreichstes</small>}
                    </td>
                    <Zahl>{p.spiele}</Zahl>
                    <Zahl>{p.siege}:{p.niederlagen}</Zahl>
                    <Zahl hell={p.spiele < DOPPEL_MIN}>{pz(p)}</Zahl>
                    <Zahl farbe={dl > 0 ? GRUEN : dl < 0 ? ROT : undefined}>{dl > 0 ? `+${dl}` : dl}</Zahl>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ ...klein, padding: '10px 14px', borderTop: '1px solid var(--th-line-6)' }}>
          {paare.length} {paare.length === 1 ? 'Paarung' : 'Paarungen'} aus {spiele.length} {spiele.length === 1 ? 'Spielbericht' : 'Spielberichten'}. Erfolgreichstes Doppel = beste Siegquote ab {DOPPEL_MIN} gemeinsamen Doppeln, bei Gleichstand mehr Siege, dann die Legdifferenz.
        </div>
      </div>

      <div style={{ ...karte, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-manrope)', fontSize: 13, minWidth: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...kopf, ...links, left: 0, minWidth: 128, borderRight: '1px solid var(--th-line-8)' }}>Spieler</th>
                {([['Doppel', 'gespielte Doppel'], ['Siege', 'gewonnene Doppel'], ['S:N', 'Siege:Niederlagen'], ['Partner', 'verschiedene Doppelpartner']] as [string, string][]).map(([k, t]) => <th key={k} title={t} style={{ ...kopf, textAlign: 'center', minWidth: 54 }}>{k}</th>)}
              </tr>
            </thead>
            <tbody>
              {leute.map(z => (
                <tr key={z.id}>
                  <td style={{ ...zelle, ...links, left: 0, borderRight: '1px solid var(--th-line-8)', fontWeight: z.id === ichId ? 800 : 700, color: 'var(--th-text-strong)', maxWidth: 128, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProfilName id={z.id} name={z.name} /></td>
                  <Zahl>{z.spiele}</Zahl>
                  <Zahl farbe={z.siege ? GRUEN : undefined} hell={!z.siege}>{z.siege}</Zahl>
                  <Zahl>{z.siege}:{z.niederlagen}</Zahl>
                  <Zahl>{z.partner}</Zahl>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Aufgaben ───────────────────────────────────────────────

function Aufgaben({ termine, aufgaben }: { termine: Termin[]; aufgaben: Aufgabe[] }) {
  const gruppen = useMemo(() => {
    const keys = new Set(termine.map(t => t.key));
    const g = new Map<string, { titel: string; leute: Map<string, { name: string; n: number }> }>();
    for (const a of aufgaben) {
      if (!a.done || !keys.has(a.match_key) || !a.assignee_id) continue;
      const k = a.title.trim().toLowerCase();
      const x = g.get(k) ?? { titel: a.title.trim(), leute: new Map() };
      const p = x.leute.get(a.assignee_id) ?? { name: a.assignee_name ?? 'Unbekannt', n: 0 };
      p.n += 1; x.leute.set(a.assignee_id, p); g.set(k, x);
    }
    return [...g.values()].map(x => ({ titel: x.titel, leute: [...x.leute.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de')) }))
      .sort((a, b) => b.leute.reduce((s, p) => s + p.n, 0) - a.leute.reduce((s, p) => s + p.n, 0));
  }, [aufgaben, termine]);

  if (!gruppen.length) return <div style={{ ...karte, ...klein }}>Noch keine erledigten Aufgaben in dieser Auswahl. Aufgaben verteilst du auf der Seite eines Spiels oder Termins.</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {gruppen.map(g => (
        <div key={g.titel} style={{ ...karte, gap: 0 }}>
          <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 19, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--th-text-strong)', paddingBottom: 8, borderBottom: '2px solid var(--th-text-strong)' }}>{g.titel}</div>
          {g.leute.map((p, i) => (
            <div key={p.name + i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderTop: i ? '1px solid var(--th-line-5)' : 'none' }}>
              <span style={{ width: 30, height: 30, borderRadius: 999, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--th-bg-card3)', border: '1px solid var(--th-line-8)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11, color: 'var(--th-text-muted)' }}>
                {p.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}
              </span>
              <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 14, color: 'var(--th-text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <b style={{ fontFamily: 'var(--font-manrope)', fontSize: 14, width: 24, textAlign: 'right' }}>{p.n}</b>
              <span style={{ display: 'inline-flex', gap: 2, color: i === 0 ? GOLD : 'var(--th-text-faint)', width: 120, flexWrap: 'wrap' }}>
                {Array.from({ length: Math.min(p.n, 6) }, (_, j) => <Icon key={j} name="trophy" size={15} stroke={2} />)}
                {p.n > 6 && <span style={{ ...klein, fontWeight: 800 }}>+{p.n - 6}</span>}
              </span>
            </div>
          ))}
        </div>
      ))}
      <div style={klein}>Gezählt werden erledigte Aufgaben mit zugeteilter Person. Gleiche Bezeichnungen werden zusammengefasst.</div>
    </div>
  );
}

// ── Bausteine/Stile ────────────────────────────────────────

function FilterZeile({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, fontWeight: 800, color: 'var(--th-text-muted)', marginBottom: 6 }}>{titel}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{children}</div>
    </div>
  );
}
function Chip({ an, onClick, children }: { an: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={an} onClick={onClick} style={{ padding: '7px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, border: `1.5px solid ${an ? 'var(--th-accent)' : 'var(--th-line-8)'}`, background: an ? 'var(--th-accent)' : 'var(--th-bg-card)', color: an ? '#fff' : 'var(--th-text-strong)' }}>{children}</button>
  );
}
function Zahl({ children, farbe, hell }: { children: React.ReactNode; farbe?: string; hell?: boolean }) {
  return <td style={{ ...zelle, textAlign: 'center', fontWeight: 700, color: farbe ?? (hell ? 'var(--th-text-faint)' : 'var(--th-text-strong)'), whiteSpace: 'nowrap' }}>{children}</td>;
}

const klein: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', lineHeight: 1.45 };
const textKnopf: React.CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, padding: 0 };
const kopf: React.CSSProperties = { padding: '10px 8px', fontSize: 11.5, fontWeight: 800, color: 'var(--th-text-muted)', textAlign: 'left', borderBottom: '1px solid var(--th-line-8)', background: 'var(--th-bg-card)', whiteSpace: 'nowrap' };
const zelle: React.CSSProperties = { padding: '9px 8px', borderBottom: '1px solid var(--th-line-5)', background: 'var(--th-bg-card)' };
const links: React.CSSProperties = { position: 'sticky', zIndex: 1 };
