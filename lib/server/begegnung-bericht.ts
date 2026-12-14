// ============================================================
// Einzelbericht je Begegnung (Server) — Migration 0076
// ============================================================
// Betreiber, 29.11.2026 (Klick-Umfrage): Zu jeder Begegnung 2026/27 ein
// ausführlicher Text mit Zwischenüberschriften, geschrieben von Claude beim
// EINREICHEN, sofort öffentlich auf /spielbericht/<heim>--<gast> (Reiter
// „Bericht“, vorn). Ändert sich der Spielbericht, wird neu geschrieben — außer
// die Ligaleitung hat den Text von Hand bearbeitet (quelle 'hand'). Kein Push,
// keine Glocke.
//
// Angestoßen über `nachziehen()`:
//   • nach jeder Änderung an einem Spielbericht (ergebnisSeitenMarkieren → after),
//   • stündlich im Postfach-Cron (holt Fehlgeschlagenes und die alten Begegnungen nach).
// Claude bekommt NUR die Fakten aus lib/begegnung-bericht.ts. Ohne Schlüssel oder bei
// einem Fehler entsteht der Text aus der Vorlage (quelle 'vorlage', ehrlich vermerkt).
// ============================================================

import 'server-only';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { LIGEN_2027, alleBegegnungen27, team27, venue27 } from '@/lib/data/saison-2027';
import { berechneTabelle } from '@/lib/tabelle-2027';
import { ladeErgebnisse27, ladeBericht27 } from '@/lib/server/ergebnisse-2027';
import { berichtPfad } from '@/lib/spieltag';
import { begegnungFakten, faktenText, vorlageText, type BegegnungFakten } from '@/lib/begegnung-bericht';

const MODELL = process.env.SPIELTAG_MODEL || 'claude-opus-5-5';
const SPERRE_MIN = 10;
/** Weniger Abschnitte = unvollständiger Text (Spielverlauf und Spieler gibt es immer). */
const MIN_ABSCHNITTE = 2;
/** Text ohne einen einzigen Abschnitt — so kam er bei Claude manchmal zurück. */
const unvollstaendig = (inhalt: string[] | null | undefined) => !(inhalt ?? []).some(x => x.startsWith('## '));

export interface EinzelBericht { titel: string; inhalt: string[]; quelle: 'claude' | 'vorlage' | 'hand'; ausgeblendet: boolean }

const name = (id: string) => team27(id)?.name ?? id;

/** Fakten einer Begegnung (null bei Wertung/ohne Bericht). */
export async function faktenFuer(key: string): Promise<BegegnungFakten | null> {
  const b = alleBegegnungen27().find(x => x.key === key);
  const r = b ? await ladeBericht27(key) : null;
  if (!b || !r) return null;
  const { byKey } = await ladeErgebnisse27();
  const liga = LIGEN_2027.find(l => l.code === b.liga);
  const teams = new Set(liga?.teams ?? []);
  const bis = r.e.datum ?? '9999';
  const alle = Object.values(byKey).filter(e => teams.has(e.home) && teams.has(e.away) && (e.datum ?? '0000') <= bis);
  const ohne = alle.filter(e => e.key !== key);
  const hin = byKey[`${r.e.away}|${r.e.home}`];
  const hinspiel = hin && (hin.datum ?? '') < (r.e.datum ?? '')
    ? { spiele: hin.wertung ? `${hin.spieleAway}:${hin.spieleHome} (Wertung)` : `${hin.spieleAway}:${hin.spieleHome}`, datum: hin.datum } : null;
  return begegnungFakten({
    d: { key, liga: b.liga, spieltag: b.spieltag, e: r.e, spieler: r.spieler, spiele: r.spiele, highlights: r.highlights },
    heim: name(r.e.home), gast: name(r.e.away), liga: liga?.name ?? b.liga, datum: r.e.datum,
    ort: venue27(team27(r.e.home)?.venueId)?.name ?? null, derby: b.derby, bestOf: b.liga === 'la' ? 5 : 3,
    tabelleVorher: liga ? berechneTabelle(liga.teams, ohne, name) : undefined,
    tabelleNachher: liga ? berechneTabelle(liga.teams, alle, name) : undefined,
    hinspiel, namen: name,
    offenesSpiel: (id) => {
      const gespielt = new Set(alle.map(e => e.key));
      const o = alleBegegnungen27().filter(x => x.liga === b.liga && (x.home === id || x.away === id) && x.spieltag <= b.spieltag && !gespielt.has(x.key))
        .sort((a, c) => a.spieltag - c.spieltag)[0];
      return o ? { datum: o.termin?.datum ?? null, spieltag: o.spieltag } : null;
    },
  });
}

const hash = (f: BegegnungFakten) => createHash('sha256').update(faktenText(f)).digest('hex').slice(0, 32);

// ── Claude ───────────────────────────────────────────────────

const TextSchema = z.object({
  titel: z.string().describe('Überschrift, höchstens 70 Zeichen'),
  einleitung: z.array(z.string()).describe('1–2 Absätze ohne Überschrift'),
  abschnitte: z.array(z.object({ ueberschrift: z.string(), absaetze: z.array(z.string()) })),
});

const SYSTEM = `Du schreibst für die Website der Münchner Dart Union (MDU, E-Dart-Liga in München) den Bericht zu EINER Begegnung.

Ton: freundlich, sachlich, lebendig wie eine Lokalsport-Redaktion — kein Marketing-Sprech, keine leeren Superlative. Deutsch.

Wichtig: Verwende ausschließlich die Fakten aus dem JSON. Erfinde keine Spielszenen, Zitate, Gründe, Stimmungen, Zuschauer, Wurfdurchschnitte oder Zahlen, die dort nicht stehen. Namen exakt wie angegeben. Spiele werden nach Legs entschieden; „spiele“ = Heim:Gast nach gewonnenen Spielen (18 je Begegnung), Sieg 3 Tabellenpunkte, Remis 1. zwischenstaende = Stand nach jedem gespielten Spiel in Reihenfolge 1–18. Highlights: 180er/171er = Anzahl, highFinishes = Checkout-Werte, shortLegsDarts = Darts im Leg (weniger = besser). tabelle.platzVorher null = erstes Spiel in der Tabelle. tabelle.x.vorlaeufig = Teams dahinter haben weniger Spiele und könnten mit ihren Nachholspielen gleichziehen oder vorbeiziehen (tabelle.x.verfolgerMitWenigerSpielen) — gilt für BEIDE Teams getrennt, auch für den Verlierer. Wie das offene Spiel heißt, steht in verfolgerMitWenigerSpielen[].offenesSpiel.art: „spielt nur ein paar Tage später (kein Nachholspiel)“ → NIE „Nachholspiel“ sagen, sondern z. B. „spielt erst am Samstag“ (wochentag); nur bei „Nachholspiel eines früheren Spieltags“ von einem Nachholspiel sprechen. Dann den Platz nicht als sicher darstellen, aber nur DEZENT darauf hinweisen: ein kurzer Nebensatz je Team, mit dem Team und seiner Zahl an Spielen, ohne Dramatik. Formulierungen abwechseln (z. B. „zunächst“, „vorübergehend“, „bis auf Weiteres“, „für den Moment“, „zumindest bis …“) — das Wort „vorerst“ höchstens einmal im ganzen Text, nie dasselbe Wort für beide Teams, keine Wendungen wie „aber auch das nur vorerst“. Steht das Feld nicht da, ist der Platz nicht durch Nachholspiele bedroht. hinspiel = Ergebnis des Hinspiels aus Sicht dieses Heimteams. derby = Teams aus demselben Lokal bzw. Verein.

Aufbau (ausführlich):
- titel: knackige Überschrift zum Spiel.
- einleitung: 1–2 Absätze — wer gegen wen, Ergebnis, Charakter des Spiels.
- abschnitte, in dieser Reihenfolge, mit genau diesen Überschriften (leere weglassen):
  „Spielverlauf“ — anhand der Zwischenstände: Start, Stand nach dem ersten Doppel (Hälfte), Wendepunkte, Serien, Führungswechsel, wann es entschieden war, das Schlussdoppel. 2–3 Absätze.
  „Spieler“ — die Stärksten beider Teams mit Einzelbilanz und Legs, ungeschlagene Spieler, Doppel. Beide Teams fair erwähnen. 1–2 Absätze.
  „Highlights“ — 180er, 171er, High Finishes, Short Legs mit Namen. Nur wenn es welche gibt.
  „Tabelle“ — Platz danach (und Veränderung) beider Teams, bei vorlaeufig mit einem kurzen, dezenten Hinweis auf die Teams mit weniger Spielen, ggf. Hinspiel-Vergleich. 1 Absatz.
Fettdruck mit **…** sparsam erlaubt, sonst kein Markdown.`;

async function mitClaude(f: BegegnungFakten): Promise<{ titel: string; inhalt: string[] } | null> {
  const key = (process.env.OCR_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) return null;
  try {
    const client = new Anthropic({ apiKey: key });
    // Bis zu zwei Anläufe: Manchmal kam nur die Einleitung ohne Abschnitte zurück (3 von 77 Texten,
    // u. a. Black Devils – DartPromillos, Hinweis Daniel Förster 14.12.2026) — so ein Text gilt nicht.
    for (let versuch = 1; versuch <= 2; versuch++) {
      const r = await client.beta.messages.parse({
        model: MODELL,
        max_tokens: 8000,
        betas: ['server-side-fallback-2026-06-01'],
        fallbacks: [{ model: 'claude-opus-4-8' }],
        output_config: { effort: 'low', format: betaZodOutputFormat(TextSchema) },
        system: SYSTEM,
        messages: [{ role: 'user', content: JSON.stringify(f) }],
      });
      if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens' || !r.parsed_output) continue;
      const t = r.parsed_output;
      const abschnitte = t.abschnitte.filter(a => a.absaetze.some(x => x.trim()));
      if (abschnitte.length < MIN_ABSCHNITTE) { console.error(`Einzelbericht: nur ${abschnitte.length} Abschnitte (Versuch ${versuch})`); continue; }
      return {
        titel: t.titel.trim(),
        inhalt: [...t.einleitung, ...abschnitte.flatMap(a => [`## ${a.ueberschrift.trim()}`, ...a.absaetze])].map(x => x.trim()).filter(Boolean),
      };
    }
    return null;
  } catch (e) {
    console.error('Einzelbericht: Claude fehlgeschlagen', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return null;
  }
}

// ── Schreiben ────────────────────────────────────────────────

/** Sperre holen: true = dieser Aufruf darf schreiben. */
async function sperren(key: string, reportId: string): Promise<boolean> {
  const db = supabaseAdmin!;
  const jetzt = new Date().toISOString();
  const { data: neu } = await db.from('begegnung_berichte')
    .upsert({ match_key: key, report_id: reportId, titel: '', fakten_hash: '', arbeit_at: jetzt }, { onConflict: 'match_key', ignoreDuplicates: true })
    .select('match_key');
  if (neu?.length) return true;
  const alt = new Date(Date.now() - SPERRE_MIN * 60_000).toISOString();
  const { data } = await db.from('begegnung_berichte').update({ arbeit_at: jetzt })
    .eq('match_key', key).or(`arbeit_at.is.null,arbeit_at.lt.${alt}`).select('match_key');
  return !!data?.length;
}

/** Seite neu bauen — direkt und zusätzlich über die eigene Route (im Hintergrund nach `after`
 *  greift revalidatePath nicht zuverlässig, 29.11.2026 beobachtet). */
async function seiteNeuBauen(pfad: string) {
  try { revalidatePath(pfad); } catch { /* außerhalb einer Anfrage */ }
  const geheim = (process.env.PUSH_WEBHOOK_SECRET ?? '').trim();
  if (!geheim) return;
  const basis = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://www.mdudarts.de');
  try {
    await fetch(`${basis.replace(/\/$/, '')}/api/begegnung-bericht/neubau`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-push-secret': geheim }, body: JSON.stringify({ pfad }),
    });
  } catch (e) { console.error('Einzelbericht: Neubau fehlgeschlagen', e); }
}

/** Text einer Begegnung schreiben (erzwingen = auch über einen von Hand bearbeiteten). */
export async function schreiben(key: string, opts: { erzwingen?: boolean } = {}): Promise<'geschrieben' | 'unveraendert' | 'gesperrt' | 'kein_bericht' | 'hand'> {
  const db = supabaseAdmin;
  if (!db) return 'kein_bericht';
  const f = await faktenFuer(key);
  const e = (await ladeErgebnisse27()).byKey[key];
  if (!f || !e) return 'kein_bericht';
  const h = hash(f);
  const { data: row } = await db.from('begegnung_berichte').select('fakten_hash, quelle, titel').eq('match_key', key).maybeSingle();
  if (row && row.titel && !opts.erzwingen) {
    if (row.quelle === 'hand') return 'hand';
    if (row.fakten_hash === h) return 'unveraendert';
  }
  if (!(await sperren(key, e.reportId))) return 'gesperrt';
  const t = await mitClaude(f);
  const text = t ?? vorlageText(f);
  await db.from('begegnung_berichte').update({
    report_id: e.reportId, titel: text.titel, inhalt: text.inhalt, quelle: t ? 'claude' : 'vorlage',
    fakten_hash: h, arbeit_at: null, updated_at: new Date().toISOString(),
    ...(opts.erzwingen ? { bearbeitet_von: null } : {}),
  }).eq('match_key', key);
  await seiteNeuBauen(berichtPfad(key));
  return 'geschrieben';
}

/**
 * Fehlende oder veraltete Texte nachziehen, neueste Berichte zuerst, höchstens `max`.
 * Billige Vorprüfung über match_reports.updated_at — die Fakten werden nur für Kandidaten gerechnet.
 */
export async function nachziehen(max = 2): Promise<{ geschrieben: number; offen: number }> {
  const db = supabaseAdmin;
  if (!db) return { geschrieben: 0, offen: 0 };
  const { byKey } = await ladeErgebnisse27();
  const zaehlende = Object.values(byKey).filter(e => !e.wertung && e.reportId);
  if (!zaehlende.length) return { geschrieben: 0, offen: 0 };
  const [{ data: reps }, { data: rows, error }] = await Promise.all([
    db.from('match_reports').select('id, updated_at').in('id', zaehlende.map(e => e.reportId)),
    db.from('begegnung_berichte').select('match_key, titel, quelle, updated_at, inhalt'),
  ]);
  if (error) return { geschrieben: 0, offen: 0 }; // Migration 0076 fehlt
  const geaendert = new Map(((reps ?? []) as { id: string; updated_at: string }[]).map(r => [r.id, r.updated_at]));
  const vorhanden = new Map(((rows ?? []) as { match_key: string; titel: string; quelle: string; updated_at: string; inhalt: string[] | null }[]).map(r => [r.match_key, r]));
  const kandidaten = zaehlende
    .filter(e => {
      const r = vorhanden.get(e.key);
      if (!r || !r.titel) return true;
      if (r.quelle === 'hand') return false;
      if (r.quelle === 'claude' && unvollstaendig(r.inhalt)) return true;
      return (geaendert.get(e.reportId) ?? '') > r.updated_at;
    })
    .sort((a, b) => (geaendert.get(b.reportId) ?? '').localeCompare(geaendert.get(a.reportId) ?? ''));
  let geschrieben = 0;
  for (const e of kandidaten.slice(0, max)) {
    const r = vorhanden.get(e.key);
    // Unvollständiger Claude-Text: gleiche Fakten, trotzdem neu schreiben.
    const s = await schreiben(e.key, { erzwingen: !!r && r.quelle === 'claude' && unvollstaendig(r.inhalt) });
    if (s === 'geschrieben') geschrieben += 1;
    else if (s === 'unveraendert') await db.from('begegnung_berichte').update({ updated_at: new Date().toISOString() }).eq('match_key', e.key);
  }
  return { geschrieben, offen: Math.max(0, kandidaten.length - max) };
}

/** Für die öffentliche Seite: Text der Begegnung (null = keiner oder ausgeblendet). */
export async function ladeEinzelBericht(key: string): Promise<EinzelBericht | null> {
  if (!supabaseAdmin) return null;
  const { data } = await supabaseAdmin.from('begegnung_berichte').select('titel, inhalt, quelle, ausgeblendet').eq('match_key', key).maybeSingle();
  if (!data || !data.titel || data.ausgeblendet) return null;
  return data as EinzelBericht;
}
