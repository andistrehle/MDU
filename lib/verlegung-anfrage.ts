// ============================================================
// Offene Verlegungsanfrage: wann wird wer erinnert? — reine Rechnung
// ============================================================
// Betreiber 19.12.2026 (Klick-Umfrage; Anlass Gambas – Alptraum: Anfrage am Vortag, der Gegner hat sie nie gesehen,
// Alptraum kam einfach nicht). Solange der Gegner nicht bestätigt hat, gilt der alte Termin.
//  · Gegner-Kapitän: sofort Glocke + Push + E-Mail (beim Anfragen), dann Erinnerungen 24 h nach der Anfrage,
//    am Vortag 9 Uhr und am Spieltag 9 Uhr — nur was mindestens 6 h nach der Anfrage und vor dem Anwurf liegt,
//    und nie zwei Erinnerungen innerhalb von 12 h.
//  · Ligaleitung: Warnung, sobald es weniger als 48 h bis zum Anwurf sind (kommt die Anfrage später, sofort).
// Versand: lib/server/verlegung.ts (anfragenErinnern, stündlich im Postfach-Cron und direkt beim Anfragen).
// ============================================================

const STUNDE = 3600_000;
export const ANWURF_VORGABE = '20:00';
export const LIGA_VORLAUF_H = 48;
const MIN_NACH_ANFRAGE_H = 6;
const MIN_ABSTAND_H = 12;

/** Berliner Wandzeit → Zeitpunkt (Sommer-/Winterzeit über Intl). */
export function berlinZeit(datum: string, zeit: string): Date {
  const grob = new Date(`${datum}T${zeit}:00Z`);
  const wand = new Date(grob.toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T') + 'Z');
  return new Date(grob.getTime() - (wand.getTime() - grob.getTime()));
}

const tagDavor = (datum: string) => new Date(Date.parse(datum + 'T12:00:00Z') - 24 * STUNDE).toISOString().slice(0, 10);

/** Anwurf des ALTEN Termins; ohne Uhrzeit 20:00. */
export const anwurfVon = (old_date: string, old_time: string | null) => berlinZeit(old_date, old_time && /^\d\d:\d\d/.test(old_time) ? old_time.slice(0, 5) : ANWURF_VORGABE);

/** Die Erinnerungszeiten für den Gegner, aufsteigend. */
export function gegnerZeiten(erstellt: Date, old_date: string, old_time: string | null): Date[] {
  const anwurf = anwurfVon(old_date, old_time);
  const fruehestens = erstellt.getTime() + MIN_NACH_ANFRAGE_H * STUNDE;
  return [new Date(erstellt.getTime() + 24 * STUNDE), berlinZeit(tagDavor(old_date), '09:00'), berlinZeit(old_date, '09:00')]
    .filter(z => z.getTime() >= fruehestens && z.getTime() < anwurf.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
}

/** Ist jetzt eine (weitere) Erinnerung an den Gegner fällig? `gesendet` = bisherige Erinnerungen, `letzte` = Zeit der letzten. */
export function gegnerFaellig(zeiten: Date[], anwurf: Date, jetzt: Date, gesendet: number, letzte: Date | null): boolean {
  if (jetzt.getTime() >= anwurf.getTime()) return false;
  if (letzte && jetzt.getTime() - letzte.getTime() < MIN_ABSTAND_H * STUNDE) return false;
  return zeiten.filter(z => z.getTime() <= jetzt.getTime()).length > gesendet;
}

/** Warnung an die Ligaleitung: weniger als 48 h bis zum Anwurf (und noch nicht angeworfen). */
export const ligaFaellig = (anwurf: Date, jetzt: Date) =>
  jetzt.getTime() < anwurf.getTime() && anwurf.getTime() - jetzt.getTime() <= LIGA_VORLAUF_H * STUNDE;

/** Der Satz, der überall dabeisteht. */
export const GILT_ALTER_TERMIN = 'Solange der Gegner nicht bestätigt hat, gilt der alte Termin – ihr müsst antreten.';
export const RUECKSPRACHE = 'Bitte nur nach persönlicher Rücksprache mit dem Kapitän des Gegners (Anruf oder WhatsApp) verlegen – eine Anfrage allein verlegt nichts.';
