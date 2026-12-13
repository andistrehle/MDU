// ============================================================
// MDC — Der Name des Anhängsels für die Anmeldung ohne Dialog
// ============================================================
//
// `…/admin/ansetzen?zugang=<Passwort>` — damit kommt auch herein, wem der
// Browser die Passwortabfrage nicht zeigt. Zwei Stellen lesen es: der Proxy
// (`proxy.ts`) für die Seite und `lib/mdc/zugang.ts` für die Server-Aktionen.
// Deshalb steht der Name hier und nicht zweimal im Code — er gehört in keine
// der beiden Dateien allein, und eine Umbenennung an nur einer Stelle wäre
// eine stumme Tür, die zufällt.
//
// Eigene Datei, weil `lib/mdc/zugang.ts` `server-only` ist: Der Proxy läuft
// vor dem Server und dürfte daraus nichts importieren.
//
// Warum es das Anhängsel überhaupt gibt, steht ausführlich in `proxy.ts`.
// ============================================================

export const ZUGANG_PARAM = 'zugang';
