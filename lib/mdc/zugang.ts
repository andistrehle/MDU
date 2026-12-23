// ============================================================
// MDC — Wer sitzt gerade davor?
// ============================================================
//
// Seit 17.10.2026 gibt es ZWEI Passwörter, nicht mehr eines:
//
//   MDC_ADMIN_PASSWORD    Die Turnierleitung. Darf alles — Ergebnisse
//                         freigeben, Passnummern vergeben, News schreiben.
//   MDC_TERMIN_PASSWORD   Die Wirte. Darf GENAU EINES: auf `/admin/ansetzen`
//                         ein Ranking ansetzen, einen festen Abend des Lokals
//                         absagen (seit 09.11.2026) und beides wieder
//                         zurücknehmen.
//
// Warum überhaupt ein zweites: Das Ranking am Freitag, Samstag oder Sonntag
// ist kein fester Abend, es wird von Lokal zu Lokal verabredet. Bisher musste
// jeder Wirt dafür bei der Turnierleitung anrufen. Mit dem zweiten Passwort
// trägt er es selbst ein — ohne dass er an die Ergebnisse kommt. Dasselbe gilt
// für den umgekehrten Fall: Fällt ein Abend wegen einer Veranstaltung aus,
// weiß es der Wirt zuerst, und er sagt es ohnehin — bisher auf Facebook,
// während die Seite weiter einen Termin behauptete.
//
// Warum kein Konto je Wirt: Ein Konto bräuchte eine Anmeldung, eine Sitzung
// und damit ein Cookie und eine Datenbank. Die MDC hat beides nicht, und das
// steht so in den Datenschutzhinweisen. Der Preis ist Ehrlichkeit wert: Das
// Passwort ist für alle Lokale dasselbe, ein Eintrag lässt sich also NICHT
// einem bestimmten Wirt zuordnen. Wer es hat, kann für jedes Lokal ansetzen.
// Die Turnierleitung sieht unter `/admin/kalender` jeden Eintrag und kann
// jeden zurücknehmen — das ist die Gegenprobe.
//
// Geprüft wird hier UND im Proxy (`proxy.ts`). Doppelt mit Absicht: Der Proxy
// schützt die Seite, diese Prüfung die Server-Aktionen. Eine Aktion ist eine
// eigene Adresse im Netz; sie darf sich nicht darauf verlassen, dass vor ihr
// jemand aufgepasst hat.
// ============================================================

import 'server-only';
import { headers } from 'next/headers';

import { ZUGANG_PARAM } from './zugang-param';

/** Wer darf hier gerade etwas — und was. */
export type Rolle = 'leitung' | 'wirt';

function wert(name: string): string {
  return (process.env[name] ?? '').trim();
}

/** Vergleich ohne frühen Abbruch — gleiche Laufzeit bei gleicher Länge. */
function gleich(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Die Passwörter dieser Anfrage — BEIDE Wege:
 *
 *  1. die `Authorization`-Kopfzeile (die Passwortabfrage des Browsers),
 *  2. das Anhängsel der Seitenadresse (`…/admin/ansetzen?zugang=…`, siehe
 *     `proxy.ts`) — eine Server-Aktion läuft an die Adresse der Seite, auf der
 *     sie steht, und schickt sie als `Referer` mit, samt Anhängsel
 *     (nachgemessen am fertigen Build, 13.12.2026).
 *
 * Beide, nicht eines statt des anderen: Ein Browser, der sich einmal ein
 * falsches Passwort gemerkt hat, schickt es bei jedem Aufruf stumm mit —
 * hätte die Kopfzeile Vorrang, bliebe das eingetippte wirkungslos.
 *
 * Dass der `Referer` fälschbar ist, macht hier nichts: Verglichen wird gleich
 * darauf mit dem echten Passwort aus der Umgebung. Wer eines mitschickt, das
 * stimmt, darf ohnehin herein — mehr sagt diese Zeile nicht aus. Adressen
 * eines fremden Hosts bleiben außen vor.
 *
 * Der Benutzername ist gleichgültig und wird nicht geprüft — es gibt keine
 * Benutzer, nur zwei Passwörter.
 */
async function passwoerter(): Promise<string[]> {
  const kopf = await headers();
  const gefunden: string[] = [];

  const referer = kopf.get('referer') ?? '';
  if (referer) {
    try {
      const url = new URL(referer);
      const erwartet = kopf.get('host');
      if (!erwartet || url.host === erwartet) {
        const ausLink = url.searchParams.get(ZUGANG_PARAM);
        if (ausLink) gefunden.push(ausLink);
      }
    } catch {
      // Kein brauchbarer Referer — dann eben nur die Kopfzeile.
    }
  }

  const header = kopf.get('authorization') ?? '';
  if (header.startsWith('Basic ')) {
    try {
      const text = Buffer.from(header.slice('Basic '.length), 'base64').toString('utf8');
      gefunden.push(text.slice(text.indexOf(':') + 1));
    } catch {
      // Unlesbare Kopfzeile ist wie keine.
    }
  }

  return gefunden;
}

/**
 * Wer ist da? `null` heißt: niemand, den die Seite kennt.
 *
 * Die Turnierleitung gewinnt: Wer das Admin-Passwort schickt, ist `leitung`,
 * auch wenn beide Passwörter zufällig gleich wären.
 */
export async function werDaIst(ausAdresse?: string | null): Promise<Rolle | null> {
  const geschickt = await passwoerter();
  // Eine SEITE kennt ihre eigene Adresse nicht über den `Referer` — der zeigt
  // auf die Seite davor. Wer über das Formular der Abweisungsseite
  // hereinkommt (`?zugang=…`), wäre hier also niemand, obwohl der Proxy ihn
  // durchgelassen hat. Die Seite reicht den Wert deshalb selbst herein
  // (`searchParams`), siehe `app/mdc/admin/ansetzen/page.tsx`. Geprüft wird
  // auch das gleich darauf gegen das echte Passwort.
  if (ausAdresse) geschickt.push(ausAdresse);
  if (geschickt.length === 0) return null;

  const admin = wert('MDC_ADMIN_PASSWORD');
  if (admin && geschickt.some(g => gleich(g, admin))) return 'leitung';

  const termin = wert('MDC_TERMIN_PASSWORD');
  if (termin && geschickt.some(g => gleich(g, termin))) return 'wirt';

  return null;
}

/** Nur die Turnierleitung. */
export async function darfVerwalten(): Promise<boolean> {
  return (await werDaIst()) === 'leitung';
}

/** Turnierleitung ODER ein Lokal mit dem Termin-Passwort. */
export async function darfAnsetzen(): Promise<boolean> {
  return (await werDaIst()) !== null;
}

/**
 * Ist das Passwort für die Wirte überhaupt vergeben? Wenn nicht, kommt dort
 * niemand hinein außer der Turnierleitung — und die Seite sagt das auch,
 * statt eine Einladung auszusprechen, die ins Leere läuft.
 */
export function terminPasswortGesetzt(): boolean {
  return wert('MDC_TERMIN_PASSWORD').length > 0;
}
