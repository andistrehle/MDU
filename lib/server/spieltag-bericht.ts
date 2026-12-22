// ============================================================
// Spieltagsbericht 2026/27 (Server) — Migration 0058
// ============================================================
//
// Betreiber, 25.10.2026: Sonntagabend entsteht je Spielwochenende ein
// News-ENTWURF; die Ligaleitung prüft ihn unter Admin → News und
// veröffentlicht ihn — erst dann geht der Push an alle Geräte raus
// (/api/spieltag-bericht, aktion 'push').
//
// Gerechnet wird alles hier (lib/spieltag-bericht.ts); Claude bekommt nur die
// fertigen Zahlen und formuliert daraus die Abschnitte. Die Liste ALLER
// Ergebnisse und die offenen Spiele setzt der Code selbst zusammen — die
// sollen nie von einer Formulierung abhängen. Ohne Schlüssel oder bei einem
// Fehler entsteht der Text aus einer schlichten Vorlage (ehrlich vermerkt in
// spieltag_berichte.quelle), der Entwurf kommt also immer.
// ============================================================

import { UMFRAGE, umfrageEnde, umfrageLaeuft } from '@/lib/umfrage';
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { PREMIUM_OEFFENTLICH, TESTTAGE } from '@/lib/premium';
import { LIGEN_2027, alleBegegnungen27, team27, wochenendeText, datumKurz27, type Begegnung27, type Liga27Code } from '@/lib/data/saison-2027';
import { berechneTabelle, type Ergebnis27 } from '@/lib/tabelle-2027';
import { ladeErgebnisse27, ladeBericht27, ladeEinzel27 } from '@/lib/server/ergebnisse-2027';
import { berichtPfad } from '@/lib/spieltag';
import { SPIELTAG_HINWEISE_2027 } from '@/lib/data/spieltag-hinweise-2027';
import { berichtLink, facebookKopf, type SocialDaten } from '@/lib/spieltag-social';
import { LIVE_TICKER_AN } from '@/lib/live-ticker';
import { ladeErfassung } from '@/lib/server/erfassung';
import {
  einordnen, fenster, tagDanach, spielverlauf, spielerWertung, spielerDesSpieltages, meisteHighlights, tabellenAenderung, liveZaehlung, saisonForm,
  type BegegnungDaten, type EintragArt, type SpielerWertung, type SaisonForm,
} from '@/lib/spieltag-bericht';

const MODELL = process.env.SPIELTAG_MODEL || 'claude-opus-5-5';
const KNAPP = 2;      // Spiel-Differenz bis hier = knapp (10:8, 9:9)
const DEUTLICH = 8;   // ab hier = deutlich (13:5 und mehr)

export const newsIdFuer = (fri: string) => `spieltag-${fri}`;
const name = (id: string) => team27(id)?.name ?? id;
const ligaName = (c: string) => LIGEN_2027.find(l => l.code === c)?.name ?? c;
const heuteMuenchen = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

export function planWochenenden(): { fri: string; sun: string }[] {
  const m = new Map<string, string>();
  for (const b of alleBegegnungen27()) m.set(b.fri, b.sun);
  return [...m].map(([fri, sun]) => ({ fri, sun })).sort((a, b) => a.fri.localeCompare(b.fri));
}

/** Plan-Wochenende, dessen Sonntag heute ist (Cron), sonst null. */
export const wochenendeMitSonntag = (heute = heuteMuenchen()) => planWochenenden().find(w => w.sun === heute) ?? null;
/** Letztes Plan-Wochenende, das schon begonnen hat (Knopf in Admin → News). */
export const letztesWochenende = (heute = heuteMuenchen()) => planWochenenden().filter(w => w.fri <= heute).pop() ?? null;

// ── Fakten sammeln ───────────────────────────────────────────

interface Eintrag { b: Begegnung27; e: Ergebnis27; datum: string; art: EintragArt }
interface Offen { b: Begegnung27; grund: string; /** auf einen Termin NACH diesem Wochenende verlegt */ verlegt?: boolean }

export interface Fakten {
  fri: string; sun: string;
  /** Nachtrag (Betreiber, 01.11.2026): der Wochenend-Bericht ist schon veröffentlicht, neu dazugekommene
   *  Spiele (z. B. Rest des 1. Spieltags) bekommen einen eigenen Bericht bis `bis` (heute). */
  nachtrag?: { von: string; bis: string };
  eintraege: Eintrag[];
  /** Vorgezogene Spiele SPÄTERER Spieltage (Betreiber 15.11.2026): nur kurz erwähnt, nicht in Wertung, Tabelle
   *  und `keys` — ausführlich im Bericht ihres Spieltags. */
  vorab: Eintrag[];
  offen: Offen[];
  daten: Map<string, BegegnungDaten>;
  wertung: SpielerWertung[];
  sieger: SpielerWertung[];
  /** die meisten Highlights (eigene Erwähnung) */
  meiste: SpielerWertung[];
  tabellen: Partial<Record<Liga27Code, ReturnType<typeof tabellenAenderung>>>;
  /** Saisonform je Spieler-ID VOR diesem Bericht + Platz in der Einzelrangliste seiner Liga (Betreiber 21.12.2026) */
  form?: Map<string, SaisonForm & { platz: number }>;
}

/** Zählt als Spiel des Spieltags dieser Liga (für die Überschrift „n. Spieltag“): regulär oder vorgezogen. */
const REGULAER = (x: Eintrag) => x.art === 'gespielt' || x.art === 'vorgezogen';

const spieldatum = (b: Begegnung27, e?: Ergebnis27) => (e?.datum ?? b.termin?.datum ?? b.fri).slice(0, 10);

/** Zeitraum in Worten: „23.–25.10.2026“ bzw. beim Nachtrag „Nachholspiele bis 01.11.“. */
export const zeitraumText = (f: Pick<Fakten, 'fri' | 'sun' | 'nachtrag'>, mitJahr = true) =>
  f.nachtrag ? `Nachholspiele bis ${datumKurz27(f.nachtrag.bis)}` : wochenendeText(f.fri, f.sun, mitJahr);

export async function sammeln(fri: string, nachtragBis?: string): Promise<Fakten | null> {
  const db = supabaseAdmin;
  const w = planWochenenden().find(x => x.fri === fri);
  const plan = fenster(planWochenenden(), fri);
  if (!db || !w || !plan) return null;
  // Nachtrag: alles nach dem Wochenende bis heute, was noch in keinem Bericht stand.
  const f = nachtragBis ? { von: tagDanach(w.sun), bis: nachtragBis } : plan;
  const heute = heuteMuenchen();
  const { byKey } = await ladeErgebnisse27();
  const { data: frueher } = await db.from('spieltag_berichte').select('wochenende, keys, social, push_at').neq('wochenende', nachtragBis ?? fri);
  // Nachgereichte Spielberichte eines VERÖFFENTLICHTEN Berichts sind dort ergänzt worden (Nachtrag) — sie kommen
  // nicht noch einmal als „nachgereicht“ in den nächsten (Betreiber 06.12.2026, Desaster Mädels – Würmtal Bazis).
  const schonDrin = new Set(((frueher ?? []) as { keys: string[]; social: { nachgereicht?: string[] } | null; push_at: string | null }[])
    .flatMap(r => [...r.keys, ...(r.push_at ? r.social?.nachgereicht ?? [] : [])]));

  const eintraege: Eintrag[] = [], vorab: Eintrag[] = [], offen: Offen[] = [];
  for (const b of alleBegegnungen27()) {
    const e = byKey[b.key];
    const datum = spieldatum(b, e);
    if (e) {
      // Was schon in einem anderen Bericht stand (z. B. Nachtrag), kommt nicht noch einmal.
      if (schonDrin.has(b.key)) continue;
      const art = einordnen({ planFri: b.fri, datum, fri, von: f.von, bis: f.bis, nachtrag: !!nachtragBis });
      if (art === 'vorab') vorab.push({ b, e, datum, art: 'vorgezogen' });
      else if (art) eintraege.push({ b, e, datum, art });
    } else if (b.fri === fri || (datum >= f.von && datum <= f.bis)) {
      // Teil des Wochenendes schon gespielt, Rest folgt noch (Bericht mitten im Wochenende erzeugt).
      // Termin nach dem Wochenende = verlegt (auch wenn er noch in der Zukunft liegt, Betreiber 15.11.2026);
      // „spielt …“ nur für Spiele, die an diesem Wochenende noch anstehen.
      const verlegt = !!b.terminOffen || datum > w.sun;
      offen.push({ b, verlegt, grund: b.terminOffen ? 'verlegt, neuer Termin folgt' : verlegt ? `verlegt auf ${datumKurz27(datum)}` : datum > heute ? `spielt ${datumKurz27(datum)}` : SPIELTAG_HINWEISE_2027[b.key] ?? 'Bericht steht noch aus' });
    }
  }

  const daten = new Map<string, BegegnungDaten>();
  for (const x of eintraege) {
    const r = x.e.wertung ? null : await ladeBericht27(x.b.key);
    daten.set(x.b.key, { key: x.b.key, liga: x.b.liga, spieltag: x.b.spieltag, e: x.e, spieler: r?.spieler ?? [], spiele: r?.spiele ?? [], highlights: r?.highlights ?? [] });
  }

  const neu = new Set(eintraege.map(x => x.b.key));
  const tabellen: Fakten['tabellen'] = {};
  for (const l of LIGEN_2027) {
    if (!eintraege.some(x => x.b.liga === l.code)) continue;
    const teams = new Set(l.teams);
    const alle = Object.values(byKey).filter(e => teams.has(e.home) && teams.has(e.away));
    tabellen[l.code] = tabellenAenderung(
      berechneTabelle(l.teams, alle.filter(e => !neu.has(e.key)), name),
      berechneTabelle(l.teams, alle, name),
    );
  }
  const wertung = spielerWertung([...daten.values()]);
  // Saisonform nur für die, die im Bericht vorkommen können (Bestenliste + Highlights), aus der Einzelrangliste.
  const form: NonNullable<Fakten['form']> = new Map();
  const einzel = await ladeEinzel27();
  for (const z of wertung) {
    const zeile = z.playerId ? einzel.byPlayer[z.playerId] : null;
    if (zeile && !form.has(z.playerId!)) form.set(z.playerId!, { ...saisonForm(zeile.verlauf, neu), platz: zeile.pos });
  }
  return { form, fri, sun: w.sun, nachtrag: nachtragBis ? { von: f.von, bis: f.bis } : undefined, eintraege, vorab, offen, daten, wertung, sieger: spielerDesSpieltages(wertung), meiste: meisteHighlights(wertung), tabellen };
}

// ── Für Claude: nur Zahlen, als JSON ─────────────────────────

const ergText = (e: Ergebnis27) => `${e.spieleHome}:${e.spieleAway}`;
const WERTUNG_TEXT: Record<string, string> = { home_no_show: 'Nichtantritt Heim', guest_no_show: 'Nichtantritt Gast', no_report: 'kein Spielbericht', home_no_show_kulant: 'Nichtantritt Heim, ohne Punktabzug', guest_no_show_kulant: 'Nichtantritt Gast, ohne Punktabzug' };

export function faktenJson(f: Fakten) {
  const spieler = (z: SpielerWertung) => ({
    name: z.name, team: name(z.teamId), liga: ligaName(team27(z.teamId)?.league ?? ''),
    einzel: `${z.einzelSiege}:${z.einzelNiederlagen}`, legs: `${z.legsFor}:${z.legsAgainst}`, highlights: z.highlightAnzahl,
    '180er': z.b180, '171er': z.b171, highFinishes: z.hf, shortLegsDarts: z.sl,
    saisonVorher: saison(z),
  });
  const saison = (z: SpielerWertung) => {
    const s = z.playerId ? f.form?.get(z.playerId) : null;
    if (!s || !s.abende) return null;
    return { abende: s.abende, abendeOhneNiederlage: s.ohneNiederlage, einzel: `${s.siege}:${s.niederlagen}`, platzEinzelranglisteLiga: s.platz };
  };
  return {
    wochenende: zeitraumText(f),
    art: f.nachtrag ? 'nachtrag' : 'wochenende',
    ligen: LIGEN_2027.filter(l => f.eintraege.some(x => x.b.liga === l.code) || f.offen.some(x => x.b.liga === l.code)).map(l => ({
      liga: l.name,
      spieltage: [...new Set(f.eintraege.concat().filter(x => x.b.liga === l.code && REGULAER(x)).map(x => x.b.spieltag))],
      ergebnisse: f.eintraege.filter(x => x.b.liga === l.code).map(x => {
        const d = f.daten.get(x.b.key)!;
        const diff = Math.abs(x.e.spieleHome - x.e.spieleAway);
        const v = !x.e.wertung && diff <= KNAPP ? spielverlauf(d.spiele) : null;
        return {
          heim: name(x.e.home), gast: name(x.e.away), spiele: ergText(x.e), legs: `${x.e.legsHome}:${x.e.legsAway}`,
          bestaetigt: x.e.bestaetigt, art: x.art, datum: x.datum, spieltag: x.b.spieltag, derby: x.b.derby,
          wertung: x.e.wertung ? WERTUNG_TEXT[x.e.wertung] : null,
          knapp: !x.e.wertung && diff <= KNAPP, deutlich: !x.e.wertung && diff >= DEUTLICH,
          spielverlauf: v && {
            zwischenstaende: v.staende.map(([a, b]) => `${a}:${b}`).join(' '),
            doppelSpielNr: d.spiele.filter(g => g.doppel).map(g => g.nr),
            fuehrungswechsel: v.fuehrungswechsel, groessterRueckstandDesSiegers: v.groessterRueckstand,
            entschiedenNachSpiel: v.entschiedenNach,
          },
        };
      }),
      tabelle: (f.tabellen[l.code] ?? []).map(t => ({ platz: t.nachher, platzVorher: t.vorher || null, team: name(t.teamId), punkte: t.punkte, spiele: t.spiele })),
      offen: f.offen.filter(x => x.b.liga === l.code).map(x => ({ heim: name(x.b.home), gast: name(x.b.away), grund: x.grund })),
    })),
    vorgezogeneSpieleSpaetererSpieltage: f.vorab.map(x => ({
      liga: ligaName(x.b.liga), heim: name(x.e.home), gast: name(x.e.away), spiele: ergText(x.e), spieltag: x.b.spieltag, gespieltAm: x.datum,
    })),
    hoechstesFinish: hoechstesFinish(f),
    besondereHighlights: besondere(f),
    spielerDesSpieltages: f.sieger.map(spieler),
    bestenliste: f.wertung.slice(0, 6).map(spieler),
    meisteHighlights: f.meiste.map(spieler),
    alleHighlights: f.wertung.filter(z => z.highlightAnzahl > 0).map(spieler),
  };
}

/** Höchstes High Finish des Wochenendes (bei Gleichstand alle mit dem Wert). */
function hoechstesFinish(f: Fakten): { wert: number; spieler: { name: string; team: string; liga: string }[] } | null {
  const hf = f.wertung.flatMap(z => z.hf.map(wert => ({ wert, z })));
  if (!hf.length) return null;
  const wert = Math.max(...hf.map(x => x.wert));
  const spieler = hf.filter(x => x.wert === wert).map(({ z }) => ({ name: z.name, team: name(z.teamId), liga: ligaName(team27(z.teamId)?.league ?? '') }));
  return { wert, spieler: spieler.filter((s, i) => spieler.findIndex(t => t.name === s.name && t.team === s.team) === i) };
}

/** Eigens zu erwähnen (Betreiber, 27.10.2026): Finishes ab 140, Short Legs bis 15 Darts, 180er/171er ab zwei. */
function besondere(f: Fakten) {
  const wer = (z: SpielerWertung) => ({ name: z.name, team: name(z.teamId) });
  return {
    finishesAb140: f.wertung.flatMap(z => z.hf.filter(v => v >= 140).map(wert => ({ ...wer(z), wert }))).sort((a, b) => b.wert - a.wert),
    shortLegsBis15: f.wertung.flatMap(z => z.sl.filter(v => v <= 15).map(darts => ({ ...wer(z), darts }))).sort((a, b) => a.darts - b.darts),
    mehrfach180: f.wertung.filter(z => z.b180 >= 2).map(z => ({ ...wer(z), anzahl: z.b180 })),
    mehrfach171: f.wertung.filter(z => z.b171 >= 2).map(z => ({ ...wer(z), anzahl: z.b171 })),
  };
}

const TextSchema = z.object({
  titel: z.string().describe('Überschrift, höchstens 80 Zeichen'),
  teaser: z.string().describe('Ein bis zwei Sätze Vorschau, auch als Push-Text genutzt, höchstens 160 Zeichen'),
  einleitung: z.array(z.string()),
  highlights: z.array(z.string()),
  knappe: z.array(z.string()),
  deutliche: z.array(z.string()),
  spieler: z.array(z.string()),
  tabelle: z.array(z.string()),
  facebook: z.string().describe('Kurzer Facebook-Teaser, 3–5 Sätze, ein paar passende Emojis, ohne Link und ohne Hashtags'),
});
export type BerichtText = z.infer<typeof TextSchema>;

const SYSTEM = `Du schreibst für die News-Seite der Münchner Dart Union (MDU, E-Dart-Ligabetrieb in München) den Bericht zu einem Spielwochenende.

Ton: freundlich, sachlich, lebendig wie eine Lokalsport-Redaktion — kein Marketing-Sprech, keine leeren Superlative. Deutsch.

Wichtig: Verwende ausschließlich die Fakten aus dem JSON. Erfinde keine Spielszenen, Zitate, Gründe, Stimmungen, Zuschauer oder Zahlen, die dort nicht stehen. Namen von Spielern und Teams exakt wie angegeben. Ein Ergebnis „spiele“ ist Heim:Gast nach Spielen (18 Spiele je Begegnung, Sieg 3 Punkte, Remis 1). Ergebnisse mit bestaetigt=false sind vorläufig — das musst du nicht erwähnen. art="nachgereicht" heißt: Spiel lag früher, der Bericht kam erst jetzt. art="nachgeholt" heißt: ein VERLEGTES Spiel eines früheren Spieltags, das jetzt gespielt wurde — nenne es ausdrücklich Nachholspiel des genannten Spieltags (z. B. „Nachholspiel vom 1. Spieltag“), NICHT „in der Liga stand der x. Spieltag an“. art="vorgezogen" heißt: gehört zu diesem Spieltag, wurde aber schon früher gespielt (datum). vorgezogeneSpieleSpaetererSpieltage: bereits gespielte Begegnungen eines SPÄTEREN Spieltags — erwähne sie höchstens in EINEM Satz in der Einleitung (wer, Ergebnis, „vorgezogen vom x. Spieltag“, „mehr dazu im Bericht zu diesem Spieltag“); sie gehören NICHT in Highlights, knappe/deutliche Spiele, Spieler des Spieltages oder Tabelle. Den Hinweis, dass diese Teams eine Begegnung mehr haben, setzt das System selbst unter die Tabellen — schreibe ihn nicht. Steht oben art="nachtrag", ist es KEIN reguläres Spielwochenende, sondern ein Nachtrag mit nachgeholten bzw. nachgereichten Begegnungen (z. B. der Rest eines Spieltags) — so benennen, Titel entsprechend. offen-Einträge mit „spielt …“ finden an diesem Wochenende erst noch statt, solche mit „verlegt auf …“ wurden auf einen späteren Termin verlegt, „verlegt, neuer Termin folgt“ wurden verlegt und haben noch keinen neuen Termin (so benennen). Dass dadurch nicht alle Teams gleich viele Spiele haben, setzt das System selbst als Hinweis unter die Tabellen — schreibe ihn nicht. Bei Wertungen (Nichtantritt/kein Bericht) nichts dramatisieren.

Abschnitte (jeweils Liste von Absätzen, meist 1–2 kurze Absätze; leere Liste, wenn es dazu nichts gibt):
- einleitung: kurzer Überblick über das Wochenende.
- highlights: 180er, 171er, High Finishes (Wert = Checkout), Short Legs (Wert = Darts) — wer, für welches Team. Eigens hervorheben: das höchste Finish (hoechstesFinish) und alles aus besondereHighlights (Finishes ab 140, Short Legs bis 15 Darts, wer zwei oder mehr 180er bzw. 171er hatte). Kleinere Highlights gern zusammengefasst.
- knappe: Begegnungen mit knapp=true; beschreibe den Spielverlauf anhand der Zwischenstände (nach jedem Spiel Heim:Gast), Führungswechsel, Rückstand, wann es entschieden war.
- deutliche: Begegnungen mit deutlich=true.
- spieler: zuerst der Spieler des Spieltages (spielerDesSpieltages; bei mehreren geteilter Titel) — gewählt nach der Einzelbilanz EINER Begegnung (je Abend höchstens vier Einzel; die meisten Siege ohne Niederlage), bei Gleichstand nach Highlights; nenne seine Bilanz und seine Highlights. Danach eigens, wer die meisten Highlights hatte (meisteHighlights, mit Anzahl und welche) — auch wenn es dieselbe Person ist. Gern die nächsten aus der bestenliste kurz erwähnen. Nenne KEINE Punkte, keine Formel und keine Gewichtung. saisonVorher (falls vorhanden) ist die Saison des Spielers VOR diesem Wochenende (der Abend aus diesem Bericht zählt dort noch NICHT mit — für „zum n-ten Mal“ also selbst dazuzählen): abende = Abende mit Einsatz, abendeOhneNiederlage = davon ohne Niederlage bei mindestens drei Einzeln, einzel = Siege:Niederlagen, platzEinzelranglisteLiga = aktueller Platz in der Einzelrangliste seiner Liga. Wer dort auffällt (mindestens zwei Abende ohne Niederlage oder Platz 1–3), bei dem darf das durchklingen — „wieder einmal“, „schon zum dritten Mal in dieser Saison ohne Niederlage“, „der Führende der Einzelrangliste“ — auch im Titel; immer mit der Zahl aus den Fakten, in einem Halbsatz, nicht bei jedem Spieler. Fehlt saisonVorher oder ist es unauffällig, schreibe nichts dazu und nie „wieder“.
- tabelle: Auswirkungen auf die Tabellen je Liga (Tabellenführung, Sprünge nach oben/unten über platzVorher → platz; platzVorher null = erstes Spiel).
- facebook: EIN kurzer Teaser für die Facebook-Gruppe der MDU, 3–5 Sätze, locker, Du/Ihr-Ansprache erlaubt, ein paar passende Emojis (🎯 🔥 💯 …, nicht übertreiben). Das Spannendste des Wochenendes (Krimi, deutlichster Sieg, Spieler des Spieltages, höchstes Finish) — macht Lust auf den ganzen Bericht. KEIN Link, KEINE Hashtags, kein „Link in Bio“ — das fügt das System an. Kein Markdown, kein **fett**.

Die vollständige Ergebnisliste und offene Spiele fügt das System selbst an — wiederhole nicht jedes Ergebnis. Fettdruck mit **…** sparsam erlaubt, sonst kein Markdown, keine Überschriften.`;

async function mitClaude(f: Fakten): Promise<BerichtText | null> {
  const key = (process.env.OCR_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) return null;
  try {
    const client = new Anthropic({ apiKey: key });
    const r = await client.beta.messages.parse({
      model: MODELL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-06-01'],
      fallbacks: [{ model: 'claude-opus-4-8' }],
      output_config: { effort: 'medium', format: betaZodOutputFormat(TextSchema) },
      system: SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(faktenJson(f)) }],
    });
    if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') return null;
    return r.parsed_output ?? null;
  } catch (e) {
    console.error('Spieltagsbericht: Claude fehlgeschlagen', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return null;
  }
}

// ── Vorlage (ohne Claude) ────────────────────────────────────

const liste = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);

function hlText(z: SpielerWertung): string {
  const t: string[] = [];
  if (z.b180) t.push(`${z.b180}× 180`);
  if (z.b171) t.push(`${z.b171}× 171`);
  if (z.hf.length) t.push(`High Finish ${z.hf.join(', ')}`);
  if (z.sl.length) t.push(`Short Leg ${z.sl.join(', ')} Darts`);
  return t.join(', ');
}

export function vorlage(f: Fakten): BerichtText {
  const gespielt = f.eintraege.filter(x => x.art !== 'nachgereicht');
  const knapp = f.eintraege.filter(x => !x.e.wertung && Math.abs(x.e.spieleHome - x.e.spieleAway) <= KNAPP);
  const deutlich = f.eintraege.filter(x => !x.e.wertung && Math.abs(x.e.spieleHome - x.e.spieleAway) >= DEUTLICH);
  const hl = f.wertung.filter(z => z.highlightAnzahl > 0);
  const top = hoechstesFinish(f), bes = besondere(f);
  const besText = [
    ...bes.finishesAb140.filter(x => x.wert !== top?.wert).map(x => `Finish ${x.wert} von ${x.name} (${x.team})`),
    ...bes.shortLegsBis15.map(x => `Short Leg mit ${x.darts} Darts von ${x.name} (${x.team})`),
    ...bes.mehrfach180.map(x => `${x.anzahl}× 180 von ${x.name} (${x.team})`),
    ...bes.mehrfach171.map(x => `${x.anzahl}× 171 von ${x.name} (${x.team})`),
  ];
  const paar = (x: Eintrag) => `${name(x.e.home)} – ${name(x.e.away)} ${ergText(x.e)}`;
  return {
    facebook: f.nachtrag
      ? `🎯 ${zeitraumText(f, false)}: ${f.eintraege.length} Begegnungen nachgeholt – Ergebnisse, Highlights und Tabellen im Überblick.`
      : `🎯 Spielwochenende ${wochenendeText(f.fri, f.sun, false)}: ${gespielt.length} Begegnungen, alle Ergebnisse, Highlights und Tabellen im Überblick.`,
    titel: f.nachtrag ? `${zeitraumText(f, false)}: alle Ergebnisse` : `Spielwochenende ${wochenendeText(f.fri, f.sun, false)}: alle Ergebnisse`,
    teaser: f.nachtrag
      ? `${f.eintraege.length} nachgeholte Begegnungen — Ergebnisse, Highlights und Tabellen.`
      : `${gespielt.length} Begegnungen am Wochenende ${wochenendeText(f.fri, f.sun, false)} — Ergebnisse, Highlights und Tabellen.`,
    einleitung: [f.nachtrag
      ? `Nachgeholt bzw. nachgereicht: ${f.eintraege.length} Begegnungen${f.offen.length ? `, ${f.offen.length} stehen noch aus` : ''}.`
      : `Am Wochenende ${wochenendeText(f.fri, f.sun)} wurden ${gespielt.length} Begegnungen gespielt${f.offen.length ? `, ${f.offen.length} stehen noch aus` : ''}.`],
    highlights: [
      ...(top ? [`Höchstes Finish des Wochenendes: **${top.wert}** von ${liste(top.spieler.map(s => `${s.name} (${s.team})`))}.`] : []),
      ...(besText.length ? [`Außerdem: ${liste(besText)}.`] : []),
      ...(hl.length ? [hl.map(z => `**${z.name}** (${name(z.teamId)}): ${hlText(z)}`).join('\n')] : []),
    ],
    knappe: knapp.map(x => {
      const v = spielverlauf(f.daten.get(x.b.key)?.spiele ?? []);
      const remis = x.e.spieleHome === x.e.spieleAway;
      const spiele = (n: number) => (n === 1 ? 'einem Spiel' : `${n} Spielen`);
      const teile = [
        v.fuehrungswechsel ? `${v.fuehrungswechsel} Führungswechsel` : '',
        v.groessterRueckstand ? (remis ? `zwischenzeitlich lag eine Seite mit ${spiele(v.groessterRueckstand)} vorn` : `der Sieger lag zwischenzeitlich mit ${spiele(v.groessterRueckstand)} hinten`) : '',
      ].filter(Boolean);
      return `${paar(x)}${teile.length ? ` — ${teile.join(', ')}` : ''}.`;
    }),
    deutliche: deutlich.length ? [liste(deutlich.map(paar)) + '.'] : [],
    spieler: [
      ...(f.sieger.length ? [`${liste(f.sieger.map(z => `**${z.name}** (${name(z.teamId)})`))}: Einzel ${f.sieger[0].einzelSiege}:${f.sieger[0].einzelNiederlagen}${hlText(f.sieger[0]) ? `, dazu ${hlText(f.sieger[0])}` : ''}.`] : []),
      ...(f.meiste.length ? [`Die meisten Highlights: ${liste(f.meiste.map(z => `**${z.name}** (${name(z.teamId)})`))} mit ${f.meiste[0].highlightAnzahl} (${hlText(f.meiste[0])}).`] : []),
    ],
    tabelle: LIGEN_2027.filter(l => f.tabellen[l.code]).map(l => {
      const erster = f.tabellen[l.code]!.filter(t => t.nachher === 1);
      return `${l.name}: an der Spitze ${liste(erster.map(t => name(t.teamId)))} mit ${erster[0]?.punkte ?? 0} Punkten.`;
    }),
  };
}

// ── Beitrag zusammensetzen ───────────────────────────────────

function ergebnisZeile(x: Eintrag): string {
  const titel = `${name(x.e.home)} – ${name(x.e.away)}`;
  const stern = x.e.bestaetigt ? '' : '*';
  const zusatz = x.art === 'nachgereicht' ? ` (nachgereicht, gespielt ${datumKurz27(x.datum)})`
    : x.art === 'nachgeholt' ? ` (Nachholspiel vom ${x.b.spieltag}. Spieltag)`
    : x.art === 'vorgezogen' ? ` (vorgezogen, gespielt ${datumKurz27(x.datum)})` : '';
  if (x.e.wertung) return `${titel} **${ergText(x.e)}** (Wertung: ${WERTUNG_TEXT[x.e.wertung]})${zusatz}`;
  return `[${titel}](${berichtPfad(x.b.key)}) **${ergText(x.e)}${stern}**${zusatz}`;
}

/** Hinweis unter den Tabellen (Betreiber 15.11.2026): EIN kurzer Satz, sobald in einer Liga nicht alle Teams so viele
 *  Spiele haben, wie der Plan bis zu diesem Wochenende vorsieht (vorgezogen = eins mehr, verlegt/ausstehend = eins
 *  weniger) — egal, an welchem Spieltag das entstanden ist. Spielfrei zählt nicht (steht so im Plan). Ohne Teamnamen.
 *  Setzt der Code, nicht Claude. */
export function tabellenHinweis(f: Pick<Fakten, 'fri' | 'tabellen'>): string[] {
  const soll = new Map<string, number>();
  for (const b of alleBegegnungen27()) if (b.fri <= f.fri) for (const t of [b.home, b.away]) soll.set(t, (soll.get(t) ?? 0) + 1);
  const ligen = LIGEN_2027.filter(l => (f.tabellen[l.code] ?? []).some(t => t.spiele !== (soll.get(t.teamId) ?? 0))).map(l => l.name);
  if (!ligen.length) return [];
  return [`Hinweis: In der ${liste(ligen)} haben durch vorgezogene, verlegte oder noch offene Spiele nicht alle Teams gleich viele Begegnungen – die Tabelle ist dadurch im Moment ein bisschen verfälscht.`];
}

/** Live-Ticker-Absatz am Ende (Betreiber 15.11.2026). `live` = wie viele der an diesem Wochenende GESPIELTEN Begegnungen
 *  nachweislich live eingetragen wurden (Speicher-Protokoll, lib/server/erfassung.ts); ohne Zahl nur der Hinweis.
 *  Ab der Hälfte lobt der Absatz ausdrücklich (Betreiber 22.11.2026: „den Live-Ticker mehr loben, war echt geil“). */
export function LIVE_TICKER_ABSATZ(live?: { live: number; von: number }): string[] {
  if (!LIVE_TICKER_AN) return [];
  const wie = 'An den Spielabenden könnt ihr jede Begegnung live mitverfolgen: Spiel für Spiel mit Spielern, Legs und Highlights, sobald es im Spielbericht eingetragen ist.';
  let text = wie;
  if (live && live.live > 0) {
    const zahl = `${live.live === 1 ? 'eine' : live.live} von ${live.von} Begegnungen`;
    text = live.live * 2 >= live.von
      ? `Was für ein Wochenende für den Live-Ticker: ${zahl} wurden live eingetragen – so konnte man bis zum letzten Doppel mitfiebern, auch ohne selbst im Lokal zu stehen. Ein großes Danke an alle Teams, die mitgemacht haben! ${wie} Je mehr Teams dabei sind, desto mehr ist an den Abenden los.`
      : `${wie} An diesem Wochenende ${live.live === 1 ? 'wurde schon eine' : `wurden schon ${live.live}`} von ${live.von} Begegnungen live eingetragen – je mehr Teams mitmachen, desto spannender wird’s.`;
  }
  return ['## Live dabei: der Live-Ticker', text, '[Zum Live-Ticker](/live)'];
}

export function inhalt(f: Fakten, t: BerichtText, live?: { live: number; von: number }): string[] {
  const out: string[] = [...t.einleitung];
  const abschnitt = (titel: string, absaetze: string[]) => { if (absaetze.length) out.push(`## ${titel}`, ...absaetze); };
  abschnitt('Highlights', t.highlights);
  abschnitt('Knappe Kisten', t.knappe);
  abschnitt('Deutliche Siege', t.deutliche);
  abschnitt('Spieler des Spieltages', t.spieler);

  out.push('## Alle Ergebnisse');
  for (const l of LIGEN_2027) {
    const xs = f.eintraege.filter(x => x.b.liga === l.code);
    const vs = f.vorab.filter(x => x.b.liga === l.code);
    const os = f.offen.filter(x => x.b.liga === l.code);
    if (!xs.length && !vs.length && !os.length) continue;
    const st = [...new Set(xs.filter(REGULAER).map(x => x.b.spieltag))].sort((a, b) => a - b);
    out.push([
      `**${l.name}**${st.length ? ` · ${st.join('/')}. Spieltag` : ''}`,
      ...xs.map(ergebnisZeile),
      // Vorgezogen von einem späteren Spieltag: nur das Ergebnis, der Rest steht im Bericht dieses Spieltags.
      ...vs.map(x => `[${name(x.e.home)} – ${name(x.e.away)}](${berichtPfad(x.b.key)}) **${ergText(x.e)}${x.e.bestaetigt ? '' : '*'}** (vorgezogen vom ${x.b.spieltag}. Spieltag, gespielt ${datumKurz27(x.datum)} – mehr im Bericht zum ${x.b.spieltag}. Spieltag)`),
      ...os.map(x => `${name(x.b.home)} – ${name(x.b.away)}: ${x.grund}`),
    ].join('\n'));
  }
  if ([...f.eintraege, ...f.vorab].some(x => !x.e.bestaetigt)) out.push('* = vom Gegner noch nicht bestätigt');
  abschnitt('Tabellen', [...t.tabelle, ...tabellenHinweis(f), '[Zu allen Tabellen](/tabellen)']);
  // Team Manager am Ende jedes Berichts (Betreiber, 01.11.2026): bis zum Start „Coming soon“,
  // danach mit Test-Link — umgeschaltet über PREMIUM_OEFFENTLICH (lib/premium.ts).
  out.push(...LIVE_TICKER_ABSATZ(live));
  // Website-Umfrage, solange sie läuft (Betreiber 15.11.2026), vor dem Team-Manager-Absatz.
  out.push(...UMFRAGE_ABSATZ());
  out.push(...TEAM_MANAGER_ABSATZ());
  return out;
}

// ── Entwurf anlegen ──────────────────────────────────────────

export const UMFRAGE_ABSATZ = (jetzt = new Date()): string[] => {
  if (!umfrageLaeuft(jetzt)) return [];
  const ende = umfrageEnde();
  const bis = ende ? ` – noch bis ${Number(ende.slice(8, 10))}.${Number(ende.slice(5, 7))}.` : '';
  return ['## Wie gefällt dir mdudarts.de?',
    `Sag uns in ein paar Minuten, was dir gefällt und was fehlt. Anonym und für alle${bis}`,
    `[Zur Umfrage](${UMFRAGE.pfad})`];
};

export const TEAM_MANAGER_ABSATZ = (): string[] => (PREMIUM_OEFFENTLICH
  ? ['## Habt ihr schon den Team Manager?',
     'Zu- und Absagen, Aufstellung, Termine, Teamkasse mit Strafen-Tracker und die Statistik eures Teams – alles an einem Ort statt in fünf WhatsApp-Gruppen.',
     `[Jetzt ${TESTTAGE} Tage kostenlos testen](/mein-team/premium)`]
  : ['## Coming soon: der Team Manager',
     'Zu- und Absagen, Aufstellung, Termine, Teamkasse und Statistik – bald gibt’s ein eigenes Werkzeug, um euren Spieltag zu organisieren. Mehr dazu demnächst.']);

// ── Social Media (Migration 0060) ────────────────────────────

const HASHTAGS = '#münchnerdartunion #mdu #darts #edarts #dartsliga #münchen';

/** Fertiger Facebook-Text: fette Überschrift (seit 15.11.2026) + Claudes Teaser + Hinweis + Direktlink + Hashtags. */
/** Lob für den Live-Ticker im Facebook-Text, wenn mindestens die Hälfte live eingetragen wurde (Betreiber 22.11.2026). */
export function facebookLive(live?: { live: number; von: number }): string {
  if (!LIVE_TICKER_AN || !live || live.live <= 0 || live.live * 2 < live.von) return '';
  return `📲 ${live.live} von ${live.von} Begegnungen liefen dieses Wochenende im Live-Ticker – merci fürs Live-Tickern, so macht's Spaß! 🙌`;
}

export const facebookText = (teaser: string, newsId: string, titel?: string, live?: { live: number; von: number }) =>
  `${titel?.trim() ? `${facebookKopf(titel)}\n\n` : ''}${teaser.trim()}${facebookLive(live) ? `\n\n${facebookLive(live)}` : ''}\n\nDen vollständigen Bericht mit allen Ergebnissen und Tabellen gibt's auf mdudarts.de:\n👉 ${berichtLink(newsId)}\n\n${HASHTAGS}`;

export function socialDaten(f: Fakten, newsId: string, titel: string): SocialDaten {
  const spieler = (z: SpielerWertung) => ({ name: z.name, team: name(z.teamId), text: [`Einzel ${z.einzelSiege}:${z.einzelNiederlagen}`, hlText(z)].filter(Boolean).join(' · ') });
  const top = hoechstesFinish(f);
  return {
    newsId, titel, wochenende: zeitraumText(f),
    ligen: LIGEN_2027.map(l => {
      const xs = f.eintraege.filter(x => x.b.liga === l.code);
      const st = [...new Set(xs.filter(REGULAER).map(x => x.b.spieltag))].sort((a, b) => a - b);
      return {
        name: l.name, farbe: l.color, spieltag: st.length ? `${st.join('/')}. Spieltag` : 'Nachholspiele',
        ergebnisse: xs.map(x => ({ heim: name(x.e.home), gast: name(x.e.away), erg: ergText(x.e), bestaetigt: x.e.bestaetigt })),
      };
    }).filter(l => l.ergebnisse.length),
    sieger: f.sieger.map(spieler),
    meiste: f.meiste.filter(z => !f.sieger.includes(z)).map(spieler),
    finish: top ? { wert: top.wert, spieler: top.spieler.map(s => `${s.name} (${s.team})`) } : null,
    fuehrer: LIGEN_2027.filter(l => f.tabellen[l.code]).map(l => {
      const erste = f.tabellen[l.code]!.filter(t => t.nachher === 1);
      return { liga: l.name, farbe: l.color, teams: erste.map(t => name(t.teamId)), punkte: erste[0]?.punkte ?? 0 };
    }),
    // Fehlende Berichte (nicht verlegt, nicht „spielt noch …“) — für Hinweis + Nachzügler-Glocke (lib/server/spieltag-nachzuegler.ts)
    offen: f.offen.filter(x => !x.verlegt && !x.grund.startsWith('spielt'))
      .map(x => ({ key: x.b.key, text: `${name(x.b.home)} – ${name(x.b.away)} (${ligaName(x.b.liga)})` })),
  };
}

/** Wie viele Begegnungen des Berichts wurden live eingetragen? Nur mit Protokoll (nicht geschätzt); bei Fehlern keine Zahl. */
async function liveZahl(f: Fakten): Promise<{ live: number; von: number } | undefined> {
  try {
    // Gezählt wird, was in diesem Zeitraum GESPIELT wurde (auch vorgezogene Spiele späterer Spieltage, nicht früher
    // vorgezogene wie am 06.11.) — sonst stand „6 von 7“ statt „6 von 8“ (22.11.2026).
    const von = f.nachtrag?.von ?? f.fri, bis = f.nachtrag?.bis ?? f.sun;
    const keys = new Set([...f.eintraege, ...f.vorab].filter(x => !x.e.wertung && x.datum >= von && x.datum <= bis).map(x => x.b.key));
    const { bereit, zeilen } = await ladeErfassung();
    if (!bereit || !keys.size) return undefined;
    // Gespielt, aber ohne Bericht (nicht verlegt, nicht „spielt noch“, kein Hinweis wie „nicht stattgefunden“) zählt in „von“ mit.
    const ohneBericht = f.offen.filter(x => !x.verlegt && x.grund === 'Bericht steht noch aus').length;
    const mit = zeilen.filter(z => keys.has(z.key)).map(z => ({ erstes: z.erstes, beginn: z.beginn, foto: z.weg === 'foto', geschaetzt: z.geschaetzt }));
    return liveZaehlung(mit, ohneBericht + Math.max(0, keys.size - mit.length));
  } catch { return undefined; }
}

export type ErzeugenErgebnis =
  | { ok: true; newsId: string; quelle: 'claude' | 'vorlage'; begegnungen: number; offen: number }
  | { ok: false; grund: string };

export async function erzeugen(fri: string, opts: { benachrichtigen?: boolean; nachtragBis?: string } = {}): Promise<ErzeugenErgebnis> {
  const db = supabaseAdmin;
  if (!db) return { ok: false, grund: 'Server-Datenbank ist nicht konfiguriert.' };
  // Nachtrag: eigener Beitrag/Schlüssel mit dem heutigen Datum, das Wochenende bleibt Bezug.
  const schluessel = opts.nachtragBis ?? fri;
  const id = newsIdFuer(schluessel);
  const { data: vorhanden, error: ve } = await db.from('news').select('status').eq('id', id).maybeSingle();
  if (ve) return { ok: false, grund: ve.message };
  if (vorhanden && vorhanden.status !== 'draft') return { ok: false, grund: 'Der Bericht ist schon veröffentlicht oder archiviert — zum Neuerzeugen erst wieder auf Entwurf stellen.' };

  const f = await sammeln(fri, opts.nachtragBis);
  if (!f) return { ok: false, grund: 'Kein Spielwochenende an diesem Datum.' };
  if (!f.eintraege.length) return { ok: false, grund: opts.nachtragBis ? 'Seit dem letzten Bericht ist kein neues Ergebnis dazugekommen.' : 'Noch kein Ergebnis für dieses Wochenende eingereicht.' };

  const claude = await mitClaude(f);
  const t = claude ?? vorlage(f);
  const live = await liveZahl(f);
  const zeile = {
    title: t.titel.trim().slice(0, 120), teaser: t.teaser.trim().slice(0, 240), source: 'Münchner Dart Union',
    display_date: new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()),
    category: 'Spieltag', content: inhalt(f, t, live), status: 'draft',
  };
  const { error } = vorhanden
    ? await db.from('news').update(zeile).eq('id', id)
    : await db.from('news').insert({ ...zeile, id });
  if (error) return { ok: false, grund: error.message };
  const basis = { wochenende: schluessel, news_id: id, keys: f.eintraege.map(x => x.b.key), quelle: claude ? 'claude' : 'vorlage', erstellt_at: new Date().toISOString() };
  let { error: le } = await db.from('spieltag_berichte').upsert({
    ...basis, facebook: facebookText(t.facebook || t.teaser, id, zeile.title, live), social: socialDaten(f, id, zeile.title),
  });
  // Ohne Migration 0060 (Spalten facebook/social) trotzdem den Bericht ablegen.
  if (le && /facebook|social/.test(le.message)) ({ error: le } = await db.from('spieltag_berichte').upsert(basis));
  if (le) return { ok: false, grund: /spieltag_berichte/.test(le.message) ? 'Migration 0058 fehlt noch.' : le.message };

  if (opts.benachrichtigen) {
    const { data: ll } = await db.from('profiles').select('id').in('role', ['league_admin', 'super_admin']);
    const text = `Der Spieltagsbericht ${zeitraumText(f, false)} liegt als Entwurf bereit (${f.eintraege.length} Begegnungen${f.offen.length ? `, ${f.offen.length} offen` : ''}). Bitte prüfen und veröffentlichen.`;
    const ids = ((ll ?? []) as { id: string }[]).map(p => p.id);
    if (ids.length) await db.from('notifications').insert(ids.map(rid => ({
      recipient_user_id: rid, type: 'spieltag_bericht', title: 'Spieltagsbericht bereit', message: text, short_text: text,
      related_entity_type: 'news', action_url: `/admin/news?id=${id}`,
    })));
  }
  return { ok: true, newsId: id, quelle: claude ? 'claude' : 'vorlage', begegnungen: f.eintraege.length, offen: f.offen.length };
}
