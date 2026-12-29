// ============================================================
// WM-Tipp: Abgleich mit Sport1 (Betreiber 09.12.2026, per Klick-Umfrage) — reine Rechnung
// ============================================================
// Quelle: die Daten hinter sport1.de/daten/darts-sport/pdc-darts-wm/spielplan (Sportradar). Sport1 liefert
// die ganze WM in EINER Antwort: alle Runden, Anfangszeiten, Ergebnisse (period FULL_TIME) und die Paarungen,
// sobald beide Spieler feststehen. Der Server holt sie stündlich (lib/server/wm-sport1.ts).
//  · Ergebnisse zählen sofort. Ein schon eingetragenes Ergebnis wird NIE überschrieben — weicht Sport1 ab,
//    steht es nur in der Meldung (die Ligaleitung entscheidet).
//  · Neue Paarungen kommen automatisch dazu.
//  · Namen und Zeiten folgen Sport1 (die Vorab-Tipps vergleichen Namen — es darf nur EINE Schreibweise geben).
//    Heim/Gast bleiben, wie sie in der DB stehen (sonst drehten sich die Tipps um).
//  · Tippschluss = Anpfiff des einzelnen Spiels (Betreiber 09.12.2026). Weil die Zeiten der späteren Spiele einer
//    Session nur geschätzt sind und oft früher losgeht, schließt der Abgleich ein Spiel SOFORT, sobald Sport1 es als
//    laufend (oder fertig) meldet — Beginn = jetzt. Ein Beginn, der schon vorbei ist, wird nie mehr nach hinten
//    verschoben (sonst ginge ein laufendes Spiel wieder auf).
// ============================================================

import { ZIEL_JE_RUNDE, type Runde, type WmSpiel } from './wm-tipp';

export const SPORT1_URL = 'https://www.sport1.de/wp-json/remote-data-blocks/v1/remote-data?_envelope=true';
export const SPORT1_ANFRAGE = {
  block_name: 'remote-data-blocks/gameplan', query_key: 'display', post_id: false,
  query_inputs: [{
    sportId: 'sr:sport:22', competitionId: 'sr:competition:616', seasonId: 'sr:season:136450', langId: 'de',
    page: 0, limit: 200, fromDate: '2026-12-01T00:00:00.000Z', toDate: '2027-01-10T00:00:00.000Z',
  }],
};

const RUNDE: Record<string, Runde> = {
  ROUND_OF_128: 'r1', ROUND_OF_64: 'r2', ROUND_OF_32: 'r3', ROUND_OF_16: 'r4', QUARTER_FINALS: 'vf', SEMI_FINALS: 'hf', FINAL: 'f',
};

export interface Sport1Spiel { id: string; runde: Runde; start: string | null; a: string; b: string; setsA: number | null; setsB: number | null; fertig: boolean; laeuft?: boolean;
  /** Zwischenstand in Sätzen, nur solange das Spiel läuft (Betreiber 19.12.2026). */
  liveA?: number; liveB?: number }

/** „de Zwaan, Jeffrey“ → „Jeffrey de Zwaan“. Platzhalter (leer, TBD) → ''. */
export function nameAusSport1(roh: string | null | undefined): string {
  const s = (roh ?? '').trim();
  if (!s || /^(tbd|tba|n\.?\s?n\.?|\?)$/i.test(s)) return '';
  const i = s.indexOf(',');
  return i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`.trim();
}

type Roh = {
  id?: string; scheduledStartTime?: string | null; roundType?: string | null; period?: string | null; isLive?: boolean | null;
  homeScore?: number | null; awayScore?: number | null; homeTeam?: { id?: string; name?: string } | null; awayTeam?: { id?: string; name?: string } | null;
  matchInfo?: { winnerTeamId?: string | null } | null;
};

/** Antwort von Sport1 → Spiele. Wirft, wenn die Form nicht mehr stimmt (dann lieber nichts tun). */
export function sport1Lesen(antwort: unknown): Sport1Spiel[] {
  const wert = (antwort as { body?: { results?: { result?: { matches_json?: { value?: string } } }[] } })?.body?.results?.[0]?.result?.matches_json?.value;
  if (typeof wert !== 'string') throw new Error('Sport1: unerwartete Antwort (matches_json fehlt)');
  const roh = JSON.parse(wert) as Roh[];
  if (!Array.isArray(roh)) throw new Error('Sport1: matches_json ist keine Liste');
  const out: Sport1Spiel[] = [];
  for (const m of roh) {
    const runde = RUNDE[m.roundType ?? ''];
    if (!runde || !m.id) continue;
    const stand = m.homeScore != null && m.awayScore != null && m.homeScore !== m.awayScore;
    // Sport1 setzt FULL_TIME oft erst lange nach dem Ende (29.12.2026, Hopp – Chisnall: 2:4 stand da, period blieb leer). Dann gilt das
    // Spiel als beendet, sobald Sport1 selbst den Sieger nennt, er zum Stand passt und das Spiel nicht mehr als laufend geführt wird.
    const sieger = m.matchInfo?.winnerTeamId;
    const fuehrt = stand ? (m.homeScore! > m.awayScore! ? m.homeTeam?.id : m.awayTeam?.id) : null;
    const siegerSteht = stand && !!sieger && sieger === fuehrt && m.isLive !== true && m.period == null;
    const fertig = stand && (m.period === 'FULL_TIME' || siegerSteht);
    const laeuft = !fertig && (m.isLive === true || (!!m.period && !['PRE_MATCH', 'NOT_STARTED', 'FULL_TIME'].includes(m.period)));
    const zahl = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 9;
    out.push({
      id: m.id, runde, start: m.scheduledStartTime ?? null,
      a: nameAusSport1(m.homeTeam?.name), b: nameAusSport1(m.awayTeam?.name),
      setsA: fertig ? m.homeScore! : null, setsB: fertig ? m.awayScore! : null, fertig,
      laeuft,
      ...(laeuft && zahl(m.homeScore) && zahl(m.awayScore) ? { liveA: m.homeScore!, liveB: m.awayScore! } : {}),
    });
  }
  return out;
}

const norm = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
/** Nachname = letztes Wort (reicht zum Zuordnen; „Rob Owen“ ↔ „Robert Owen“). */
const nachname = (n: string) => norm(n.trim().split(/\s+/).pop() ?? '');
const gleich = (x: string, y: string) => !!x && !!y && (norm(x) === norm(y) || nachname(x) === nachname(y));

export interface Aenderung { id: string; felder: Partial<Pick<WmSpiel, 'beginn' | 'spieler_a' | 'spieler_b' | 'sets_a' | 'sets_b'>>; text: string[] }
export interface Abgleich {
  aendern: Aenderung[];
  neu: Omit<WmSpiel, 'id'>[];
  ergebnisse: number;
  abweichungen: string[];
  /** Zwischenstände laufender Spiele als [Spiel-Kennung der DB, Sätze A, Sätze B] — in der Richtung der DB, wird nicht gespeichert. */
  live: [string, number, number][];
}

/** So kurz vor dem Beginn wandert er nicht mehr nach hinten. */
export const NICHT_SPAETER_MS = 3 * 3600_000;

const zeitGleich = (x: string | null, y: string | null) => (x && y ? new Date(x).getTime() === new Date(y).getTime() : x === y);

/** Vergleicht die DB mit Sport1. Paarungen ohne beide Spieler werden übersprungen. */
export function abgleichen(db: WmSpiel[], quelle: Sport1Spiel[], jetzt = new Date()): Abgleich {
  const jetztIso = jetzt.toISOString();
  const vorbei = (iso: string | null) => !!iso && new Date(iso).getTime() <= jetzt.getTime();
  const aendern: Aenderung[] = [], neu: Abgleich['neu'] = [], abweichungen: string[] = [], live: Abgleich['live'] = [];
  let ergebnisse = 0;
  const vergeben = new Set<string>();
  const naechsteNr = new Map<Runde, number>();
  for (const s of db) naechsteNr.set(s.runde, Math.max(naechsteNr.get(s.runde) ?? 0, s.nr));

  const sortiert = [...quelle].sort((x, y) => (x.start ?? '').localeCompare(y.start ?? ''));
  // Spiel davor auf derselben Bühne = das zuletzt angesetzte davor, höchstens 2 h früher angesetzt (sonst Sitzungspause).
  const davor = (i: number) => {
    const q = sortiert[i], p = sortiert[i - 1];
    if (!q?.start || !p?.start) return null;
    return new Date(q.start).getTime() - new Date(p.start).getTime() <= 2 * 3600_000 ? p : null;
  };
  for (const [i, q] of sortiert.entries()) {
    if (!q.a || !q.b) continue;
    // Anpfiff dieses Spiels; meldet Sport1 es schon als laufend/fertig, ist jetzt Schluss.
    const beginn = (q.laeuft || q.fertig) && (!q.start || !vorbei(q.start)) ? jetztIso : q.start;
    const treffer = db.find(s => !vergeben.has(s.id) && s.runde === q.runde
      && ((gleich(s.spieler_a, q.a) && gleich(s.spieler_b, q.b)) || (gleich(s.spieler_a, q.b) && gleich(s.spieler_b, q.a))));
    if (!treffer) {
      const nr = (naechsteNr.get(q.runde) ?? 0) + 1; naechsteNr.set(q.runde, nr);
      neu.push({ runde: q.runde, nr, beginn, spieler_a: q.a, spieler_b: q.b, ziel: ZIEL_JE_RUNDE[q.runde], sets_a: q.setsA, sets_b: q.setsB });
      if (q.fertig) ergebnisse++;
      continue;
    }
    vergeben.add(treffer.id);
    const gedreht = gleich(treffer.spieler_a, q.b) && gleich(treffer.spieler_b, q.a) && !(gleich(treffer.spieler_a, q.a) && gleich(treffer.spieler_b, q.b));
    const [a, b, sa, sb] = gedreht ? [q.b, q.a, q.setsB, q.setsA] : [q.a, q.b, q.setsA, q.setsB];
    if (q.laeuft && q.liveA != null && q.liveB != null && treffer.sets_a == null) live.push(gedreht ? [treffer.id, q.liveB, q.liveA] : [treffer.id, q.liveA, q.liveB]);
    const felder: Aenderung['felder'] = {}, text: string[] = [];
    if (treffer.spieler_a !== a) { felder.spieler_a = a; text.push(`${treffer.spieler_a} → ${a}`); }
    if (treffer.spieler_b !== b) { felder.spieler_b = b; text.push(`${treffer.spieler_b} → ${b}`); }
    // Verschobener Anpfiff (Betreiber 11.12.2026: „wenn das erste Spiel schneller ist, geht das zweite auch schneller los“).
    // Gespielt wird nacheinander: Ist das Spiel davor fertig, beginnt dieses spätestens in 5 Min. NIE nach hinten schieben
    // (13.12.2026, van Veen – Krueger: Sport1 meldete Wenig – Pruim noch als laufend, der Tippschluss wanderte auf 22:30,
    // angeworfen wurde vor 22:20) — lieber ein paar Minuten zu früh zu als ein Tipp nach dem Anwurf.
    let ziel = beginn, grund = '';
    const vor = davor(i);
    if (!q.laeuft && !q.fertig && q.start && vor?.fertig && !vorbei(treffer.beginn)) {
      const plan = new Date(q.start).getTime();
      const bisher = treffer.beginn ? new Date(treffer.beginn).getTime() : plan;
      const spaet = Math.min(plan, bisher, jetzt.getTime() + 5 * 60_000);
      if (spaet < plan) { ziel = new Date(spaet).toISOString(); grund = 'Spiel davor fertig – früher'; }
    }
    // Ein schon vorbeigegangener Beginn bleibt (nie wieder aufmachen); sonst folgt er Sport1 — nach HINTEN aber nur, solange
    // er noch mehr als 3 h weg ist (13.12.2026: Sport1 legte van Veen – Krueger eine Stunde vorher 10 Min. später, angeworfen
    // wurde zur alten Zeit, und der Tipp ließ sich mitten im ersten Satz noch ändern).
    const spaeter = !!ziel && !!treffer.beginn && new Date(ziel).getTime() > new Date(treffer.beginn).getTime();
    const bald = !!treffer.beginn && new Date(treffer.beginn).getTime() - jetzt.getTime() < NICHT_SPAETER_MS;
    if (ziel && !vorbei(treffer.beginn) && !(spaeter && bald) && !zeitGleich(treffer.beginn, ziel)) { felder.beginn = ziel; text.push(grund || ((q.laeuft || q.fertig) && ziel === jetztIso ? 'läuft schon – Tipps zu' : 'Termin')); }
    if (q.fertig) {
      if (treffer.sets_a == null || treffer.sets_b == null) { felder.sets_a = sa; felder.sets_b = sb; text.push(`Ergebnis ${sa}:${sb}`); ergebnisse++; }
      else if (treffer.sets_a !== sa || treffer.sets_b !== sb) abweichungen.push(`${a} – ${b}: eingetragen ${treffer.sets_a}:${treffer.sets_b}, Sport1 ${sa}:${sb}`);
    }
    if (text.length) aendern.push({ id: treffer.id, felder, text });
  }
  return { aendern, neu, ergebnisse, abweichungen, live };
}
