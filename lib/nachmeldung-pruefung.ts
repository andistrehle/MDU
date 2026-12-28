// ============================================================
// Nachmeldung: ligaübergreifende Prüfung — reine Rechnung (Betreiber 28.12.2026, Klick-Umfrage)
// ============================================================
// Was wissen wir über einen nachgemeldeten Spieler? Die Funde aus den EIGENEN Daten (Kader 2026/27,
// Team 2025/26, MDC-Register) werden hier in Worte gefasst und gegen die Angabe „letzte Liga“ der
// Nachmeldung gehalten. Die Websuche nach fremden Ligen macht der Server (lib/server/nachmeldung-pruefung.ts).
// Keine DB, kein Netz — getestet in nachmeldung-pruefung.test.ts.
// ============================================================

export type LetzteLiga = 'none' | 'la_liga' | 'a_liga' | 'b_liga' | 'c_liga';

/** Höhe einer Liga: La Liga > A > B1 = B2 > C. 0 = unbekannt. */
export function ligaStufe(liga: string | null | undefined): number {
  const l = (liga ?? '').toLowerCase().replace(/[\s_-]/g, '');
  if (!l) return 0;
  if (l.startsWith('la')) return 4;
  if (l.startsWith('a')) return 3;
  if (l.startsWith('b')) return 2;
  if (l.startsWith('c')) return 1;
  return 0;
}
const STUFE_NAME = ['', 'C-Liga', 'B-Liga', 'A-Liga', 'La Liga'];
const ANGABE_STUFE: Record<LetzteLiga, number> = { none: 0, c_liga: 1, b_liga: 2, a_liga: 3, la_liga: 4 };

/** Namen vergleichbar machen: klein, Umlaute/Akzente weg, nur Buchstaben. */
export function nameKern(s: string | null | undefined): string {
  return (s ?? '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
}
export function gleicherName(v1: string, n1: string, v2: string, n2: string): boolean {
  return !!nameKern(v1) && !!nameKern(n1) && nameKern(v1) === nameKern(v2) && nameKern(n1) === nameKern(n2);
}

export interface MduFund {
  name: string;
  passnummer: string | null;
  /** Kader 2026/27: Team + Liga-Code (la, a, b1, b2, c). */
  kader27: { team: string; liga: string | null }[];
  /** Team 2025/26 + Liga-Code (la, a1, a2, b1 …). */
  team26: { team: string; liga: string | null }[];
}
export interface MdcFund {
  name: string;
  passNr: number | null;
  /** Je Saison mit mindestens einem Start. */
  saisons: { saison: string; starts: number; besterPlatz: number; siege: number }[];
}
export interface Eigene { mdu: MduFund[]; mdc: MdcFund[] }

/** Die Funde aus den eigenen Daten als kurze Zeilen. Leer = nichts gefunden. */
export function eigeneZeilen(e: Eigene): string[] {
  const z: string[] = [];
  const mehrere = e.mdu.length > 1;
  for (const m of e.mdu) {
    const wer = mehrere ? `${m.name}${m.passnummer ? ` (${m.passnummer})` : ''}: ` : '';
    for (const k of m.kader27) z.push(`${wer}MDU 2026/27: steht im Kader von ${k.team}${k.liga ? ` (${ligaName(k.liga)})` : ''}.`);
    for (const k of m.team26) z.push(`${wer}MDU 2025/26: gemeldet bei ${k.team}${k.liga ? ` (${ligaName(k.liga)})` : ''}.`);
    if (!m.kader27.length && !m.team26.length) z.push(`${wer}MDU: als Spieler bekannt${m.passnummer ? ` (Passnummer ${m.passnummer})` : ''}, aber in keinem Kader 2025/26 oder 2026/27.`);
  }
  if (mehrere) z.unshift(`Achtung: ${e.mdu.length} MDU-Spieler mit diesem Namen – nicht sicher, wer gemeint ist.`);
  for (const c of e.mdc) {
    const nr = c.passNr != null ? `Passnr. ${c.passNr}` : 'ohne Passnummer';
    if (!c.saisons.length) { z.push(`MDC (Munich Darts Challenge): im Register (${nr}), bisher kein Turnier gespielt.`); continue; }
    for (const s of c.saisons) {
      z.push(`MDC ${s.saison}: ${s.starts} ${s.starts === 1 ? 'Turnier' : 'Turniere'} (${nr}), bester Platz ${s.besterPlatz}${s.siege ? `, ${s.siege} ${s.siege === 1 ? 'Sieg' : 'Siege'}` : ''}.`);
    }
  }
  return z;
}

export function ligaName(code: string): string {
  const c = code.toLowerCase();
  if (c.startsWith('la')) return 'La Liga';
  const m = /^([abc])(\d)?$/.exec(c);
  return m ? `${m[1].toUpperCase()}${m[2] ?? ''}-Liga`.replace(/^([ABC])-Liga$/, '$1-Liga') : code;
}

/** Höchste MDU-Liga, in der der Spieler laut eigenen Daten stand (nur bei genau EINEM Namenstreffer). */
export function hoechsteMduStufe(e: Eigene): number {
  if (e.mdu.length !== 1) return 0;
  return Math.max(0, ...[...e.mdu[0].kader27, ...e.mdu[0].team26].map(k => ligaStufe(k.liga)));
}

/**
 * Widerspricht die Angabe „letzte Liga“ dem, was die eigenen Daten zeigen?
 * Gemeldet wird nur, wenn der Fund HÖHER liegt als die Angabe (oder „Keine“ angegeben war) —
 * eine zu hoch angegebene Liga schadet niemandem. null = kein Widerspruch.
 */
export function widerspruchText(angabe: LetzteLiga | null | undefined, e: Eigene): string | null {
  const fund = hoechsteMduStufe(e);
  if (!fund) return null;
  const a = ANGABE_STUFE[angabe ?? 'none'] ?? 0;
  if (fund <= a) return null;
  return a === 0
    ? `Angabe in der Nachmeldung: „Keine“ letzte Liga – in den MDU-Daten steht er aber in der ${STUFE_NAME[fund]}.`
    : `Angabe in der Nachmeldung: ${STUFE_NAME[a]} – in den MDU-Daten steht er aber in der ${STUFE_NAME[fund]}.`;
}

/** Hinweis zur Spielstärke: höherklassig als die Liga des neuen Teams (Spielbedingungen 4)? */
export function hoeherklassigText(zielLiga: string | null | undefined, e: Eigene): string | null {
  const fund = hoechsteMduStufe(e), ziel = ligaStufe(zielLiga);
  if (!fund || !ziel || fund <= ziel) return null;
  return `Höherklassig: stand in der ${STUFE_NAME[fund]}, das neue Team spielt in der ${STUFE_NAME[ziel]} (Spielbedingungen 4).`;
}

export interface Quelle { titel: string; url: string }
/** Quellen aufräumen: nur https-Adressen, je Adresse einmal, höchstens `max`. */
export function quellenSauber(roh: { titel?: string | null; url?: string | null }[], max = 6): Quelle[] {
  const aus: Quelle[] = [], gesehen = new Set<string>();
  for (const q of roh) {
    const url = (q.url ?? '').trim();
    if (!/^https:\/\/[^\s]+$/i.test(url) || gesehen.has(url)) continue;
    gesehen.add(url);
    let host = url; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { continue; }
    aus.push({ titel: (q.titel ?? '').trim().slice(0, 120) || host, url });
    if (aus.length >= max) break;
  }
  return aus;
}

/** Erste Zeile der Antwort „WIDERSPRUCH: ja|nein“ abtrennen. */
export function antwortTeilen(text: string): { widerspruch: boolean; text: string } {
  const t = (text ?? '').trim();
  const m = /^\s*WIDERSPRUCH:\s*(ja|nein)\s*\n?/i.exec(t);
  return m ? { widerspruch: m[1].toLowerCase() === 'ja', text: t.slice(m[0].length).trim() } : { widerspruch: false, text: t };
}
