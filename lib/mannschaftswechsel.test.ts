import { describe, it, expect } from 'vitest';
import { HINRUNDE_ENDE, RUECKRUNDE_AB, SAISON_BIS, BESTAETIGEN_AB, BESTAETIGEN_BIS, wechselPhase, bestaetigenErlaubt, wechselVon, datumDe, heuteBerlin } from './mannschaftswechsel';
import { LIGEN_2027, spieltage27, SAISON_ENDE } from './data/saison-2027';

describe('Mannschaftswechsel', () => {
  it('Daten passen zum Spielplan', () => {
    for (const l of LIGEN_2027) {
      const md = spieltage27(l.code);
      expect(md.filter(m => m.half === 'rueck').map(m => m.fri).sort()[0]).toBe(RUECKRUNDE_AB);
      expect(md.filter(m => m.half === 'hin').map(m => m.sun).sort().at(-1)).toBe(HINRUNDE_ENDE);
    }
    expect(SAISON_BIS).toBe(SAISON_ENDE);
  });
  it('Phasen: vor der Rückrunde vorgemerkt, ab Rückrundenstart zu, nach der Saison frei', () => {
    expect(wechselPhase('2026-12-12')).toBe('vorgemerkt');
    expect(wechselPhase('2027-01-28')).toBe('vorgemerkt');
    expect(wechselPhase('2027-01-29')).toBe('zu');
    expect(wechselPhase('2027-03-01')).toBe('zu');
    expect(wechselPhase('2027-05-09')).toBe('zu');
    expect(wechselPhase('2027-05-10')).toBe('frei');
  });
  it('Bestätigen nur Mo 25.01. bis Do 28.01.', () => {
    expect(BESTAETIGEN_AB).toBe('2027-01-25');
    expect(BESTAETIGEN_BIS).toBe('2027-01-28');
    expect(bestaetigenErlaubt('2027-01-24')).toBe(false);
    expect(bestaetigenErlaubt('2027-01-25')).toBe(true);
    expect(bestaetigenErlaubt('2027-01-28')).toBe(true);
    expect(bestaetigenErlaubt('2027-01-29')).toBe(false);
  });
  it('wechselVon ohne das Zielteam', () => {
    expect(wechselVon(['a', 'b'], 'b')).toEqual(['a']);
    expect(wechselVon(['b'], 'b')).toEqual([]);
  });
  it('Datum deutsch und Berliner Tag', () => {
    expect(datumDe('2027-01-29')).toBe('29.01.2027');
    expect(heuteBerlin(new Date('2026-12-12T23:30:00Z'))).toBe('2026-12-13');
  });
});
