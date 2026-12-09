import { describe, expect, it } from 'vitest';
import { abgleichen, nameAusSport1, sport1Lesen, tippschluss, type Sport1Spiel } from './wm-sport1';
import type { WmSpiel } from './wm-tipp';

const antwort = (spiele: object[]) => ({ body: { results: [{ result: { matches_json: { value: JSON.stringify(spiele) } } }] } });
const roh = (id: string, runde: string, start: string, heim: string, gast: string, h: number | null = null, g: number | null = null) => ({
  id, roundType: runde, scheduledStartTime: start, period: h == null ? 'PRE_MATCH' : 'FULL_TIME', homeScore: h, awayScore: g,
  homeTeam: { name: heim }, awayTeam: { name: gast },
});
const spiel = (id: string, runde: WmSpiel['runde'], nr: number, a: string, b: string, beginn: string | null, sa: number | null = null, sb: number | null = null): WmSpiel =>
  ({ id, runde, nr, beginn, spieler_a: a, spieler_b: b, ziel: 3, sets_a: sa, sets_b: sb });

describe('nameAusSport1', () => {
  it('dreht „Nachname, Vorname“', () => {
    expect(nameAusSport1('de Zwaan, Jeffrey')).toBe('Jeffrey de Zwaan');
    expect(nameAusSport1('Littler, Luke')).toBe('Luke Littler');
  });
  it('Platzhalter → leer', () => {
    expect(nameAusSport1('TBD')).toBe('');
    expect(nameAusSport1(null)).toBe('');
  });
});

describe('sport1Lesen', () => {
  it('liest Runde, Namen, Ergebnis nur bei FULL_TIME', () => {
    const s = sport1Lesen(antwort([
      roh('1', 'ROUND_OF_128', '2026-12-11T19:15:00.000Z', 'Cullen, Joe', 'Morris, Tommy', 3, 1),
      roh('2', 'FINAL', '2027-01-03T20:00:00.000Z', 'TBD', 'TBD'),
      roh('3', 'IRGENDWAS', '2026-12-11T19:15:00.000Z', 'A, B', 'C, D'),
    ]));
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ runde: 'r1', a: 'Joe Cullen', b: 'Tommy Morris', setsA: 3, setsB: 1, fertig: true });
    expect(s[1]).toMatchObject({ runde: 'f', a: '', b: '', fertig: false });
  });
  it('wirft bei fremder Form', () => {
    expect(() => sport1Lesen({ body: {} })).toThrow();
  });
});

describe('tippschluss', () => {
  it('= erstes Spiel derselben Session', () => {
    const q: Sport1Spiel[] = [
      { id: 'a', runde: 'r1', start: '2026-12-12T12:45:00.000Z', a: 'x', b: 'y', setsA: null, setsB: null, fertig: false },
      { id: 'b', runde: 'r1', start: '2026-12-12T15:45:00.000Z', a: 'x', b: 'y', setsA: null, setsB: null, fertig: false },
      { id: 'c', runde: 'r1', start: '2026-12-12T19:15:00.000Z', a: 'x', b: 'y', setsA: null, setsB: null, fertig: false },
      { id: 'd', runde: 'r1', start: '2026-12-12T22:15:00.000Z', a: 'x', b: 'y', setsA: null, setsB: null, fertig: false },
    ];
    const t = tippschluss(q);
    expect(t.get('b')).toBe('2026-12-12T12:45:00.000Z');
    expect(t.get('d')).toBe('2026-12-12T19:15:00.000Z');
  });
});

describe('abgleichen', () => {
  const quelle = sport1Lesen(antwort([
    roh('1', 'ROUND_OF_128', '2026-12-16T19:15:00.000Z', 'Owen, Robert', 'Cameron, David', 3, 2),
    roh('2', 'ROUND_OF_128', '2026-12-16T20:15:00.000Z', 'Littler, Luke', 'Kist, Christian', 3, 0),
    roh('3', 'ROUND_OF_64', '2026-12-20T12:45:00.000Z', 'Littler, Luke', 'Owen, Robert'),
    roh('4', 'ROUND_OF_64', '2026-12-20T13:45:00.000Z', 'TBD', 'Price, Gerwyn'),
  ]));

  it('übernimmt Namen, Session-Beginn und Ergebnis; neue Paarung kommt dazu', () => {
    const db = [
      spiel('x', 'r1', 1, 'Rob Owen', 'David Cameron', '2026-12-15T20:00:00+01:00'),
      spiel('y', 'r1', 2, 'Christian Kist', 'Luke Littler', '2026-12-16T20:00:00+01:00'),
    ];
    const r = abgleichen(db, quelle);
    const x = r.aendern.find(a => a.id === 'x')!;
    expect(x.felder).toEqual({ spieler_a: 'Robert Owen', beginn: '2026-12-16T19:15:00.000Z', sets_a: 3, sets_b: 2 });
    // In der DB umgekehrt eingetragen: Heim/Gast bleiben, das Ergebnis dreht sich mit.
    const y = r.aendern.find(a => a.id === 'y')!;
    expect(y.felder).toEqual({ beginn: '2026-12-16T19:15:00.000Z', sets_a: 0, sets_b: 3 });
    expect(r.ergebnisse).toBe(2);
    expect(r.neu).toEqual([{ runde: 'r2', nr: 1, beginn: '2026-12-20T12:45:00.000Z', spieler_a: 'Luke Littler', spieler_b: 'Robert Owen', ziel: 3, sets_a: null, sets_b: null }]);
  });

  it('überschreibt ein eingetragenes Ergebnis nie, meldet aber die Abweichung', () => {
    const db = [spiel('x', 'r1', 1, 'Robert Owen', 'David Cameron', '2026-12-16T19:15:00.000Z', 3, 1)];
    const r = abgleichen(db, quelle.slice(0, 1));
    expect(r.aendern).toEqual([]);
    expect(r.ergebnisse).toBe(0);
    expect(r.abweichungen).toEqual(['Robert Owen – David Cameron: eingetragen 3:1, Sport1 3:2']);
  });
});
