// ============================================================
// WM-Tipp (Darts-WM im Ally Pally, Start 11.12.2026) — reine Rechnung
// ============================================================
// Betreiber, 25.11.2026, per Klick-Umfrage:
//  · Jedes Spiel tippen: Sieger richtig 3 Punkte, genaues Ergebnis 5. (Bei „first to n Sätze“ ist das genaue
//    Ergebnis dasselbe wie die richtige Satzdifferenz — eine eigene Stufe dafür gibt es deshalb nicht.)
//  · Vorab bis zum Beginn des Spiels von Luke Littler (verlängert 11.12.2026, vorher erstes Spiel): je richtiger Halbfinalist 5, Finalist 8, Weltmeister 15 (Viertelfinalisten gestrichen, Betreiber 09.12.2026).
//  · Bonusfragen: Anzahl 180er im Turnier (nächster dran 10, Platz 2 und 3 je 5), Neun-Darter ja/nein 5,
//    bester Deutscher 5.
//  · Wertungen: Gesamt-MDU, je Liga, je Mannschaft — nur mit MDU-Konto. KEIN Geld, keine Sachpreise: nur Ehre (Betreiber 09.12.2026).
// Diese Datei rechnet nur; Laden/Speichern in lib/server/wm-tipp.ts bzw. im Browser (RLS).
// ============================================================

/** Not-Aus / Freischalter: solange false, sieht nur die Ligaleitung die Seite (Betreiber: „erst sauber vorbereiten“). */
export const WM_TIPP_LIVE = true;

/** Rückfall für den Vorab-Schluss, solange kein Spiel mit Beginn eingetragen ist. Sonst gilt das erste Spiel (`vorabSchluss`). */
export const WM_START = '2026-12-11T19:30:00+01:00';
export const WM_NAME = 'Darts-WM 2027';

/** Die neun deutschen Starter der WM 2026/27 (Betreiber 09.12.2026: Bonusfrage „bester Deutscher“ als Auswahl). Schreibweise wie im
 *  Spielplan (Sport1), sonst zählt der Treffer nicht. */
export const WM_DEUTSCHE = ['Gabriel Clemens', 'Max Hopp', 'Daniel Klose', 'Paul Krohne', 'Ricardo Pietreczko', 'Martin Schindler', 'Niko Springer', 'Leon Weber', 'Lukas Wenig'];

export type Runde = 'r1' | 'r2' | 'r3' | 'r4' | 'vf' | 'hf' | 'f';
export const RUNDEN: { key: Runde; name: string; kurz: string }[] = [
  { key: 'r1', name: '1. Runde', kurz: 'R1' },
  { key: 'r2', name: '2. Runde', kurz: 'R2' },
  { key: 'r3', name: '3. Runde', kurz: 'R3' },
  { key: 'r4', name: 'Achtelfinale', kurz: 'AF' },
  { key: 'vf', name: 'Viertelfinale', kurz: 'VF' },
  { key: 'hf', name: 'Halbfinale', kurz: 'HF' },
  { key: 'f', name: 'Finale', kurz: 'F' },
];
export const rundenName = (r: string) => RUNDEN.find(x => x.key === r)?.name ?? r;

export const PUNKTE = { sieger: 3, genau: 5, hf: 5, finale: 8, weltmeister: 15, n180: [10, 5, 5], neunDarter: 5, besterDeutscher: 5 } as const;

export interface WmSpiel {
  id: string; runde: Runde; nr: number; beginn: string | null;
  spieler_a: string; spieler_b: string;
  /** Sätze zum Sieg (best of 5 → 3) */
  ziel: number;
  sets_a: number | null; sets_b: number | null;
}
export interface WmTipp { user_id: string; spiel_id: string; sets_a: number; sets_b: number;
  /** Nur Team (Migration 0092, Betreiber 01.01.2027): von der Ligaleitung nachgetragen — zählt nur in der Team-Wertung, nur fürs eigene Team sichtbar. */
  nur_team?: boolean }

/** Kompakt vom Server: [spiel_id, user_id, sets_a, sets_b] — ein fünftes Feld 1 heißt „nur Team". */
export type WmSichtbar = [string, string, number, number] | [string, string, number, number, 1];

/** Tipps für eine Wertung: „nur Team"-Tipps zählen allein in der Team-Wertung. */
export function tippsFuerWertung(tipps: WmTipp[], team: boolean): WmTipp[] {
  if (!team) return tipps.filter(t => !t.nur_team);
  // Team-Wertung: gibt es zum selben Spiel einen Team-Tipp (0093), ersetzt er dort den normalen.
  const ersetzt = new Set(tipps.filter(t => t.nur_team).map(t => `${t.user_id}|${t.spiel_id}`));
  return tipps.filter(t => t.nur_team || !ersetzt.has(`${t.user_id}|${t.spiel_id}`));
}

/** Welche Tipps der Betrachter sehen darf und in welcher Form: „nur Team"-Tipps nur im eigenen Team (mit Kennzeichen). */
export function sichtbareTipps(tipps: WmTipp[], begonnen: Set<string>, darfSehen: Set<string>, teamVon: (userId: string) => string | null, ichTeamId: string | null): WmSichtbar[] {
  const out: WmSichtbar[] = [];
  for (const t of tipps) {
    if (!begonnen.has(t.spiel_id) || !darfSehen.has(t.user_id)) continue;
    if (!t.nur_team) { out.push([t.spiel_id, t.user_id, t.sets_a, t.sets_b]); continue; }
    if (ichTeamId && teamVon(t.user_id) === ichTeamId) out.push([t.spiel_id, t.user_id, t.sets_a, t.sets_b, 1]);
  }
  return out;
}
export interface WmVorab {
  user_id: string;
  vf: string[]; hf: string[]; finale: string[]; weltmeister: string | null;
  n180: number | null; neun_darter: boolean | null; bester_deutscher: string | null;
}
export interface WmAuswertung { n180: number | null; neun_darter: boolean | null; bester_deutscher: string | null }

export const fertig = (s: Pick<WmSpiel, 'sets_a' | 'sets_b' | 'ziel'>) =>
  s.sets_a != null && s.sets_b != null && (s.sets_a === s.ziel || s.sets_b === s.ziel) && s.sets_a !== s.sets_b;

/** Gültiger Tipp: genau eine Seite hat das Ziel erreicht, die andere weniger. */
export const tippGueltig = (a: number, b: number, ziel: number) =>
  Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && ((a === ziel && b < ziel) || (b === ziel && a < ziel));

/** Alle möglichen Ergebnisse eines Spiels, Heimsieg zuerst (für die Knöpfe). */
export function moeglicheErgebnisse(ziel: number): [number, number][] {
  const out: [number, number][] = [];
  for (let b = 0; b < ziel; b++) out.push([ziel, b]);
  for (let a = ziel - 1; a >= 0; a--) out.push([a, ziel]);
  return out;
}

export function punkteSpiel(t: Pick<WmTipp, 'sets_a' | 'sets_b'>, s: Pick<WmSpiel, 'sets_a' | 'sets_b' | 'ziel'>): number {
  if (!fertig(s)) return 0;
  if (t.sets_a === s.sets_a && t.sets_b === s.sets_b) return PUNKTE.genau;
  return (t.sets_a > t.sets_b) === (s.sets_a! > s.sets_b!) ? PUNKTE.sieger : 0;
}

const norm = (n: string) => n.trim().toLowerCase();
const sieger = (s: WmSpiel) => (fertig(s) ? (s.sets_a! > s.sets_b! ? s.spieler_a : s.spieler_b) : null);

/** Wer hat welche Runde erreicht? Aus dem Plan: Viertelfinalisten = Spieler der VF-Spiele usw. Weltmeister = Sieger des Finales. */
export function erreicht(spiele: WmSpiel[]) {
  const namen = (r: Runde) => spiele.filter(s => s.runde === r).flatMap(s => [s.spieler_a, s.spieler_b]).filter(n => n && !/^(tbd|n\.? ?n\.?|\?)$/i.test(n.trim()));
  const fin = spiele.find(s => s.runde === 'f');
  return { vf: namen('vf'), hf: namen('hf'), finale: namen('f'), weltmeister: fin ? sieger(fin) : null };
}

export function punkteVorab(v: WmVorab, spiele: WmSpiel[]) {
  const e = erreicht(spiele);
  const trifft = (tipps: string[], echt: string[]) => {
    const set = new Set(echt.map(norm));
    return new Set(tipps.map(norm).filter(n => n && set.has(n))).size;
  };
  const hf = trifft(v.hf, e.hf) * PUNKTE.hf;
  const finale = trifft(v.finale, e.finale) * PUNKTE.finale;
  const wm = v.weltmeister && e.weltmeister && norm(v.weltmeister) === norm(e.weltmeister) ? PUNKTE.weltmeister : 0;
  return { hf, finale, weltmeister: wm, summe: hf + finale + wm };
}

/** Bonusfragen. 180er: nach Abstand gerankt, gleicher Abstand = gleicher Platz (alle bekommen die Punkte dieses Platzes). */
/**
 * Bester Deutscher AUTOMATISCH aus dem Spielplan (Betreiber 09.12.2026): wer von WM_DEUTSCHE in der spätesten Runde stand (Weltmeister
 * noch eine Stufe darüber). Gleichstand (zwei scheiden in derselben Runde aus) → alle diese zählen. Fest steht es erst, wenn KEIN Deutscher
 * mehr im Turnier ist (jeder hat ein beendetes Spiel verloren) oder einer Weltmeister ist — vorher null (keine Punkte).
 */
export function besteDeutsche(spiele: WmSpiel[], deutsche: string[] = WM_DEUTSCHE): string[] | null {
  const stufe = (r: Runde) => RUNDEN.findIndex(x => x.key === r);
  const info = new Map<string, { stufe: number; raus: boolean }>();
  for (const s of spiele) {
    for (const [name, seite] of [[s.spieler_a, 'a'], [s.spieler_b, 'b']] as const) {
      const d = deutsche.find(n => norm(n) === norm(name));
      if (!d) continue;
      const x = info.get(d) ?? { stufe: -1, raus: false };
      let st = stufe(s.runde);
      if (fertig(s)) {
        const gewonnen = seite === 'a' ? s.sets_a! > s.sets_b! : s.sets_b! > s.sets_a!;
        if (!gewonnen) x.raus = true;
        else if (s.runde === 'f') st = RUNDEN.length; // Weltmeister
      }
      x.stufe = Math.max(x.stufe, st);
      info.set(d, x);
    }
  }
  if (!info.size) return null;
  const alle = [...info.entries()];
  const weltmeister = alle.some(([, x]) => x.stufe === RUNDEN.length);
  if (!weltmeister && alle.some(([, x]) => !x.raus)) return null;
  const max = Math.max(...alle.map(([, x]) => x.stufe));
  return alle.filter(([, x]) => x.stufe === max).map(([n]) => n);
}

export function punkteBonus(alle: WmVorab[], a: WmAuswertung, spiele: WmSpiel[] = []): Map<string, { n180: number; neunDarter: number; besterDeutscher: number }> {
  const out = new Map<string, { n180: number; neunDarter: number; besterDeutscher: number }>();
  // Von Hand eingetragen (Admin) geht vor; sonst automatisch aus dem Spielplan, bei Gleichstand zählen alle.
  const deutsche = a.bester_deutscher ? [a.bester_deutscher] : besteDeutsche(spiele) ?? [];
  for (const v of alle) out.set(v.user_id, { n180: 0, neunDarter: 0, besterDeutscher: 0 });
  if (a.n180 != null) {
    const mit = alle.filter(v => v.n180 != null).map(v => ({ id: v.user_id, d: Math.abs(v.n180! - a.n180!) })).sort((x, y) => x.d - y.d);
    let platz = 0;
    mit.forEach((x, i) => {
      if (i === 0 || x.d !== mit[i - 1].d) platz = i;
      const p = PUNKTE.n180[platz] ?? 0;
      out.get(x.id)!.n180 = p;
    });
  }
  for (const v of alle) {
    const z = out.get(v.user_id)!;
    if (a.neun_darter != null && v.neun_darter === a.neun_darter) z.neunDarter = PUNKTE.neunDarter;
    if (v.bester_deutscher && deutsche.some(n => norm(n) === norm(v.bester_deutscher!))) z.besterDeutscher = PUNKTE.besterDeutscher;
  }
  return out;
}

export interface WmZeile {
  user_id: string; name: string; teamId: string | null; liga: string | null;
  spiele: number; genau: number; sieger: number; vorab: number; bonus: number; punkte: number; platz: number;
}

/** Gesamtrechnung je Konto. Gleichstand: mehr genaue Ergebnisse, dann mehr richtige Sieger, sonst geteilter Platz. */
export function rangliste(
  teilnehmer: { user_id: string; name: string; teamId: string | null; liga: string | null }[],
  spiele: WmSpiel[], tipps: WmTipp[], vorab: WmVorab[], auswertung: WmAuswertung,
): WmZeile[] {
  const spielById = new Map(spiele.map(s => [s.id, s]));
  const bonus = punkteBonus(vorab, auswertung, spiele);
  const vorabBy = new Map(vorab.map(v => [v.user_id, v]));
  const zeilen = teilnehmer.map(t => {
    let spielPunkte = 0, genau = 0, sieg = 0;
    for (const x of tipps) {
      if (x.user_id !== t.user_id) continue;
      const s = spielById.get(x.spiel_id);
      if (!s) continue;
      const p = punkteSpiel(x, s);
      spielPunkte += p;
      if (p === PUNKTE.genau) genau++;
      if (p > 0) sieg++;
    }
    const v = vorabBy.get(t.user_id);
    const vp = v ? punkteVorab(v, spiele).summe : 0;
    const b = bonus.get(t.user_id);
    const bp = b ? b.n180 + b.neunDarter + b.besterDeutscher : 0;
    return { ...t, spiele: spielPunkte, genau, sieger: sieg, vorab: vp, bonus: bp, punkte: spielPunkte + vp + bp, platz: 0 };
  });
  zeilen.sort((a, b) => b.punkte - a.punkte || b.genau - a.genau || b.sieger - a.sieger || a.name.localeCompare(b.name, 'de'));
  zeilen.forEach((z, i) => {
    const v = zeilen[i - 1];
    z.platz = i > 0 && v.punkte === z.punkte && v.genau === z.genau && v.sieger === z.sieger ? v.platz : i + 1;
  });
  return zeilen;
}

/** Rangliste NUR innerhalb einer Gruppe (Team bzw. Liga, Betreiber 09.12.2026): Die 180er-Frage („am nächsten dran“) wird in der Gruppe
 *  neu vergeben — im Team bekommt der Teambeste die 10 Punkte, auch wenn MDU-weit jemand näher dran war. Alles andere ist gleich. */
export function gruppenRangliste(
  teilnehmer: { user_id: string; name: string; teamId: string | null; liga: string | null }[],
  passt: (t: { teamId: string | null; liga: string | null }) => boolean,
  spiele: WmSpiel[], tipps: WmTipp[], vorab: WmVorab[], auswertung: WmAuswertung,
): WmZeile[] {
  const drin = teilnehmer.filter(passt);
  const ids = new Set(drin.map(t => t.user_id));
  return rangliste(drin, spiele, tipps.filter(t => ids.has(t.user_id)), vorab.filter(v => ids.has(v.user_id)), auswertung);
}

/** Gibt die Rangliste einer Gruppe mit neu vergebenen Plätzen zurück (Liga/Team = Ausschnitt der Gesamtwertung). */
export function ausschnitt(alle: WmZeile[], passt: (z: WmZeile) => boolean): WmZeile[] {
  const z = alle.filter(passt).map(x => ({ ...x }));
  z.forEach((x, i) => {
    const v = z[i - 1];
    x.platz = i > 0 && v.punkte === x.punkte && v.genau === x.genau && v.sieger === x.sieger ? v.platz : i + 1;
  });
  return z;
}

/**
 * Spielplan aus eingefügtem Text (Admin → WM-Tipp, solange es keine automatische Quelle gibt).
 * Je Zeile: Runde; Datum Uhrzeit; Spieler A; Spieler B; Sätze zum Sieg (optional, sonst nach Runde)
 * Beispiel: „r1; 11.12.2026 20:00; Luke Littler; Darius Labanauskas; 3“. Trenner ; oder Tab.
 */
export const ZIEL_JE_RUNDE: Record<Runde, number> = { r1: 3, r2: 3, r3: 4, r4: 4, vf: 5, hf: 6, f: 7 };

export function spielplanLesen(text: string): { spiele: Omit<WmSpiel, 'id' | 'sets_a' | 'sets_b'>[]; fehler: string[] } {
  const spiele: Omit<WmSpiel, 'id' | 'sets_a' | 'sets_b'>[] = [], fehler: string[] = [];
  const nrJeRunde = new Map<Runde, number>();
  text.split(/\r?\n/).forEach((zeile, i) => {
    if (!zeile.trim() || zeile.trim().startsWith('#')) return;
    const t = zeile.split(/\t|;/).map(x => x.trim());
    const r = (t[0] ?? '').toLowerCase() as Runde;
    if (!RUNDEN.some(x => x.key === r)) { fehler.push(`Zeile ${i + 1}: Runde „${t[0]}“ unbekannt (r1, r2, r3, r4, vf, hf, f)`); return; }
    const m = (t[1] ?? '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (t[1] && !m) { fehler.push(`Zeile ${i + 1}: Datum „${t[1]}“ nicht lesbar (TT.MM.JJJJ HH:MM)`); return; }
    const beginn = m ? berlinIso(+m[3], +m[2], +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0) : null;
    if (!t[2] || !t[3]) { fehler.push(`Zeile ${i + 1}: zwei Spieler nötig`); return; }
    const ziel = t[4] ? parseInt(t[4], 10) : ZIEL_JE_RUNDE[r];
    if (!(ziel >= 1 && ziel <= 9)) { fehler.push(`Zeile ${i + 1}: Sätze zum Sieg „${t[4]}“ ungültig`); return; }
    const nr = (nrJeRunde.get(r) ?? 0) + 1; nrJeRunde.set(r, nr);
    spiele.push({ runde: r, nr, beginn, spieler_a: t[2], spieler_b: t[3], ziel });
  });
  return { spiele, fehler };
}

/** Berliner Ortszeit → ISO mit Versatz (Dezember/Januar = Winterzeit +01:00). */
function berlinIso(j: number, mo: number, t: number, h: number, mi: number): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${j}-${p(mo)}-${p(t)}T${p(h)}:${p(mi)}:00+01:00`;
}

/** Tipp noch änderbar? Bis zum Beginn des Spiels (ohne Beginn: offen). */
export const tippOffen = (s: Pick<WmSpiel, 'beginn'>, jetzt: Date) => !s.beginn || new Date(s.beginn).getTime() > jetzt.getTime();
/** Vorab-Tipps verlängert bis zum Beginn des Spiels dieses Spielers in Runde 1 (Betreiber 11.12.2026; vorher: erstes Spiel).
 *  Die Uhrzeit kommt aus dem Spielplan, nie fest im Code. SQL wm_vorab_offen() (Migration 0082) rechnet genauso. */
export const VORAB_BIS_SPIELER = 'Luke Littler';
type SchlussSpiel = Pick<WmSpiel, 'beginn'> & Partial<Pick<WmSpiel, 'runde' | 'spieler_a' | 'spieler_b'>>;
/** Ende der Vorab-Tipps: Beginn des Erstrundenspiels von VORAB_BIS_SPIELER; fehlt es (oder seine Uhrzeit), das erste Spiel;
 *  ohne Spielplan WM_START. */
export function vorabSchluss(spiele: SchlussSpiel[]): string {
  const sein = spiele.find(s => s.runde === 'r1' && !!s.beginn && (s.spieler_a === VORAB_BIS_SPIELER || s.spieler_b === VORAB_BIS_SPIELER));
  if (sein?.beginn) return new Date(sein.beginn).toISOString();
  const zeiten = spiele.map(s => s.beginn).filter((b): b is string => !!b).map(b => new Date(b).getTime());
  return zeiten.length ? new Date(Math.min(...zeiten)).toISOString() : WM_START;
}
/** Hängt der Schluss am Spiel von VORAB_BIS_SPIELER? (für den Hinweis „verlängert“) */
export const vorabVerlaengert = (spiele: SchlussSpiel[]) => spiele.some(s => s.runde === 'r1' && !!s.beginn && (s.spieler_a === VORAB_BIS_SPIELER || s.spieler_b === VORAB_BIS_SPIELER));
export const vorabOffen = (jetzt: Date, spiele: SchlussSpiel[] = []) => new Date(vorabSchluss(spiele)).getTime() > jetzt.getTime();
/** „Bester Deutscher“ schließt früher (Betreiber 11.12.2026, Klick-Umfrage): mit dem Anpfiff des ersten Spiels eines deutschen
 *  Starters, spätestens mit den übrigen Vortipps — sonst wüsste ein Spät-Tipper schon, ob z. B. Max Hopp raus ist.
 *  SQL wm_deutscher_offen() (Migration 0083) rechnet genauso. */
export function deutscherSchluss(spiele: SchlussSpiel[]): string {
  const alle = vorabSchluss(spiele);
  const zeiten = spiele.filter(s => !!s.beginn && (WM_DEUTSCHE.includes(s.spieler_a ?? '') || WM_DEUTSCHE.includes(s.spieler_b ?? '')))
    .map(s => new Date(s.beginn!).getTime());
  return zeiten.length ? new Date(Math.min(new Date(alle).getTime(), ...zeiten)).toISOString() : alle;
}
export const deutscherOffen = (jetzt: Date, spiele: SchlussSpiel[] = []) => new Date(deutscherSchluss(spiele)).getTime() > jetzt.getTime();
/** Nachtrag für Nachzügler (Betreiber 13.12.2026, Klick-Umfrage): nach dem Ende der Vorab-Tipps bis zum Anpfiff der 2. Runde
 *  dürfen LEERE Felder noch gefüllt werden, schon Getipptes bleibt. SQL wm_nachtrag_offen() + Auslöser (Migration 0086). */
export const NACHTRAG_BIS = '2026-12-20T12:30:00.000Z';
export function nachtragSchluss(spiele: SchlussSpiel[]): string {
  const zeiten = spiele.filter(s => s.runde === 'r2' && !!s.beginn).map(s => new Date(s.beginn!).getTime());
  return zeiten.length ? new Date(Math.min(...zeiten)).toISOString() : NACHTRAG_BIS;
}
export const nachtragOffen = (jetzt: Date, spiele: SchlussSpiel[] = []) =>
  !vorabOffen(jetzt, spiele) && new Date(nachtragSchluss(spiele)).getTime() > jetzt.getTime();
/** Welche Felder im Nachtrag noch frei sind (gespeicherter Stand; hf/finale je Platz). */
export function nachtragFrei(v: WmVorab | null) {
  const hf = (v?.hf ?? []).filter(x => x && x.trim()), finale = (v?.finale ?? []).filter(x => x && x.trim());
  return {
    hf: [0, 1, 2, 3].map(i => i >= hf.length), finale: [0, 1].map(i => i >= finale.length),
    weltmeister: !v?.weltmeister?.trim(), n180: v?.n180 == null, neun_darter: v?.neun_darter == null, bester_deutscher: !v?.bester_deutscher?.trim(),
  };
}
/** Name des Deutschen, dessen Spiel die Frage schließt (für den Hinweis). */
export function deutscherSchlussSpieler(spiele: SchlussSpiel[]): string | null {
  const s = [...spiele].filter(x => !!x.beginn && (WM_DEUTSCHE.includes(x.spieler_a ?? '') || WM_DEUTSCHE.includes(x.spieler_b ?? '')))
    .sort((a, b) => new Date(a.beginn!).getTime() - new Date(b.beginn!).getTime())[0];
  return s ? (WM_DEUTSCHE.includes(s.spieler_a ?? '') ? s.spieler_a! : s.spieler_b!) : null;
}

// ── Spieltage, Tippübersicht, Tagessieger, Erinnerung (Betreiber 09.12.2026, Klick-Umfrage „wie Kicktipp“) ──
// Spieltag = jeder WM-Tag (Berliner Datum). Spiele ohne Beginn bilden am Ende einen eigenen „Termin offen“-Tag.

/** Berliner Kalendertag als JJJJ-MM-TT. */
export const berlinTag = (iso: string | Date) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

export interface WmSpieltag { nr: number; datum: string | null; spiele: WmSpiel[] }

export function spieltage(spiele: WmSpiel[]): WmSpieltag[] {
  const map = new Map<string | null, WmSpiel[]>();
  for (const s of spiele) { const k = s.beginn ? berlinTag(s.beginn) : null; (map.get(k) ?? map.set(k, []).get(k)!).push(s); }
  const keys = [...map.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)));
  const zeit = (s: WmSpiel) => (s.beginn ? new Date(s.beginn).getTime() : Infinity);
  return keys.map((k, i) => ({ nr: i + 1, datum: k, spiele: [...map.get(k)!].sort((a, b) => zeit(a) - zeit(b) || a.nr - b.nr) }));
}

/** Welcher Spieltag steht beim Öffnen vorn? Heute bzw. der nächste WM-Tag (bis Mitternacht bleibt der heutige vorn), danach der letzte. */
export function aktuellerSpieltag(tage: WmSpieltag[], jetzt: Date): number {
  const heute = berlinTag(jetzt);
  const i = tage.findIndex(t => t.datum === null || t.datum >= heute);
  return i >= 0 ? i : Math.max(0, tage.length - 1);
}

/** Vorab-Tipps komplett? (4 HF, 2 Finalisten, Weltmeister, alle drei Bonusfragen) */
export function vorabVollstaendig(v: WmVorab | null, deutscherZu = false): boolean {
  if (!v) return false;
  const voll = (l: string[], n: number) => l.filter(x => x && x.trim()).length >= n;
  return voll(v.hf, 4) && voll(v.finale, 2) && !!v.weltmeister?.trim() && v.n180 != null && v.neun_darter != null && (deutscherZu || !!v.bester_deutscher?.trim());
}

/** Spieltagswertung („Tagessieger“): nur Spielpunkte der Spiele dieses Tages; alle, die an dem Tag etwas getippt haben.
 *  Gleiche Reihenfolge-Regeln wie die Gesamtwertung. `zeilen` liefert Name/Team/Liga. */
export function spieltagZeilen(zeilen: WmZeile[], spieleDesTages: WmSpiel[], tipps: WmTipp[]): WmZeile[] {
  const ids = new Map(spieleDesTages.map(s => [s.id, s]));
  const je = new Map<string, { p: number; g: number; s: number }>();
  for (const t of tipps) {
    const s = ids.get(t.spiel_id);
    if (!s) continue;
    const x = je.get(t.user_id) ?? { p: 0, g: 0, s: 0 };
    const p = punkteSpiel(t, s);
    x.p += p; if (p === PUNKTE.genau) x.g++; if (p > 0) x.s++;
    je.set(t.user_id, x);
  }
  const out = zeilen.filter(z => je.has(z.user_id)).map(z => {
    const x = je.get(z.user_id)!;
    return { ...z, spiele: x.p, genau: x.g, sieger: x.s, vorab: 0, bonus: 0, punkte: x.p, platz: 0 };
  });
  out.sort((a, b) => b.punkte - a.punkte || b.genau - a.genau || b.sieger - a.sieger || a.name.localeCompare(b.name, 'de'));
  return ausschnitt(out, () => true);
}

/** Erinnerung „Tipps fehlen“: fällig, wenn das ERSTE Spiel eines Tages in höchstens `vorlaufMin` Minuten beginnt
 *  (und noch nicht begonnen hat). Liefert den Tag (JJJJ-MM-TT) und seine noch offenen Spiele, sonst null. */
export function erinnerungFaellig(spiele: WmSpiel[], jetzt: Date, vorlaufMin = 60): { datum: string; spiele: WmSpiel[] } | null {
  for (const t of spieltage(spiele)) {
    if (!t.datum) continue;
    const erstes = new Date(t.spiele[0].beginn!).getTime();
    const bis = erstes - jetzt.getTime();
    if (bis > 0 && bis <= vorlaufMin * 60_000) return { datum: t.datum, spiele: t.spiele.filter(s => tippOffen(s, jetzt)) };
  }
  return null;
}

/** Wer hat für diese Spiele noch nicht alles getippt? → Map Konto → Zahl fehlender Tipps. */
export function fehlendeTipps(nutzer: string[], spiele: WmSpiel[], tipps: Pick<WmTipp, 'user_id' | 'spiel_id'>[]): Map<string, number> {
  const ids = new Set(spiele.map(s => s.id));
  const hat = new Map<string, number>();
  for (const t of tipps) if (ids.has(t.spiel_id)) hat.set(t.user_id, (hat.get(t.user_id) ?? 0) + 1);
  const out = new Map<string, number>();
  for (const u of nutzer) { const f = ids.size - (hat.get(u) ?? 0); if (f > 0) out.set(u, f); }
  return out;
}

/**
 * Teilnahme „nur im Team“ (Betreiber 09.12.2026, Migration 0080): wer das wählt, zählt weder in der Gesamt- noch in der
 * Liga-Rangliste und ist für alle außerhalb seines Teams unsichtbar. Ohne Team gibt es nur die Gesamtwertung — dort zählt
 * die Wahl nicht. `offen` = Teilnehmer der Gesamt-/Liga-Wertung, `sichtbar` = wen der Betrachter überhaupt sehen darf.
 */
export function teilnahmeGruppen<T extends { user_id: string; teamId: string | null }>(
  teilnehmer: T[], nurTeam: Set<string>, ichTeamId: string | null,
): { offen: T[]; sichtbar: Set<string> } {
  const zu = (t: T) => nurTeam.has(t.user_id) && !!t.teamId;
  const offen = teilnehmer.filter(t => !zu(t));
  const sichtbar = new Set(teilnehmer.filter(t => !zu(t) || (!!ichTeamId && t.teamId === ichTeamId)).map(t => t.user_id));
  return { offen, sichtbar };
}

/**
 * Anzeigename ohne Tippnamen (Betreiber 10.12.2026): Vorname + erster Buchstabe des Nachnamens mit Punkt („Andreas S.“).
 * Quelle: Vor-/Nachname des Kontos, sonst die Spieler-Kennung (Passnummer-Endung weg), sonst der Kontoname — so taucht ein
 * Kontoname wie „Andreas Super Admin“ nie in der Rangliste auf.
 */
export function kurzName(p: { first_name?: string | null; last_name?: string | null; player_id?: string | null; display_name?: string | null }): string {
  const gross = (w: string) => w.charAt(0).toLocaleUpperCase('de-DE') + w.slice(1);
  const bau = (vor: string, nach: string) => `${gross(vor)}${nach ? ` ${nach.charAt(0).toLocaleUpperCase('de-DE')}.` : ''}`;
  const vor = p.first_name?.trim(), nach = p.last_name?.trim();
  if (vor) return bau(vor.split(/\s+/)[0], nach ?? '');
  const slug = p.player_id?.split('-').filter(w => w && !/^\d+$/.test(w));
  if (slug && slug.length) return bau(slug[0], slug.length > 1 ? slug[slug.length - 1] : '');
  const w = (p.display_name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return 'Ohne Namen';
  return bau(w[0], w.length > 1 ? w[w.length - 1] : '');
}

// ── Bonus-Tipps aller in der Tippübersicht (Betreiber 12.12.2026, Klick-Umfrage) ──
// Sichtbar erst, wenn die Vorab-Tipps zu sind (Server liefert vorher nichts). Oben eine Zählung, darunter je Tipper eine Zeile;
// Treffer grün, ausgeschiedene Spieler durchgestrichen.

/** Kompakt vom Server: [user_id, hf, finale, weltmeister, n180, neun_darter, bester_deutscher]. */
export type WmBonusZeile = [string, string[], string[], string | null, number | null, boolean | null, string | null];

/** Wer ein beendetes Spiel verloren hat (normalisierte Namen) — K.-o., also raus. */
export function ausgeschieden(spiele: WmSpiel[]): Set<string> {
  const raus = new Set<string>();
  for (const s of spiele) if (fertig(s)) raus.add(norm(s.sets_a! > s.sets_b! ? s.spieler_b : s.spieler_a));
  return raus;
}

export type BonusStatus = 'treffer' | 'raus' | 'offen';
/** Stand eines getippten Namens: Treffer, sobald er die Runde erreicht hat (Weltmeister: das Finale gewonnen; bester Deutscher:
 *  Eintrag der Ligaleitung, sonst `besteDeutsche`), raus, wenn er vorher verloren hat, sonst offen. */
export function bonusStatus(name: string | null, art: 'hf' | 'finale' | 'weltmeister' | 'deutscher', spiele: WmSpiel[], a?: WmAuswertung | null): BonusStatus {
  if (!name?.trim()) return 'offen';
  const n = norm(name);
  const e = erreicht(spiele);
  let treffer: string[] = [];
  if (art === 'hf') treffer = e.hf;
  else if (art === 'finale') treffer = e.finale;
  else if (art === 'weltmeister') treffer = e.weltmeister ? [e.weltmeister] : [];
  else treffer = a?.bester_deutscher ? [a.bester_deutscher] : besteDeutsche(spiele) ?? [];
  if (treffer.some(t => norm(t) === n)) return 'treffer';
  if (art === 'deutscher' && (a?.bester_deutscher || besteDeutsche(spiele))) return 'raus';
  return ausgeschieden(spiele).has(n) ? 'raus' : 'offen';
}

/** Wie oft wurde wer getippt — absteigend, bei Gleichstand nach Name. */
export function zaehle(namen: (string | null | undefined)[]): [string, number][] {
  const m = new Map<string, { name: string; n: number }>();
  for (const x of namen) {
    if (!x?.trim()) continue;
    const k = norm(x);
    const e = m.get(k) ?? { name: x.trim(), n: 0 };
    e.n++; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de')).map(e => [e.name, e.n]);
}

/** Zählung für den Kopf der Bonus-Übersicht. */
export function bonusZaehlung(zeilen: WmBonusZeile[]) {
  const n180 = zeilen.map(z => z[4]).filter((x): x is number => x != null).sort((a, b) => a - b);
  const mitte = n180.length ? (n180.length % 2 ? n180[(n180.length - 1) / 2] : Math.round((n180[n180.length / 2 - 1] + n180[n180.length / 2]) / 2)) : null;
  return {
    weltmeister: zaehle(zeilen.map(z => z[3])),
    finale: zaehle(zeilen.flatMap(z => z[2])),
    hf: zaehle(zeilen.flatMap(z => z[1])),
    deutscher: zaehle(zeilen.map(z => z[6])),
    neunJa: zeilen.filter(z => z[5] === true).length,
    neunNein: zeilen.filter(z => z[5] === false).length,
    n180: n180.length ? { min: n180[0], max: n180[n180.length - 1], mitte: mitte! } : null,
  };
}

// ── Tippübersicht im Kicktipp-Aufbau (Betreiber 13.12.2026) ─────────────

const PARTIKEL = new Set(['van', 'von', 'de', 'der', 'den', 'da', 'di', 'le', 'la']);

/** Dreibuchstaben-Kürzel aus dem Nachnamen („Gian van Veen“ → „VEE“, „Luke Littler“ → „LIT“). */
export function kuerzel(name: string, laenge = 3): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  const nach = w.length > 1 ? w.slice(1).filter(x => !PARTIKEL.has(x.toLowerCase())).at(-1) ?? w.at(-1)! : w[0] ?? '';
  return nach.replace(/[^\p{L}]/gu, '').slice(0, laenge).toUpperCase();
}

/** Kürzel für alle Spieler eines Spieltags — gleiche Kürzel werden auf vier Buchstaben verlängert. */
export function kuerzelFuer(spiele: WmSpiel[]): Map<string, string> {
  const namen = [...new Set(spiele.flatMap(s => [s.spieler_a, s.spieler_b]))];
  const drei = new Map(namen.map(n => [n, kuerzel(n)]));
  const zahl = new Map<string, number>();
  for (const k of drei.values()) zahl.set(k, (zahl.get(k) ?? 0) + 1);
  return new Map(namen.map(n => [n, (zahl.get(drei.get(n)!) ?? 0) > 1 ? kuerzel(n, 4) : drei.get(n)!]));
}

export interface TagesStandZeile { user_id: string; name: string; platz: number; vorher: number; punkteTag: number; gesamt: number }

/**
 * Stand NACH einem Spieltag wie in der Kicktipp-Tippübersicht: Pos = Gesamtplatz nach dem Tag, +/- gegenüber
 * dem Platz vor dem Tag (vorher − platz, positiv = hochgeklettert), P = Punkte des Tages, G = Gesamt nach dem Tag.
 * Abgezogen werden nur Spielpunkte späterer Tage (Vorab/Bonus bleiben, wie sie in `zeilen` stehen).
 * Gleichstand wie überall: mehr genaue, mehr richtige Sieger, sonst geteilter Platz.
 */
export function tagesStand(zeilen: WmZeile[], alleSpiele: WmSpiel[], tag: WmSpieltag, tipps: WmTipp[]): TagesStandZeile[] {
  const imTag = new Set(tag.spiele.map(s => s.id));
  const ende = tag.spiele.map(s => s.beginn ?? '').sort().at(-1) ?? '';
  const spater = new Set(alleSpiele.filter(s => !imTag.has(s.id) && !!s.beginn && s.beginn > ende).map(s => s.id));
  const byId = new Map(alleSpiele.map(s => [s.id, s]));
  type W = { p: number; g: number; s: number };
  const tagW = new Map<string, W>(), spaetW = new Map<string, W>();
  for (const t of tipps) {
    const s = byId.get(t.spiel_id);
    if (!s) continue;
    const ziel = imTag.has(s.id) ? tagW : spater.has(s.id) ? spaetW : null;
    if (!ziel) continue;
    const p = punkteSpiel(t, s), x = ziel.get(t.user_id) ?? { p: 0, g: 0, s: 0 };
    x.p += p; if (p === PUNKTE.genau) x.g++; if (p > 0) x.s++;
    ziel.set(t.user_id, x);
  }
  const leer: W = { p: 0, g: 0, s: 0 };
  const nach = zeilen.map(z => {
    const sp = spaetW.get(z.user_id) ?? leer, tg = tagW.get(z.user_id) ?? leer;
    const n = { p: z.punkte - sp.p, g: z.genau - sp.g, s: z.sieger - sp.s };
    return { z, n, v: { p: n.p - tg.p, g: n.g - tg.g, s: n.s - tg.s }, tag: tg.p };
  });
  const plaetze = (k: 'n' | 'v') => {
    const l = [...nach].sort((a, b) => b[k].p - a[k].p || b[k].g - a[k].g || b[k].s - a[k].s || a.z.name.localeCompare(b.z.name, 'de'));
    const m = new Map<string, number>();
    l.forEach((x, i) => {
      const v = l[i - 1];
      m.set(x.z.user_id, i > 0 && v[k].p === x[k].p && v[k].g === x[k].g && v[k].s === x[k].s ? m.get(v.z.user_id)! : i + 1);
    });
    return { l, m };
  };
  const jetzt = plaetze('n'), vorher = plaetze('v').m;
  return jetzt.l.map(x => ({ user_id: x.z.user_id, name: x.z.name, platz: jetzt.m.get(x.z.user_id)!, vorher: vorher.get(x.z.user_id)!, punkteTag: x.tag, gesamt: x.n.p }));
}
