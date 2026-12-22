import Link from 'next/link';
import { TeamBadge } from './team-badge';
import { TeamLink } from './team-link';
import { Icon } from './icon';
import { VerlegungEtikett } from './verlegung-etikett';
import { MeinSpielLink } from './mein-spiel-link';
import { SpieltageGeteilt } from './spieltage-geteilt';
import {
  team27, venue27, spieltage27, spieleFuerTeam27, wochenendeText, begegnungKey,
  termin27, terminVerlegt, istTerminOffen,
  type Liga27, type Spieltag27,
} from '@/lib/data/saison-2027';
import type { Ergebnis27 } from '@/lib/tabelle-2027';
import type { Termin27 } from '@/lib/data/termine-2027';
import { berichtPfad } from '@/lib/spieltag';

/** Ergebnisse je Begegnung (Heim|Gast), aus lib/server/ergebnisse-2027.ts. */
export type ErgebnisMap27 = Record<string, Ergebnis27>;

const WERTUNG_TEXT: Record<string, string> = {
  home_no_show: 'Wertung: Heimteam nicht angetreten',
  guest_no_show: 'Wertung: Gastteam nicht angetreten',
  no_report: 'Wertung: kein Spielbericht',
  home_no_show_kulant: 'Wertung: Heimteam nicht angetreten',
  guest_no_show_kulant: 'Wertung: Gastteam nicht angetreten',
};

/** Zusatzzeile unter einem Ergebnis: Legs bzw. Wertung, Bestätigt-Status. */
function ErgebnisZeile({ e, gast = false }: { e: Ergebnis27; gast?: boolean }) {
  return (
    <>
      {e.wertung ? WERTUNG_TEXT[e.wertung] : gast ? `Legs ${e.legsAway}:${e.legsHome}` : `Legs ${e.legsHome}:${e.legsAway}`}
      {!e.bestaetigt && <span style={{ color: '#9A6B00' }}> · noch nicht bestätigt</span>}
    </>
  );
}

/** Ergebnis anklickbar → öffentlicher Spielbericht (nicht bei Wertungen ohne Bericht). */
function ZumBericht({ e, children, style }: { e: Ergebnis27; children: React.ReactNode; style?: React.CSSProperties }) {
  if (e.wertung) return <>{children}</>;
  return <Link href={berichtPfad(e.key)} title="Spielbericht ansehen" style={{ color: 'inherit', textDecoration: 'none', ...style }}>{children}</Link>;
}

// Anzeige des Spielplans 2026/27 (Server-tauglich, keine Hooks).

const mono: React.CSSProperties = { fontFamily: 'var(--font-jetbrains-mono)', fontSize: 11.5 };
const faint: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)' };

export function TeamChip27({ id, align = 'left', size = 26 }: { id: string; align?: 'left' | 'right'; size?: number }) {
  const t = team27(id);
  const name = t?.name ?? id;
  return (
    <TeamLink teamId={id} teamName={name} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, justifyContent: align === 'right' ? 'flex-end' : 'flex-start', flexDirection: align === 'right' ? 'row-reverse' : 'row' }}>
      <TeamBadge initials={(t?.short ?? name).slice(0, 3)} color={t?.color} logoUrl={t?.logoUrl ?? undefined} size={size} />
      <span className="mdu-link-name" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, lineHeight: 1.25, color: 'var(--th-text-strong)', overflowWrap: 'break-word', hyphens: 'auto', textAlign: align }}>{name}</span>
    </TeamLink>
  );
}

function SpieltagKopf({ md, color }: { md: Spieltag27; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
      <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 17, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--th-text-strong)' }}>
        <span style={{ display: 'inline-block', width: 3, height: 14, background: color, borderRadius: 2, marginRight: 8, verticalAlign: '-1px' }} />
        {md.nr}. Spieltag
      </span>
      <span style={{ ...mono, color: 'var(--th-text-muted)' }}>Wochenende {wochenendeText(md.fri, md.sun)}</span>
    </div>
  );
}

const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dIso = (iso: string) => new Date(iso + 'T12:00:00Z');
/** „Fr 23.10." */
const tagKurz = (iso: string) => { const x = dIso(iso); return `${WT[x.getUTCDay()]} ${x.getUTCDate()}.${x.getUTCMonth() + 1}.`; };

/** Kleines Etikett (verlegt, wird geprüft, Derby). */
export function Etikett({ children, ton = 'gold' }: { children: React.ReactNode; ton?: 'gold' | 'grau' }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontFamily: 'var(--font-manrope)', fontSize: 10.5, fontWeight: 800,
      letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap',
      background: ton === 'gold' ? 'rgba(232,184,74,0.16)' : 'var(--th-line-6)', color: ton === 'gold' ? '#9A6B00' : 'var(--th-text-muted)',
    }}>{children}</span>
  );
}

/** Kopfzeile eines Spiels: Termin (oder Wochenende) links, Etiketten rechts. */
function TerminKopf({ t, fri, sun, derby, k }: { t: Termin27 | null; fri: string; sun: string; derby: boolean; k: string }) {
  return (
    <div className="mdu-sp-kopf" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, fontWeight: 800, letterSpacing: '0.02em', color: t ? 'var(--th-text-strong)' : 'var(--th-text-faint)' }}>
        {t ? <>{tagKurz(t.datum)}{t.uhrzeit && <span style={{ color: 'var(--th-text-muted)', fontWeight: 700 }}>{'  ·  '}{t.uhrzeit} Uhr</span>}</> : istTerminOffen(k) ? <>Neuer Termin folgt</> : <>Wochenende {wochenendeText(fri, sun, false)}</>}
      </span>
      <span style={{ display: 'flex', gap: 6 }}>
        {istTerminOffen(k) && <Etikett>verlegt</Etikett>}
        {t?.vorlaeufig && <Etikett>wird geprüft</Etikett>}
        {terminVerlegt(t, fri, sun) && <Etikett>verlegt</Etikett>}
        <VerlegungEtikett k={k} />
        {derby && <Etikett ton="grau">Derby</Etikett>}
      </span>
    </div>
  );
}

/** Eine Seite der Begegnung: Logo oben, Name darunter (mittig) — so hat
 *  jeder Name die halbe Kartenbreite und wird am Handy nicht zusammengedrückt. */
function Seite({ id, heim = false }: { id: string; heim?: boolean }) {
  const t = team27(id);
  const name = t?.name ?? id;
  // Am Handy Logo über Name (mittig), am Desktop nebeneinander — globals.css .mdu-sp-seite
  return (
    <TeamLink teamId={id} teamName={name} className={`mdu-sp-seite${heim ? ' mdu-sp-heim' : ''}`} style={{ minWidth: 0 }}>
      <TeamBadge initials={(t?.short ?? name).slice(0, 3)} color={t?.color} logoUrl={t?.logoUrl ?? undefined} size={34} />
      <span className="mdu-link-name" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, lineHeight: 1.25, color: 'var(--th-text-strong)', overflowWrap: 'break-word', hyphens: 'auto' }}>{name}</span>
    </TeamLink>
  );
}

/** Lokal eines kommenden Spiels — führt zur Spielort-Seite mit Adresse und Route (Umfrage-Rückmeldung 16.11.2026:
 *  „vom Terminplan kann man die Details nicht aufrufen“). */
function Ort27({ id, name, klein = false }: { id?: string | null; name?: string; klein?: boolean }) {
  const inhalt = <><Icon name="pin" size={klein ? 12 : 13} stroke={2} />{name ?? 'Spielort folgt'}</>;
  const stil: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: klein ? 4 : 5 };
  if (!id || !name) return <span style={stil}>{inhalt}</span>;
  return <Link href={`/spielstaetten/${id}`} title={`${name}: Adresse, Route und alle Spiele dort`} style={{ ...stil, color: 'inherit', textDecoration: 'none' }}>{inhalt}<span aria-hidden style={{ color: 'var(--th-accent)', fontWeight: 700 }}>›</span></Link>;
}

/** Mitte: Spielstand bzw. „vs". */
function Mitte({ e }: { e?: Ergebnis27 }) {
  if (!e) return <span className="mdu-sp-mitte" style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 13, letterSpacing: '0.08em', color: 'var(--th-text-faint)' }}>VS</span>;
  return (
    <span title={e.bestaetigt ? undefined : 'Vom Gegner noch nicht bestätigt'} style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 24, letterSpacing: '0.02em', color: 'var(--th-text-strong)', whiteSpace: 'nowrap' }} className="mdu-sp-mitte">
      <ZumBericht e={e}>{e.spieleHome}:{e.spieleAway}{!e.bestaetigt && <span style={{ color: '#9A6B00' }}>*</span>}</ZumBericht>
    </span>
  );
}

export function SpieltagKarte27({ md, color, ergebnisse }: { md: Spieltag27; color: string; ergebnisse?: ErgebnisMap27 }) {
  return (
    <div style={{ padding: '16px 18px 6px', borderRadius: 14, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)' }}>
      <SpieltagKopf md={md} color={color} />
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {md.games.map(g => {
          const v = venue27(team27(g.home)?.venueId);
          const e = ergebnisse?.[begegnungKey(g.home, g.away)];
          const t = termin27(g.home, g.away);
          return (
            <div key={g.home + g.away} className="mdu-sp-spiel" style={{ borderTop: '1px solid var(--th-line-4)' }}>
              <TerminKopf t={t} fri={md.fri} sun={md.sun} derby={g.derby} k={begegnungKey(g.home, g.away)} />
              <div className="mdu-sp-paar" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', gap: 10 }}>
                <Seite id={g.home} heim />
                <Mitte e={e} />
                <Seite id={g.away} />
              </div>
              <div className="mdu-sp-ort" style={{ ...faint, display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '4px 5px' }}>
                {e ? <ZumBericht e={e}><ErgebnisZeile e={e} />{!e.wertung && <span style={{ color: 'var(--th-accent)', fontWeight: 700 }}> · Spielbericht ›</span>}</ZumBericht> : <Ort27 id={team27(g.home)?.venueId} name={v?.name} />}
                {/* Nur für Mitglieder von Heim/Gast mit Team Manager: eigener Stand + Weg zur Spielseite */}
                <MeinSpielLink heim={g.home} gast={g.away} k={begegnungKey(g.home, g.away)} gespielt={!!e} />
              </div>
            </div>
          );
        })}
        {md.bye && (
          <div style={{ ...faint, borderTop: '1px solid var(--th-line-4)', padding: '12px 0 14px' }}>
            Spielfrei: <span style={{ fontWeight: 700, color: 'var(--th-text-muted)' }}>{team27(md.bye)?.name ?? md.bye}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Alle Spieltage einer Liga, Hin- und Rückrunde mit Zwischenüberschrift. */
export function LigaSpielplan27({ liga, ergebnisse, aktuellZuerst }: { liga: Liga27; ergebnisse?: ErgebnisMap27; aktuellZuerst?: boolean }) {
  const mds = spieltage27(liga.code);
  if (aktuellZuerst) {
    // Öffentlicher Spielplan: aktueller Spieltag oben, gespielte eingeklappt (SpieltageGeteilt teilt nach heute).
    // Ein Spieltag bleibt „kommend“, solange ein verlegtes Spiel ohne Ergebnis noch aussteht.
    const eintraege = mds.map(md => {
      let bis = md.sun;
      for (const g of md.games) {
        const t = termin27(g.home, g.away);
        if (t && t.datum > bis && !ergebnisse?.[begegnungKey(g.home, g.away)]) bis = t.datum;
      }
      return { nr: md.nr, bis, karte: <SpieltagKarte27 md={md} color={liga.color} ergebnisse={ergebnisse} /> };
    });
    return <SpieltageGeteilt eintraege={eintraege} heute={new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })} />;
  }
  const hin = mds.filter(m => m.half === 'hin'), rueck = mds.filter(m => m.half === 'rueck');
  const block = (titel: string, list: Spieltag27[]) => (
    <div>
      <div style={{ display: 'inline-block', fontFamily: 'var(--font-manrope)', fontSize: 11, fontWeight: 800, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--th-text-body)', margin: '0 0 10px', padding: '4px 10px', borderRadius: 6, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)' }}>{titel}</div>
      <div className="mdu-spieltag-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 380px), 1fr))', gap: 12 }}>
        {list.map(md => <SpieltagKarte27 key={md.nr} md={md} color={liga.color} ergebnisse={ergebnisse} />)}
      </div>
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {block('Hinrunde', hin)}
      {block('Rückrunde', rueck)}
    </div>
  );
}

/** Spiele eines Teams als Liste, nach dem echten Termin sortiert (verlegte
 *  Spiele und getauschtes Heimrecht stehen dort, wo sie wirklich stattfinden). */
/** `nur`: 'offen' = noch ohne Ergebnis (Spielfrei nur, wenn noch nicht vorbei),
 *  'gespielt' = mit Ergebnis, neueste zuerst. Ohne = ganze Saison. */
/** `aktion`: optional unter jedem noch nicht gespielten Spiel (Mein Spielplan: „Termin bearbeiten“, Betreiber 30.11.2026). */
export function TeamSpielplan27({ teamId, ergebnisse, nur, leer, max, aktion }: { teamId: string; ergebnisse?: ErgebnisMap27; nur?: 'offen' | 'gespielt'; leer?: string; max?: number; aktion?: (k: string) => React.ReactNode }) {
  const self = team27(teamId);
  if (!self) return null;
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const hatErgebnis = (s: { heim: boolean; gegner: string }) =>
    !!s.gegner && !!ergebnisse?.[s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId)];
  let zeilen = spieleFuerTeam27(teamId).map(s => {
    const t = s.gegner ? (s.heim ? termin27(teamId, s.gegner) : termin27(s.gegner, teamId)) : null;
    return { s, t, sort: t?.datum ?? s.fri };
  }).sort((a, b) => a.sort.localeCompare(b.sort) || a.s.spieltag - b.s.spieltag);
  if (nur === 'offen') zeilen = zeilen.filter(z => !hatErgebnis(z.s) && (z.s.gegner || z.s.sun >= heute));
  // Verlegt ohne Termin: ans Ende der offenen Spiele (steht beim Datum „Neuer Termin folgt“)
  if (nur === 'offen') zeilen.sort((a, b) => Number(!!a.s.gegner && !a.t && istTerminOffen(a.s.heim ? begegnungKey(teamId, a.s.gegner) : begegnungKey(a.s.gegner, teamId))) - Number(!!b.s.gegner && !b.t && istTerminOffen(b.s.heim ? begegnungKey(teamId, b.s.gegner) : begegnungKey(b.s.gegner, teamId))));
  if (nur === 'gespielt') zeilen = zeilen.filter(z => hatErgebnis(z.s)).reverse();
  if (max) zeilen = zeilen.slice(0, max);
  if (!zeilen.length) return (
    <div style={{ borderRadius: 14, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', padding: '22px 24px', ...faint, fontSize: 13, fontStyle: 'italic' }}>
      {leer ?? 'Keine Spiele.'}
    </div>
  );
  return (
    <div style={{ borderRadius: 14, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', overflow: 'hidden' }}>
      {zeilen.map(({ s, t }, i) => {
        const ort = venue27(team27(s.heim ? teamId : s.gegner)?.venueId);
        const e = s.gegner ? ergebnisse?.[s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId)] : undefined;
        // Aus Sicht dieses Teams: eigene Spiele zuerst.
        const eigen = e ? (s.heim ? e.spieleHome : e.spieleAway) : 0, fremd = e ? (s.heim ? e.spieleAway : e.spieleHome) : 0;
        return (
          <div key={s.spieltag} style={{ display: 'grid', gridTemplateColumns: '78px minmax(0,1fr)', gap: 14, alignItems: 'start', padding: '14px 16px', borderTop: i ? '1px solid var(--th-line-4)' : 'none', background: s.gegner ? undefined : 'var(--th-line-3, transparent)' }}>
            <div style={{ paddingTop: 2 }}>
              {t ? (
                <>
                  <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)', whiteSpace: 'nowrap' }}>{tagKurz(t.datum)}</div>
                  <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12, color: 'var(--th-text-muted)', marginTop: 2 }}>{t.uhrzeit ? `${t.uhrzeit} Uhr` : 'Uhrzeit folgt'}</div>
                </>
              ) : s.gegner && istTerminOffen(s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId)) ? (
                <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12, color: 'var(--th-text-faint)', lineHeight: 1.35 }}>Neuer Termin folgt</div>
              ) : (
                <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12, color: 'var(--th-text-faint)', lineHeight: 1.35 }}>{wochenendeText(s.fri, s.sun, false)}</div>
              )}
            </div>
            {s.gegner ? (
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span title={s.heim ? 'Heimspiel' : 'Auswärtsspiel'} style={{ flexShrink: 0, width: 24, textAlign: 'center', padding: '3px 0', borderRadius: 6, fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11, background: s.heim ? 'var(--th-accent)' : 'var(--th-line-8)', color: s.heim ? '#fff' : 'var(--th-text-muted)' }}>{s.heim ? 'H' : 'A'}</span>
                  <div style={{ flex: 1, minWidth: 0 }}><TeamChip27 id={s.gegner} size={26} /></div>
                  {e && (
                    <span style={{ flexShrink: 0, fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 18, color: eigen > fremd ? 'var(--th-win)' : eigen < fremd ? '#C0392B' : 'var(--th-text-strong)' }}>
                      <ZumBericht e={e}>{eigen}:{fremd}{!e.bestaetigt && <span style={{ color: '#9A6B00' }}>*</span>}</ZumBericht>
                    </span>
                  )}
                </div>
                <div style={{ ...faint, marginTop: 6, marginLeft: 34, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
                  {e ? <ZumBericht e={e}><ErgebnisZeile e={e} gast={!s.heim} />{!e.wertung && <span style={{ color: 'var(--th-accent)', fontWeight: 700 }}> · Spielbericht ›</span>}</ZumBericht> : <Ort27 id={team27(s.heim ? teamId : s.gegner)?.venueId} name={ort?.name} klein />}
                  <span style={{ color: 'var(--th-text-faint)' }}>· {s.spieltag}. ST</span>
                  {t?.vorlaeufig && <Etikett>wird geprüft</Etikett>}
                  {(terminVerlegt(t, s.fri, s.sun) || istTerminOffen(s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId))) && <Etikett>verlegt</Etikett>}
                  <VerlegungEtikett k={s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId)} />
                  {s.derby && <Etikett ton="grau">Derby</Etikett>}
                  <MeinSpielLink heim={s.heim ? teamId : s.gegner} gast={s.heim ? s.gegner : teamId} k={s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId)} gespielt={!!e} />
                </div>
              </div>
            ) : (
              <div style={{ ...faint, paddingTop: 2 }}>Spielfrei · {s.spieltag}. Spieltag</div>
            )}
            {/* über die ganze Breite, links an der Karte (Betreiber 30.11.2026) */}
            {aktion && s.gegner && !e && <div style={{ gridColumn: '1 / -1', marginTop: -2 }}>{aktion(s.heim ? begegnungKey(teamId, s.gegner) : begegnungKey(s.gegner, teamId))}</div>}
          </div>
        );
      })}
    </div>
  );
}
