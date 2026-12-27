import { describe, it, expect } from 'vitest';
import { erinnerungFaellig } from './verlegung-erinnerung';

const tage = (von: string, bis: string, alt: string, ende?: string) => {
  const r: string[] = [];
  for (let t = Date.parse(von + 'T12:00:00Z'); t <= Date.parse(bis + 'T12:00:00Z'); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (erinnerungFaellig(alt, d, ende)) r.push(d);
  }
  return r;
};

describe('Erinnerung „Nachholtermin fehlt“', () => {
  const alt = '2026-12-12'; // Sa 12.12., Spiel verlegt ohne Termin
  it('nicht am Spieltag selbst und nicht davor', () => {
    expect(erinnerungFaellig(alt, '2026-12-12')).toBe(false);
    expect(erinnerungFaellig(alt, '2026-12-10')).toBe(false);
  });
  it('am Tag danach, dann einmal pro Woche', () => {
    expect(tage('2026-12-12', '2027-01-05', alt)).toEqual(['2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03']);
  });
  it('über den Monatswechsel', () => {
    expect(erinnerungFaellig('2026-12-30', '2027-01-06')).toBe(false); // Tag 7
    expect(erinnerungFaellig('2026-12-30', '2027-01-07')).toBe(true);  // Tag 8
  });
  it('in den letzten 10 Tagen vor dem Rundenende alle drei Tage', () => {
    // Illuminati – DC Animals: alter Termin Sa 19.12.2026, Hinrunde endet So 24.01.2027.
    // Wöchentlich: 20.12., 27.12., 03.01., 10.01. · Endspurt (10/7/4/1 Tag vorher): 14.01., 17.01., 20.01., 23.01.
    expect(tage('2026-12-19', '2027-01-24', '2026-12-19', '2027-01-24')).toEqual([
      '2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10', '2027-01-14', '2027-01-17', '2027-01-20', '2027-01-23',
    ]);
  });
  it('kein wöchentlicher Termin direkt vor dem Endspurt', () => {
    // alt 01.01. → wöchentlich wäre 02.01., 09.01. … Ende 20.01.: Endspurt ab 10.01.; der 09.01. (11 Tage vorher) entfällt.
    expect(tage('2027-01-01', '2027-01-20', '2027-01-01', '2027-01-20')).toEqual(['2027-01-02', '2027-01-10', '2027-01-13', '2027-01-16', '2027-01-19']);
  });
  it('nach dem Rundenende ohne Termin weiter alle drei Tage', () => {
    expect(tage('2027-01-24', '2027-01-31', '2026-12-19', '2027-01-24')).toEqual(['2027-01-26', '2027-01-29']);
  });
  it('schon im Endspurt verlegt: nie am Spieltag selbst', () => {
    expect(erinnerungFaellig('2027-01-20', '2027-01-20', '2027-01-24')).toBe(false); // 4 Tage vorher, aber Spieltag
    expect(erinnerungFaellig('2027-01-20', '2027-01-23', '2027-01-24')).toBe(true);
  });
});
