// ============================================================
// Spielverlegungen 2026/27 — Server-Logik (Migration 0050)
// ============================================================
//
// Ablauf (vom Betreiber festgelegt, 16.10.2026):
//   1. Ein TC (Heim ODER Gast) schlägt einen neuen Termin vor   → 'offen'
//   2. Der TC des Gegners bestätigt                              → übernehmen
//      … oder lehnt ab                                           → 'abgelehnt'
//      Der Antragsteller kann eine offene Anfrage zurückziehen.
//   3. Liegt der neue Termin vor Saisonstart / nach dem letzten
//      Spielwochenende, muss die Ligaleitung freigeben           → 'freigabe'
//   4. Übernehmen = Commit in lib/data/verlegungen-2027.json      → 'uebernommen'
//      Klappt der Commit nicht (z. B. Token fehlt), bleibt es bei
//      'bestaetigt' und die Ligaleitung sieht es unter Admin → Verlegungen.
// Die Ligaleitung bekommt bei jeder Bestätigung einen Hinweis in die Glocke.
// Alles über service_role; die Regeln stehen hier, nicht in RLS.
//
// HEIMRECHTTAUSCH (Migration 0053, Betreiber 20.10.2026): gleiche Tabelle,
// kind = 'heimrecht', match_key = Hinspiel. Gegner-TC bestätigt, Ligaleitung
// nur informiert, nur solange es für keines der beiden Spiele einen
// Spielbericht gibt. Übernehmen = (1) Verlegungs-Schlüssel der Paarung in
// verlegungen-2027.json umschreiben (falls vorhanden), (2) Eintrag in
// heimrecht-2027.json, (3) Zusagen/Details/Aufgaben in der DB auf die neue
// Kennung umhängen — sonst stünden die Zusagen des Hinspiels beim Rückspiel.
// ============================================================

import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { freigabeGrund, freigabeText } from '@/lib/verlegung-runde';
import { HINRUNDE_ENDE } from '@/lib/mannschaftswechsel';
import { alleBegegnungen27, team27, NEUE_SAISON, SAISON_START, SAISON_ENDE, VERLEGUNGEN_2027, type Begegnung27 } from '@/lib/data/saison-2027';
import { aendereJsonDatei } from './github-mdu';
import { spieltagPfad } from '@/lib/spieltag';
import type { ServerUser } from './auth';
import { isAdminUser, hatTcRechtServer } from './auth';
import { tcEmpfaenger } from './tc-empfaenger';
import { erinnerungFaellig } from '@/lib/verlegung-erinnerung';
import { teamManagerAktiv } from './premium';
import { anwurfVon, gegnerZeiten, gegnerFaellig, ligaFaellig, GILT_ALTER_TERMIN } from '@/lib/verlegung-anfrage';
import { sendTextEmail } from './email/send-email';

export type VerlegungStatus = 'offen' | 'freigabe' | 'bestaetigt' | 'uebernommen' | 'abgelehnt' | 'zurueckgezogen';
export type AnfrageArt = 'verlegung' | 'heimrecht';
export interface Verlegung {
  id: string; kind: AnfrageArt; match_key: string; home_team_id: string; away_team_id: string;
  old_date: string | null; old_time: string | null; new_date: string | null; new_time: string | null;
  reason: string | null; requested_team: string; status: VerlegungStatus; needs_admin: boolean;
  note: string | null; created_at: string; decided_at: string | null; applied_at: string | null;
}

const SPALTEN = 'id, kind, match_key, home_team_id, away_team_id, old_date, old_time, new_date, new_time, reason, requested_team, status, needs_admin, note, created_at, decided_at, applied_at';
const DATEI = 'lib/data/verlegungen-2027.json';
const DATEI_HR = 'lib/data/heimrecht-2027.json';

const heute = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const tag = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return `${WT[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.`; };
const termin = (d: string | null, t: string | null) => (d ? `${tag(d)}${t ? ` ${t}` : ''}` : 'Spielwochenende');
const paarung = (v: Pick<Verlegung, 'home_team_id' | 'away_team_id'>) => `${team27(v.home_team_id)?.name ?? v.home_team_id} – ${team27(v.away_team_id)?.name ?? v.away_team_id}`;
export const verlegungText = (v: Verlegung) => v.kind === 'heimrecht'
  ? `${paarung(v)} und Rückspiel: Heimrecht tauschen (Termine bleiben)`
  : `${paarung(v)}: ${termin(v.old_date, v.old_time)} → ${v.new_date ? termin(v.new_date, v.new_time) : 'neuer Termin offen'}`;
/** Verlegt, aber noch ohne Nachholtermin (Betreiber 17.12.2026). */
export const ohneTermin = (v: Pick<Verlegung, 'kind' | 'new_date'>) => v.kind === 'verlegung' && !v.new_date;

const GRENZEN = { saisonStart: SAISON_START, saisonEnde: SAISON_ENDE, hinrundeEnde: HINRUNDE_ENDE };
/** Außerhalb der Saison ODER Hinrundenspiel nach dem Ende der Hinrunde (Spielbedingungen 7.2, Betreiber 18.12.2026)
 *  → Ligaleitung muss freigeben. */
export const freigabeGrundFuer = (datum: string, half: 'hin' | 'rueck') => freigabeGrund(datum, half, GRENZEN);
const warumFreigabe = (v: Pick<Verlegung, 'match_key' | 'new_date'>) => {
  const b = alleBegegnungen27().find(x => x.key === v.match_key);
  const g = v.new_date && b ? freigabeGrundFuer(v.new_date, b.half) : null;
  return freigabeText(g ?? 'nach_saison', GRENZEN);
};

function db() {
  if (!supabaseAdmin) throw new Error('Server-Datenbank ist nicht konfiguriert.');
  return supabaseAdmin;
}

// Kapitän + Co-Captain mit Recht 'verlegung' (Migration 0062).
const tcsVon = (teamId: string) => tcEmpfaenger(teamId, 'verlegung');
async function ligaleitung(): Promise<string[]> {
  const { data } = await db().from('profiles').select('id').in('role', ['league_admin', 'super_admin']);
  return ((data ?? []) as { id: string }[]).map(p => p.id);
}
async function melde(an: string[], ohne: string, n: { titel: string; text: string; url: string }) {
  const ids = [...new Set(an)].filter(id => id !== ohne);
  if (!ids.length) return;
  await db().from('notifications').insert(ids.map(id => ({
    recipient_user_id: id, type: 'match_reschedule', title: n.titel, message: n.text, short_text: n.text,
    related_entity_type: 'match_reschedules', action_url: n.url,
  })));
}

const darfFuerTeam = (u: ServerUser, b: Begegnung27) =>
  hatTcRechtServer(u, b.home, 'verlegung') || hatTcRechtServer(u, b.away, 'verlegung');
/** Kapitän/Co-Captain (Verlegung) GENAU dieses Teams — ohne Ligaleitungs-Sonderrecht. */
const tcDes = (u: ServerUser, teamId: string) => u.teamId === teamId && (u.role === 'team_captain' || u.coRechte.includes('verlegung'));

export async function ladeVerlegungen(u: ServerUser): Promise<Verlegung[]> {
  let q = db().from('match_reschedules').select(SPALTEN).eq('season_id', NEUE_SAISON.id).order('created_at', { ascending: false }).limit(200);
  if (!isAdminUser(u)) {
    if (!u.teamId) return [];
    q = q.or(`home_team_id.eq.${u.teamId},away_team_id.eq.${u.teamId}`);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Verlegung[];
}

/** Öffentlich: Begegnungen mit laufender Anfrage (nur die Kennung, für den Hinweis im Spielplan). */
export async function offeneVerlegungsKeys(): Promise<string[]> {
  if (!supabaseAdmin) return [];
  const { data } = await supabaseAdmin.from('match_reschedules').select('match_key').eq('season_id', NEUE_SAISON.id).eq('kind', 'verlegung').in('status', ['offen', 'freigabe']);
  return ((data ?? []) as { match_key: string }[]).map(r => r.match_key);
}

/**
 * `offen`: verlegen OHNE neuen Termin (Betreiber 17.12.2026, Klick-Umfrage) — der Gegner bestätigt wie sonst, danach steht
 * öffentlich „Verlegt – neuer Termin folgt“, und beide Captains werden erinnert, bis ein Termin eingetragen ist.
 */
export async function frageVerlegungAn(u: ServerUser, e: { key: string; datum?: string | null; uhrzeit?: string | null; grund?: string | null; offen?: boolean; abgesprochen?: boolean }): Promise<Verlegung> {
  const b = alleBegegnungen27().find(x => x.key === e.key);
  if (!b) throw new Error('Unbekannte Begegnung.');
  if (!darfFuerTeam(u, b)) throw new Error('Verlegen dürfen nur die Teamcaptains der beiden Teams.');
  // Pflicht-Häkchen (Betreiber 19.12.2026): erst persönlich absprechen, dann anfragen. Ligaleitung ausgenommen.
  if (!e.abgesprochen && !isAdminUser(u)) throw new Error('Bitte sprich zuerst persönlich mit dem Kapitän des Gegners und hake das im Formular an.');
  const offen = !!e.offen;
  if (offen && b.terminOffen) throw new Error('Das Spiel ist schon verlegt – trag einfach den neuen Termin ein, sobald er feststeht.');
  if (!offen && !/^\d{4}-\d{2}-\d{2}$/.test(e.datum ?? '')) throw new Error('Bitte ein Datum wählen – oder „Neuer Termin steht noch nicht fest“ ankreuzen.');
  const datum = offen ? null : e.datum!;
  if (datum && datum < heute()) throw new Error('Der neue Termin liegt in der Vergangenheit.');
  const zeit = !offen && e.uhrzeit && /^[0-2]\d:[0-5]\d$/.test(e.uhrzeit) ? e.uhrzeit : null;
  if (datum && b.termin && b.termin.datum === datum && (b.termin.uhrzeit ?? null) === zeit) throw new Error('Das ist schon der aktuelle Termin.');
  const team = isAdminUser(u) && u.teamId !== b.home && u.teamId !== b.away ? b.home : u.teamId!;
  const { data, error } = await db().from('match_reschedules').insert({
    season_id: NEUE_SAISON.id, match_key: b.key, home_team_id: b.home, away_team_id: b.away,
    old_date: b.termin?.datum ?? null, old_time: b.termin?.uhrzeit ?? null,
    new_date: datum, new_time: zeit, reason: (e.grund ?? '').trim().slice(0, 200) || null,
    requested_team: team, requested_by: u.id, needs_admin: datum ? !!freigabeGrundFuer(datum, b.half) : false,
  }).select(SPALTEN).single();
  if (error) throw new Error(/eine_offene/.test(error.message) ? 'Für dieses Spiel läuft schon eine Anfrage.'
    : /new_date|datum_check/.test(error.message) ? 'Verlegen ohne Termin ist noch nicht freigeschaltet (Migration 0087 fehlt) – bitte der Ligaleitung Bescheid geben.' : error.message);
  const v = data as Verlegung;
  const gegner = team === b.home ? b.away : b.home;
  await melde(await tcsVon(gegner), u.id, {
    titel: 'Verlegung angefragt',
    text: `${team27(team)?.name} möchte verlegen – ${verlegungText(v)}${v.reason ? ` („${v.reason}“)` : ''}. Bitte bestätigen oder ablehnen.${v.old_date ? ' Bis dahin gilt der alte Termin.' : ''}`,
    url: '/mein-team/spielplan#werkzeuge',
  });
  // E-Mail an den Gegner (erreicht auch Kapitäne ohne Push) und, wenn es schon weniger als 48 h sind, gleich die Ligaleitung.
  try { await anfrageMail(v, 'neu'); await anfragenErinnern(v.id); } catch (err) { console.error('Verlegungsanfrage: Mail/Warnung fehlgeschlagen', err); }
  return v;
}

// ── Offene Anfragen: Gegner erinnern, Ligaleitung warnen (Betreiber 19.12.2026) ─────────────────
// Rechnung in lib/verlegung-anfrage.ts. Gemerkt wird über die Glocken selbst (related_entity_id = Anfrage, Titel je Art).

const SEITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.mdudarts.de').replace(/\/+$/, '');
const TITEL_GEGNER = 'Verlegungsanfrage wartet auf dich';
const TITEL_LIGA = 'Verlegung noch nicht bestätigt';

/** Mail an die Kapitäne des Gegners (Recht „verlegung“). Gesendet wird ehrlich: ohne Mail-Dienst steht es als übersprungen im Protokoll. */
async function anfrageMail(v: Verlegung, art: 'neu' | 'erinnerung'): Promise<number> {
  const gegner = v.requested_team === v.home_team_id ? v.away_team_id : v.home_team_id;
  const ids = await tcsVon(gegner);
  if (!ids.length) return 0;
  const { data } = await db().from('profiles').select('email, first_name').in('id', ids);
  let n = 0;
  for (const p of (data ?? []) as { email: string | null; first_name: string | null }[]) {
    if (!p.email) continue;
    const text = `Hallo${p.first_name ? ` ${p.first_name}` : ''},\n\n`
      + `dies ist eine automatische Nachricht der MDU-Plattform.\n\n`
      + (art === 'neu'
        ? `${team27(v.requested_team)?.name ?? v.requested_team} möchte ein Spiel verlegen und wartet auf deine Antwort:\n`
        : `Erinnerung: ${team27(v.requested_team)?.name ?? v.requested_team} möchte ein Spiel verlegen, und du hast noch nicht geantwortet:\n`)
      + `${verlegungText(v)}${v.reason ? `\nGrund: „${v.reason}“` : ''}\n\n`
      + `Bitte bestätige die Anfrage oder lehne sie ab:\n${SEITE()}/mein-team/spielplan#werkzeuge\n\n`
      + `Solange du nicht bestätigt hast, gilt der alte Termin – beide Teams müssen antreten.\n\n`
      + `Diese E-Mail wurde automatisch erzeugt.\n\nMünchner Dart Union\nwww.mdudarts.de`;
    const r = await sendTextEmail({ type: 'verlegung_anfrage', to: p.email, subject: `${art === 'neu' ? 'Verlegung angefragt' : 'Erinnerung: Verlegungsanfrage offen'}: ${paarung(v)}`, text, relatedEntityType: 'match_reschedules' });
    if (r.status === 'sent') n++;
  }
  return n;
}

/** Stündlich (Postfach-Cron) und direkt nach dem Anfragen (`nur` = diese Anfrage). */
export async function anfragenErinnern(nur?: string): Promise<{ gegner: number; liga: number }> {
  if (!supabaseAdmin) return { gegner: 0, liga: 0 };
  let q = db().from('match_reschedules').select(SPALTEN).eq('season_id', NEUE_SAISON.id).eq('kind', 'verlegung').eq('status', 'offen').not('old_date', 'is', null);
  if (nur) q = q.eq('id', nur);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const jetzt = new Date();
  let gegnerN = 0, ligaN = 0;
  for (const v of (data ?? []) as Verlegung[]) {
    const anwurf = anwurfVon(v.old_date!, v.old_time);
    if (jetzt.getTime() >= anwurf.getTime()) continue;
    const { data: schon } = await db().from('notifications').select('title, created_at').eq('related_entity_id', v.id).in('title', [TITEL_GEGNER, TITEL_LIGA]);
    const liste = (schon ?? []) as { title: string; created_at: string }[];
    const anGegner = [...new Set(liste.filter(x => x.title === TITEL_GEGNER).map(x => x.created_at.slice(0, 13)))];
    const letzte = liste.filter(x => x.title === TITEL_GEGNER).map(x => new Date(x.created_at)).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const wann = `${termin(v.old_date, v.old_time ?? '20:00')}`;
    if (gegnerFaellig(gegnerZeiten(new Date(v.created_at), v.old_date!, v.old_time), anwurf, jetzt, anGegner.length, letzte)) {
      const gegner = v.requested_team === v.home_team_id ? v.away_team_id : v.home_team_id;
      const an = await tcsVon(gegner);
      if (an.length) {
        const text = `${team27(v.requested_team)?.name} wartet auf deine Antwort – ${verlegungText(v)}. Bitte bestätigen oder ablehnen. Solange du nicht bestätigt hast, gilt der alte Termin (${wann}).`;
        await db().from('notifications').insert(an.map(id => ({
          recipient_user_id: id, type: 'match_reschedule', title: TITEL_GEGNER, message: text, short_text: text,
          related_entity_type: 'match_reschedules', related_entity_id: v.id, action_url: '/mein-team/spielplan#werkzeuge',
        })));
        await anfrageMail(v, 'erinnerung');
        gegnerN++;
      }
    }
    if (ligaFaellig(anwurf, jetzt) && !liste.some(x => x.title === TITEL_LIGA)) {
      const an = await ligaleitung();
      if (an.length) {
        const text = `${paarung(v)} (${wann}): ${team27(v.requested_team)?.name} hat eine Verlegung angefragt, der Gegner hat noch nicht geantwortet. Ohne Bestätigung gilt der alte Termin.`;
        await db().from('notifications').insert(an.map(id => ({
          recipient_user_id: id, type: 'match_reschedule', title: TITEL_LIGA, message: text, short_text: text,
          related_entity_type: 'match_reschedules', related_entity_id: v.id, action_url: '/admin/verlegungen',
        })));
        ligaN++;
      }
    }
  }
  return { gegner: gegnerN, liga: ligaN };
}

// ── Heimrechttausch ──────────────────────────────────────────

/** Beide Spiele einer Paarung (aktueller Plan), Hinspiel zuerst. */
export function paarSpiele(key: string): [Begegnung27, Begegnung27] | null {
  const b = alleBegegnungen27().find(x => x.key === key);
  if (!b) return null;
  const beide = alleBegegnungen27().filter(x => (x.home === b.home && x.away === b.away) || (x.home === b.away && x.away === b.home));
  if (beide.length !== 2) return null;
  const d = (x: Begegnung27) => x.termin?.datum ?? x.fri;
  beide.sort((x, y) => d(x).localeCompare(d(y)));
  return [beide[0], beide[1]];
}

async function hatSpielbericht(a: string, b: string): Promise<boolean> {
  const { data } = await db().from('match_reports').select('id')
    .eq('season_id', NEUE_SAISON.id)
    .or(`and(home_team_id.eq.${a},guest_team_id.eq.${b}),and(home_team_id.eq.${b},guest_team_id.eq.${a})`).limit(1);
  return (data ?? []).length > 0;
}

export async function frageHeimrechtAn(u: ServerUser, e: { key: string; grund?: string | null }): Promise<Verlegung> {
  const paar = paarSpiele(e.key);
  if (!paar) throw new Error('Zu dieser Begegnung gibt es kein Hin- und Rückspiel.');
  const [hin, rueck] = paar;
  if (!darfFuerTeam(u, hin)) throw new Error('Das Heimrecht tauschen dürfen nur die Teamcaptains der beiden Teams.');
  if (await hatSpielbericht(hin.home, hin.away)) throw new Error('Für diese Paarung gibt es schon einen Spielbericht – Heimrecht tauschen geht nicht mehr.');
  const { data: laufend } = await db().from('match_reschedules').select('id').eq('season_id', NEUE_SAISON.id)
    .in('match_key', [hin.key, rueck.key]).in('status', ['offen', 'freigabe', 'bestaetigt']).limit(1);
  if ((laufend ?? []).length) throw new Error('Für eines der beiden Spiele läuft schon eine Anfrage (Verlegung oder Tausch).');
  const team = isAdminUser(u) && u.teamId !== hin.home && u.teamId !== hin.away ? hin.home : u.teamId!;
  const { data, error } = await db().from('match_reschedules').insert({
    season_id: NEUE_SAISON.id, kind: 'heimrecht', match_key: hin.key, home_team_id: hin.home, away_team_id: hin.away,
    old_date: hin.termin?.datum ?? null, old_time: hin.termin?.uhrzeit ?? null, new_date: null, new_time: null,
    reason: (e.grund ?? '').trim().slice(0, 200) || null, requested_team: team, requested_by: u.id, needs_admin: false,
  }).select(SPALTEN).single();
  if (error) throw new Error(/eine_offene/.test(error.message) ? 'Für diese Paarung läuft schon eine Anfrage.' : error.message);
  const v = data as Verlegung;
  const gegner = team === hin.home ? hin.away : hin.home;
  await melde(await tcsVon(gegner), u.id, {
    titel: 'Heimrechttausch angefragt',
    text: `${team27(team)?.name} möchte das Heimrecht tauschen – ${verlegungText(v)}${v.reason ? ` („${v.reason}“)` : ''}. Bitte bestätigen oder ablehnen.`,
    url: '/mein-team/spielplan#werkzeuge',
  });
  return v;
}

/** Zusagen, Details (Aufstellung/Treffzeit/Notiz) und Aufgaben beider Teams auf die neue Kennung umhängen. */
async function kennungenTauschen(k1: string, k2: string, teams: string[]) {
  const tmp = `${k1}#tausch`;
  for (const t of ['match_availability', 'match_team_details', 'match_tasks']) {
    const tausch = async (von: string, nach: string) => {
      const r = await db().from(t).update({ match_key: nach }).eq('season_id', NEUE_SAISON.id).in('team_id', teams).eq('match_key', von);
      if (r.error && !/does not exist|schema cache/.test(r.error.message)) throw new Error(`${t}: ${r.error.message}`);
    };
    await tausch(k1, tmp); await tausch(k2, k1); await tausch(tmp, k2);
  }
}

async function uebernehmeHeimrecht(v: Verlegung, wer: string): Promise<Verlegung> {
  try {
    const paar = paarSpiele(v.match_key);
    if (!paar) throw new Error('Paarung nicht gefunden – evtl. schon getauscht.');
    const [hin, rueck] = paar;
    if (await hatSpielbericht(hin.home, hin.away)) throw new Error('Inzwischen gibt es einen Spielbericht – Tausch nicht mehr möglich.');
    const a = hin.home, b = hin.away;
    // (1) Verlegte Termine der beiden Spiele wandern mit (Schlüssel tauschen)
    const k1 = `${a}|${b}`, k2 = `${b}|${a}`;
    if (VERLEGUNGEN_2027[k1] || VERLEGUNGEN_2027[k2]) {
      await aendereJsonDatei<Record<string, unknown>>(DATEI, alt => {
        const neu = { ...alt }; const x = alt[k1], y = alt[k2];
        delete neu[k1]; delete neu[k2];
        if (x) neu[k2] = x; if (y) neu[k1] = y;
        return neu;
      }, `Heimrechttausch ${paarung(v)}: verlegte Termine wandern mit\n\nAnfrage ${v.id}.`);
    }
    // (2) Tausch eintragen → Neubau
    const sha = await aendereJsonDatei<{ a: string; b: string; am?: string }[]>(DATEI_HR, alt => [...(Array.isArray(alt) ? alt : []), { a, b, am: heute() }],
      `Heimrecht getauscht: ${paarung(v)} (Hin- und Rückspiel, Termine bleiben)\n\nBestätigt über die Seite (${wer}), Anfrage ${v.id}.`);
    // (3) Zusagen & Co. umhängen
    await kennungenTauschen(hin.key, rueck.key, [a, b]);
    return await setze(v.id, { status: 'uebernommen', applied_at: new Date().toISOString(), applied_commit: sha, note: null }, ['bestaetigt']);
  } catch (e) {
    return await setze(v.id, { note: `Noch nicht übernommen: ${(e as Error).message}` }, ['bestaetigt']);
  }
}

async function lade(id: string): Promise<Verlegung> {
  const { data, error } = await db().from('match_reschedules').select(SPALTEN).eq('id', id).maybeSingle();
  if (error || !data) throw new Error('Anfrage nicht gefunden.');
  return data as Verlegung;
}
async function setze(id: string, werte: Record<string, unknown>, nurWenn: VerlegungStatus[]): Promise<Verlegung> {
  const { data, error } = await db().from('match_reschedules').update(werte).eq('id', id).in('status', nurWenn).select(SPALTEN).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Die Anfrage wurde inzwischen schon bearbeitet.');
  return data as Verlegung;
}

/** Neuen Termin in verlegungen-2027.json schreiben (ein Commit → Neubau). */
async function uebernehmen(v: Verlegung, wer: string, opt: { zusagen?: boolean } = {}): Promise<Verlegung> {
  try {
    const b = alleBegegnungen27().find(x => x.key === v.match_key);
    const eintrag = v.new_date
      ? { datum: v.new_date, ...(v.new_time ? { uhrzeit: v.new_time } : {}), am: heute() }
      : { offen: true, alt: v.old_date ?? b?.fri ?? heute(), am: heute() };
    const sha = await aendereJsonDatei<Record<string, unknown>>(DATEI, alt => ({ ...alt, [v.match_key]: eintrag }),
      v.new_date
        ? `Spiel verlegt: ${paarung(v)} auf ${termin(v.new_date, v.new_time)}\n\nBestätigt über die Seite (${wer}), Anfrage ${v.id}.`
        : `Spiel verlegt, neuer Termin offen: ${paarung(v)} (war ${termin(v.old_date, v.old_time)})\n\nBestätigt über die Seite (${wer}), Anfrage ${v.id}.`);
    const neu = await setze(v.id, { status: 'uebernommen', applied_at: new Date().toISOString(), applied_commit: sha, note: null }, ['bestaetigt']);
    // Nachholtermin für ein Spiel „Verlegt – neuer Termin folgt“: alle mit Team Manager bekommen Bescheid (Betreiber 17.12.2026).
    if (v.new_date && b?.terminOffen) await nachholterminMelden(v).catch(() => {});
    if (opt.zusagen === false) { /* Ligaleitung direkt: Zusagen bleiben, nur die Kapitäne bekommen Bescheid */ }
    else if (nurUhrzeit(v)) await uhrzeitMelden(v).catch(() => {});
    else await zusagenZuruecksetzen(v).catch(() => {});
    return neu;
  } catch (e) {
    return await setze(v.id, { note: `Noch nicht übernommen: ${(e as Error).message}` }, ['bestaetigt']);
  }
}

/**
 * Der Nachholtermin eines Spiels ohne Termin steht (Betreiber 17.12.2026): alle Konten beider Teams, deren Team den
 * Team Manager hat, bekommen Glocke + Push mit dem neuen Termin und der Bitte zuzusagen. Wer ihn eingetragen hat, nicht.
 * Zu-/Absagen gibt es keine mehr (beim Verlegen ohne Termin schon gelöscht).
 */
async function nachholterminMelden(v: Verlegung) {
  const teams = [];
  for (const t of [v.home_team_id, v.away_team_id]) if (await teamManagerAktiv(t)) teams.push(t);
  if (!teams.length) return;
  const [{ data: profile }, { data: anfrage }] = await Promise.all([
    db().from('profiles').select('id, team_id').in('team_id', teams),
    db().from('match_reschedules').select('requested_by').eq('id', v.id).maybeSingle(),
  ]);
  const von = (anfrage as { requested_by: string | null } | null)?.requested_by;
  const text = `${paarung(v)} findet am ${termin(v.new_date, v.new_time)} statt. Bitte sag zu oder ab.`;
  const glocken = ((profile ?? []) as { id: string; team_id: string }[]).filter(p => p.id !== von).map(p => ({
    recipient_user_id: p.id, type: 'match_reschedule', title: 'Nachholtermin steht', message: text, short_text: text,
    related_entity_type: 'match_reschedules', action_url: spieltagPfad(p.team_id, v.match_key),
  }));
  if (glocken.length) await db().from('notifications').insert(glocken);
}

/** Gleicher Tag, nur andere Uhrzeit? Dann bleiben die Zu-/Absagen (Betreiber, 20.11.2026). */
export const nurUhrzeit = (v: Pick<Verlegung, 'old_date' | 'new_date'>) => !!v.old_date && v.old_date === v.new_date;

/**
 * Nur die Uhrzeit ändert sich (Betreiber, 20.11.2026: „übertrieben, wenn ich nur eine halbe Stunde verlege“):
 * Zu-/Absagen BLEIBEN, alle Konten beider Teams bekommen eine kurze Info (Glocke + Push).
 */
async function uhrzeitMelden(v: Verlegung) {
  const teams = [v.home_team_id, v.away_team_id];
  const [{ data: profile }, { data: antworten }] = await Promise.all([
    db().from('profiles').select('id, player_id, team_id').in('team_id', teams),
    db().from('match_availability').select('team_id, player_id').eq('season_id', NEUE_SAISON.id).eq('match_key', v.match_key),
  ]);
  const geantwortet = new Set(((antworten ?? []) as { team_id: string; player_id: string }[]).map(z => `${z.team_id}|${z.player_id}`));
  const titel = 'Neue Anfangszeit';
  const glocken = ((profile ?? []) as { id: string; player_id: string | null; team_id: string }[]).map(p => {
    const text = `${paarung(v)} am ${tag(v.new_date!)} beginnt um ${v.new_time ?? '?'} statt ${v.old_time ?? '?'} Uhr.`
      + (p.player_id && geantwortet.has(`${p.team_id}|${p.player_id}`) ? ' Deine Zu-/Absage bleibt bestehen.' : '');
    return { recipient_user_id: p.id, type: 'match_reschedule', title: titel, message: text, short_text: text,
      related_entity_type: 'match_reschedules', action_url: spieltagPfad(p.team_id, v.match_key) };
  });
  if (glocken.length) await db().from('notifications').insert(glocken);
}

/**
 * Neuer Termin an einem ANDEREN Tag → alte Zu-/Absagen gelten nicht mehr (Betreiber, 11.11.2026, nach Hinweis eines Spielers):
 * alle Antworten der Begegnung (beide Teams) löschen und wer geantwortet hatte bekommt Glocke + Push
 * „bitte neu zu- oder absagen“. Aufstellung, Treffzeit und Aufgaben bleiben.
 */
async function zusagenZuruecksetzen(v: Verlegung) {
  const { data, error } = await db().from('match_availability').delete()
    .eq('season_id', NEUE_SAISON.id).eq('match_key', v.match_key).select('team_id, player_id');
  if (error || !data?.length) return;
  const zeilen = data as { team_id: string; player_id: string }[];
  const { data: profile } = await db().from('profiles').select('id, player_id, team_id').in('player_id', [...new Set(zeilen.map(z => z.player_id))]);
  const text = v.new_date
    ? `${paarung(v)} ist verlegt auf ${termin(v.new_date, v.new_time)}. Deine Antwort galt für den alten Termin – bitte neu zu- oder absagen.`
    : `${paarung(v)} ist verlegt, der neue Termin steht noch nicht fest. Deine Antwort galt für den alten Termin – sobald der neue feststeht, kannst du neu zu- oder absagen.`;
  const glocken = ((profile ?? []) as { id: string; player_id: string; team_id: string | null }[]).flatMap(p => {
    const z = zeilen.find(x => x.player_id === p.player_id && (!p.team_id || p.team_id === x.team_id));
    return z ? [{ recipient_user_id: p.id, type: 'match_reschedule', title: v.new_date ? 'Spiel verlegt – bitte neu zusagen' : 'Spiel verlegt – Termin folgt', message: text, short_text: text,
      related_entity_type: 'match_reschedules', action_url: spieltagPfad(z.team_id, v.match_key) }] : [];
  });
  if (glocken.length) await db().from('notifications').insert(glocken);
}

export async function beantworteVerlegung(u: ServerUser, id: string, aktion: 'bestaetigen' | 'ablehnen' | 'zurueckziehen', grund?: string | null): Promise<Verlegung> {
  const v = await lade(id);
  const gegner = v.requested_team === v.home_team_id ? v.away_team_id : v.home_team_id;
  const istAntragsteller = tcDes(u, v.requested_team);
  const istGegner = tcDes(u, gegner);
  const admin = isAdminUser(u);
  const jetzt = new Date().toISOString();

  if (aktion === 'zurueckziehen') {
    if (!istAntragsteller && !admin) throw new Error('Zurückziehen kann nur, wer angefragt hat.');
    const n = await setze(id, { status: 'zurueckgezogen', decided_at: jetzt, decided_by: u.id }, ['offen', 'freigabe']);
    await melde(await tcsVon(gegner), u.id, { titel: n.kind === 'heimrecht' ? 'Heimrechttausch zurückgezogen' : 'Verlegung zurückgezogen', text: `Anfrage zurückgezogen – ${verlegungText(n)}. Es bleibt, wie es war.`, url: '/mein-team/spielplan#werkzeuge' });
    return n;
  }
  if (!istGegner && !admin) throw new Error('Bestätigen oder ablehnen kann nur der Teamcaptain des Gegners.');
  if (aktion === 'ablehnen') {
    const n = await setze(id, { status: 'abgelehnt', decided_at: jetzt, decided_by: u.id, note: (grund ?? '').trim().slice(0, 200) || null }, ['offen']);
    await melde(await tcsVon(v.requested_team), u.id, { titel: n.kind === 'heimrecht' ? 'Heimrechttausch abgelehnt' : 'Verlegung abgelehnt', text: `${team27(gegner)?.name} hat abgelehnt – ${verlegungText(n)}${n.note ? ` („${n.note}“)` : ''}. Es bleibt, wie es war.`, url: '/mein-team/spielplan#werkzeuge' });
    return n;
  }
  // bestaetigen
  if (v.kind === 'heimrecht') {
    let n = await setze(id, { status: 'bestaetigt', decided_at: jetzt, decided_by: u.id }, ['offen']);
    n = await uebernehmeHeimrecht(n, `${team27(gegner)?.name ?? gegner} bestätigt`);
    const ok = n.status === 'uebernommen';
    await melde(await tcsVon(v.requested_team), u.id, { titel: 'Heimrechttausch bestätigt', text: `${team27(gegner)?.name} ist einverstanden – ${verlegungText(n)}.${ok ? ' Der Spielplan ist in wenigen Minuten angepasst.' : ''}`, url: '/mein-team/spielplan#werkzeuge' });
    await melde(await ligaleitung(), u.id, { titel: 'Heimrecht getauscht', text: `Zur Info – ${verlegungText(n)} (beide Teams einverstanden)${ok ? '' : ' · noch nicht übernommen, siehe Admin → Verlegungen'}.`, url: '/admin/verlegungen' });
    return n;
  }
  if (v.needs_admin) {
    const n = await setze(id, { status: 'freigabe', decided_at: jetzt, decided_by: u.id }, ['offen']);
    await melde(await ligaleitung(), u.id, { titel: 'Verlegung: Freigabe nötig', text: `Beide Teams einverstanden, aber ${warumFreigabe(n)} – ${verlegungText(n)}.`, url: '/admin/verlegungen' });
    await melde(await tcsVon(v.requested_team), u.id, { titel: 'Verlegung bestätigt', text: `${team27(gegner)?.name} ist einverstanden – ${verlegungText(n)}. Weil ${warumFreigabe(n)}, muss noch die Ligaleitung freigeben.`, url: '/mein-team/spielplan#werkzeuge' });
    return n;
  }
  let n = await setze(id, { status: 'bestaetigt', decided_at: jetzt, decided_by: u.id }, ['offen']);
  n = await uebernehmen(n, `${team27(gegner)?.name ?? gegner} bestätigt`);
  await melde(await tcsVon(v.requested_team), u.id, { titel: 'Verlegung bestätigt', text: `${team27(gegner)?.name} ist einverstanden – ${verlegungText(n)}. ${ohneTermin(n) ? 'Im Spielplan steht in wenigen Minuten „Verlegt – neuer Termin folgt“. Bitte tragt den Nachholtermin ein, sobald er feststeht.' : 'Der neue Termin steht in wenigen Minuten im Spielplan.'}`, url: '/mein-team/spielplan#werkzeuge' });
  await melde(await ligaleitung(), u.id, { titel: ohneTermin(n) ? 'Spiel verlegt – Termin offen' : 'Spiel verlegt', text: `Zur Info – ${verlegungText(n)} (beide Teams einverstanden)${n.status === 'uebernommen' ? '' : ' · noch nicht übernommen, siehe Admin → Verlegungen'}.`, url: '/admin/verlegungen' });
  return n;
}

/**
 * Ligaleitung ändert einen Termin DIREKT (Betreiber 05.12.2026, Klick-Umfrage; Anlass Spartans – Gambas „offiziell nicht mehr
 * zu verlegen“): ohne Anfrage und Gegner-Bestätigung, auch in der Vergangenheit (die Seite fragt vorher nach). Übernommen wie eine
 * Verlegung (Commit in verlegungen-2027.json), Glocke NUR an die Kapitäne beider Teams, Zu-/Absagen bleiben.
 */
export async function setzeTerminDirekt(u: ServerUser, e: { key: string; datum?: string | null; uhrzeit?: string | null; grund?: string | null; offen?: boolean }): Promise<Verlegung> {
  if (!isAdminUser(u)) throw new Error('Nur für die Ligaleitung.');
  const b = alleBegegnungen27().find(x => x.key === e.key);
  if (!b) throw new Error('Unbekannte Begegnung.');
  const offen = !!e.offen;
  if (offen && b.terminOffen) throw new Error('Das Spiel steht schon als „Termin offen“ im Plan.');
  if (!offen && !/^\d{4}-\d{2}-\d{2}$/.test(e.datum ?? '')) throw new Error('Bitte ein Datum wählen.');
  const datum = offen ? null : e.datum!;
  const zeit = !offen && e.uhrzeit && /^[0-2]\d:[0-5]\d$/.test(e.uhrzeit) ? e.uhrzeit : null;
  if (datum && b.termin && b.termin.datum === datum && (b.termin.uhrzeit ?? null) === zeit) throw new Error('Das ist schon der aktuelle Termin.');
  const jetzt = new Date().toISOString();
  const { data, error } = await db().from('match_reschedules').insert({
    season_id: NEUE_SAISON.id, match_key: b.key, home_team_id: b.home, away_team_id: b.away,
    old_date: b.termin?.datum ?? null, old_time: b.termin?.uhrzeit ?? null,
    new_date: datum, new_time: zeit, reason: (e.grund ?? '').trim().slice(0, 200) || null,
    requested_team: b.home, requested_by: u.id, needs_admin: false,
    status: 'bestaetigt', decided_at: jetzt, decided_by: u.id, admin_at: jetzt, admin_by: u.id,
  }).select(SPALTEN).single();
  if (error) throw new Error(/new_date|datum_check/.test(error.message) ? 'Termin offen geht erst nach Migration 0087.' : error.message);
  const n = await uebernehmen(data as Verlegung, 'Ligaleitung direkt', { zusagen: false });
  const kapitaene = [...await tcsVon(b.home), ...await tcsVon(b.away)];
  await melde(kapitaene, u.id, {
    titel: ohneTermin(n) ? 'Spiel verlegt – Termin offen' : 'Termin geändert',
    text: `Die Ligaleitung hat den Termin geändert – ${verlegungText(n)}${n.reason ? ` („${n.reason}“)` : ''}.${n.status === 'uebernommen' ? ' Der Spielplan ist in wenigen Minuten angepasst.' : ''}`,
    url: '/mein-team/spielplan',
  });
  return n;
}

export async function gibVerlegungFrei(u: ServerUser, id: string, aktion: 'freigeben' | 'ablehnen' | 'uebernehmen', grund?: string | null): Promise<Verlegung> {
  if (!isAdminUser(u)) throw new Error('Nur für die Ligaleitung.');
  const v = await lade(id);
  const beide = [...await tcsVon(v.home_team_id), ...await tcsVon(v.away_team_id)];
  const jetzt = new Date().toISOString();
  if (aktion === 'ablehnen') {
    const n = await setze(id, { status: 'abgelehnt', admin_at: jetzt, admin_by: u.id, note: (grund ?? '').trim().slice(0, 200) || 'Von der Ligaleitung nicht freigegeben.' }, ['offen', 'freigabe']);
    await melde(beide, u.id, { titel: 'Verlegung nicht freigegeben', text: `Die Ligaleitung hat nicht freigegeben – ${verlegungText(n)}${n.note ? ` („${n.note}“)` : ''}. Es bleibt beim bisherigen Termin.`, url: '/mein-team/spielplan#werkzeuge' });
    return n;
  }
  let n = aktion === 'freigeben'
    ? await setze(id, { status: 'bestaetigt', admin_at: jetzt, admin_by: u.id }, ['freigabe'])
    : v.status === 'bestaetigt' ? v : (() => { throw new Error('Nur bestätigte, noch nicht übernommene Anfragen.'); })();
  n = n.kind === 'heimrecht' ? await uebernehmeHeimrecht(n, 'Ligaleitung') : await uebernehmen(n, 'Ligaleitung');
  if (aktion === 'freigeben') await melde(beide, u.id, { titel: 'Verlegung freigegeben', text: `Die Ligaleitung hat freigegeben – ${verlegungText(n)}. Der neue Termin steht in wenigen Minuten im Spielplan.`, url: '/mein-team/spielplan#werkzeuge' });
  return n;
}

// ── Erinnerung „Nachholtermin fehlt“ (Betreiber 17.12.2026, Klick-Umfrage) ─────────
// Täglich aus dem Cron zusagen-mails: für jedes Spiel „verlegt – Termin offen“ eine Glocke (+ Push über 0056) an die
// Captains BEIDER Teams (Recht „verlegung“) — am Tag nach dem alten Termin, dann wöchentlich, in den letzten 10 Tagen vor dem Rundenende alle 3 Tage (seit 27.12.2026).
// Läuft gerade eine Anfrage mit neuem Termin, wird nicht erinnert. Je Spiel und Tag höchstens einmal.

export async function nachholterminErinnern(): Promise<{ gesendet: number; spiele: string[] }> {
  if (!supabaseAdmin) return { gesendet: 0, spiele: [] };
  const h = heute();
  const offene = alleBegegnungen27().filter(b => b.terminOffen);
  const faellig = offene.filter(b => erinnerungFaellig(VERLEGUNGEN_2027[b.key]?.alt || b.fri, h, b.half === 'hin' ? HINRUNDE_ENDE : SAISON_ENDE));
  if (!faellig.length) return { gesendet: 0, spiele: [] };
  const { data: laufend } = await db().from('match_reschedules').select('match_key').eq('season_id', NEUE_SAISON.id)
    .in('match_key', faellig.map(b => b.key)).in('status', ['offen', 'freigabe', 'bestaetigt']);
  const laeuft = new Set(((laufend ?? []) as { match_key: string }[]).map(r => r.match_key));
  const tagesbeginn = new Date(Date.now() - 20 * 36e5).toISOString(); // „heute schon erinnert“ (Cron läuft einmal am Tag)
  let gesendet = 0; const spiele: string[] = [];
  for (const b of faellig) {
    if (laeuft.has(b.key)) continue;
    const titel = 'Nachholtermin fehlt';
    const text = `${paarung({ home_team_id: b.home, away_team_id: b.away })} ist verlegt, aber es steht noch kein neuer Termin fest. Bitte sprecht euch ab und tragt ihn unter „Spiel verlegen“ ein.`;
    const { data: schon } = await db().from('notifications').select('id').eq('title', titel).eq('message', text).gte('created_at', tagesbeginn).limit(1);
    if ((schon ?? []).length) continue;
    const an = [...new Set([...await tcsVon(b.home), ...await tcsVon(b.away)])];
    if (!an.length) continue;
    await db().from('notifications').insert(an.map(id => ({
      recipient_user_id: id, type: 'match_reschedule', title: titel, message: text, short_text: text,
      related_entity_type: 'match_reschedules', action_url: `/mein-team/spielplan?verlegen=${encodeURIComponent(b.key)}#werkzeuge`,
    })));
    gesendet += an.length; spiele.push(b.key);
  }
  return { gesendet, spiele };
}
