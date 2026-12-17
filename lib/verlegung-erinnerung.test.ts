import { describe, it, expect } from 'vitest';
import { erinnerungFaellig } from './verlegung-erinnerung';

describe('Erinnerung „Nachholtermin fehlt“', () => {
  const alt = '2026-12-12'; // Sa 12.12., Spiel verlegt ohne Termin
  it('nicht am Spieltag selbst und nicht davor', () => {
    expect(erinnerungFaellig(alt, '2026-12-12')).toBe(false);
    expect(erinnerungFaellig(alt, '2026-12-10')).toBe(false);
  });
  it('am Tag danach, dann alle drei Tage', () => {
    expect(erinnerungFaellig(alt, '2026-12-13')).toBe(true);  // Tag 1
    expect(erinnerungFaellig(alt, '2026-12-14')).toBe(false);
    expect(erinnerungFaellig(alt, '2026-12-15')).toBe(false);
    expect(erinnerungFaellig(alt, '2026-12-16')).toBe(true);  // Tag 4
    expect(erinnerungFaellig(alt, '2026-12-19')).toBe(true);  // Tag 7
    expect(erinnerungFaellig(alt, '2026-12-20')).toBe(false);
  });
  it('über den Monatswechsel', () => {
    expect(erinnerungFaellig('2026-12-30', '2027-01-02')).toBe(false); // Tag 3
    expect(erinnerungFaellig('2026-12-30', '2027-01-03')).toBe(true);  // Tag 4
  });
});
