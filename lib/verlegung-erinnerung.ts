// ============================================================
// Erinnerung „Nachholtermin fehlt“ — reine Rechnung (Betreiber 17.12.2026, Klick-Umfrage)
// ============================================================
// Ein Spiel „verlegt – Termin offen“: erste Erinnerung am Tag nach dem alten Termin,
// dann alle 3 Tage (Tag 1, 4, 7, …), bis ein Nachholtermin eingetragen ist.
// Versand: lib/server/verlegung.ts (nachholterminErinnern, täglicher Cron zusagen-mails).
// ============================================================

/** Abstand in Tagen zwischen zwei ISO-Daten (YYYY-MM-DD). */
const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis + 'T12:00:00Z') - Date.parse(von + 'T12:00:00Z')) / 864e5);

/** Ist heute ein Erinnerungstag für ein Spiel, das ursprünglich am `alt` stattfinden sollte? */
export function erinnerungFaellig(alt: string, heute: string): boolean {
  const tage = tageZwischen(alt, heute);
  return tage >= 1 && (tage - 1) % 3 === 0;
}
