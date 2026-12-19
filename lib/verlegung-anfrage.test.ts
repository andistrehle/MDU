import { describe, it, expect } from 'vitest';
import { berlinZeit, anwurfVon, gegnerZeiten, gegnerFaellig, ligaFaellig } from './verlegung-anfrage';

const z = (s: string) => new Date(s);
const iso = (l: Date[]) => l.map(d => d.toISOString());

describe('Offene Verlegungsanfrage – Erinnerungen', () => {
  it('Berliner Zeit: Winter UTC+1, Sommer UTC+2', () => {
    expect(berlinZeit('2026-12-19', '20:00').toISOString()).toBe('2026-12-19T19:00:00.000Z');
    expect(berlinZeit('2027-04-09', '20:00').toISOString()).toBe('2027-04-09T18:00:00.000Z');
    expect(anwurfVon('2026-12-19', null).toISOString()).toBe('2026-12-19T19:00:00.000Z');
    expect(anwurfVon('2026-12-19', '21:00:00').toISOString()).toBe('2026-12-19T20:00:00.000Z');
  });

  it('Anfrage zwölf Tage vorher: nach 24 h, am Vortag 9 Uhr, am Spieltag 9 Uhr', () => {
    expect(iso(gegnerZeiten(z('2026-12-07T10:00:00Z'), '2026-12-19', '20:00'))).toEqual([
      '2026-12-08T10:00:00.000Z', '2026-12-18T08:00:00.000Z', '2026-12-19T08:00:00.000Z',
    ]);
  });

  it('Gambas – Alptraum: Anfrage am Vortag 15:43 → Spieltag 9 Uhr und 24 h danach, der Vortag ist schon vorbei', () => {
    expect(iso(gegnerZeiten(z('2026-12-18T14:43:00Z'), '2026-12-19', '20:00'))).toEqual([
      '2026-12-19T08:00:00.000Z', '2026-12-19T14:43:00.000Z',
    ]);
  });

  it('Anfrage drei Stunden vor Anwurf: keine Erinnerung mehr', () => {
    expect(gegnerZeiten(z('2026-12-19T16:00:00Z'), '2026-12-19', '20:00')).toEqual([]);
  });

  it('fällig, wenn mehr Zeiten vorbei sind als gesendet – aber nie zwei in 12 Stunden und nie nach Anwurf', () => {
    const zeiten = gegnerZeiten(z('2026-12-18T14:43:00Z'), '2026-12-19', '20:00');
    const anwurf = anwurfVon('2026-12-19', '20:00');
    expect(gegnerFaellig(zeiten, anwurf, z('2026-12-19T07:30:00Z'), 0, null)).toBe(false);
    expect(gegnerFaellig(zeiten, anwurf, z('2026-12-19T08:05:00Z'), 0, null)).toBe(true);
    expect(gegnerFaellig(zeiten, anwurf, z('2026-12-19T09:05:00Z'), 1, z('2026-12-19T08:05:00Z'))).toBe(false);
    // zweite Zeit 14:43 ist vorbei, die erste Erinnerung aber erst 7 h her
    expect(gegnerFaellig(zeiten, anwurf, z('2026-12-19T15:05:00Z'), 1, z('2026-12-19T08:05:00Z'))).toBe(false);
    expect(gegnerFaellig(zeiten, anwurf, z('2026-12-19T19:00:00Z'), 0, null)).toBe(false);
  });

  it('Ligaleitung: ab 48 Stunden vor Anwurf, nicht früher, nicht nach Anwurf', () => {
    const anwurf = anwurfVon('2026-12-19', '20:00'); // Sa 19:00 UTC
    expect(ligaFaellig(anwurf, z('2026-12-17T18:59:00Z'))).toBe(false);
    expect(ligaFaellig(anwurf, z('2026-12-17T19:00:00Z'))).toBe(true);
    expect(ligaFaellig(anwurf, z('2026-12-18T14:43:00Z'))).toBe(true);
    expect(ligaFaellig(anwurf, z('2026-12-19T19:00:00Z'))).toBe(false);
  });
});
