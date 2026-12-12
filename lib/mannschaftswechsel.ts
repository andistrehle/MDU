// ============================================================
// Mannschaftswechsel während der Saison (Betreiber 12.12.2026, zwei Klick-Umfragen; Anlass: Nachmeldung Michael
// Dörner zu Leider Geil, der im Kader 2026/27 von Black Storm steht). Spielbedingungen 4.3:
// EIN Wechselfenster je Saison, zum Rückrundenstart. Bis dahin kann die neue Mannschaft den Spieler nachmelden
// (die Nachmeldung wird vorgemerkt), die Ligaleitung bestätigt zwischen Ende der Hinrunde und Rückrundenstart,
// spielberechtigt ist er ab dem ersten Rückrunden-Wochenende. Ab dem Rückrundenstart geht kein Wechsel mehr —
// erst wieder zur nächsten Saison. Rein und ohne Abhängigkeiten (Browser des Kapitäns + Admin); dieselbe Sperre
// steht als DB-Trigger (Migration 0085).
// ============================================================

/** Letztes Hinrunden-Wochenende 2026/27 (Sonntag) — in allen Ligen gleich. Feste Werte, damit der Browser nicht
 *  den ganzen Spielplan laden muss; der Test prüft sie gegen den Plan. */
export const HINRUNDE_ENDE = '2027-01-24';
/** Erstes Rückrunden-Wochenende 2026/27 (Freitag). */
export const RUECKRUNDE_AB = '2027-01-29';
/** Letztes Spielwochenende 2026/27 (Sonntag) — danach gilt die Regel dieser Saison nicht mehr. */
export const SAISON_BIS = '2027-05-09';

export const WECHSEL_VORGEMERKT = 'Wechsel erst zur Rückrunde möglich.';
export const WECHSEL_ZU = 'Ein Wechsel ist nur zum Rückrundenstart möglich – jetzt erst wieder zur nächsten Saison.';

/** Heutiges Datum in München (JJJJ-MM-TT). */
export const heuteBerlin = (jetzt = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(jetzt);

/** 'vorgemerkt' = vor dem Rückrundenstart (nachmelden geht, gilt ab Rückrunde) · 'zu' = Rückrunde läuft
 *  (kein Wechsel mehr) · 'frei' = außerhalb der Saison 2026/27 (Regel greift nicht). */
export type WechselPhase = 'vorgemerkt' | 'zu' | 'frei';
export function wechselPhase(heute: string): WechselPhase {
  if (heute > SAISON_BIS) return 'frei';
  return heute < RUECKRUNDE_AB ? 'vorgemerkt' : 'zu';
}

/** Die Ligaleitung bestätigt einen Wechsel nur zwischen Ende der Hinrunde und Rückrundenstart — vorher stünde er
 *  noch in der Hinrunde in zwei Kadern, danach ist das Fenster zu. */
export const bestaetigenErlaubt = (heute: string) => heute > HINRUNDE_ENDE && heute < RUECKRUNDE_AB;

/** Teams, aus denen der Spieler wechseln würde (Kader der Saison ohne das Zielteam). */
export const wechselVon = (kader: string[], zielTeam: string) => kader.filter(t => t !== zielTeam);

/** „29.01.2027“ */
export const datumDe = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}`; };

/** Erster Tag, an dem bestätigt werden kann (Montag nach der Hinrunde). */
export const BESTAETIGEN_AB = (() => { const d = new Date(HINRUNDE_ENDE + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
/** Letzter Tag, an dem bestätigt werden kann (Tag vor dem Rückrundenstart). */
export const BESTAETIGEN_BIS = (() => { const d = new Date(RUECKRUNDE_AB + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
