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
//  · Tippschluss = Beginn der SESSION (erstes Spiel desselben Nachmittags bzw. Abends), nicht des einzelnen
//    Spiels: die Zeiten der späteren Spiele sind nur geschätzt, die Spiele beginnen oft früher.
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

export interface Sport1Spiel { id: string; runde: Runde; start: string | null; a: string; b: string; setsA: number | null; setsB: number | null; fertig: boolean }

/** „de Zwaan, Jeffrey“ → „Jeffrey de Zwaan“. Platzhalter (leer, TBD) → ''. */
export function nameAusSport1(roh: string | null | undefined): string {
  const s = (roh ?? '').trim();
  if (!s || /^(tbd|tba|n\.?\s?n\.?|\?)$/i.test(s)) return '';
  const i = s.indexOf(',');
  return i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`.trim();
}

type Roh = {
  id?: string; scheduledStartTime?: string | null; roundType?: string | null; period?: string | null;
  homeScore?: number | null; awayScore?: number | null; homeTeam?: { name?: string } | null; awayTeam?: { name?: string } | null;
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
    const fertig = m.period === 'FULL_TIME' && m.homeScore != null && m.awayScore != null && m.homeScore !== m.awayScore;
    out.push({
      id: m.id, runde, start: m.scheduledStartTime ?? null,
      a: nameAusSport1(m.homeTeam?.name), b: nameAusSport1(m.awayTeam?.name),
      setsA: fertig ? m.homeScore! : null, setsB: fertig ? m.awayScore! : null, fertig,
    });
  }
  return out;
}

const norm = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
/** Nachname = letztes Wort (reicht zum Zuordnen; „Rob Owen“ ↔ „Robert Owen“). */
const nachname = (n: string) => norm(n.trim().split(/\s+/).pop() ?? '');
const gleich = (x: string, y: string) => !!x && !!y && (norm(x) === norm(y) || nachname(x) === nachname(y));

/** Berliner Datum + Session (Nachmittag < 17 Uhr ≤ Abend) eines Zeitpunkts. */
function session(iso: string): string {
  const f = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const t = Object.fromEntries(f.formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}|${Number(t.hour) < 17 ? 'n' : 'a'}`;
}

/** Tippschluss je Sport1-Spiel: erstes Spiel derselben Session (gleiche Runde). */
export function tippschluss(spiele: Sport1Spiel[]): Map<string, string | null> {
  const erstes = new Map<string, string>();
  for (const s of spiele) {
    if (!s.start) continue;
    const k = session(s.start);
    const alt = erstes.get(k);
    if (!alt || new Date(s.start) < new Date(alt)) erstes.set(k, s.start);
  }
  return new Map(spiele.map(s => [s.id, s.start ? erstes.get(session(s.start)) ?? s.start : null]));
}

export interface Aenderung { id: string; felder: Partial<Pick<WmSpiel, 'beginn' | 'spieler_a' | 'spieler_b' | 'sets_a' | 'sets_b'>>; text: string[] }
export interface Abgleich {
  aendern: Aenderung[];
  neu: Omit<WmSpiel, 'id'>[];
  ergebnisse: number;
  abweichungen: string[];
}

const zeitGleich = (x: string | null, y: string | null) => (x && y ? new Date(x).getTime() === new Date(y).getTime() : x === y);

/** Vergleicht die DB mit Sport1. Paarungen ohne beide Spieler werden übersprungen. */
export function abgleichen(db: WmSpiel[], quelle: Sport1Spiel[]): Abgleich {
  const schluss = tippschluss(quelle);
  const aendern: Aenderung[] = [], neu: Abgleich['neu'] = [], abweichungen: string[] = [];
  let ergebnisse = 0;
  const vergeben = new Set<string>();
  const naechsteNr = new Map<Runde, number>();
  for (const s of db) naechsteNr.set(s.runde, Math.max(naechsteNr.get(s.runde) ?? 0, s.nr));

  const sortiert = [...quelle].sort((x, y) => (x.start ?? '').localeCompare(y.start ?? ''));
  for (const q of sortiert) {
    if (!q.a || !q.b) continue;
    const beginn = schluss.get(q.id) ?? null;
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
    const felder: Aenderung['felder'] = {}, text: string[] = [];
    if (treffer.spieler_a !== a) { felder.spieler_a = a; text.push(`${treffer.spieler_a} → ${a}`); }
    if (treffer.spieler_b !== b) { felder.spieler_b = b; text.push(`${treffer.spieler_b} → ${b}`); }
    if (beginn && !zeitGleich(treffer.beginn, beginn)) { felder.beginn = beginn; text.push('Termin'); }
    if (q.fertig) {
      if (treffer.sets_a == null || treffer.sets_b == null) { felder.sets_a = sa; felder.sets_b = sb; text.push(`Ergebnis ${sa}:${sb}`); ergebnisse++; }
      else if (treffer.sets_a !== sa || treffer.sets_b !== sb) abweichungen.push(`${a} – ${b}: eingetragen ${treffer.sets_a}:${treffer.sets_b}, Sport1 ${sa}:${sb}`);
    }
    if (text.length) aendern.push({ id: treffer.id, felder, text });
  }
  return { aendern, neu, ergebnisse, abweichungen };
}
