import { describe, it, expect } from 'vitest';
import { pruefeEvent, kalender, startseite, nachTagen, tagText, type KalenderEintrag } from './events';

const HEUTE = '2026-12-20';
const LOKALE = ['venue-a', 'venue-b'];
const e = (id: string, art: KalenderEintrag['art'], datum: string, uhrzeit: string | null, abgesagt = false): KalenderEintrag =>
  ({ id, art, titel: id, datum, uhrzeit, ort: null, adresse: null, text: null, link: null, abgesagt });

describe('pruefeEvent', () => {
  const gut = { titel: '  Neujahrsturnier  im  Fiaker ', datum: '2027-01-02', uhrzeit: '18:00', venueId: 'venue-a' };
  it('nimmt ein Turnier in einer MDU-Spielstätte an und räumt den Titel auf', () => {
    const r = pruefeEvent(gut, HEUTE, { admin: false, lokale: LOKALE });
    expect(r).toEqual({ wert: { art: 'turnier', titel: 'Neujahrsturnier im Fiaker', beschreibung: null, datum: '2027-01-02', uhrzeit: '18:00', venue_id: 'venue-a', ort: null, link: null } });
  });
  it('heute geht, gestern nicht, mehr als ein Jahr voraus nicht', () => {
    expect('wert' in pruefeEvent({ ...gut, datum: '2026-12-20' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect(pruefeEvent({ ...gut, datum: '2026-12-19' }, HEUTE, { admin: false, lokale: LOKALE })).toEqual({ fehler: 'Das Datum liegt in der Vergangenheit.' });
    expect('wert' in pruefeEvent({ ...gut, datum: '2027-12-20' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect('fehler' in pruefeEvent({ ...gut, datum: '2027-12-21' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect('fehler' in pruefeEvent({ ...gut, datum: '2027-02-30' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
  });
  it('ohne Ligaleitung: kein MDU-Termin, kein freier Ort, keine fremde Spielstätte', () => {
    expect('fehler' in pruefeEvent({ ...gut, art: 'mdu' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect(pruefeEvent({ ...gut, venueId: null, ort: 'Irgendwo' }, HEUTE, { admin: false, lokale: LOKALE })).toEqual({ fehler: 'Bitte eine Spielstätte der MDU wählen.' });
    expect('fehler' in pruefeEvent({ ...gut, venueId: 'venue-x' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
  });
  it('Ligaleitung: MDU-Termin mit freiem Ort', () => {
    const r = pruefeEvent({ art: 'mdu', titel: 'TC-Sitzung', datum: '2027-01-15', ort: 'Vereinsheim' }, HEUTE, { admin: true, lokale: LOKALE });
    expect(r).toEqual({ wert: { art: 'mdu', titel: 'TC-Sitzung', beschreibung: null, datum: '2027-01-15', uhrzeit: null, venue_id: null, ort: 'Vereinsheim', link: null } });
    expect('fehler' in pruefeEvent({ art: 'mdu', titel: 'TC-Sitzung', datum: '2027-01-15' }, HEUTE, { admin: true, lokale: LOKALE })).toBe(true);
  });
  it('Uhrzeit und Link werden geprüft', () => {
    expect('fehler' in pruefeEvent({ ...gut, uhrzeit: '25:00' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect('fehler' in pruefeEvent({ ...gut, link: 'javascript:alert(1)' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
    expect('wert' in pruefeEvent({ ...gut, link: 'https://example.com/turnier' }, HEUTE, { admin: false, lokale: LOKALE })).toBe(true);
  });
});

describe('kalender', () => {
  it('sortiert nach Tag, Uhrzeit, dann MDU vor Turnier vor MDC — Vergangenes fällt weg', () => {
    const k = kalender([
      e('mdc1', 'mdc', '2026-12-21', '19:30'), e('alt', 'turnier', '2026-12-19', '18:00'), e('t1', 'turnier', '2026-12-21', '19:30'),
      e('ohne', 'turnier', '2026-12-21', null), e('m1', 'mdu', '2026-12-21', '19:30'), e('frueh', 'mdc', '2026-12-20', '14:00'),
    ], HEUTE);
    expect(k.map(x => x.id)).toEqual(['frueh', 'm1', 't1', 'mdc1', 'ohne']);
  });
  it('Startseite: drei Events ohne MDC, dazu der nächste MDC-Abend, der stattfindet', () => {
    const s = startseite([
      e('mdcAbgesagt', 'mdc', '2026-12-20', '19:00', true), e('mdc2', 'mdc', '2026-12-21', '19:30'),
      e('a', 'turnier', '2027-01-02', '18:00'), e('b', 'mdu', '2027-01-15', null), e('c', 'turnier', '2027-02-01', null), e('d', 'turnier', '2027-03-01', null),
    ], HEUTE);
    expect(s.events.map(x => x.id)).toEqual(['a', 'b', 'c']);
    expect(s.mdc?.id).toBe('mdc2');
  });
  it('gruppiert nach Tagen und schreibt das Jahr nur dazu, wenn es ein anderes ist', () => {
    const g = nachTagen(kalender([e('a', 'turnier', '2027-01-02', '18:00'), e('b', 'mdc', '2027-01-02', '19:00'), e('c', 'mdu', '2026-12-22', null)], HEUTE));
    expect(g.map(x => [x.datum, x.eintraege.length])).toEqual([['2026-12-22', 1], ['2027-01-02', 2]]);
    expect(tagText('2026-12-22', HEUTE)).toBe('Di 22.12.');
    expect(tagText('2027-01-02', HEUTE)).toBe('Sa 02.01.2027');
  });
});
