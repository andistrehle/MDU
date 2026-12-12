// ============================================================
// Mannschaftswechsel während der Saison (Betreiber 12.12.2026, Klick-Umfrage „Ab Rückrunde“;
// Anlass: Nachmeldung Michael Dörner zu Leider Geil, der im Kader 2026/27 von Black Storm steht).
// Wer schon im Kader eines ANDEREN Teams der Saison steht, darf erst zur Rückrunde wechseln
// (Spielbedingungen 4.3). Rein und ohne Abhängigkeiten — läuft im Browser des Kapitäns und im
// Admin. Dieselbe Sperre steht als Trigger in der DB (Migration 0084).
// ============================================================

/** Erstes Rückrunden-Wochenende 2026/27 — in allen Ligen gleich (Freitag). Steht fest hier, damit
 *  der Browser nicht den ganzen Spielplan laden muss; der Test prüft es gegen den Plan. */
export const RUECKRUNDE_AB = '2027-01-29';

export const WECHSEL_FEHLER = 'Wechsel erst zur Rückrunde möglich.';

/** Heutiges Datum in München (JJJJ-MM-TT). */
export const heuteBerlin = (jetzt = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(jetzt);

/** Ab dem ersten Rückrunden-Wochenende ist ein Wechsel erlaubt. */
export const wechselErlaubt = (heute: string) => heute >= RUECKRUNDE_AB;

/** Teams, aus denen der Spieler wechseln würde (Kader der Saison ohne das Zielteam). */
export const wechselVon = (kader: string[], zielTeam: string) => kader.filter(t => t !== zielTeam);

/** „29.01.2027“ */
export const datumDe = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}`; };
