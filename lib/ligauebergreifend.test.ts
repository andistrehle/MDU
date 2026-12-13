import { describe, expect, it } from 'vitest';
import { hlRanglisteAlle, ligaVergleich } from './ligauebergreifend';
import type { EinzelZeile } from './einzelrangliste-2027';

const zeile = (o: Partial<EinzelZeile> & Pick<EinzelZeile, 'name' | 'teamId'>): EinzelZeile => ({
  key: o.name, playerId: null, singles: 0, wins: 0, losses: 0, legsWon: 0, legsLost: 0, points: 0, einsaetze: 0,
  b180: 0, b171: 0, highFinish: null, hfAnzahl: 0, slAnzahl: 0, shortLeg: null, hlPunkte: 0, hlJeBegegnung: {}, offen: 0, pos: 0, verlauf: [], ...o,
});
const LIGA: Record<string, string> = { tA: 'a', tB: 'a', tL: 'la', tM: 'la', tC: 'c' };
const ligaVon = (t: string) => LIGA[t];

describe('ligaVergleich', () => {
  it('zählt je Begegnung bei der Liga der Heimmannschaft, Bestwerte je Spieler-Liga', () => {
    const zeilen = [
      zeile({ name: 'X', teamId: 'tA', highFinish: 120, shortLeg: 15, hlJeBegegnung: { 'tA|tB': { b180: 2, b171: 0, hf: 1, sl: 1 } } }),
      zeile({ name: 'Y', teamId: 'tB', highFinish: 141, hlJeBegegnung: { 'tA|tB': { b180: 1, b171: 1, hf: 1, sl: 0 } } }),
      zeile({ name: 'Z', teamId: 'tL', shortLeg: 12, hlJeBegegnung: { 'tL|tM': { b180: 3, b171: 0, hf: 0, sl: 1 } } }),
    ];
    const v = ligaVergleich(zeilen, ['la', 'a', 'c'], ligaVon, { la: 1, a: 2, c: 0 });
    expect(v.map(x => x.liga)).toEqual(['la', 'a', 'c']);
    const a = v[1];
    expect([a.b180, a.b171, a.hf, a.sl, a.highlights]).toEqual([3, 1, 2, 1, 7]);
    expect(a.jeBegegnung).toBe(3.5);
    expect(a.besterHf).toBe(141);
    expect(a.kuerzestesSl).toBe(15);
    expect(v[0].highlights).toBe(4);
    expect(v[0].kuerzestesSl).toBe(12);
    expect(v[2].jeBegegnung).toBeNull();
    expect(v[2].highlights).toBe(0);
  });
  it('unbekannte Teams/Ligen werden übergangen', () => {
    const v = ligaVergleich([zeile({ name: 'Q', teamId: 'tQ', highFinish: 170, hlJeBegegnung: { 'tQ|tA': { b180: 5, b171: 0, hf: 0, sl: 0 } } })], ['a'], ligaVon, { a: 1 });
    expect(v[0].highlights).toBe(0);
    expect(v[0].besterHf).toBeNull();
  });
});

describe('hlRanglisteAlle', () => {
  // Begegnungen je Team: La 10, A 16, C 12 → Faktor La 16/10, A 1, C 16/12.
  const abende = { la: 10, a: 16, c: 12 };
  it('La Liga × ⅔ × 16/10, C × 16/12; Gleichstand → mehr Highlights, sonst geteilter Platz', () => {
    const r = hlRanglisteAlle([
      zeile({ name: 'La', teamId: 'tL', hlPunkte: 15, b180: 5 }),       // 15 × ⅔ × 1,6 = 16
      zeile({ name: 'A1', teamId: 'tA', hlPunkte: 16, b180: 4, hfAnzahl: 2 }), // 16, 6 Highlights
      zeile({ name: 'C', teamId: 'tC', hlPunkte: 9, b180: 3 }),          // 9 × 4/3 = 12
      zeile({ name: 'A2', teamId: 'tB', hlPunkte: 12, b180: 3 }),        // 12, 3 Highlights → mit C geteilt
      zeile({ name: 'Null', teamId: 'tA', hlPunkte: 0 }),
    ], ligaVon, abende);
    expect(r.map(p => [p.zeile.name, p.pos])).toEqual([['A1', 1], ['La', 2], ['A2', 3], ['C', 3]]);
    expect(r[1].wert).toBeCloseTo(16);
    expect(r[3].wert).toBeCloseTo(12);
  });
});
