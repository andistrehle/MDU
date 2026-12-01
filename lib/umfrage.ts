// ============================================================
// Website-Umfrage (Betreiber, 09.11.2026)
// ============================================================
// Eine Quelle für Seite (/umfrage), Popup, Speicher-API und Auswertung
// (Admin → Umfrage). Anonym, für alle, je Gerät einmal (Migration 0068).
// Läuft 14 Tage ab `start`. Solange `live = false`, erscheint KEIN Popup und
// /umfrage zeigt nur eine Vorschau ohne Speichern („Noch nicht starten“,
// Betreiber 09.11.2026). Zum Starten: `live = true` und `start` = Starttag.
// ============================================================

export type FrageTyp = 'eine' | 'mehr' | 'sterne' | 'skala' | 'text' | 'name';

export interface Tipp { wert: string; text: string; link?: { href: string; text: string } }

export interface Frage {
  id: string;
  frage: string;
  typ: FrageTyp;
  optionen?: { wert: string; text: string }[];
  /** Freitext, wenn (eine) dieser Optionen gewählt ist (Schlüssel `<id>_text`). */
  freitextBei?: string | string[];
  /** Platzhalter/Überschrift des Freitexts (sonst „Was wünschst du dir?“). */
  freitextFrage?: string;
  /** Tipp unter der Frage, wenn diese Option gewählt ist (nur Anzeige, nichts gespeichert). */
  tippBei?: Tipp | Tipp[];
  /** Einstiegs-Bildschirm vor Frage 1 (zählt nicht mit, Betreiber 15.11.2026). */
  einstieg?: boolean;
  /** Frage nur zeigen, wenn eine andere Frage so beantwortet wurde (Betreiber 15.11.2026). */
  nurWenn?: { id: string; wert: string };
  /** Frage NICHT zeigen, wenn eine andere Frage einen dieser Werte hat (z. B. Fans, Betreiber 15.11.2026). */
  nichtWenn?: { id: string; werte: string[] };
  /** Einzelne Optionen ausblenden, wenn eine andere Frage einen dieser Werte hat. */
  optionNichtWenn?: Record<string, { id: string; werte: string[] }>;
  /** Bei 'mehr': höchstens so viele Antworten (Betreiber 15.11.2026: Wunsch-Frage höchstens 3). */
  max?: number;
  hinweis?: string;
  gruppe: string;
}

/** Eine Umfrage. Mehrere teilen sich Tabelle, Formular, Schnittstelle und Auswertung (Spalte `umfrage`). */
export interface UmfrageDef {
  id: string;
  live: boolean;
  start: string;
  /** Genauer Startzeitpunkt (ISO, UTC) am Starttag — vorher läuft sie noch nicht. */
  ab?: string;
  /** Laufzeit in Tagen ab `start`; null = ohne Ende. */
  tage: number | null;
  titel: string;
  /** Einleitung über den Fragen (statt des Standardtexts). */
  intro?: string;
  /** Text nach dem Absenden. */
  danke?: string;
  /** Versprechen, wann/wo es die Ergebnisse gibt (Einstieg + Danke). */
  ergebnisse?: string;
  /** Adresse der Seite. */
  pfad: string;
}

/** Letzter Tag (einschließlich); null = ohne Ende. */
export function umfrageEnde(def: UmfrageDef = UMFRAGE): string | null {
  if (def.tage == null) return null;
  const d = new Date(def.start + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + def.tage - 1);
  return d.toISOString().slice(0, 10);
}

/** Läuft gerade (live und im Zeitraum, Datum nach Berlin)? */
export function umfrageLaeuft(jetzt = new Date(), def: UmfrageDef = UMFRAGE): boolean {
  if (!def.live) return false;
  const heute = jetzt.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const ende = umfrageEnde(def);
  if (def.ab && jetzt.getTime() < Date.parse(def.ab)) return false;
  return heute >= def.start && (!ende || heute <= ende);
}

const o = (...p: [string, string][]) => p.map(([wert, text]) => ({ wert, text }));

export const BASIS_FRAGEN: Frage[] = [
  // Einstieg mit Augenzwinkern (Betreiber 15.11.2026) — eigener Bildschirm, zählt nicht als Frage.
  { gruppe: 'Einstieg', id: 'einstieg', typ: 'eine', einstieg: true, frage: 'Hast du 2 Minuten für uns?',
    optionen: o(['dabei', 'Ok, bin dabei 💪'], ['muas', 'Wenn’s sei muas 🙄'], ['spaeter', 'Später vielleicht ⏳'], ['ned', 'Geh ma ned auf’n Wecker 😤']) },
  { gruppe: 'Über dich', id: 'rolle', typ: 'eine', frage: 'Wer bist du?',
    optionen: o(['spieler', 'Spieler'], ['tc', 'Teamcaptain'], ['co', 'Co-Captain'], ['fan', 'Fan / Zuschauer']) },
  { gruppe: 'Über dich', id: 'haeufigkeit', typ: 'eine', frage: 'Wie oft bist du auf mdudarts.de?',
    optionen: o(['taeglich', 'Täglich'], ['woche', 'Mehrmals pro Woche'], ['spieltag', 'Rund um den Spieltag'], ['selten', 'Selten']) },
  { gruppe: 'Über dich', id: 'geraet', typ: 'eine', frage: 'Womit bist du meistens drauf?',
    optionen: o(['handy', 'Handy (Browser)'], ['app', 'Als App installiert'], ['pc', 'PC / Laptop'], ['tablet', 'Tablet']),
    tippBei: { wert: 'handy', text: 'Tipp: Leg dir mdudarts.de als Web-App auf den Startbildschirm – dann öffnet sie sich wie eine App, im Vollbild, und du bekommst Benachrichtigungen aufs Handy.',
      link: { href: '/faq#app', text: 'So geht’s' } } },

  { gruppe: 'Aussehen und Bedienung', id: 'modus', typ: 'eine', frage: 'Welchen Modus nutzt du?',
    hinweis: 'Umschalter oben rechts: „Old School“ (hell) oder „New Design“ (dunkel).',
    optionen: o(['hell', 'Old School (hell)'], ['dunkel', 'New Design (dunkel)'], ['beide', 'Mal so, mal so'], ['unbekannt', 'Wusste nicht, dass es zwei gibt 🤯']) },
  { gruppe: 'Aussehen und Bedienung', id: 'gesamt', typ: 'sterne', frage: 'Wie gefällt dir die Seite insgesamt?' },
  { gruppe: 'Aussehen und Bedienung', id: 'zurecht', typ: 'eine', frage: 'Findest du dich gut zurecht?',
    optionen: o(['sehr', 'Sehr gut'], ['meist', 'Meistens'], ['oft_nicht', 'Oft nicht']), freitextBei: 'oft_nicht', freitextFrage: 'Was würdest du besser machen?' },

  { gruppe: 'Funktionen', id: 'bereiche', typ: 'mehr', frage: 'Welche Bereiche nutzt du am meisten?', hinweis: 'Mehrere möglich.',
    optionen: o(['tabellen', 'Tabellen'], ['spielplan', 'Spielplan'], ['ergebnisse', 'Ergebnisse'], ['spielberichte', 'Spielberichte'],
      ['einzel', 'Einzelrangliste'], ['profile', 'Spielerprofile'], ['news', 'Spieltagsberichte / News'], ['teams', 'Team-Seiten'], ['lokale', 'Spielstätten']) },
  { gruppe: 'Funktionen', id: 'spielbericht', typ: 'eine', frage: 'Wie zufrieden bist du mit dem digitalen Spielbericht?',
    optionen: o(['5', 'Sehr zufrieden'], ['4', 'Zufrieden'], ['3', 'Geht so'], ['2', 'Eher unzufrieden'], ['1', 'Unzufrieden'], ['nicht', 'Nutze ich nicht']),
    freitextBei: ['2', '1'], freitextFrage: 'Was würdest du besser machen?', nichtWenn: { id: 'rolle', werte: ['fan'] } },
  { gruppe: 'Funktionen', id: 'push', typ: 'eine', frage: 'Benachrichtigungen aufs Handy (Push)?',
    optionen: o(['passt', 'An – passt so'], ['zuviel', 'An – aber zu viele 🙉'], ['will_nicht', 'Aus – will ich nicht'], ['weiss_nicht', 'Aus – weiß nicht, wie das geht']),
    tippBei: { wert: 'weiss_nicht', text: 'So geht’s: Anmelden, dann unter Mein Bereich → „Benachrichtigungen aufs Handy“ einschalten und erlauben. Am iPhone klappt das nur, wenn mdudarts.de als App auf dem Home-Bildschirm liegt (Teilen → „Zum Home-Bildschirm“) und du sie darüber öffnest.',
      link: { href: '/faq#push', text: 'Mehr dazu' } } },
  { gruppe: 'Funktionen', id: 'bericht', typ: 'eine', frage: 'Liest du den Spieltagsbericht am Wochenende?',
    optionen: o(['immer', 'Immer'], ['manchmal', 'Manchmal'], ['nie', 'Nie']) },
  // Live-Ticker gibt es seit 11.11.2026 — eigene Frage statt Wunsch-Option (Betreiber 15.11.2026).
  { gruppe: 'Funktionen', id: 'ticker', typ: 'eine', frage: 'Hast du den Live-Ticker schon genutzt?', hinweis: 'Spielstände am Spielabend unter mdudarts.de/live.',
    optionen: o(['zuschauer', 'Ja, als Zuschauer'], ['eintragen', 'Ja, ich trage selbst live ein'], ['noch_nicht', 'Noch nicht'], ['kenne_nicht', 'Kenne ich nicht']),
    optionNichtWenn: { eintragen: { id: 'rolle', werte: ['fan'] } },
    tippBei: { wert: 'kenne_nicht', text: 'Am Spielabend tragen die Teams ihre Ergebnisse direkt im Spielbericht ein – und alle können live mitverfolgen, wie es steht: jedes Spiel mit Spielern, Legs und Highlights. Ein rotes LIVE-Band auf der Startseite zeigt, wenn gerade was läuft.',
      link: { href: '/live', text: 'Zum Live-Ticker' } } },
  { gruppe: 'Funktionen', id: 'wunsch', typ: 'mehr', max: 3, frage: 'Welche neuen Funktionen wünschst du dir am meisten?', hinweis: 'Bis zu 3 auswählen.', freitextBei: 'sonst',
    optionen: o(['whatsapp', 'Live-Ergebnisse per WhatsApp'], ['statistik', 'Mehr Statistiken'], ['kalender', 'Turnier- und Eventkalender'],
      ['forum', 'Forum zum Chatten'], ['brett', 'Schwarzes Brett (z. B. Spieler/Team gesucht, Flohmarkt)'], ['mdc', 'Verknüpfung mit der MDC (Munich Darts Challenge)'], ['sonst', 'Etwas anderes …']) },

  { gruppe: 'Deine Meinung', id: 'gut', typ: 'text', frage: 'Was gefällt dir am besten?' },
  { gruppe: 'Deine Meinung', id: 'schlecht', typ: 'text', frage: 'Was nervt dich oder fehlt dir?', hinweis: 'Raus damit – wir halten das aus 😄' },
  { gruppe: 'Deine Meinung', id: 'empfehlen', typ: 'skala', frage: 'Würdest du die Seite anderen Dartern empfehlen?', hinweis: '0 = auf keinen Fall · 10 = sofort, ich schick’s in die Teamgruppe' },

  { gruppe: 'Zum Schluss', id: 'team_manager', typ: 'eine', frage: 'Nutzt dein Team schon den Team Manager?', nichtWenn: { id: 'rolle', werte: ['fan'] },
    optionen: o(['ja', 'Ja'], ['nein', 'Nein'], ['kenne_nicht', 'Kenne ich nicht']) },
  // Nur bei „Nein“ (Betreiber 15.11.2026, mit Augenzwinkern).
  { gruppe: 'Zum Schluss', id: 'tm_nein', typ: 'eine', nurWenn: { id: 'team_manager', wert: 'nein' },
    frage: '😱 Warum nicht??? Probier’s doch mal aus!',
    optionen: o(['okay', 'Okay, ich teste ihn'], ['captain', 'Ich sag’s dem Captain'], ['stur', 'Nein, ich bleib stur']),
    optionNichtWenn: { captain: { id: 'rolle', werte: ['tc', 'co'] } } },
];

// ── WM-Tippspiel (Betreiber, 25.11.2026) ─────────────────────────────────
// Kurz-Umfrage, ob es Interesse an einem Tippspiel zur Darts-WM gibt. Wer die Website-Umfrage schon
// beantwortet hat, bekommt sie als eigenes Popup; alle anderen finden dieselben Fragen am Ende der
// Website-Umfrage (FRAGEN unten). Ausgewertet wird beides zusammen (Admin → Umfrage → WM-Tippspiel).
// Solange `live = false`: kein Popup, keine Fragen in der Website-Umfrage; Vorschau über ?umfrage=wm-probe.
export const WM_UMFRAGE: UmfrageDef = {
  id: 'wm-tipp-2026',
  live: true,   // Betreiber 25.11.2026: „Live“ — eine Woche, bis 01.12.
  start: '2026-11-25',
  tage: 7,    // eine Woche ab Start (Betreiber 25.11.2026) — beim Freischalten `start` auf den Tag der Freigabe setzen
  titel: 'WM-Tippspiel',
  pfad: '/umfrage/wm-tipp',
  intro: 'Vier kurze Fragen zu einem MDU-Tippspiel zur Darts-WM im Ally Pally.',
  danke: 'Danke dir! 🎯 Ob und wie das Tippspiel kommt, liest du demnächst in den News.',
};

export const WM_FRAGEN: Frage[] = [
  { gruppe: 'WM-Tippspiel', id: 'wm_bock', typ: 'eine', frage: 'Bock auf ein MDU-Tippspiel zur Darts-WM? 🏆',
    hinweis: 'Darts-WM ab 11. Dezember – jedes Spiel tippen, gewertet im Team, in der Liga und über die ganze MDU.',
    optionen: o(['ja', 'Ja, auf jeden Fall!'], ['nein', 'Nein, eher nicht']),
    tippBei: { wert: 'nein', text: 'Ok, danke dir für die Antwort! 👍' } },
  { gruppe: 'WM-Tippspiel', id: 'wm_konto', typ: 'eine', nurWenn: { id: 'wm_bock', wert: 'ja' }, frage: 'Hast du ein MDU-Konto?',
    hinweis: 'Mittippen geht nur mit Konto – so landest du automatisch in der Wertung deines Teams und deiner Liga.',
    optionen: o(['ja', 'Ja'], ['nein', 'Nein']),
    tippBei: [
      { wert: 'ja', text: 'Super, dann bist du startklar! 💪' },
      { wert: 'nein', text: 'Dann leg dir am besten gleich eins an – dauert nur eine Minute.', link: { href: '/registrieren', text: 'Konto anlegen' } },
    ] },
  { gruppe: 'WM-Tippspiel', id: 'wm_einsatz', typ: 'eine', nurWenn: { id: 'wm_bock', wert: 'ja' }, frage: 'Welcher Einsatz wäre für dich okay?',
    optionen: o(['10', '10 €'], ['15', '15 €'], ['ohne', 'Lieber ohne Einsatz']) },
  { gruppe: 'WM-Tippspiel', id: 'wm_wertung', typ: 'eine', nurWenn: { id: 'wm_bock', wert: 'ja' }, frage: 'Gegen wen tippst du am liebsten?',
    optionen: o(['alle', 'Ligaübergreifend – die ganze MDU'], ['liga', 'Nur meine Liga'], ['team', 'Nur mein Team']) },
];

/** Website-Umfrage; sobald das WM-Tippspiel live ist, hängen dessen Fragen hinten dran. */
export const FRAGEN: Frage[] = [...BASIS_FRAGEN, ...(WM_UMFRAGE.live ? WM_FRAGEN : [])];

export const UMFRAGE: UmfrageDef = {
  id: 'website-2026-11',
  // Gestartet am 15.11.2026 mittags (Betreiber: „jetzt starten wir die Umfrage“), zusammen mit dem
  // Spieltagsbericht 13./14.11. — der bekommt beim Erzeugen den Umfrage-Absatz. Läuft bis 28.11.
  live: true,
  start: '2026-11-15',
  tage: 14,
  titel: 'Wie gefällt dir mdudarts.de?',
  pfad: '/umfrage',
  danke: 'Vielen Dank! 🎯 Mit deiner Meinung trägst du dazu bei, die MDU noch besser zu machen. Einen wunderschönen Tag noch! ☀️',
  ergebnisse: 'Die Ergebnisse gibt’s Anfang Dezember in den News.',
};

// ── Team-Manager-Käufer (Betreiber, 11.11.2026) ──────────────────────────
// Nur per Link (/umfrage/team-manager), nirgends verlinkt; der Betreiber schickt
// ihn an Käufer. Anonym, außer jemand trägt freiwillig Name/Team ein.
export const TM_UMFRAGE: UmfrageDef = {
  id: 'team-manager-kaeufer',
  live: true,
  start: '2026-11-11',
  tage: null,
  titel: 'Deine Meinung zum Team Manager',
  pfad: '/umfrage/team-manager',
  intro: 'Danke, dass ihr den Team Manager nutzt! Ein paar kurze Fragen, etwa 2 Minuten. Alles ist freiwillig. Ob du deinen Namen dazuschreibst, entscheidest du ganz unten selbst.',
  danke: 'Vielen Dank! Deine Antworten lese ich persönlich – und was sich umsetzen lässt, landet im Team Manager.',
};

export const TM_FRAGEN: Frage[] = [
  { gruppe: 'Der Kauf', id: 'grund', typ: 'mehr', frage: 'Was hat dich überzeugt, den Team Manager zu holen?', hinweis: 'Mehrere möglich.', freitextBei: 'sonst',
    optionen: o(['test', 'Der Test hat gezeigt, dass es funktioniert'], ['whatsapp', 'Weniger Chaos in der WhatsApp-Gruppe'], ['zusagen', 'Zu-/Absagen auf einen Blick'],
      ['kasse', 'Teamkasse & Strafen'], ['aufstellung', 'Aufstellung planen'], ['preis', 'Der Preis'], ['video', 'Das Video'], ['sonst', 'Etwas anderes …']) },
  { gruppe: 'Der Kauf', id: 'kauf_einfach', typ: 'eine', frage: 'Wie einfach war das Freischalten und Bezahlen?',
    optionen: o(['5', 'Sehr einfach'], ['4', 'Einfach'], ['3', 'Ging so'], ['2', 'Umständlich']) },
  { gruppe: 'Der Kauf', id: 'preis', typ: 'eine', frage: 'Wie findest du den Preis?',
    optionen: o(['guenstig', 'Günstig'], ['passt', 'Passt'], ['hoch', 'Eher zu hoch']) },

  { gruppe: 'Im Alltag', id: 'funktionen', typ: 'mehr', frage: 'Welche Funktionen nutzt ihr?', hinweis: 'Mehrere möglich.',
    optionen: o(['zusagen', 'Zu-/Absagen'], ['aufstellung', 'Aufstellung'], ['termine', 'Eigene Termine'], ['kasse', 'Teamkasse'], ['tracker', 'Strafen-Tracker'],
      ['statistik', 'Statistik'], ['aufgaben', 'Aufgaben'], ['nachricht', 'Nachricht ans Team'], ['kalender', 'Kalender-Abo']) },
  { gruppe: 'Im Alltag', id: 'liebling', typ: 'text', frage: 'Was gefällt dir am besten?' },
  { gruppe: 'Im Alltag', id: 'team_mit', typ: 'eine', frage: 'Wie gut macht dein Team mit?',
    optionen: o(['alle', 'Fast alle machen mit'], ['viele', 'Die meisten'], ['wenige', 'Nur ein paar'], ['hinterher', 'Ich muss viel hinterherlaufen']) },
  { gruppe: 'Im Alltag', id: 'gesamt', typ: 'sterne', frage: 'Wie zufrieden bist du insgesamt?' },

  { gruppe: 'Besser machen', id: 'nervt', typ: 'text', frage: 'Was nervt oder ist umständlich?', hinweis: 'Auch Kleinigkeiten – genau die interessieren mich.' },
  { gruppe: 'Besser machen', id: 'fehlt', typ: 'text', frage: 'Was fehlt dir noch?', hinweis: 'Gibt es etwas, das ihr noch per WhatsApp, Zettel oder Excel macht?' },
  { gruppe: 'Besser machen', id: 'empfehlen', typ: 'skala', frage: 'Würdest du den Team Manager anderen Kapitänen empfehlen?', hinweis: '0 = auf keinen Fall · 10 = auf jeden Fall' },
  { gruppe: 'Besser machen', id: 'sonst', typ: 'text', frage: 'Sonst noch etwas?' },

  { gruppe: 'Zum Schluss', id: 'name', typ: 'name', frage: 'Möchtest du deinen Namen oder dein Team dazuschreiben?', hinweis: 'Freiwillig. Leer lassen = anonym. Mit Namen kann ich bei Fragen nachhaken.' },
];

/** Alle Umfragen mit ihren Fragen. */
export const UMFRAGEN: { def: UmfrageDef; fragen: Frage[] }[] = [
  { def: UMFRAGE, fragen: FRAGEN },
  { def: TM_UMFRAGE, fragen: TM_FRAGEN },
  { def: WM_UMFRAGE, fragen: WM_FRAGEN },
];

/** Tipp unter einer Frage für diese Antwort (einer oder keiner). */
export const tippFuer = (f: Frage, v: unknown): Tipp | undefined =>
  (Array.isArray(f.tippBei) ? f.tippBei : f.tippBei ? [f.tippBei] : []).find(t => t.wert === v);
export const findeUmfrage = (id: string | null | undefined) => UMFRAGEN.find(u => u.def.id === id);

export const TEXT_MAX = 1000;
export const NAME_MAX = 80;

export type Antworten = Record<string, string | string[] | number>;

/** Optionen, bei denen ein Freitext dazugehört (immer als Liste). */
export const freitextBei = (f: Frage): string[] => (f.freitextBei == null ? [] : Array.isArray(f.freitextBei) ? f.freitextBei : [f.freitextBei]);

/** Fragen, die bei diesen Antworten zu sehen sind (`nurWenn`). */
const gilt = (f: Frage, a: Antworten | Record<string, unknown>) =>
  (!f.nurWenn || a[f.nurWenn.id] === f.nurWenn.wert) && (!f.nichtWenn || !f.nichtWenn.werte.includes(String(a[f.nichtWenn.id])));
export const sichtbareFragen = (fragen: Frage[], a: Antworten): Frage[] => fragen.filter(f => !f.einstieg && gilt(f, a));
/** Optionen einer Frage, die bei diesen Antworten zu sehen sind (`optionNichtWenn`). */
export const sichtbareOptionen = (f: Frage, a: Antworten | Record<string, unknown>) =>
  (f.optionen ?? []).filter(o => { const b = f.optionNichtWenn?.[o.wert]; return !b || !b.werte.includes(String(a[b.id])); });
/** Zahl der „richtigen“ Fragen für Popup und Einleitung (ohne Einstieg und Folgefragen). */
export const fragenZahl = (fragen: Frage[]) => fragen.filter(f => !f.einstieg && !f.nurWenn).length;

/** Prüft und säubert Antworten (Server UND Browser). Unbekanntes fliegt raus. */
export function antwortenPruefen(roh: unknown, fragen: Frage[] = FRAGEN): Antworten | null {
  if (!roh || typeof roh !== 'object') return null;
  const r = roh as Record<string, unknown>;
  const a: Antworten = {};
  for (const f of fragen) {
    if (!gilt(f, r)) continue;
    const v = r[f.id];
    if (v == null || v === '') continue;
    const erlaubt = new Set(sichtbareOptionen(f, r).map(x => x.wert));
    if (f.typ === 'eine' && typeof v === 'string' && erlaubt.has(v)) {
      a[f.id] = v;
      const t = r[`${f.id}_text`];
      if (freitextBei(f).includes(v) && typeof t === 'string' && t.trim()) a[`${f.id}_text`] = t.trim().slice(0, TEXT_MAX);
    } else if (f.typ === 'mehr' && Array.isArray(v)) {
      const w = [...new Set(v.filter((x): x is string => typeof x === 'string' && erlaubt.has(x)))].slice(0, f.max ?? Infinity);
      if (w.length) a[f.id] = w;
      const t = r[`${f.id}_text`];
      if (w.some(x => freitextBei(f).includes(x)) && typeof t === 'string' && t.trim()) a[`${f.id}_text`] = t.trim().slice(0, TEXT_MAX);
    } else if (f.typ === 'sterne' && typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5) a[f.id] = v;
    else if (f.typ === 'skala' && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10) a[f.id] = v;
    else if (f.typ === 'text' && typeof v === 'string' && v.trim()) a[f.id] = v.trim().slice(0, TEXT_MAX);
    else if (f.typ === 'name' && typeof v === 'string' && v.trim()) a[f.id] = v.trim().slice(0, NAME_MAX);
  }
  return Object.keys(a).length ? a : null;
}
