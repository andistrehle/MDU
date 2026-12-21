// ============================================================
// Doppel-Statistik eines Teams — reine Rechnung (ohne DB)
// ============================================================
//
// Betreiber, 21.12.2026 (Klick-Umfrage): Team Manager → Statistiken, Reiter
// „Doppel“, und dieselbe Auswertung für den Gegner in der Gegneranalyse.
//   • Paarung = zwei Spieler, die zusammen ein Doppel gespielt haben
//     (Reihenfolge egal).
//   • häufigstes Doppel: die meisten gemeinsamen Doppel; gleich viele →
//     mehr Siege → bessere Legdifferenz.
//   • erfolgreichstes Doppel: beste Siegquote unter den Paarungen mit
//     mindestens DOPPEL_MIN gemeinsamen Doppeln; gleich → mehr Siege →
//     bessere Legdifferenz. Ohne solche Paarung gibt es keines.
//   • „nicht besetzt“ spielt kein Doppel; ein Doppel ohne zwei eingetragene
//     Spieler oder ohne Ergebnis zählt nicht.
// ============================================================

import { istNichtBesetzt } from '@/lib/nicht-besetzt';

export const DOPPEL_MIN = 3;

/** Ein gespieltes Doppel aus Sicht des Teams. */
export interface DoppelSpiel {
  /** Spieler-Kennungen (players.id, sonst „name:<Name>“) */
  a: string; b: string;
  nameA: string; nameB: string;
  /** Legs für / gegen */
  lf: number; la: number;
}

export interface DoppelPaar {
  /** beide Kennungen sortiert, mit „+“ verbunden */
  key: string;
  ids: [string, string];
  namen: [string, string];
  spiele: number; siege: number; niederlagen: number;
  lf: number; la: number;
}

export interface DoppelSpieler { id: string; name: string; spiele: number; siege: number; niederlagen: number; partner: number }

type Zeile = { side: 'home' | 'guest'; slot: number; name: string; player_id: string | null };
type Spiel = { game_type: string; home_slot: number | null; guest_slot: number | null; home_slot2?: number | null; guest_slot2?: number | null; legs_home: number | null; legs_guest: number | null };

/** Die Doppel EINER Seite aus den Zeilen eines Spielberichts. */
export function doppelAusBericht(seite: 'home' | 'guest', spieler: Zeile[], spiele: Spiel[]): DoppelSpiel[] {
  const wer = (slot: number | null | undefined) => {
    if (slot == null) return null;
    const p = spieler.find(x => x.side === seite && x.slot === slot);
    if (!p || !p.name?.trim() || istNichtBesetzt(p.name)) return null;
    return { id: p.player_id || `name:${p.name.trim()}`, name: p.name.trim() };
  };
  const out: DoppelSpiel[] = [];
  for (const g of spiele) {
    if (g.game_type !== 'double' || g.legs_home == null || g.legs_guest == null) continue;
    const x = wer(seite === 'home' ? g.home_slot : g.guest_slot), y = wer(seite === 'home' ? g.home_slot2 : g.guest_slot2);
    if (!x || !y || x.id === y.id) continue;
    out.push({ a: x.id, b: y.id, nameA: x.name, nameB: y.name, lf: seite === 'home' ? g.legs_home : g.legs_guest, la: seite === 'home' ? g.legs_guest : g.legs_home });
  }
  return out;
}

const diff = (p: DoppelPaar) => p.lf - p.la;
export const quote = (p: Pick<DoppelPaar, 'spiele' | 'siege'>) => (p.spiele ? p.siege / p.spiele : 0);

/** Alle Paarungen, häufigste zuerst. */
export function doppelPaare(spiele: DoppelSpiel[]): DoppelPaar[] {
  const m = new Map<string, DoppelPaar>();
  for (const s of spiele) {
    const vorn = s.a <= s.b;
    const ids: [string, string] = vorn ? [s.a, s.b] : [s.b, s.a];
    const key = ids.join('+');
    let p = m.get(key);
    if (!p) { p = { key, ids, namen: vorn ? [s.nameA, s.nameB] : [s.nameB, s.nameA], spiele: 0, siege: 0, niederlagen: 0, lf: 0, la: 0 }; m.set(key, p); }
    p.spiele += 1; p.lf += s.lf; p.la += s.la;
    if (s.lf > s.la) p.siege += 1; else p.niederlagen += 1;
  }
  return [...m.values()].sort((x, y) => y.spiele - x.spiele || y.siege - x.siege || diff(y) - diff(x) || x.namen.join().localeCompare(y.namen.join(), 'de'));
}

/** Die meisten gemeinsamen Doppel (erste Zeile von `doppelPaare`). */
export const haeufigstesDoppel = (paare: DoppelPaar[]): DoppelPaar | null => paare[0] ?? null;

/** Beste Siegquote ab `min` gemeinsamen Doppeln; ohne solche Paarung null. */
export function erfolgreichstesDoppel(paare: DoppelPaar[], min = DOPPEL_MIN): DoppelPaar | null {
  const k = paare.filter(p => p.spiele >= min);
  if (!k.length) return null;
  return [...k].sort((x, y) => quote(y) - quote(x) || y.siege - x.siege || diff(y) - diff(x) || y.spiele - x.spiele)[0];
}

/** Je Spieler: Doppel gespielt/gewonnen/verloren und mit wie vielen Partnern. Meiste Siege zuerst. */
export function doppelJeSpieler(spiele: DoppelSpiel[]): DoppelSpieler[] {
  const m = new Map<string, DoppelSpieler & { mit: Set<string> }>();
  for (const s of spiele) {
    for (const [id, name, partner] of [[s.a, s.nameA, s.b], [s.b, s.nameB, s.a]] as const) {
      let z = m.get(id);
      if (!z) { z = { id, name, spiele: 0, siege: 0, niederlagen: 0, partner: 0, mit: new Set() }; m.set(id, z); }
      z.spiele += 1; z.mit.add(partner); z.name = name;
      if (s.lf > s.la) z.siege += 1; else z.niederlagen += 1;
    }
  }
  return [...m.values()].map(({ mit, ...z }) => ({ ...z, partner: mit.size }))
    .sort((x, y) => y.siege - x.siege || x.niederlagen - y.niederlagen || x.name.localeCompare(y.name, 'de'));
}
