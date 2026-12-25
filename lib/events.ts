// ============================================================
// Turnier- und Eventkalender — reine Rechnung (Betreiber 20.12.2026, Klick-Umfrage)
// ============================================================
// Platz 1 der Website-Umfrage. Drei Quellen in EINER Liste:
//   · 'mdu'     — Termine der MDU selbst (TC-Sitzung, Siegerehrung …), nur die Ligaleitung trägt sie ein
//   · 'turnier' — Turniere/Events in den Spielstätten der MDU; jeder mit Konto schlägt vor, die Ligaleitung gibt frei
//   · 'mdc'     — Ranking-Abende der Munich Darts Challenge, automatisch aus deren Wochenplan (nichts in der DB)
// Server: lib/server/events.ts, /api/events. Tabelle `events` (Migration 0088).
// ============================================================

export type EventArt = 'mdu' | 'turnier';
export type EventStatus = 'vorschlag' | 'frei' | 'abgelehnt';

export interface EventZeile {
  id: string; art: EventArt; titel: string; beschreibung: string | null; datum: string; uhrzeit: string | null;
  venue_id: string | null; ort: string | null; link: string | null; status: EventStatus; notiz: string | null;
  erstellt_von: string | null; erstellt_name: string | null; push_am: string | null; created_at: string;
  /** Öffentliche Adresse des Event-Bildes (Migration 0090); fehlt die Spalte, ist das Feld nicht da. */
  bild_url?: string | null;
}

/** Ein Eintrag der öffentlichen Liste (klein gehalten — steht im HTML der Seite). */
export interface KalenderEintrag {
  id: string; art: EventArt | 'mdc'; titel: string; datum: string; uhrzeit: string | null;
  ort: string | null; adresse: string | null; text: string | null; link: string | null; abgesagt?: boolean;
  /** Nur gesetzt, wenn das Event ein Bild hat. */
  bild?: string;
}

export interface EventEingabe {
  art?: string; titel?: string; beschreibung?: string | null; datum?: string; uhrzeit?: string | null;
  venueId?: string | null; ort?: string | null; link?: string | null;
  /** Bild: weggelassen = unverändert · null = entfernen · Daten-Adresse (`data:image/jpeg;base64,…`) = neues Bild. */
  bild?: string | null;
}
export interface EventWert {
  art: EventArt; titel: string; beschreibung: string | null; datum: string; uhrzeit: string | null;
  venue_id: string | null; ort: string | null; link: string | null;
}

export const EVENT_TITEL_MIN = 3, EVENT_TITEL_MAX = 80, EVENT_TEXT_MAX = 600, EVENT_TAGE_VORAUS = 365;
/** Event-Bild: der Browser verkleinert auf diese lange Seite (JPEG); der Server nimmt höchstens `EVENT_BILD_MAX_BYTES`. */
export const EVENT_BILD_SEITE = 1400, EVENT_BILD_MAX_BYTES = 900_000;
const BILD_ENDUNG: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Prüft das mitgeschickte Bild (Daten-Adresse aus dem Browser). Nur JPEG/PNG/WebP, nur base64, höchstens
 * `EVENT_BILD_MAX_BYTES`. Liefert Typ, Dateiendung und die base64-Daten — hochgeladen wird im Server.
 */
export function pruefeBild(s: string): { typ: string; endung: string; base64: string; bytes: number } | { fehler: string } {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
  if (!m || !BILD_ENDUNG[m[1]]) return { fehler: 'Das Bild konnte nicht gelesen werden – bitte ein Foto oder Bild (JPG, PNG) wählen.' };
  const base64 = m[2];
  if (base64.length % 4 !== 0) return { fehler: 'Das Bild ist beschädigt – bitte noch einmal wählen.' };
  const bytes = base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (bytes === 0) return { fehler: 'Das Bild ist leer.' };
  if (bytes > EVENT_BILD_MAX_BYTES) return { fehler: 'Das Bild ist zu groß – bitte ein kleineres wählen.' };
  return { typ: m[1], endung: BILD_ENDUNG[m[1]], base64, bytes };
}

/** So viele unbeantwortete Vorschläge darf ein Konto gleichzeitig haben. */
export const EVENT_VORSCHLAEGE_MAX = 5;

const plusTage = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const istDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Prüft eine Eingabe. `lokale` = Kennungen der MDU-Spielstätten. Wer nicht zur Ligaleitung gehört, kann nur
 * ein Turnier in einer MDU-Spielstätte vorschlagen; die Ligaleitung darf auch MDU-Termine und einen freien Ort.
 */
export function pruefeEvent(e: EventEingabe, heute: string, o: { admin: boolean; lokale: string[] }): { wert: EventWert } | { fehler: string } {
  const titel = (e.titel ?? '').trim().replace(/\s+/g, ' ');
  if (titel.length < EVENT_TITEL_MIN) return { fehler: 'Bitte einen Titel eintragen.' };
  if (titel.length > EVENT_TITEL_MAX) return { fehler: `Der Titel ist zu lang (höchstens ${EVENT_TITEL_MAX} Zeichen).` };
  const art: EventArt = e.art === 'mdu' ? 'mdu' : 'turnier';
  if (art === 'mdu' && !o.admin) return { fehler: 'MDU-Termine trägt nur die Ligaleitung ein.' };
  const datum = (e.datum ?? '').trim();
  if (!istDatum(datum)) return { fehler: 'Bitte ein Datum wählen.' };
  if (datum < heute) return { fehler: 'Das Datum liegt in der Vergangenheit.' };
  if (datum > plusTage(heute, EVENT_TAGE_VORAUS)) return { fehler: 'Das Datum liegt mehr als ein Jahr voraus.' };
  const uhrzeit = (e.uhrzeit ?? '').trim() || null;
  if (uhrzeit && !/^([01]\d|2[0-3]):[0-5]\d$/.test(uhrzeit)) return { fehler: 'Die Uhrzeit bitte als SS:MM angeben.' };
  const venue_id = (e.venueId ?? '').trim() || null;
  if (venue_id && !o.lokale.includes(venue_id)) return { fehler: 'Diese Spielstätte gibt es nicht.' };
  const ort = venue_id ? null : ((e.ort ?? '').trim().slice(0, 120) || null);
  if (!venue_id && !o.admin) return { fehler: 'Bitte eine Spielstätte der MDU wählen.' };
  if (!venue_id && !ort) return { fehler: 'Bitte eine Spielstätte wählen oder einen Ort eintragen.' };
  const beschreibung = (e.beschreibung ?? '').trim() || null;
  if (beschreibung && beschreibung.length > EVENT_TEXT_MAX) return { fehler: `Die Beschreibung ist zu lang (höchstens ${EVENT_TEXT_MAX} Zeichen).` };
  const link = (e.link ?? '').trim() || null;
  if (link && (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(link) || link.length > 300)) return { fehler: 'Der Link muss mit https:// beginnen.' };
  return { wert: { art, titel, beschreibung, datum, uhrzeit, venue_id, ort, link } };
}

const RANG: Record<KalenderEintrag['art'], number> = { mdu: 0, turnier: 1, mdc: 2 };
/** Sortiert nach Tag, Uhrzeit (ohne Uhrzeit zuletzt), dann MDU vor Turnier vor MDC. Vergangenes fällt weg. */
export function kalender(eintraege: KalenderEintrag[], heute: string): KalenderEintrag[] {
  return eintraege.filter(e => e.datum >= heute).sort((a, b) =>
    a.datum.localeCompare(b.datum) || (a.uhrzeit ?? '99').localeCompare(b.uhrzeit ?? '99') || RANG[a.art] - RANG[b.art] || a.titel.localeCompare(b.titel, 'de'));
}

/** Startseite: die nächsten `n` Events (ohne MDC) und getrennt der nächste MDC-Abend, der stattfindet. */
export function startseite(eintraege: KalenderEintrag[], heute: string, n = 3): { events: KalenderEintrag[]; mdc: KalenderEintrag | null } {
  const k = kalender(eintraege, heute);
  return { events: k.filter(e => e.art !== 'mdc').slice(0, n), mdc: k.find(e => e.art === 'mdc' && !e.abgesagt) ?? null };
}

/** Nach Tagen gruppiert, für die Liste. */
export function nachTagen(eintraege: KalenderEintrag[]): { datum: string; eintraege: KalenderEintrag[] }[] {
  const out: { datum: string; eintraege: KalenderEintrag[] }[] = [];
  for (const e of eintraege) {
    const l = out[out.length - 1];
    if (l && l.datum === e.datum) l.eintraege.push(e); else out.push({ datum: e.datum, eintraege: [e] });
  }
  return out;
}

const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
/** „Sa 10.01.“ — mit Jahr, wenn es nicht das Jahr von `heute` ist. */
export function tagText(iso: string, heute?: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const t = `${WT[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.`;
  return heute && heute.slice(0, 4) !== iso.slice(0, 4) ? `${t}${iso.slice(0, 4)}` : t;
}
