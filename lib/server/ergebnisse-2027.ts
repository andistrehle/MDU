// ============================================================
// Ergebnisse + Tabellen 2026/27 aus den Spielberichten (Server)
// ============================================================
//
// Spielberichte sind per RLS nur für die beiden Teams und die Ligaleitung
// lesbar — öffentlich angezeigt wird deshalb nur, was HIER (service_role)
// daraus gerechnet wird: Spielstand, Legs, Punkte, Bestätigt-Status — und
// seit 23.10.2026 der Bericht selbst ohne Interna (ladeBericht27, unten).
//
// Gezählt werden nur Berichte zu einer Begegnung des Spielplans 2026/27
// (Heim + Gast wie im Plan). Was nicht passt, steht in `ohneBegegnung` —
// für die Ligaleitung, nie öffentlich.
//
// Neu gerechnet wird, wenn eine Seite neu gebaut wird: Nach jedem Einreichen,
// Bestätigen, Ändern oder Löschen ruft die Oberfläche /api/match-reports/
// published auf, das die betroffenen Seiten zum Neubau markiert.
// ============================================================

import 'server-only';
import { cache } from 'react';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { NEUE_SAISON, LIGEN_2027, alleBegegnungen27, team27, type Liga27Code } from '@/lib/data/saison-2027';
import { berechneTabelle, ergebnisAusBericht, zaehlt, type Ergebnis27, type Rohbericht, type TabellenZeile } from '@/lib/tabelle-2027';
import { spieleJeTeam, berechneEinzel, rangliste, type EinzelBericht, type EinzelZeile } from '@/lib/einzelrangliste-2027';
import { bestOfFuerLiga, legsJeSpiel } from '@/lib/legs';
import { alleZeilen } from '@/lib/supabase/alle-zeilen';

export interface Ergebnisse27 {
  /** Ergebnis je Begegnung (Heim|Gast) */
  byKey: Record<string, Ergebnis27>;
  /** Berichte ohne passende Begegnung (Kennungen) */
  ohneBegegnung: string[];
}

const COLS = 'id, home_team_id, guest_team_id, spiele_home, spiele_guest, legs_home, legs_guest, status, match_date';

export const ladeErgebnisse27 = cache(async (): Promise<Ergebnisse27> => {
  const leer: Ergebnisse27 = { byKey: {}, ohneBegegnung: [] };
  if (!supabaseAdmin) return leer;
  // `forfeit` gibt es erst ab Migration 0042 — vorher ohne lesen.
  let res = await supabaseAdmin.from('match_reports').select(`${COLS}, forfeit`).eq('season_id', NEUE_SAISON.id);
  if (res.error) res = await supabaseAdmin.from('match_reports').select(COLS).eq('season_id', NEUE_SAISON.id) as typeof res;
  if (res.error || !res.data) return leer;

  const keys = new Set(alleBegegnungen27().map(b => b.key));
  const out: Ergebnisse27 = { byKey: {}, ohneBegegnung: [] };
  for (const r of res.data as unknown as (Rohbericht & { forfeit?: string | null })[]) {
    const row: Rohbericht = { ...r, forfeit: r.forfeit ?? null };
    if (!row.home_team_id || !row.guest_team_id || !zaehlt(row)) continue;
    const e = ergebnisAusBericht(row, legsJeSpiel(bestOfFuerLiga(team27(row.home_team_id)?.league)));
    if (!keys.has(e.key)) { out.ohneBegegnung.push(row.id); continue; }
    out.byKey[e.key] = e;
  }
  return out;
});

const name = (id: string) => team27(id)?.name ?? id;

export async function tabelle27(code: Liga27Code): Promise<TabellenZeile[]> {
  const liga = LIGEN_2027.find(l => l.code === code);
  if (!liga) return [];
  const { byKey } = await ladeErgebnisse27();
  const teams = new Set(liga.teams);
  const ergebnisse = Object.values(byKey).filter(e => teams.has(e.home) && teams.has(e.away));
  return berechneTabelle(liga.teams, ergebnisse, name);
}

export async function alleTabellen27(): Promise<Record<Liga27Code, TabellenZeile[]>> {
  const out = {} as Record<Liga27Code, TabellenZeile[]>;
  for (const l of LIGEN_2027) out[l.code] = await tabelle27(l.code);
  return out;
}

// ── Einzelrangliste 2026/27 ────────────────────────────────────
// Dieselben Berichte wie die Tabelle (zählend, zu einer Begegnung des Plans),
// aber mit Aufstellung, Einzelpartien und Highlights. Öffentlich gezeigt wird
// nur die Auswertung je Spieler (Name, Team, Bilanz) — wie bisher auf den
// Ranglisten, nie der Bericht selbst.

export interface Einzel27 {
  /** Rangliste je Liga (Liga des Teams beim letzten Einsatz) */
  jeLiga: Record<Liga27Code, EinzelZeile[]>;
  /** Zeile je Spieler-ID (für das Spielerprofil) */
  byPlayer: Record<string, EinzelZeile & { liga: Liga27Code }>;
  /** Begegnungen je Team in der Saison, je Liga (aus dem Spielplan) — Ausgleich bei „Alle Ligen“ */
  spieleJeTeam: Record<string, number>;
}

const planSpiele = () => spieleJeTeam(LIGEN_2027.map(l => ({ code: l.code, teams: l.teams.length, begegnungen: alleBegegnungen27().filter(b => b.liga === l.code).length })));

export const ladeEinzel27 = cache(async (): Promise<Einzel27> => {
  const leer = { jeLiga: Object.fromEntries(LIGEN_2027.map(l => [l.code, []])) as unknown as Record<Liga27Code, EinzelZeile[]>, byPlayer: {}, spieleJeTeam: planSpiele() };
  if (!supabaseAdmin) return leer;
  const { byKey } = await ladeErgebnisse27();
  const zaehlend = Object.values(byKey).filter(e => !e.wertung);
  if (!zaehlend.length) return leer;
  const ids = zaehlend.map(e => e.reportId);

  const [rep, pl, gm] = await Promise.all([
    supabaseAdmin.from('match_reports').select('id, highlights').in('id', ids),
    alleZeilen((von, bis) => supabaseAdmin!.from('match_report_players').select('report_id, side, slot, name, player_id').in('report_id', ids).order('id').range(von, bis)),
    alleZeilen((von, bis) => supabaseAdmin!.from('match_report_games').select('report_id, game_no, game_type, home_slot, guest_slot, legs_home, legs_guest').in('report_id', ids).order('id').range(von, bis)),
  ]);
  const hl = new Map(((rep.data ?? []) as { id: string; highlights: EinzelBericht['highlights'] | null }[]).map(r => [r.id, r.highlights ?? []]));
  const byRep = <T extends { report_id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) (m.get(r.report_id) ?? m.set(r.report_id, []).get(r.report_id)!).push(r);
    return m;
  };
  const players = byRep((pl.data ?? []) as (EinzelBericht['players'][number] & { report_id: string })[]);
  const games = byRep((gm.data ?? []) as (EinzelBericht['games'][number] & { report_id: string })[]);

  const berichte: EinzelBericht[] = zaehlend.map(e => ({
    id: e.reportId, homeTeam: e.home, guestTeam: e.away, bestaetigt: e.bestaetigt, datum: e.datum, begegnung: e.key,
    players: players.get(e.reportId) ?? [], games: games.get(e.reportId) ?? [], highlights: hl.get(e.reportId) ?? [],
  }));
  const alle = [...berechneEinzel(berichte).values()];
  const out: Einzel27 = { jeLiga: leer.jeLiga, byPlayer: {}, spieleJeTeam: leer.spieleJeTeam };
  for (const l of LIGEN_2027) {
    const liste = rangliste(alle.filter(z => team27(z.teamId)?.league === l.code));
    out.jeLiga[l.code] = liste;
    for (const z of liste) if (z.playerId) out.byPlayer[z.playerId] = { ...z, liga: l.code };
  }
  return out;
});

// ── Öffentlicher Spielbericht 2026/27 (/spielbericht/<heim>--<gast>) ──
// Betreiber, 23.10.2026: Jeder darf den Bericht einer Begegnung sehen, die in
// Tabelle und Rangliste zählt. Gezeigt wird nur, was zum Ergebnis gehört:
// Aufstellung (Namen), die Spiele mit Legs, Highlights, Endstand. NICHT:
// Passnummern, Teamkapitäne, Protest/Notizen, Fotos, wer eingetragen hat.

export interface Bericht27 {
  e: Ergebnis27;
  spieler: { side: 'home' | 'guest'; slot: number; name: string; playerId: string | null }[];
  spiele: { nr: number; doppel: boolean; heim: number[]; gast: number[]; legsHeim: number | null; legsGast: number | null }[];
  highlights: EinzelBericht['highlights'];
  /** Offene Korrektur-Anfrage (Migration 0061) — bis zur Bestätigung gilt der alte Stand. */
  korrekturAngefragt: boolean;
}

export const ladeBericht27 = cache(async (key: string): Promise<Bericht27 | null> => {
  if (!supabaseAdmin) return null;
  const e = (await ladeErgebnisse27()).byKey[key];
  if (!e || e.wertung) return null;
  const [rep, pl, gm, ko] = await Promise.all([
    supabaseAdmin.from('match_reports').select('highlights').eq('id', e.reportId).maybeSingle(),
    supabaseAdmin.from('match_report_players').select('side, slot, name, player_id').eq('report_id', e.reportId),
    supabaseAdmin.from('match_report_games').select('game_no, game_type, home_slot, guest_slot, home_slot2, guest_slot2, legs_home, legs_guest').eq('report_id', e.reportId).order('game_no'),
    // Fehlt Migration 0061, kommt ein Fehler zurück → kein Hinweis.
    supabaseAdmin.from('match_report_corrections').select('id').eq('report_id', e.reportId).eq('status', 'offen').limit(1),
  ]);
  type G = { game_no: number; game_type: string; home_slot: number | null; guest_slot: number | null; home_slot2: number | null; guest_slot2: number | null; legs_home: number | null; legs_guest: number | null };
  const slots = (...s: (number | null)[]) => s.filter((x): x is number => x != null);
  return {
    e,
    spieler: ((pl.data ?? []) as { side: 'home' | 'guest'; slot: number; name: string; player_id: string | null }[])
      .filter(p => p.name?.trim())
      .map(p => ({ side: p.side, slot: p.slot, name: p.name.trim(), playerId: p.player_id }))
      .sort((a, b) => a.slot - b.slot),
    spiele: ((gm.data ?? []) as G[]).map(g => ({
      nr: g.game_no, doppel: g.game_type === 'double',
      heim: slots(g.home_slot, g.home_slot2), gast: slots(g.guest_slot, g.guest_slot2),
      legsHeim: g.legs_home, legsGast: g.legs_guest,
    })),
    highlights: ((rep.data as { highlights: EinzelBericht['highlights'] | null } | null)?.highlights ?? []),
    korrekturAngefragt: !ko.error && (ko.data ?? []).length > 0,
  };
});
