import { describe, it, expect } from 'vitest';
import { RUECKRUNDE_AB, wechselErlaubt, wechselVon, datumDe, heuteBerlin } from './mannschaftswechsel';
import { LIGEN_2027, spieltage27 } from './data/saison-2027';

describe('Mannschaftswechsel', () => {
  it('Rückrundenstart passt zum Spielplan (erstes Rückrunden-Wochenende jeder Liga)', () => {
    for (const l of LIGEN_2027) {
      const rueck = spieltage27(l.code).filter(m => m.half === 'rueck').map(m => m.fri).sort();
      expect(rueck[0]).toBe(RUECKRUNDE_AB);
    }
  });
  it('vor der Rückrunde gesperrt, ab dem Freitag erlaubt', () => {
    expect(wechselErlaubt('2026-12-12')).toBe(false);
    expect(wechselErlaubt('2027-01-28')).toBe(false);
    expect(wechselErlaubt('2027-01-29')).toBe(true);
    expect(wechselErlaubt('2027-03-01')).toBe(true);
  });
  it('wechselVon ohne das Zielteam', () => {
    expect(wechselVon(['a', 'b'], 'b')).toEqual(['a']);
    expect(wechselVon(['b'], 'b')).toEqual([]);
    expect(wechselVon([], 'b')).toEqual([]);
  });
  it('Datum deutsch und Berliner Tag', () => {
    expect(datumDe('2027-01-29')).toBe('29.01.2027');
    expect(heuteBerlin(new Date('2026-12-12T23:30:00Z'))).toBe('2026-12-13');
  });
});
