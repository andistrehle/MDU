// ============================================================
// Saison 2026/2027 — vorläufiger Spielplan, Ligen, Teams (öffentlich)
// ============================================================
// Quelle: lib/data/saison-2027.generated.json (erzeugt von
// scripts/mdu-saison-2027-snapshot.ts aus dem Spielplan-Vorschlag + DB).
//
// Die Saison 2025/2026 bleibt unverändert in lib/data (SEASONS 'season-2026')
// und wird öffentlich als ARCHIV gezeigt (Adressen …/2025-26 bzw.
// ?saison=2025-26). Diese Datei ist die einzige Quelle für 2026/27 auf den
// öffentlichen Seiten — Spieltermine sind VORLÄUFIG: feste Spielwochenenden
// (Fr–So), Tag und Uhrzeit machen die TCs in der TC-Sitzung aus.
// ============================================================
import data from './saison-2027.generated.json';
import type { SpielplanData } from '@/lib/spielplan/types';
import { TERMINE_2027 as TERMINE_MASTERPLAN, HEIMRECHT_GETAUSCHT, type Termin27 } from './termine-2027';
import VERLEGUNGEN_JSON from './verlegungen-2027.json';
import HEIMRECHT_JSON from './heimrecht-2027.json';

/** Von den TCs verlegte Spiele (Seite schreibt per Commit, Migration 0050 /
 *  lib/server/verlegung.ts) — liegen ÜBER den Masterplan-Terminen. Schlüssel
 *  = Begegnung Heim|Gast nach ALLEN Heimrechttauschen (beim Tausch schreibt die
 *  Seite die betroffenen Schlüssel mit um). */
export const VERLEGUNGEN_2027 = VERLEGUNGEN_JSON as Record<string, VerlegungEintrag>;
/** Eintrag in verlegungen-2027.json: neuer Termin — ODER „verlegt, Termin offen“ (`offen`, Betreiber 17.12.2026, Klick-Umfrage):
 *  dann gibt es keinen Termin, `alt` ist der Tag, an dem das Spiel ursprünglich stattfinden sollte. */
export type VerlegungEintrag = { datum?: string; uhrzeit?: string; offen?: boolean; alt?: string; am?: string };

/** Von den TCs getauschtes Heimrecht (Migration 0053, lib/server/verlegung.ts).
 *  a|b = Hinspiel VOR dem Tausch. Jeder Eintrag schaltet die Paarung um (ein
 *  zweiter Tausch derselben Paarung tauscht zurück). Datum/Uhrzeit bleiben:
 *  die Masterplan-Termine der beiden Spiele wechseln den Schlüssel mit. */
export const HEIMRECHT_TCS_2027 = HEIMRECHT_JSON as { a: string; b: string; am?: string }[];

const TERMINE_BASIS: Record<string, Termin27> = { ...TERMINE_MASTERPLAN };
for (const { a, b } of HEIMRECHT_TCS_2027) {
  const hin = TERMINE_BASIS[`${a}|${b}`], rueck = TERMINE_BASIS[`${b}|${a}`];
  delete TERMINE_BASIS[`${a}|${b}`]; delete TERMINE_BASIS[`${b}|${a}`];
  if (hin) TERMINE_BASIS[`${b}|${a}`] = hin;
  if (rueck) TERMINE_BASIS[`${a}|${b}`] = rueck;
}
const TERMINE_2027: Record<string, Termin27> = {
  ...TERMINE_BASIS,
  ...Object.fromEntries(Object.entries(VERLEGUNGEN_2027).filter(([, v]) => !v.offen && v.datum).map(([k, v]) => [k, { datum: v.datum!, ...(v.uhrzeit ? { uhrzeit: v.uhrzeit } : {}) }])),
};
for (const [k, v] of Object.entries(VERLEGUNGEN_2027)) if (v.offen) delete TERMINE_2027[k];

/** Verlegt, aber noch ohne Nachholtermin (Kennung Heim|Gast → ursprünglicher Tag bzw. ''). */
export const TERMIN_OFFEN_2027: ReadonlyMap<string, string> = new Map(
  Object.entries(VERLEGUNGEN_2027).filter(([, v]) => v.offen).map(([k, v]) => [k, v.alt ?? '']));
export const istTerminOffen = (key: string) => TERMIN_OFFEN_2027.has(key);
import type { Match } from './matches';

export const NEUE_SAISON = { id: 'season-2027', name: 'Saison 2026/2027', kurz: '2026/27' } as const;
export const ARCHIV_SAISON = { id: 'season-2026', name: 'Saison 2025/2026', kurz: '2025/26', slug: '2025-26' } as const;

/** Suchparameter/Pfadteil, der auf Detailseiten ins Archiv schaltet. */
export const ARCHIV_PARAM = 'saison';
export const istArchivParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) === ARCHIV_SAISON.slug;

/** TC-Sitzung, in der die genauen Termine festgelegt werden. */
export const TC_SITZUNG = '2026-10-11';
/** Reiter der Liga-Seite 2026/27 (hier statt in der Client-Komponente, damit
 *  die Server-Seite ?tab= auflösen kann — aus 'use client'-Dateien kommen nur Komponenten). */
export const TABS_27 = ['Übersicht', 'Tabelle', 'Spielplan', 'Ergebnisse', 'Einzelrangliste', 'Teams'] as const;

export type Liga27Code = 'la' | 'a' | 'b1' | 'b2' | 'c';
export interface Liga27 {
  code: Liga27Code;
  name: string;
  /** Anzeige-Stufe wie bei den Ligen-Karten (z. B. „B Liga"). */
  tier: string;
  color: string;
  description: string;
  teams: string[];
}
export interface Team27 { id: string; name: string; short: string; color: string; logoUrl: string | null; venueId: string | null; league: Liga27Code }
export interface Venue27 { id: string; name: string; address: string | null }
export interface Spiel27 { home: string; away: string; derby: boolean }
export interface Spieltag27 { nr: number; half: 'hin' | 'rueck'; fri: string; sun: string; games: Spiel27[]; bye: string | null }

const META: Record<Liga27Code, Omit<Liga27, 'code' | 'teams'>> = {
  la: { name: 'La Liga', tier: 'La Liga', color: '#E8B84A', description: 'Höchste Spielklasse der Münchner Dart Union' },
  a:  { name: 'A Liga',  tier: 'A Liga',  color: '#D40000', description: 'Zweithöchste Spielklasse der Münchner Dart Union' },
  b1: { name: 'B1 Liga', tier: 'B Liga',  color: '#3B82F6', description: 'Dritte Spielklasse, Staffel 1' },
  b2: { name: 'B2 Liga', tier: 'B Liga',  color: '#6366F1', description: 'Dritte Spielklasse, Staffel 2' },
  c:  { name: 'C Liga',  tier: 'C Liga',  color: '#10B981', description: 'Vierte Spielklasse der Münchner Dart Union' },
};

type Raw = {
  planGeneratedAt: string;
  skipped: { fri: string; label: string }[];
  leagues: { key: string; teams: string[] }[];
  teams: Record<string, Omit<Team27, 'id' | 'league'> & { league: string }>;
  venues: Record<string, { name: string; address: string | null }>;
  weekends: { fri: string; sun: string }[];
  schedule: Record<string, { nr: number; half: string; weekendIndex: number; bye: string | null; games: Spiel27[] }[]>;
};
const RAW = data as unknown as Raw;

// Plan mit Heimrechttausch (termine-2027.ts): Heim und Gast getauscht, Spieltag
// bleibt. ALLES liest den Plan über SCHEDULE, nie über RAW.schedule.
// Masterplan-HRT + Tausch durch die TCs; jede Nennung schaltet die Paarung um.
const TAUSCH_ZAEHLER = new Map<string, number>();
for (const [a, b] of [...HEIMRECHT_GETAUSCHT, ...HEIMRECHT_TCS_2027.map(e => [e.a, e.b] as [string, string])]) {
  const k = [a, b].sort().join('|');
  TAUSCH_ZAEHLER.set(k, (TAUSCH_ZAEHLER.get(k) ?? 0) + 1);
}
const TAUSCH = new Set([...TAUSCH_ZAEHLER].filter(([, n]) => n % 2 === 1).flatMap(([k]) => { const [a, b] = k.split('|'); return [`${a}|${b}`, `${b}|${a}`]; }));
const SCHEDULE: Raw['schedule'] = Object.fromEntries(Object.entries(RAW.schedule).map(([lg, mds]) => [lg, mds.map(m => ({
  ...m, games: m.games.map(g => (TAUSCH.has(`${g.home}|${g.away}`) ? { ...g, home: g.away, away: g.home } : g)),
}))]));

export const LIGEN_2027: Liga27[] = RAW.leagues.map(l => ({ code: l.key as Liga27Code, teams: l.teams, ...META[l.key as Liga27Code] }));

export const findLiga27 = (code: string | null | undefined): Liga27 | undefined =>
  LIGEN_2027.find(l => l.code === (code ?? '').toLowerCase());

export function team27(id: string): Team27 | undefined {
  const t = RAW.teams[id];
  return t ? { ...t, id, league: t.league as Liga27Code } : undefined;
}
export const alleTeams27 = (): Team27[] => Object.keys(RAW.teams).map(id => team27(id)!);

export function venue27(id: string | null | undefined): Venue27 | undefined {
  const v = id ? RAW.venues[id] : undefined;
  return v ? { id: id!, ...v } : undefined;
}
export const alleVenues27 = (): Venue27[] => Object.keys(RAW.venues).map(id => venue27(id)!);

export function spieltage27(code: Liga27Code): Spieltag27[] {
  return (SCHEDULE[code] ?? [])
    .map(m => ({ nr: m.nr, half: m.half as 'hin' | 'rueck', fri: RAW.weekends[m.weekendIndex].fri, sun: RAW.weekends[m.weekendIndex].sun, games: m.games, bye: m.bye }))
    .sort((a, b) => a.nr - b.nr);
}

export interface TeamSpiel27 { spieltag: number; half: 'hin' | 'rueck'; fri: string; sun: string; heim: boolean; gegner: string; derby: boolean }
/** Alle Spiele eines Teams in zeitlicher Reihenfolge; Spieltage mit Freilos als `gegner: ''`. */
export function spieleFuerTeam27(teamId: string): TeamSpiel27[] {
  const t = team27(teamId);
  if (!t) return [];
  return spieltage27(t.league).map(md => {
    const g = md.games.find(x => x.home === teamId || x.away === teamId);
    return g
      ? { spieltag: md.nr, half: md.half, fri: md.fri, sun: md.sun, heim: g.home === teamId, gegner: g.home === teamId ? g.away : g.home, derby: g.derby }
      : { spieltag: md.nr, half: md.half, fri: md.fri, sun: md.sun, heim: false, gegner: '', derby: false };
  });
}

// ── Begegnungen (feste Kennung je Spiel) ─────────────────────
// In der Doppelrunde gibt es jede Paarung mit festem Heimrecht genau einmal —
// Heim|Gast ist damit die Kennung eines Spiels. Daran hängen Termin
// (termine-2027.ts) und Spielbericht (match_reports: season_id + Heim + Gast,
// eindeutig, Migration 0042).
export const begegnungKey = (home: string, away: string) => `${home}|${away}`;

export interface Begegnung27 {
  key: string;
  liga: Liga27Code;
  spieltag: number;
  half: 'hin' | 'rueck';
  /** Plan-Wochenende */
  fri: string;
  sun: string;
  home: string;
  away: string;
  derby: boolean;
  /** Fester Termin aus dem Masterplan, falls schon eingetragen. */
  termin: Termin27 | null;
  /** Verlegt, Nachholtermin steht noch nicht fest (`termin` ist dann null). */
  terminOffen?: boolean;
}

export function alleBegegnungen27(): Begegnung27[] {
  return LIGEN_2027.flatMap(l => spieltage27(l.code).flatMap(md => md.games.map(g => ({
    key: begegnungKey(g.home, g.away), liga: l.code, spieltag: md.nr, half: md.half,
    fri: md.fri, sun: md.sun, home: g.home, away: g.away, derby: g.derby,
    termin: TERMINE_2027[begegnungKey(g.home, g.away)] ?? null,
    ...(TERMIN_OFFEN_2027.has(begegnungKey(g.home, g.away)) ? { terminOffen: true } : {}),
  }))));
}

export function begegnung27(home: string, away: string): Begegnung27 | undefined {
  return alleBegegnungen27().find(b => b.home === home && b.away === away);
}

/** Präfix der Spiel-Kennung 2026/27 im Format der alten Spielliste (Foto-Upload). */
export const MATCH_ID_PREFIX_27 = 's27:';

/**
 * Begegnungen 2026/27 im Format der alten Spielliste (`Match`, lib/data/matches.ts)
 * — für den Foto-Upload, der Begegnungen über diese Form auswählt und speichert
 * (match_report_uploads.match_id). Kennung: „s27:Heim|Gast".
 */
export function spiele27AlsMatch(): Match[] {
  return alleBegegnungen27().map(b => ({
    id: MATCH_ID_PREFIX_27 + b.key, seasonId: NEUE_SAISON.id, leagueId: b.liga, matchday: b.spieltag,
    round: b.half === 'hin' ? 'hinrunde' : 'rueckrunde',
    homeTeamId: b.home, awayTeamId: b.away,
    homeTeamName: team27(b.home)?.name ?? b.home, awayTeamName: team27(b.away)?.name ?? b.away,
    date: b.termin?.datum ?? b.fri, time: b.termin?.uhrzeit ?? null,
    status: 'scheduled', result: null,
  }));
}

/** „Fr 23.10.2026 · 20:00" bzw. das Plan-Wochenende, solange kein Termin feststeht. */
export function terminText(b: Pick<Begegnung27, 'fri' | 'sun' | 'termin' | 'terminOffen'>): string {
  if (b.terminOffen) return TERMIN_OFFEN_TEXT;
  if (!b.termin) return `Wochenende ${wochenendeText(b.fri, b.sun)}`;
  return `${datumText(b.termin.datum)}${b.termin.uhrzeit ? ` · ${b.termin.uhrzeit} Uhr` : ''}`;
}

export const TERMIN_OFFEN_TEXT = 'Verlegt – neuer Termin folgt';

/** Heutiges Datum in München als ISO (YYYY-MM-DD). */
const heuteMuenchen = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

/** Fester Termin einer Begegnung (Masterplan), falls eingetragen. */
export const termin27 = (home: string, away: string): Termin27 | null => TERMINE_2027[begegnungKey(home, away)] ?? null;

/** „Fr 23.10. · 20:00" (ohne Jahr, für Listen). */
export function terminKurz(t: Termin27): string {
  const x = d(t.datum);
  return `${WOCHENTAG[x.getUTCDay()]} ${x.getUTCDate()}.${x.getUTCMonth() + 1}.${t.uhrzeit ? ` · ${t.uhrzeit}` : ''}`;
}

/** Liegt der feste Termin außerhalb des Plan-Wochenendes (verlegt)? */
export const terminVerlegt = (t: Termin27 | null, fri: string, sun: string) => !!t && (t.datum < fri || t.datum > sun);

/** Nächstes Spielwochenende (ab heute) mit allen Spielen aller Ligen — für die
 *  Startseite. Maßgeblich ist der feste Termin, sonst das Plan-Wochenende; ein
 *  verlegtes Spiel steht also an seinem echten Wochenende. Ein spielfreies Wochenende wird
 *  übersprungen (es zählt das früheste offene Datum). null nach Saisonende. */
export function naechstesWochenende27(heute = heuteMuenchen()): { fri: string; sun: string; nurUnterDerWoche?: boolean; spiele: { liga: Liga27; spiel: Spiel27; termin: Termin27 | null }[] } | null {
  const alle = alleBegegnungen27().filter(b => !b.terminOffen).map(b => ({ b, datum: b.termin?.datum ?? b.fri })).filter(x => x.datum >= heute);
  if (!alle.length) return null;
  const erstes = alle.reduce((m, x) => (x.datum < m ? x.datum : m), alle[0].datum);
  // Freitag–Sonntag um das früheste Datum. Liegt es unter der Woche (Mo–Do, verlegtes Spiel), gilt das
  // KOMMENDE Wochenende und das Spiel unter der Woche steht mit dabei — vorher rechnete ein Montagsspiel
  // auf das vergangene Wochenende zurück und die Karte blieb leer (Betreiber 28.12.2026).
  const x = d(erstes), tag = x.getUTCDay(), back = tag === 5 ? 0 : tag === 6 ? 1 : tag === 0 ? 2 : tag - 5;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const fri = iso(x.getTime() - back * 864e5), sun = iso(x.getTime() + (2 - back) * 864e5);
  const imFenster = alle.filter(y => y.datum <= sun)
    .sort((a, b) => a.datum.localeCompare(b.datum) || (a.b.termin?.uhrzeit ?? '').localeCompare(b.b.termin?.uhrzeit ?? ''));
  // Reihum über die Ligen (La, A, B1, B2, C, La, …), damit schon die ersten
  // Karten der Startseite (am Handy nur drei) mehrere Ligen zeigen.
  const jeLiga = LIGEN_2027.map(liga => imFenster.filter(y => y.b.liga === liga.code)
    .map(y => ({ liga, spiel: { home: y.b.home, away: y.b.away, derby: y.b.derby }, termin: y.b.termin })));
  const spiele: { liga: Liga27; spiel: Spiel27; termin: Termin27 | null }[] = [];
  for (let i = 0; jeLiga.some(l => i < l.length); i++) for (const l of jeLiga) if (l[i]) spiele.push(l[i]);
  // Steht am Wochenende selbst nichts an (nur das Spiel unter der Woche), sagt die Überschrift „Diese Woche“.
  return { fri, sun, spiele, nurUnterDerWoche: !imFenster.some(y => y.datum >= fri) };
}

/** Erstes/letztes Spielwochenende der Saison (alle Ligen gleich). */
export const SAISON_START = RAW.weekends[0].fri;
export const SAISON_ENDE = RAW.weekends[RAW.weekends.length - 1].sun;

// ── Datumsanzeige ────────────────────────────────────────────
const WOCHENTAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const d = (iso: string) => new Date(iso + 'T12:00:00Z');
/** „23.–25.10.2026" bzw. über den Monatswechsel „30.10.–1.11.2026". */
export function wochenendeText(fri: string, sun: string, mitJahr = true): string {
  const a = d(fri), b = d(sun);
  const jahr = mitJahr ? String(b.getUTCFullYear()) : '';
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}.–${b.getUTCDate()}.${b.getUTCMonth() + 1}.${jahr}`
    : `${a.getUTCDate()}.${a.getUTCMonth() + 1}.–${b.getUTCDate()}.${b.getUTCMonth() + 1}.${jahr}`;
}
/** „Fr 23.10.2026" */
export const datumText = (iso: string) => { const x = d(iso); return `${WOCHENTAG[x.getUTCDay()]} ${x.getUTCDate()}.${x.getUTCMonth() + 1}.${x.getUTCFullYear()}`; };

/**
 * Spielplan im Format der Druckvorlagen (lib/spielplan/printing.ts), aber mit
 * Team- und Lokalnamen aus der DB (Momentaufnahme) statt der Generator-Namen —
 * damit Ausdruck und Webseite dieselben Namen zeigen (z. B. „Zur flotten Biene").
 */
export function spielplanDaten27(): SpielplanData {
  const nm = (id: string | null) => (id ? (RAW.teams[id]?.name ?? id) : null);
  const ort = (id: string) => venue27(RAW.teams[id]?.venueId)?.name ?? '';
  const schedule: SpielplanData['schedule'] = {};
  for (const [key, mds] of Object.entries(SCHEDULE)) {
    schedule[key] = mds.map(m => ({
      nr: m.nr, half: m.half as 'hin' | 'rueck', weekendIndex: m.weekendIndex, bye: nm(m.bye),
      games: m.games.map(g => ({ home: nm(g.home)!, away: nm(g.away)!, venue: ort(g.home), derby: g.derby })),
    }));
  }
  return {
    generatedAt: RAW.planGeneratedAt,
    leagues: LIGEN_2027.map(l => ({ key: l.code, label: l.name, teams: l.teams.map(id => ({ name: nm(id)!, venue: ort(id) })) })),
    schedule,
    weekends: RAW.weekends,
    skipped: RAW.skipped,
    maxMatchday: Math.max(...Object.values(SCHEDULE).map(x => x.length)),
    venueClusterObjective: 0,
  };
}

// ── Auf- und Abstieg 2026/27 (vom Betreiber festgelegt, 01.10.2026) ──────
// Je Liga eine Zeile pro Tabellenplatz. Keine Relegation zwischen A und La:
// aus der A steigen drei direkt auf, aus der La einer direkt ab.
// Relegationsspiele am Saisonende: A-7. ↔ B2-2. (um die A Liga) und
// B2-6. ↔ C-3. (um die B Liga) — Sieger oben, Verlierer unten; die
// Ligagrößen ändern sich dadurch nicht.
export type Stufe = 'La' | 'A' | 'B' | 'C';
export type Zone = 'auf' | 'rel' | 'ab' | 'bleibt';
export interface PlatzRegel { zone: Zone; text: string; ziel?: Stufe }

const STUFE: Record<Liga27Code, Stufe> = { la: 'La', a: 'A', b1: 'B', b2: 'B', c: 'C' };
const bleibt: PlatzRegel = { zone: 'bleibt', text: 'bleibt' };
const auf = (ziel: Stufe): PlatzRegel => ({ zone: 'auf', text: `Aufstieg → ${ziel}`, ziel });
const ab = (ziel: Stufe): PlatzRegel => ({ zone: 'ab', text: `Abstieg → ${ziel}`, ziel });
const rel = (gegen: string): PlatzRegel => ({ zone: 'rel', text: `Relegation vs ${gegen}` });

export const AUF_AB_2027: Record<Liga27Code, PlatzRegel[]> = {
  la: [bleibt, bleibt, bleibt, bleibt, bleibt, ab('A')],
  a:  [auf('La'), auf('La'), auf('La'), bleibt, bleibt, bleibt, rel('B2-2.'), ab('B'), ab('B')],
  b1: [auf('A'), auf('A'), bleibt, bleibt, bleibt, bleibt, ab('C'), ab('C')],
  b2: [auf('A'), rel('A-7.'), bleibt, bleibt, bleibt, rel('C-3.'), ab('C')],
  c:  [auf('B'), auf('B'), rel('B2-6.'), bleibt, bleibt, bleibt, bleibt],
};

export const RELEGATIONEN_2027 = [
  { oben: 'A-7.', unten: 'B2-2.', um: 'die A Liga' },
  { oben: 'B2-6.', unten: 'C-3.', um: 'die B Liga' },
] as const;

/** Ligagrößen der Saison 2027/28 nach diesen Regeln (Relegation ist größenneutral). */
export function groessenNaechsteSaison(): Record<Stufe, number> {
  const n: Record<Stufe, number> = { La: 0, A: 0, B: 0, C: 0 };
  for (const l of LIGEN_2027) {
    const regeln = AUF_AB_2027[l.code];
    if (regeln.length !== l.teams.length) throw new Error(`AUF_AB_2027.${l.code}: ${regeln.length} Plätze, Liga hat ${l.teams.length} Teams`);
    for (const r of regeln) n[r.ziel ?? STUFE[l.code]]++;
  }
  return n;
}

// ── Spielort-Plan (für die Wirte) ─────────────────────────────
export interface VenueSpiel27 {
  liga: Liga27; spieltag: number; spiel: Spiel27;
  /** Fester Termin (Masterplan), null = nur das Plan-Wochenende steht fest. */
  termin: Termin27 | null;
  /** Termin liegt außerhalb seines Plan-Wochenendes. */
  verlegt: boolean;
}
export interface VenueWochenende27 {
  /** Kalender-Wochenende Freitag–Sonntag */
  fri: string; sun: string;
  spiele: VenueSpiel27[];
}
/** Block im Spielort-Plan: ein Wochenende mit Heimspielen, oder eine Strecke
 *  aufeinanderfolgender Wochenenden ohne Heimspiel (zusammengefasst). */
export type VenueBlock27 =
  | { art: 'woche'; w: VenueWochenende27 }
  | { art: 'frei'; fri: string; sun: string; anzahl: number };

const isoTag = (t: number) => new Date(t).toISOString().slice(0, 10);
const freitagVon = (datum: string) => { const x = d(datum); return isoTag(x.getTime() - ((x.getUTCDay() + 2) % 7) * 864e5); };

/** Alle KALENDER-Wochenenden der Saison (Fr–So, lückenlos vom ersten bis zum
 *  letzten Heimspiel bzw. Saisonrahmen) mit den Heimspielen in einem Lokal, nach
 *  dem ECHTEN Termin: Heimrechttausch ist eingerechnet (alleBegegnungen27), ein
 *  verlegtes Spiel steht an seinem echten Wochenende. Für den Wirt zählt, wann
 *  sein Lokal belegt ist — nicht, welches Plan-Wochenende es einmal war. */
export function heimspieleImLokal27(venueId: string): VenueWochenende27[] {
  const spiele: (VenueSpiel27 & { fri: string })[] = [];
  for (const b of alleBegegnungen27()) {
    if (team27(b.home)?.venueId !== venueId || b.terminOffen) continue;
    const liga = findLiga27(b.liga);
    if (!liga) continue;
    spiele.push({ fri: b.termin ? freitagVon(b.termin.datum) : b.fri, liga, spieltag: b.spieltag,
      spiel: { home: b.home, away: b.away, derby: b.derby }, termin: b.termin, verlegt: terminVerlegt(b.termin, b.fri, b.sun) });
  }
  const start = [SAISON_START, ...spiele.map(s => s.fri)].sort()[0];
  const ende = [freitagVon(SAISON_ENDE), ...spiele.map(s => s.fri)].sort().at(-1)!;
  const ligaRang = (c: string) => LIGEN_2027.findIndex(l => l.code === c);
  const wochen: VenueWochenende27[] = [];
  for (let t = d(start).getTime(); isoTag(t) <= ende; t += 7 * 864e5) {
    const fri = isoTag(t);
    wochen.push({
      fri, sun: isoTag(t + 2 * 864e5),
      spiele: spiele.filter(s => s.fri === fri).map(s => ({ liga: s.liga, spieltag: s.spieltag, spiel: s.spiel, termin: s.termin, verlegt: s.verlegt }))
        .sort((x, y) => (x.termin?.datum ?? fri).localeCompare(y.termin?.datum ?? fri)
          || (x.termin?.uhrzeit ?? '99').localeCompare(y.termin?.uhrzeit ?? '99') || ligaRang(x.liga.code) - ligaRang(y.liga.code)),
    });
  }
  return wochen;
}

/** Wochenenden ohne Heimspiel am Stück zu einem Block zusammenfassen. */
export function venueBloecke27(wochen: VenueWochenende27[]): VenueBlock27[] {
  const out: VenueBlock27[] = [];
  for (const w of wochen) {
    const letzter = out.at(-1);
    if (w.spiele.length) out.push({ art: 'woche', w });
    else if (letzter?.art === 'frei') { letzter.sun = w.sun; letzter.anzahl++; }
    else out.push({ art: 'frei', fri: w.fri, sun: w.sun, anzahl: 1 });
  }
  return out;
}

/** Kalenderwoche nach ISO 8601. */
export function kalenderwoche(iso: string): number {
  const x = d(iso);
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  const jan1 = Date.UTC(x.getUTCFullYear(), 0, 1);
  return Math.ceil(((x.getTime() - jan1) / 864e5 + 1) / 7);
}

/** „Fr 23.10." (ohne Uhrzeit). */
export function datumKurz27(iso: string): string {
  const x = d(iso);
  return `${WOCHENTAG[x.getUTCDay()]} ${x.getUTCDate()}.${x.getUTCMonth() + 1}.`;
}
