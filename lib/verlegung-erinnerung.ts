// ============================================================
// Erinnerung „Nachholtermin fehlt“ — reine Rechnung (Betreiber 17.12.2026, Klick-Umfrage)
// ============================================================
// Ein Spiel „verlegt – Termin offen“: erste Erinnerung am Tag nach dem alten Termin, dann EINMAL PRO WOCHE
// (Tag 1, 8, 15, …). In den letzten 10 Tagen vor dem Ende der Hin- bzw. Rückrunde des Spiels wieder alle 3 Tage
// (10, 7, 4, 1 Tag vorher — und weiter, falls die Runde ohne Termin zu Ende geht).
// Betreiber 27.12.2026, Klick-Umfrage: „alle 3 Tage“ von Anfang an war zu oft.
// Versand: lib/server/verlegung.ts (nachholterminErinnern, täglicher Cron zusagen-mails).
// ============================================================

/** So viele Tage vor dem Rundenende wird wieder dichter erinnert. */
export const ENDSPURT_TAGE = 10;

/** Abstand in Tagen zwischen zwei ISO-Daten (YYYY-MM-DD). */
const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis + 'T12:00:00Z') - Date.parse(von + 'T12:00:00Z')) / 864e5);

/**
 * Ist heute ein Erinnerungstag für ein Spiel, das ursprünglich am `alt` stattfinden sollte?
 * `rundenEnde` = letzter Tag der Runde, in der es nachgeholt werden muss (ohne Angabe nur wöchentlich).
 */
export function erinnerungFaellig(alt: string, heute: string, rundenEnde?: string): boolean {
  const tage = tageZwischen(alt, heute);
  if (tage < 1) return false;
  const rest = rundenEnde ? tageZwischen(heute, rundenEnde) : Infinity;
  if (rest <= ENDSPURT_TAGE) return (ENDSPURT_TAGE - rest) % 3 === 0;
  // Wöchentlich — aber nicht mehr in den zwei Tagen direkt vor dem Endspurt (sonst zwei Erinnerungen hintereinander).
  return (tage - 1) % 7 === 0 && rest > ENDSPURT_TAGE + 2;
}
