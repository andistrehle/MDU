// ============================================================
// MDC — Änderungen am Wochenplan
// ============================================================
//
// GESCHRIEBEN VON DER SEITE SELBST. Die Turnierleitung pflegt das unter
// `/admin/kalender`, von dort wird diese Datei als Commit abgelegt
// (`lib/mdc/kalender-commit.ts`) — genau wie News und Ergebnisse. Von Hand
// bearbeiten ist erlaubt, es ist eine gewöhnliche Datei; nur die Form muss
// stimmen, weil die Verwaltung sie wieder einliest.
//
// Der Wochenplan selbst steht NICHT hier, sondern in den Spielorten: Jedes
// Lokal hat seinen festen Wochentag und seine Uhrzeit, daraus rechnet
// `playDaysFrom` den Plan (`data/venues.ts`). Das kann nicht veralten.
//
// Hier stehen nur die Abweichungen davon, und zwar genau drei Sorten:
//
//   ABSAGE   An diesem Tag findet im Lokal X kein Ranking statt. Der Termin
//            verschwindet nicht stillschweigend, sondern wird durchgestrichen
//            gezeigt — wer schon hinfahren wollte, soll den Grund sehen.
//
//   ZUSATZ   An diesem Tag gibt es im Lokal X ein Ranking, obwohl dort sonst
//            nicht gespielt wird. Deckt beides ab: das Lokal, das für ein
//            ausgefallenes einspringt, und das spontane Turnier am Freitag,
//            Samstag oder Sonntag.
//
//   ZEIT     Der feste Abend findet statt, fängt aber einmalig später oder
//            früher an (Fiakerstüberl am 24.12.2026: 22:00 statt 19:30 Uhr).
//            `time` ist die NEUE Zeit; die alte steht weiter beim Lokal und
//            wird daraus gerechnet (`lib/mdc/termin-zeit.ts`), nicht hier
//            abgelegt — sonst veraltete sie, sobald das Lokal dauerhaft eine
//            andere Zeit bekommt. Vor dem 23.12.2026 gab es diese Sorte nicht;
//            eine Zeitänderung ging nur als Absage PLUS Zusatztermin, und auf
//            der Seite standen dann zwei Zeilen für einen Abend.
//
// Der Spielort ist immer eines der elf MDC-Lokale — freie Eingabe gibt es
// bewusst nicht. Gespielt wird nur dort, und ein hingeschriebener Name hätte
// keine Adresse, keine Karte und keine Spielort-Seite.
//
// Vergangene Einträge bleiben stehen: Sie erklären, warum an einem Tag etwas
// anders war als im Plan. Wegräumen kann die Verwaltung sie jederzeit.
// ============================================================

export type TerminArt = 'absage' | 'zusatz' | 'zeit';

export interface Terminaenderung {
  /** Sprechende Kennung: „2026-09-10-fiakerstueberl-absage". */
  id: string;
  /** Tag der Änderung, `JJJJ-MM-TT`. */
  date: string;
  /** Eines der elf Lokale (`data/venues.ts`). */
  venueId: string;
  art: TerminArt;
  /**
   * Uhrzeit `HH:MM` — beim Zusatztermin die Anfangszeit (er muss nicht die
   * Standardzeit des Lokals haben), bei `zeit` die NEUE Anfangszeit des festen
   * Abends. Bei einer Absage `null`.
   */
  time: string | null;
  /** Kurzer Hinweis, z. B. „Wirt hat zu" oder „Vertretung fürs Fiakerstüberl". */
  note: string | null;
}

export const KALENDER: Terminaenderung[] = [
  {
    "id": "2026-09-08-legendary-zusatz",
    "date": "2026-09-08",
    "venueId": "legendary",
    "art": "zusatz",
    "time": "20:00",
    "note": null
  },
  {
    "id": "2026-09-10-fiakerstueberl-absage",
    "date": "2026-09-10",
    "venueId": "fiakerstueberl",
    "art": "absage",
    "time": null,
    "note": "Toni im Urlaub"
  },
  {
    "id": "2026-09-10-siebziger-zusatz",
    "date": "2026-09-10",
    "venueId": "siebziger",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-09-17-fiakerstueberl-absage",
    "date": "2026-09-17",
    "venueId": "fiakerstueberl",
    "art": "absage",
    "time": null,
    "note": "wg Urlaub"
  },
  {
    "id": "2026-09-17-siebziger-zusatz",
    "date": "2026-09-17",
    "venueId": "siebziger",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-11-01-ambasador-zusatz",
    "date": "2026-11-01",
    "venueId": "ambasador",
    "art": "zusatz",
    "time": "15:00",
    "note": null
  },
  {
    "id": "2026-11-01-aubinger-boazn-zusatz",
    "date": "2026-11-01",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "20:00",
    "note": null
  },
  {
    "id": "2026-11-01-machete-1-zusatz",
    "date": "2026-11-01",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": "Heimeranplatz 1, 80339 München"
  },
  {
    "id": "2026-11-06-harlekin-zusatz",
    "date": "2026-11-06",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "20:00",
    "note": null
  },
  {
    "id": "2026-11-08-harlekin-zusatz",
    "date": "2026-11-08",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "18:00",
    "note": null
  },
  {
    "id": "2026-11-08-machete-1-zusatz",
    "date": "2026-11-08",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": "Heimeranplatz 1, 80339, München."
  },
  {
    "id": "2026-11-10-ambasador-absage",
    "date": "2026-11-10",
    "venueId": "ambasador",
    "art": "absage",
    "time": null,
    "note": "Veranstaltung im Lokal"
  },
  {
    "id": "2026-11-13-harlekin-zusatz",
    "date": "2026-11-13",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "20:00",
    "note": "Auf 2 Automaten"
  },
  {
    "id": "2026-11-15-aubinger-boazn-zusatz",
    "date": "2026-11-15",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-11-15-harlekin-zusatz",
    "date": "2026-11-15",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "18:00",
    "note": null
  },
  {
    "id": "2026-11-18-machete-1-absage",
    "date": "2026-11-18",
    "venueId": "machete-1",
    "art": "absage",
    "time": null,
    "note": "Stiller Feiertag ( BUSS UND BETTAG)"
  },
  {
    "id": "2026-11-22-aubinger-boazn-zusatz",
    "date": "2026-11-22",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-11-22-harlekin-zusatz",
    "date": "2026-11-22",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "18:00",
    "note": null
  },
  {
    "id": "2026-11-27-harlekin-zusatz",
    "date": "2026-11-27",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "20:00",
    "note": null
  },
  {
    "id": "2026-11-29-aubinger-boazn-zusatz",
    "date": "2026-11-29",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-11-29-harlekin-zusatz",
    "date": "2026-11-29",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "18:00",
    "note": null
  },
  {
    "id": "2026-11-29-machete-1-zusatz",
    "date": "2026-11-29",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-12-06-aubinger-boazn-zusatz",
    "date": "2026-12-06",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-12-06-machete-1-zusatz",
    "date": "2026-12-06",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-12-12-fiakerstueberl-zusatz",
    "date": "2026-12-12",
    "venueId": "fiakerstueberl",
    "art": "zusatz",
    "time": "19:30",
    "note": "Samstags Ranking"
  },
  {
    "id": "2026-12-18-fiakerstueberl-zusatz",
    "date": "2026-12-18",
    "venueId": "fiakerstueberl",
    "art": "zusatz",
    "time": "19:30",
    "note": null
  },
  {
    "id": "2026-12-19-machete-2-zusatz",
    "date": "2026-12-19",
    "venueId": "machete-2",
    "art": "zusatz",
    "time": "18:30",
    "note": null
  },
  {
    "id": "2026-12-20-aubinger-boazn-zusatz",
    "date": "2026-12-20",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-12-20-machete-1-zusatz",
    "date": "2026-12-20",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-12-24-aubinger-boazn-absage",
    "date": "2026-12-24",
    "venueId": "aubinger-boazn",
    "art": "absage",
    "time": null,
    "note": "Lokal geschlossen"
  },
  {
    "id": "2026-12-24-fiakerstueberl-zeit",
    "date": "2026-12-24",
    "venueId": "fiakerstueberl",
    "art": "zeit",
    "time": "22:00",
    "note": null
  },
  {
    "id": "2026-12-26-fiakerstueberl-zusatz",
    "date": "2026-12-26",
    "venueId": "fiakerstueberl",
    "art": "zusatz",
    "time": "19:30",
    "note": null
  },
  {
    "id": "2026-12-26-harlekin-zusatz",
    "date": "2026-12-26",
    "venueId": "harlekin",
    "art": "zusatz",
    "time": "20:00",
    "note": null
  },
  {
    "id": "2026-12-27-aubinger-boazn-zusatz",
    "date": "2026-12-27",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2026-12-27-machete-1-zusatz",
    "date": "2026-12-27",
    "venueId": "machete-1",
    "art": "zusatz",
    "time": "19:00",
    "note": null
  },
  {
    "id": "2026-12-29-fuenf-sterne-boazn-absage",
    "date": "2026-12-29",
    "venueId": "fuenf-sterne-boazn",
    "art": "absage",
    "time": null,
    "note": "LOKAL GESCHLOSSEN"
  },
  {
    "id": "2026-12-31-aubinger-boazn-absage",
    "date": "2026-12-31",
    "venueId": "aubinger-boazn",
    "art": "absage",
    "time": null,
    "note": "Lokal geschlossen"
  },
  {
    "id": "2026-12-31-fiakerstueberl-absage",
    "date": "2026-12-31",
    "venueId": "fiakerstueberl",
    "art": "absage",
    "time": null,
    "note": "GESCHLOSSEN"
  },
  {
    "id": "2027-01-02-fiakerstueberl-zusatz",
    "date": "2027-01-02",
    "venueId": "fiakerstueberl",
    "art": "zusatz",
    "time": "19:30",
    "note": null
  },
  {
    "id": "2027-01-03-aubinger-boazn-zusatz",
    "date": "2027-01-03",
    "venueId": "aubinger-boazn",
    "art": "zusatz",
    "time": "17:00",
    "note": null
  },
  {
    "id": "2027-01-04-bistro-118-absage",
    "date": "2027-01-04",
    "venueId": "bistro-118",
    "art": "absage",
    "time": null,
    "note": "krankheitsbedingt"
  }
];

/** Alle Änderungen an einem Tag. */
export function aenderungenAm(date: string): Terminaenderung[] {
  return KALENDER.filter(t => t.date === date);
}

/** Fällt das Ranking an diesem Tag in diesem Lokal aus? */
export function faelltAus(date: string, venueId: string): Terminaenderung | undefined {
  return KALENDER.find(t => t.date === date && t.venueId === venueId && t.art === 'absage');
}

/**
 * Fängt das Ranking an diesem Abend ausnahmsweise zu einer anderen Zeit an?
 *
 * Gibt den Eintrag zurück, nicht die Zeit: Was daraus folgt, rechnet
 * `anfangszeit` in `lib/mdc/termin-zeit.ts` — auch den Fall, dass die
 * eingetragene Zeit inzwischen die ganz normale ist.
 */
export function andereZeit(date: string, venueId: string): Terminaenderung | undefined {
  return KALENDER.find(t => t.date === date && t.venueId === venueId && t.art === 'zeit');
}

/** Zusatztermine an einem Tag, nach Uhrzeit. */
export function zusatzAm(date: string): Terminaenderung[] {
  return KALENDER
    .filter(t => t.date === date && t.art === 'zusatz')
    .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
}

/** Änderungen ab einem Datum, älteste zuerst — für die Verwaltung. */
export function aenderungenAb(fromIso: string): Terminaenderung[] {
  return KALENDER
    .filter(t => t.date >= fromIso)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Gibt es überhaupt Änderungen? Die Oberfläche schaltet sich danach. */
export const HAS_KALENDER = KALENDER.length > 0;
