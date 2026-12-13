'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TeamBadge } from './team-badge';
import { team27, findLiga27 } from '@/lib/data/saison-2027';
import { hlGesamtWert, ligaFaktor, type EinzelZeile } from '@/lib/einzelrangliste-2027';

// Einzelrangliste 2026/27 einer Liga, gerechnet in lib/einzelrangliste-2027.ts
// aus den Spielberichten. Umschalter (Betreiber, 25.10.2026): Punkte (die
// Rangliste) · 180er · 171er · High Finishes · Short Legs — die Highlight-Listen
// auch über alle Ligen. High Finishes / Short Legs: nach Anzahl, bei
// Gleichstand entscheidet der Bestwert (höchstes Finish / kürzestes Leg).
// Desktop: Tabelle mit allen Spalten. Handy: zwei Zeilen je Spieler
// (Name oben, Werte klein darunter) wie in der Saison 2025/26.

type Art = 'punkte' | '180' | '171' | 'hf' | 'sl' | 'highlights';
const ARTEN: { key: Art; label: string }[] = [
  { key: 'punkte', label: 'Punkte' }, { key: 'highlights', label: 'Highlights (alle)' },
  { key: '180', label: '180er' }, { key: '171', label: '171er' },
  { key: 'hf', label: 'High Finishes' }, { key: 'sl', label: 'Short Legs' },
];

// Reiter „Highlights“ (Betreiber, 01.11.2026): Summe der Highlight-Punkte
// (`highlightPunkte`), bei „Alle Ligen“ La Liga × ⅔. Gleichstand → mehr
// Highlights, sonst geteilter Platz.
const hlAnzahl = (z: EinzelZeile) => z.b180 + z.b171 + z.hfAnzahl + z.slAnzahl;
// „Alle Ligen“: La Liga × ⅔ und × Liga-Faktor (meiste Begegnungen je Team ÷ die der eigenen Liga, Betreiber 14.11.2026).
type Abende = Record<string, number>;
const LIGA_KURZ: Record<string, string> = { la: 'La Liga', a: 'A', b1: 'B1', b2: 'B2', c: 'C' };
/** „ (La Liga × 16/10, B1 × 16/14, …)“ aus dem Spielplan. */
function faktorText(sp: Abende): string {
  const max = Math.max(0, ...Object.values(sp));
  const teile = Object.entries(sp).filter(([, n]) => n > 0 && n < max).map(([l, n]) => `${LIGA_KURZ[l] ?? l} × ${max}/${Math.round(n)}`);
  return teile.length ? ` (${teile.join(', ')})` : '';
}
const hlWert = (z: EinzelZeile, gesamt: boolean, abende: Abende) =>
  gesamt ? hlGesamtWert(z.hlPunkte, team27(z.teamId)?.league, ligaFaktor(abende, team27(z.teamId)?.league)) : z.hlPunkte;
// Angezeigt ganzzahlig (Betreiber, 04.11.2026); sortiert wird mit dem genauen Wert (hlListe).
const zahl = (n: number) => String(Math.round(n));
function hlListe(zeilen: EinzelZeile[], gesamt: boolean, abende: Abende): EinzelZeile[] {
  const vgl = (x: EinzelZeile, y: EinzelZeile) => (Math.round((hlWert(y, gesamt, abende) - hlWert(x, gesamt, abende)) * 1000)) || (hlAnzahl(y) - hlAnzahl(x));
  const s = zeilen.filter(z => z.hlPunkte > 0).sort((x, y) => vgl(x, y) || x.name.localeCompare(y.name, 'de'));
  let pos = 0;
  return s.map((z, i) => { if (i === 0 || vgl(s[i - 1], z) !== 0) pos = i + 1; return { ...z, pos }; });
}

const anzahl = (z: EinzelZeile, a: Exclude<Art, 'highlights'>) => a === '180' ? z.b180 : a === '171' ? z.b171 : a === 'hf' ? z.hfAnzahl : a === 'sl' ? z.slAnzahl : z.points;
/** Bestwert: höher ist besser beim Finish, niedriger beim Short Leg. */
const best = (z: EinzelZeile, a: Exclude<Art, 'highlights'>) => a === 'hf' ? (z.highFinish ?? 0) : a === 'sl' ? -(z.shortLeg ?? 99) : 0;

function statListe(zeilen: EinzelZeile[], a: Exclude<Art, 'highlights'>): EinzelZeile[] {
  const vgl = (x: EinzelZeile, y: EinzelZeile) => (anzahl(y, a) - anzahl(x, a)) || (best(y, a) - best(x, a));
  const s = zeilen.filter(z => anzahl(z, a) > 0).sort((x, y) => vgl(x, y) || x.name.localeCompare(y.name, 'de'));
  let pos = 0;
  return s.map((z, i) => { if (i === 0 || vgl(s[i - 1], z) !== 0) pos = i + 1; return { ...z, pos }; });
}

const mono: React.CSSProperties = { fontFamily: 'var(--font-jetbrains-mono)', fontSize: 12, textAlign: 'right', color: 'var(--th-text-muted)' };
const mitBest = (n: number, b: number | null, einheit = '') => n ? <>{n}{b != null && <span style={{ color: 'var(--th-text-faint)' }}> ({b}{einheit})</span>}</> : '';

export function Einzelrangliste27({ zeilen, alle, bestOf = 3, abende = {}, nurGesamt = false, mehrLink }: {
  zeilen: EinzelZeile[]; alle?: EinzelZeile[]; bestOf?: 3 | 5; /** Begegnungen je Team je Liga */ abende?: Record<string, number>;
  /** Seite „Ligaübergreifend“: nur die Highlight-Listen über alle Ligen, ohne Punkte-Reiter und ohne Umschalter */
  nurGesamt?: boolean;
  /** Ligaseite: Verweis „Ligaübergreifend ansehen →“ unter der Liste */
  mehrLink?: string;
}) {
  const [art, setArt] = useState<Art>(nurGesamt ? 'highlights' : 'punkte');
  const [gesamt, setGesamt] = useState(nurGesamt);
  if (!zeilen.length && !alle?.length) {
    return <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 13.5, color: 'var(--th-text-muted)', margin: 0, padding: '14px 16px' }}>Noch keine Einzel gespielt. Die Rangliste füllt sich mit dem ersten eingereichten Spielbericht.</p>;
  }
  const quelle = art !== 'punkte' && gesamt && alle ? alle : zeilen;
  const liste = art === 'punkte' ? zeilen : art === 'highlights' ? hlListe(quelle, gesamt, abende) : statListe(quelle, art);
  const offen = liste.some(z => z.offen > 0);
  const chip = (an: boolean): React.CSSProperties => ({
    padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5,
    border: `1.5px solid ${an ? 'var(--th-accent)' : 'var(--th-line-10)'}`, background: an ? 'var(--th-accent)' : 'transparent', color: an ? '#fff' : 'var(--th-text-body)',
  });

  const punkteCols = '34px minmax(0,1.6fr) minmax(0,1fr) 50px 54px 38px 38px 64px 60px 40px';
  const hlCols = '34px minmax(0,1.5fr) minmax(0,1fr) 52px 52px 104px 104px 96px';
  const statCols = '34px minmax(0,1.6fr) minmax(0,1fr) 70px 90px';
  const kopf: React.CSSProperties = { display: 'grid', gap: 6, padding: '8px 14px', borderBottom: '1px solid var(--th-line-4)', fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--th-text-muted)' };
  const rang = (z: EinzelZeile) => <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 14, color: z.pos <= 3 ? 'var(--th-gold, #B8860B)' : 'var(--th-text-faint)' }}>{z.pos}.</span>;
  const nameEl = (z: EinzelZeile) => {
    const n = <span className="mdu-link-name" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 600, fontSize: 13, color: 'var(--th-text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
      {z.name}{z.offen > 0 && <span title="Enthält Ergebnisse, die der Gegner noch nicht bestätigt hat" style={{ color: '#9A6B00', fontWeight: 800 }}> *</span>}
    </span>;
    return z.playerId ? <Link href={`/spieler/${z.playerId}`} style={{ minWidth: 0, textDecoration: 'none', overflow: 'hidden' }}>{n}</Link> : <span style={{ minWidth: 0, overflow: 'hidden' }}>{n}</span>;
  };
  const team = (z: EinzelZeile, kurz = false) => {
    const t = team27(z.teamId);
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <TeamBadge initials={(t?.short ?? z.teamId).slice(0, 3)} color={t?.color} logoUrl={t?.logoUrl ?? undefined} size={kurz ? 22 : 18} ring="transparent" />
        {!kurz && <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t?.short ?? t?.name ?? z.teamId}{gesamt && art !== 'punkte' && t ? <span style={{ color: 'var(--th-text-faint)' }}> · {findLiga27(t.league)?.name}</span> : null}</span>}
      </span>
    );
  };
  const punkt = <span style={{ margin: '0 5px', color: 'var(--th-text-faint)' }}>·</span>;

  return (
    <div className="e27">
      <style>{`.e27 .e27-m{display:none}@media (max-width:640px){.e27 .e27-d{display:none}.e27 .e27-m{display:block}}`}</style>
      {/* Umschalter */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '12px 14px', borderBottom: '1px solid var(--th-line-4)', alignItems: 'center' }}>
        {ARTEN.filter(a => !nurGesamt || a.key !== 'punkte').map(a => <button key={a.key} type="button" onClick={() => setArt(a.key)} style={chip(art === a.key)}>{a.label}</button>)}
        {art !== 'punkte' && alle && !nurGesamt && (
          <span style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
            <button type="button" onClick={() => setGesamt(false)} style={chip(!gesamt)}>Diese Liga</button>
            <button type="button" onClick={() => setGesamt(true)} style={chip(gesamt)}>Alle Ligen</button>
          </span>
        )}
      </div>

      {/* Erklärung OBEN (Betreiber 13.12.2026) */}
      <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--th-line-4)', fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', background: 'var(--th-bg-card2)', lineHeight: 1.5 }}>
        {art === 'punkte'
          ? <>Nur Einzel: {bestOf === 5 ? '3:0 = 5 · 3:1 = 4 · 3:2 = 3 · 2:3 = 2 · 1:3 = 1 · 0:3 = 0' : '2:0 = 3 · 2:1 = 2 · 1:2 = 1 · 0:2 = 0'} Punkte. Reihenfolge: Punkte, dann Legdifferenz, dann Siege. HF = High Finishes (höchstes), SL = Short Legs (kürzestes, Darts).</>
          : art === 'highlights'
            ? <><b>Sortiert nach Highlight-Punkten:</b> 180er und 171er je 3 · High Finish 100–129 = 2, 130–159 = 3, ab 160 = 4 · Short Leg bis 12 Darts = 4, 13–15 = 3, 16–20 = 2.{gesamt ? ` Bei „Alle Ligen“ zählen Highlights aus der La Liga zwei Drittel (Best of 5, also mehr Legs). Weil die Ligen unterschiedlich viele Spiele haben, werden die Punkte auf gleich viele Begegnungen hochgerechnet${faktorText(abende)}. Angezeigt gerundet, die Reihenfolge rechnet genau.` : ''} Bei Punktgleichheit entscheidet die Zahl der Highlights. Bei High Finishes und Short Legs steht die Anzahl, in Klammern das höchste Finish bzw. das kürzeste Leg.</>
          : art === 'hf' || art === 'sl'
            ? <>Sortiert nach Anzahl, bei Gleichstand nach dem {art === 'hf' ? 'höchsten Finish' : 'kürzesten Leg'}. Aus den Highlights der Spielberichte.</>
            : <>Sortiert nach Anzahl. Aus den Highlights der Spielberichte.</>}
      </div>

      {!liste.length ? (
        <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', margin: 0, padding: '14px 16px' }}>Noch keine {ARTEN.find(a => a.key === art)?.label} eingetragen.</p>
      ) : (
        <>
          {/* Desktop */}
          <div className="e27-d">
            {art === 'punkte' ? (
              <>
                <div style={{ ...kopf, gridTemplateColumns: punkteCols }}>
                  <span>#</span><span>Spieler</span><span>Team</span>
                  <span style={{ textAlign: 'right' }} title="Siege – Niederlagen">S-N</span>
                  <span style={{ textAlign: 'right' }}>Legs</span>
                  <span style={{ textAlign: 'right' }}>180</span>
                  <span style={{ textAlign: 'right' }}>171</span>
                  <span style={{ textAlign: 'right' }} title="High Finishes (höchstes)">HF</span>
                  <span style={{ textAlign: 'right' }} title="Short Legs (kürzestes, Darts)">SL</span>
                  <span style={{ textAlign: 'right' }}>Pkt.</span>
                </div>
                {liste.map((z, i) => (
                  <div key={z.key} style={{ display: 'grid', gridTemplateColumns: punkteCols, gap: 6, alignItems: 'center', padding: '8px 14px', borderBottom: i < liste.length - 1 ? '1px solid var(--th-line-3)' : 'none' }}>
                    {rang(z)}{nameEl(z)}{team(z)}
                    <span style={mono}>{z.wins}-{z.losses}</span>
                    <span style={mono}>{z.legsWon}:{z.legsLost}</span>
                    <span style={mono}>{z.b180 || ''}</span>
                    <span style={mono}>{z.b171 || ''}</span>
                    <span style={mono}>{mitBest(z.hfAnzahl, z.highFinish)}</span>
                    <span style={mono}>{mitBest(z.slAnzahl, z.shortLeg)}</span>
                    <span style={{ ...mono, fontWeight: 800, fontSize: 13, color: 'var(--th-text-strong)' }}>{z.points}</span>
                  </div>
                ))}
              </>
            ) : art === 'highlights' ? (
              <>
                <div style={{ ...kopf, gridTemplateColumns: hlCols }}>
                  <span>#</span><span>Spieler</span><span>Team</span>
                  <span style={{ textAlign: 'right' }}>180er</span>
                  <span style={{ textAlign: 'right' }}>171er</span>
                  <span style={{ textAlign: 'right' }} title="Anzahl High Finishes, in Klammern das höchste">High Fin. (best)</span>
                  <span style={{ textAlign: 'right' }} title="Anzahl Short Legs, in Klammern das kürzeste in Darts">Short Legs (best)</span>
                  <span style={{ textAlign: 'right', color: 'var(--th-text-strong)' }} title="Summe der Highlight-Punkte (Erklärung oben)">Highlight-Pkt.</span>
                </div>
                {liste.map((z, i) => (
                  <div key={z.key} style={{ display: 'grid', gridTemplateColumns: hlCols, gap: 6, alignItems: 'center', padding: '8px 14px', borderBottom: i < liste.length - 1 ? '1px solid var(--th-line-3)' : 'none' }}>
                    {rang(z)}{nameEl(z)}{team(z)}
                    <span style={mono}>{z.b180 || ''}</span>
                    <span style={mono}>{z.b171 || ''}</span>
                    <span style={mono}>{mitBest(z.hfAnzahl, z.highFinish)}</span>
                    <span style={mono}>{mitBest(z.slAnzahl, z.shortLeg)}</span>
                    <span style={{ ...mono, fontWeight: 800, fontSize: 13, color: 'var(--th-text-strong)' }}>{zahl(hlWert(z, gesamt, abende))}</span>
                  </div>
                ))}
              </>
            ) : (
              <>
                <div style={{ ...kopf, gridTemplateColumns: statCols }}>
                  <span>#</span><span>Spieler</span><span>Team</span>
                  <span style={{ textAlign: 'right' }}>Anzahl</span>
                  <span style={{ textAlign: 'right' }}>{art === 'hf' ? 'Höchstes' : art === 'sl' ? 'Kürzestes' : ''}</span>
                </div>
                {liste.map((z, i) => (
                  <div key={z.key} style={{ display: 'grid', gridTemplateColumns: statCols, gap: 6, alignItems: 'center', padding: '8px 14px', borderBottom: i < liste.length - 1 ? '1px solid var(--th-line-3)' : 'none' }}>
                    {rang(z)}{nameEl(z)}{team(z)}
                    <span style={{ ...mono, fontWeight: 800, fontSize: 13, color: 'var(--th-text-strong)' }}>{anzahl(z, art)}</span>
                    <span style={mono}>{art === 'hf' ? z.highFinish ?? '' : art === 'sl' && z.shortLeg != null ? `${z.shortLeg} Darts` : ''}</span>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* Handy: Rang, Name, Team, Bilanz und Punkte (bzw. Anzahl) in einer Zeile — das bestimmt die
              Reihenfolge; Legs und Highlights klein darunter. */}
          <div className="e27-m">
            <div style={{ ...kopf, display: 'flex', justifyContent: 'space-between' }}>
              <span>Spieler</span>
              <span>{art === 'punkte' ? 'S-N · Punkte' : art === 'highlights' ? 'Highlight-Punkte' : 'Anzahl'}</span>
            </div>
            {liste.map((z, i) => {
              const zweite = art === 'highlights'
                ? [z.b180 > 0 && `180×${z.b180}`, z.b171 > 0 && `171×${z.b171}`,
                    z.hfAnzahl > 0 && `HF ${z.hfAnzahl} (${z.highFinish})`, z.slAnzahl > 0 && `SL ${z.slAnzahl} (${z.shortLeg})`,
                    gesamt && findLiga27(team27(z.teamId)?.league)?.name]
                : art === 'punkte'
                ? [`${z.legsWon}:${z.legsLost} Legs`, z.b180 > 0 && `180×${z.b180}`, z.b171 > 0 && `171×${z.b171}`,
                    z.hfAnzahl > 0 && `HF ${z.hfAnzahl} (${z.highFinish})`, z.slAnzahl > 0 && `SL ${z.slAnzahl} (${z.shortLeg})`]
                : [art === 'hf' && z.highFinish != null && `höchstes ${z.highFinish}`, art === 'sl' && z.shortLeg != null && `kürzestes ${z.shortLeg} Darts`,
                    gesamt && findLiga27(team27(z.teamId)?.league)?.name];
              const teile = zweite.filter(Boolean) as string[];
              return (
                <div key={z.key} style={{ padding: '9px 14px', borderBottom: i < liste.length - 1 ? '1px solid var(--th-line-3)' : 'none' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: art === 'punkte' ? '26px minmax(0,1fr) auto auto 40px' : '26px minmax(0,1fr) auto 40px', gap: 8, alignItems: 'center' }}>
                    {rang(z)}{nameEl(z)}{team(z, true)}
                    {/* Bilanz nur bei „Punkte“ (Betreiber, 01.11.2026) — in den Highlight-Listen war unklar, was sie bedeutet. */}
                    {art === 'punkte' && <span style={{ ...mono, fontSize: 12 }}>{z.wins}-{z.losses}</span>}
                    <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 16, color: 'var(--th-text-strong)', textAlign: 'right' }}>
                      {art === 'punkte' ? z.points : art === 'highlights' ? zahl(hlWert(z, gesamt, abende)) : `${anzahl(z, art)}×`}
                    </span>
                  </div>
                  {teile.length > 0 && (
                    <div style={{ paddingLeft: 34, marginTop: 2, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 10.5, color: 'var(--th-text-faint)', lineHeight: 1.6 }}>
                      {teile.map((t, k) => <span key={k}>{k > 0 && punkt}{t}</span>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {offen && (
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--th-line-4)', fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-faint)', lineHeight: 1.5 }}>
          <span style={{ color: '#9A6B00', fontWeight: 800 }}>*</span> enthält Ergebnisse, die der Gegner noch nicht bestätigt hat.
        </div>
      )}
      {mehrLink && (
        <Link href={mehrLink} style={{ display: 'block', padding: '10px 14px', borderTop: '1px solid var(--th-line-4)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none' }}>
          Ligaübergreifend: Highlights aller Ligen und Ligavergleich →
        </Link>
      )}
    </div>
  );
}
