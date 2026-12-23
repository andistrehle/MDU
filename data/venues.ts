// ============================================================
// MDC — Spielorte
// ============================================================
//
// ECHTE DATEN. Quelle: Spielorte-Übersicht der MDC für die Saison 2026/2027
// (Betreiber, Stand August 2026). Tag, Lokal, PLZ/Ort, Straße, Uhrzeit,
// Telefon und Anzahl der Dartautomaten stehen genau so in der Vorlage.
//
// BEWUSST NICHT GESPEICHERT: Stadtteile, Beschreibungstexte und Schlagworte.
// Die standen nicht in der Vorlage — sie wären erfunden. Die Oberfläche zeigt
// stattdessen PLZ und Ort.
//
// TELEFONNUMMERN: Die Vorlage führt sie als Kontakt des jeweiligen Lokals.
// Mehrere davon sind Mobilnummern; ob die alle öffentlich auf die Seite
// dürfen, muss der Betreiber entscheiden (siehe `PHONES_PUBLIC`).
// ============================================================

import type { Venue, Weekday } from './types';
import { andereZeit, faelltAus, zusatzAm } from './kalender';
import { anfangszeit } from '@/lib/mdc/termin-zeit';
import {
  SPIELORT_AENDERUNGEN, aenderungFuer, greiftAuf, wendeAn,
  type SpielortAenderung,
} from './spielorte-aenderungen';
import { NEUE_SPIELORTE } from './spielorte-neu';
import { ENTFERNTE_SPIELORTE, istEntfernt } from './spielorte-entfernt';

/**
 * Sollen die Telefonnummern öffentlich angezeigt werden?
 *
 * Die Vorlage enthält überwiegend Mobilnummern. Solange nicht geklärt ist, ob
 * die veröffentlicht werden dürfen, bleiben sie gespeichert, aber verborgen —
 * lieber eine Angabe zu wenig als eine private Nummer zu viel.
 * Auf `true` stellen, sobald der Betreiber zugestimmt hat.
 */
export const PHONES_PUBLIC = false;

/**
 * Die Spielorte, wie sie in der Übersicht des Betreibers stehen (Stand August
 * 2026). Von Hand gepflegt — hier wird nichts von einem Programm überschrieben.
 *
 * Was die Turnierleitung an der Seite geändert hat, steht in
 * `data/spielorte-aenderungen.ts` und wird darübergelegt. Geltend ist deshalb
 * `VENUES`, nicht diese Liste; gebraucht wird sie trotzdem an zwei Stellen:
 * von der Verwaltung (um den Unterschied zu zeigen) und von den Änderungen
 * selbst (sie greifen nur, solange der alte Wert hier noch steht).
 */
export const VENUES_BASIS: Venue[] = [
  // ── Montag ────────────────────────────────────────────────
  {
    id: 'legendary',
    name: 'Legendary',
    street: 'Kurfürstenstraße 11',
    zip: '80799',
    city: 'München',
    weekdays: [1],
    time: '20:00',
    phones: ['0157 87178850'],
    boards: 2,
  },
  {
    id: 'harlekin',
    name: 'Harlekin',
    street: 'Oefelestraße 21',
    zip: '81543',
    city: 'München',
    weekdays: [1],
    time: '20:00',
    phones: ['089 65113113'],
    // Vier statt drei — vom Betreiber am 16.09.2026 gemeldet. Die
    // Spielorte-Übersicht vom August führt noch drei.
    boards: 4,
  },
  {
    id: 'bistro-118',
    name: 'Bistro 118',
    street: 'Drygalskiallee 118',
    zip: '81477',
    city: 'München',
    weekdays: [1],
    time: '20:00',
    phones: ['01522 7547784'],
    boards: 2,
  },
  {
    id: 'tonys-wirtshaus',
    name: 'Tonys Wirtshaus',
    street: 'Arnulfstraße 130',
    zip: '80634',
    city: 'München',
    weekdays: [1],
    time: '20:00',
    phones: ['089 165341'],
    boards: 2,
  },

  // ── Dienstag ──────────────────────────────────────────────
  {
    id: 'ambasador',
    name: 'Ambasador',
    street: 'Bodenseestraße 19',
    zip: '81241',
    city: 'München',
    weekdays: [2],
    time: '20:00',
    phones: ['0176 80349674'],
    boards: 4,
  },
  {
    id: 'fuenf-sterne-boazn',
    name: '5 Sterne Boazn',
    street: 'Trappentreustraße 31',
    zip: '80339',
    city: 'München',
    weekdays: [2],
    time: '19:00',
    phones: ['0174 4444642'],
    boards: 2,
  },

  // ── Mittwoch ──────────────────────────────────────────────
  {
    id: 'djk-wuermtal',
    name: 'DJK Würmtal',
    street: 'Georgenstraße 35',
    zip: '82152',
    city: 'Planegg',
    weekdays: [3],
    time: '19:30',
    phones: ['0173 3600690'],
    boards: 2,
  },
  {
    id: 'machete-1',
    name: 'Machete 1',
    street: 'Heimeranplatz 1',
    zip: '80339',
    city: 'München',
    weekdays: [3],
    time: '19:00',
    phones: ['0173 3837850', '0157 76846659'],
    boards: 2,
  },
  {
    id: 'siebziger',
    name: '70er',
    street: 'Tegernseer Landstraße 34',
    zip: '81541',
    city: 'München',
    weekdays: [3],
    time: '19:00',
    phones: ['0151 40001860'],
    boards: 2,
  },

  // ── Donnerstag ────────────────────────────────────────────
  {
    id: 'fiakerstueberl',
    name: 'Fiakerstüberl',
    street: 'Zenettistraße 30',
    zip: '80337',
    city: 'München',
    weekdays: [4],
    time: '19:30',
    phones: ['0179 5210987'],
    boards: 4,
  },
  {
    id: 'lustiger-bauer',
    name: 'Lustiger Bauer',
    street: 'Kantstraße 29',
    zip: '80809',
    city: 'München',
    weekdays: [4],
    time: '20:00',
    phones: ['089 3508571'],
    boards: 4,
  },
  {
    // Neu ab 15.10.2026 (Plakat des Lokals, vom Betreiber am 07.10.2026
    // geschickt). Das Plakat nennt Donnerstag UND Sonntag; als FESTER Spieltag
    // steht hier auf Anweisung des Betreibers nur der Donnerstag. Der Sonntag
    // ist ohnehin einer der flexiblen Ranking-Tage (`FLEXIBLE_RANKING_DAYS`)
    // und gilt damit für jedes Lokal.
    //
    // Zwei Angaben standen nicht auf dem Plakat und werden deshalb NICHT
    // erfunden: die Zahl der Dartautomaten (`null` → die Seite sagt „noch
    // nicht bekannt") und die Telefonnummer. Die Postleitzahl ist die von
    // Bodenseestraße 238 in München-Aubing — bitte gegenprüfen.
    id: 'aubinger-boazn',
    name: 'Aubinger Boazn',
    street: 'Bodenseestraße 238',
    zip: '81243',
    city: 'München',
    weekdays: [4],
    time: '20:00',
    phones: [],
    boards: null,
  },
];

/**
 * Alle Lokale in ihrer Grundfassung: die Übersicht des Betreibers plus die,
 * die unter `/admin/spielorte` angelegt wurden (`data/spielorte-neu.ts`).
 * Noch ohne die Berichtigungen — die kommen eine Zeile weiter.
 */
export const ALLE_BASIS: Venue[] = [...VENUES_BASIS, ...NEUE_SPIELORTE];

/**
 * Die geltenden Spielorte: alle Lokale, darübergelegt was unter
 * `/admin/spielorte` geändert wurde.
 *
 * Alles auf der Seite rechnet mit DIESER Liste — Spielorte-Seite, Wochenplan,
 * Ergebnis-Upload, Kalender. Eine Änderung wirkt damit überall zugleich,
 * statt an einer Stelle zu stimmen und an der nächsten nicht.
 */
export const VENUES: Venue[] = ALLE_BASIS
  // Herausgenommene Lokale sind aus dem laufenden Betrieb verschwunden — sie
  // stehen weder auf der Spielorte-Seite noch im Wochenplan, und beim
  // Ergebnis-Upload lassen sie sich nicht mehr auswählen. Ihre alten Turniere
  // behalten den Namen trotzdem, über `FORMER_VENUES`.
  .filter(v => !istEntfernt(v.id))
  .map(wendeAn);

/** Alle Lokale, auch die herausgenommenen — für die Verwaltung. */
export const ALLE_SPIELORTE: Venue[] = ALLE_BASIS.map(wendeAn);

/** Ist das ein Lokal, das auf der Seite angelegt wurde? */
export function istNeuerSpielort(id: string): boolean {
  return NEUE_SPIELORTE.some(v => v.id === id);
}

/** Lokale, an denen gerade eine Änderung von der Seite hängt. */
export const GEAENDERTE_SPIELORTE: { basis: Venue; aenderung: SpielortAenderung }[] =
  ALLE_BASIS
    .map(basis => ({ basis, aenderung: aenderungFuer(basis) }))
    .filter((e): e is { basis: Venue; aenderung: SpielortAenderung } => e.aenderung !== undefined);

/**
 * Änderungen, die ins Leere laufen: Der Wert, auf den sie sich beziehen, steht
 * so nicht mehr in der Übersicht — der Betreiber hat sie dort nachgezogen oder
 * eine neue Saisonübersicht abgetippt. Sie wirken nicht mehr und können weg;
 * `scripts/mdc-check-saison.ts` sagt es.
 */
export const ERLEDIGTE_SPIELORT_AENDERUNGEN: SpielortAenderung[] =
  SPIELORT_AENDERUNGEN.filter(a => !ALLE_BASIS.some(basis => greiftAuf(a, basis)));

/**
 * Zusätzlich zu den festen Spieltagen kann an diesen Tagen in JEDEM
 * MDC-Lokal ein Ranking stattfinden — sofern genug Leute da sind und der
 * Wirt mitspielt. Steht so in der Spielorte-Übersicht.
 */
export const FLEXIBLE_RANKING_DAYS: { label: string; weekdays: Weekday[] }[] = [
  { label: 'Sonntag', weekdays: [7] },
  { label: 'Jeden Freitag oder Samstag', weekdays: [5, 6] },
];

/** Bedingung für die flexiblen Ranking-Tage — wörtlich aus der Vorlage. */
export const FLEXIBLE_RANKING_NOTE =
  'Möglich ab mindestens 4 Personen — die Wirte entscheiden.';

/**
 * Lokale, in denen 2025/26 gespielt wurde, die aber in der Spielorte-Übersicht
 * für 2026/27 nicht mehr stehen. Sie kommen im Turnierarchiv vor, deshalb
 * braucht es ihre Namen — mehr ist von ihnen aber nicht bekannt. Adresse,
 * Spieltag und Automatenzahl werden NICHT erfunden, also sind das hier auch
 * keine `Venue`-Einträge: Es gibt keine Spielort-Seite dazu, nur den Namen in
 * der Ergebnisliste.
 */
const FORMER_BASIS: { id: string; name: string }[] = [
  { id: 'rg-bar', name: 'RG Bar' },
  { id: 'gisi', name: 'Gisi' },
  { id: 'flair', name: 'Flair' },
];

/**
 * Dazu kommen die Lokale, die die Turnierleitung unter `/admin/spielorte`
 * herausgenommen hat (`data/spielorte-entfernt.ts`). Für die Ergebnisse von
 * damals ist das genau dasselbe: Der Name bleibt, die eigene Seite fällt weg.
 */
export const FORMER_VENUES: { id: string; name: string }[] = [
  ...FORMER_BASIS,
  ...ENTFERNTE_SPIELORTE.map(e => ({ id: e.venueId, name: e.name })),
];

const BY_ID = new Map(VENUES.map(v => [v.id, v]));
const FORMER_BY_ID = new Map(FORMER_VENUES.map(v => [v.id, v]));

export function getVenue(id: string): Venue | undefined {
  return BY_ID.get(id);
}

/** Ist das ein Lokal, in dem heute nicht mehr gespielt wird? */
export function isFormerVenue(id: string): boolean {
  return FORMER_BY_ID.has(id);
}

/** Name des Spielorts oder ein neutraler Platzhalter (nie erfundene Namen). */
export function venueName(id: string): string {
  return BY_ID.get(id)?.name ?? FORMER_BY_ID.get(id)?.name ?? 'Unbekannter Spielort';
}

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  1: 'Montag',
  2: 'Dienstag',
  3: 'Mittwoch',
  4: 'Donnerstag',
  5: 'Freitag',
  6: 'Samstag',
  7: 'Sonntag',
};

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 7: 'So',
};

/**
 * Die festen Spieltage in einem Satzteil: „Montag bis Donnerstag", oder
 * „Montag, Mittwoch und Freitag", wenn sie nicht am Stück liegen.
 *
 * ABGELEITET UND NICHT HINGESCHRIEBEN. Auf Startseite und Turnierseite stand
 * „Montag bis Donnerstag" als fester Text. Das stimmt, solange alle elf Lokale
 * Mo–Do spielen — bekommt ein Wirt seinen festen Ranking-Abend am Freitag oder
 * Samstag (was `/admin/spielorte` ohne Weiteres zulässt), behauptet die Seite
 * etwas Falsches, und zwar an der Stelle, an der der neue Termin direkt
 * darunter steht. Hier rechnet sie es aus den Spielorten aus, wie der
 * Wochenplan auch.
 */
export function festeSpieltageText(
  /** Nur zum Prüfen der Formulierung — normal kommen die Tage aus den Lokalen. */
  wochentage: Weekday[] = [...new Set(VENUES.flatMap(v => v.weekdays))],
): string {
  const tage = [...wochentage].sort((a, b) => a - b);
  if (!tage.length) return '';
  const namen = tage.map(d => WEEKDAY_NAMES[d]);
  if (namen.length === 1) return namen[0];
  // Am Stück („Montag bis Donnerstag") liest sich besser als aufgezählt —
  // ab drei Tagen. Bei zweien wäre „Montag bis Dienstag" nur umständlich.
  const amStueck = tage.every((d, i) => i === 0 || d === tage[i - 1] + 1);
  if (amStueck && namen.length > 2) return `${namen[0]} bis ${namen[namen.length - 1]}`;
  return `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}`;
}

/** Spielorte nach Wochentag gruppiert — Basis für „Diese Woche bei der MDC". */
export function venuesByWeekday(): { weekday: Weekday; venues: Venue[] }[] {
  const days = [...new Set(VENUES.flatMap(v => v.weekdays))].sort((a, b) => a - b);
  return days.map(weekday => ({
    weekday,
    venues: VENUES.filter(v => v.weekdays.includes(weekday)),
  }));
}

/**
 * Spieltage ab einem Datum, aus den Spielorten abgeleitet.
 *
 * Der Wochenplan der MDC steht nicht in einer Terminliste, sondern in den
 * Spielorten selbst: Jedes Lokal hat seinen festen Wochentag und seine
 * Uhrzeit. Daraus lässt sich der Plan für jede Woche ausrechnen — und er
 * kann gar nicht veralten oder der Spielorte-Seite widersprechen.
 *
 * Nur die festen Tage. Die flexiblen Ranking-Tage (Sonntag sowie Freitag
 * oder Samstag) hängen davon ab, ob genug Leute da sind und der Wirt
 * mitmacht — die stehen in `FLEXIBLE_RANKING_DAYS` und werden getrennt
 * ausgewiesen, statt sie als Termin zu behaupten.
 */
export interface PlanEintrag {
  venue: Venue;
  /** Uhrzeit an diesem Tag — bei einem Zusatztermin kann sie abweichen. */
  time: string;
  /** Nicht der feste Spieltag des Lokals, sondern extra angesetzt. */
  zusatz: boolean;
  /** Abgesagt. Der Eintrag bleibt sichtbar, durchgestrichen. */
  abgesagt: boolean;
  /**
   * Nur bei einmalig geänderter Anfangszeit: die Zeit, zu der sonst
   * angefangen wird. Die Anzeige macht daraus „statt 19:30 Uhr".
   */
  statt: string | null;
  /** Hinweis aus dem Kalender, z. B. der Grund der Absage. */
  note: string | null;
}

export interface PlanTag {
  date: string;
  weekday: Weekday;
  eintraege: PlanEintrag[];
  /** Findet an diesem Tag noch etwas statt? Bei lauter Absagen `false`. */
  hatTermine: boolean;
}

export function playDaysFrom(fromIso: string, days = 7): PlanTag[] {
  const start = new Date(`${fromIso}T00:00:00Z`);
  const plan: PlanTag[] = [];

  for (let i = 0; i < days; i++) {
    const tag = new Date(start);
    tag.setUTCDate(tag.getUTCDate() + i);
    // getUTCDay(): 0 = Sonntag. Die MDC zählt 1 = Montag … 7 = Sonntag.
    const weekday = (tag.getUTCDay() === 0 ? 7 : tag.getUTCDay()) as Weekday;
    const date = tag.toISOString().slice(0, 10);

    // Die festen Spieltage aus den Spielorten …
    const fest: PlanEintrag[] = VENUES
      .filter(v => v.weekdays.includes(weekday))
      .map(venue => {
        const absage = faelltAus(date, venue.id);
        // Eine geänderte Anfangszeit gilt nur für einen Abend, der auch
        // stattfindet: Bei einer Absage bleibt es bei der üblichen Zeit, die
        // durchgestrichen dasteht — „22:00 Uhr, fällt aus" wäre zweimal
        // dieselbe schlechte Nachricht mit einer Zahl, die niemandem hilft.
        const zeit = absage ? null : andereZeit(date, venue.id);
        const { time, statt } = anfangszeit(venue.time, zeit);
        return {
          venue,
          time,
          zusatz: false,
          abgesagt: absage !== undefined,
          statt,
          note: absage?.note ?? (statt ? zeit?.note ?? null : null),
        };
      });

    // … und was die Wirte oder die Turnierleitung zusätzlich angesetzt haben.
    const extra: PlanEintrag[] = zusatzAm(date)
      .map((t): PlanEintrag | null => {
        const venue = BY_ID.get(t.venueId);
        if (!venue) return null;
        return {
          venue,
          time: t.time ?? venue.time,
          zusatz: true,
          abgesagt: false,
          statt: null,
          note: t.note,
        };
      })
      .filter((e): e is PlanEintrag => e !== null);

    const eintraege = [...fest, ...extra]
      .sort((a, b) => a.time.localeCompare(b.time) || a.venue.name.localeCompare(b.venue.name));

    if (eintraege.length) {
      plan.push({
        date,
        weekday,
        eintraege,
        hatTermine: eintraege.some(e => !e.abgesagt),
      });
    }
  }

  return plan;
}

/** Ein kommender Abend eines Lokals — abgesagte stehen mit drin. */
export interface VenueAbend {
  date: string;
  time: string;
  /** Extra angesetzt, nicht der feste Spieltag. */
  zusatz: boolean;
  abgesagt: boolean;
  /** Bei einmalig geänderter Anfangszeit: die sonst übliche Zeit. */
  statt: string | null;
  /** Hinweis bzw. Grund der Absage. */
  note: string | null;
}

/**
 * Die nächsten Abende EINES Lokals, aus seinem festen Spieltag gerechnet
 * (Zusatztermine kommen dazu). Kein Meldestand: Angemeldet wird im Lokal, die
 * MDC führt keine Liste.
 *
 * ABGESAGTE ABENDE STEHEN MIT DRIN, durchgestrichen und mit Grund — seit
 * 09.11.2026, als die Wirte das Absagen selbst in die Hand bekamen. Vorher
 * verschwand ein abgesagter Abend hier einfach; im Wochenplan stand er
 * durchgestrichen, auf der Seite des Lokals gar nicht. Wer wissen will, ob
 * heute Abend was ist, schaut aber genau dort — und „ist nicht aufgeführt"
 * sagt ihm nicht, ob der Abend ausfällt oder er sich verzählt hat.
 */
export function nextEveningsForVenue(venueId: string, fromIso: string, count = 4): VenueAbend[] {
  const abende: VenueAbend[] = [];
  for (const tag of playDaysFrom(fromIso, count * 7 + 7)) {
    for (const e of tag.eintraege) {
      if (e.venue.id !== venueId) continue;
      abende.push({
        date: tag.date, time: e.time, zusatz: e.zusatz, abgesagt: e.abgesagt,
        statt: e.statt, note: e.note,
      });
    }
  }
  return abende.slice(0, count);
}

/**
 * Der nächste Tag, an dem wirklich gespielt wird — für den Knopf in der
 * Kopfzeile. Ein Tag, an dem alles abgesagt ist, wird übersprungen.
 */
export function nextPlayDay(fromIso: string): PlanTag | undefined {
  // 8 Tage schauen, damit auch von einem Freitag aus der Montag gefunden wird.
  return playDaysFrom(fromIso, 8).find(tag => tag.hatTermine);
}

/** „Montag" oder „Dienstag & Freitag" — je nach Zahl der Spieltage. */
export function venueWeekdayLabel(venue: Venue): string {
  return venue.weekdays.map(d => WEEKDAY_NAMES[d]).join(' & ');
}

/** Kurzform für enge Stellen: „Mo" oder „Di & Fr". */
export function venueWeekdayShort(venue: Venue): string {
  return venue.weekdays.map(d => WEEKDAY_SHORT[d]).join(' & ');
}

/** Vollständige Adresse in einer Zeile. */
export function venueAddress(venue: Venue): string {
  return `${venue.street}, ${venue.zip} ${venue.city}`;
}

/** Google-Maps-Suchlink (kein Einbetten, keine Tracker auf der Seite). */
export function venueMapsUrl(venue: Venue): string {
  const q = `${venue.name}, ${venue.street}, ${venue.zip} ${venue.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
