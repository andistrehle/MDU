// ============================================================
// MDC — Anfangszeit eines einzelnen Abends ändern
// ============================================================
//
// Betreiber, 23.12.2026, nach dem Fall Fiakerstüberl: Der Wirt wollte den
// Donnerstagabend des 24.12. von 19:30 auf 22:00 Uhr verlegen. Dafür gab es
// keinen Weg. Er sagte den festen Abend ab und setzte 22:00 Uhr an — nur darf
// ein Wirt am festen Spieltag gar nichts ansetzen, und über die Verwaltung
// entstand ein Zusatztermin NEBEN dem festen: beide Zeiten standen im Plan.
//
// Seither gibt es die dritte Art im Kalender: `zeit`. Ein Eintrag, eine Zeile
// auf der Seite — „22:00 Uhr · statt 19:30 Uhr".
//
// Hier steht nur die Rechnung, ohne Datei, Netz und Oberfläche: Welche Zeit
// gilt an diesem Abend, und darf man sie überhaupt ändern? Dieselben
// Funktionen nutzen der Wochenplan (`data/venues.ts`), die Seite der Wirte und
// der Kalender der Verwaltung — sonst würde dreimal dasselbe gepflegt und
// zweimal falsch.
// ============================================================

/** „19:30" — vierundzwanzig Stunden, führende Null. */
export const UHRZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface Anfangszeit {
  /** Die Zeit, die an diesem Abend gilt. */
  time: string;
  /**
   * Die Zeit, die sonst gälte — nur gesetzt, wenn sie für diesen Abend
   * geändert wurde. Daran erkennt die Anzeige „statt 19:30 Uhr".
   */
  statt: string | null;
}

/**
 * Welche Zeit gilt an diesem Abend?
 *
 * `normal` ist die Zeit des Lokals (`data/venues.ts`), `aenderung` der
 * Kalendereintrag der Art `zeit`, falls es einen gibt.
 *
 * Eine Änderung auf dieselbe Zeit zählt nicht — sie stünde sonst als
 * „22:00 Uhr · statt 22:00 Uhr" auf der Seite. So etwas entsteht, wenn der
 * Wirt die Zeit ändert und das Lokal später dauerhaft auf dieselbe umgestellt
 * wird; der Eintrag darf dann von selbst wirkungslos werden.
 */
export function anfangszeit(
  normal: string,
  aenderung?: { time: string | null } | null,
): Anfangszeit {
  const neu = aenderung?.time ?? null;
  if (!neu || !UHRZEIT.test(neu) || neu === normal) return { time: normal, statt: null };
  return { time: neu, statt: normal };
}

export interface ZeitLage {
  /** Spielt das Lokal an diesem Wochentag ohnehin? */
  festerTag: boolean;
  /** Ist der Abend abgesagt? Dann gibt es keine Zeit mehr zu ändern. */
  abgesagt: boolean;
  /** Die Zeit, die sonst gilt. */
  normal: string;
  /** Was eingetippt wurde. */
  neu: string;
  /** Name des Lokals — steht in der Rückmeldung. */
  lokal: string;
}

/**
 * Darf die Anfangszeit so geändert werden? Gibt den Satz zurück, der dem Wirt
 * angezeigt wird — oder `null`, wenn alles passt.
 *
 * Die Reihenfolge der Prüfungen ist die der Enttäuschung: Erst, ob es an dem
 * Tag überhaupt etwas zu verschieben gibt, dann die Uhrzeit selbst.
 */
export function zeitFehler(lage: ZeitLage): string | null {
  if (!lage.festerTag) {
    return `Im ${lage.lokal} ist an diesem Wochentag ohnehin kein Ranking — da gibt es keine `
      + 'Anfangszeit zu ändern. Soll an dem Tag zusätzlich gespielt werden, oben auf '
      + '„Termin ansetzen".';
  }
  if (lage.abgesagt) {
    return `Der Abend im ${lage.lokal} ist abgesagt. Findet er doch statt, bitte zuerst unten in `
      + 'der Liste die Absage zurücknehmen — danach lässt sich die Uhrzeit ändern.';
  }
  if (!lage.neu) return 'Bitte die neue Anfangszeit eintragen.';
  if (!UHRZEIT.test(lage.neu)) return 'Die Uhrzeit muss wie „22:00" aussehen.';
  if (lage.neu === lage.normal) {
    return `Das ist die Zeit, zu der bei euch ohnehin angefangen wird (${lage.normal} Uhr). `
      + 'Bitte die neue Anfangszeit eintragen — oder, wenn der Abend ausfällt, oben auf '
      + '„Ranking absagen".';
  }
  return null;
}
