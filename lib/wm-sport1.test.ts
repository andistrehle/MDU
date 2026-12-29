import { describe, expect, it } from 'vitest';
import { abgleichen, nameAusSport1, sport1Lesen } from './wm-sport1';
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
  it('beendet ohne FULL_TIME: Sieger genannt, passt zum Stand, läuft nicht mehr', () => {
    const basis = { ...roh('9', 'ROUND_OF_32', '2026-12-29T14:10:00.000Z', 'Hopp, Max', 'Chisnall, Dave'), period: null, isLive: false, homeScore: 2, awayScore: 4,
      homeTeam: { id: 'h', name: 'Hopp, Max' }, awayTeam: { id: 'g', name: 'Chisnall, Dave' } };
    const lies = (x: object) => sport1Lesen(antwort([{ ...basis, ...x }]))[0];
    expect(lies({ matchInfo: { winnerTeamId: 'g' } })).toMatchObject({ fertig: true, setsA: 2, setsB: 4 });
    expect(lies({ matchInfo: { winnerTeamId: null } }).fertig).toBe(false);          // kein Sieger genannt
    expect(lies({ matchInfo: { winnerTeamId: 'h' } }).fertig).toBe(false);           // Sieger passt nicht zum Stand
    expect(lies({ matchInfo: { winnerTeamId: 'g' }, isLive: true }).fertig).toBe(false); // läuft noch
    expect(lies({ matchInfo: { winnerTeamId: 'g' }, period: 'FIRST_PERIOD' }).fertig).toBe(false);
  });
  it('wirft bei fremder Form', () => {
    expect(() => sport1Lesen({ body: {} })).toThrow();
  });
});

describe('abgleichen', () => {
  const quelle = sport1Lesen(antwort([
    roh('1', 'ROUND_OF_128', '2026-12-16T19:15:00.000Z', 'Owen, Robert', 'Cameron, David', 3, 2),
    roh('2', 'ROUND_OF_128', '2026-12-16T20:15:00.000Z', 'Littler, Luke', 'Kist, Christian', 3, 0),
    roh('3', 'ROUND_OF_64', '2026-12-20T12:45:00.000Z', 'Littler, Luke', 'Owen, Robert'),
    roh('4', 'ROUND_OF_64', '2026-12-20T13:45:00.000Z', 'TBD', 'Price, Gerwyn'),
  ]));

  const vorher = new Date('2026-12-16T23:00:00Z'); // nach den Spielen vom 16.12., vor der 2. Runde
  it('übernimmt Namen, Anpfiff des Spiels und Ergebnis; neue Paarung kommt dazu', () => {
    const db = [
      spiel('x', 'r1', 1, 'Rob Owen', 'David Cameron', '2026-12-17T20:00:00+01:00'),
      spiel('y', 'r1', 2, 'Christian Kist', 'Luke Littler', '2026-12-17T20:00:00+01:00'),
    ];
    const r = abgleichen(db, quelle, vorher);
    const x = r.aendern.find(a => a.id === 'x')!;
    expect(x.felder).toEqual({ spieler_a: 'Robert Owen', beginn: '2026-12-16T19:15:00.000Z', sets_a: 3, sets_b: 2 });
    // In der DB umgekehrt eingetragen: Heim/Gast bleiben, das Ergebnis dreht sich mit.
    const y = r.aendern.find(a => a.id === 'y')!;
    expect(y.felder).toEqual({ beginn: '2026-12-16T20:15:00.000Z', sets_a: 0, sets_b: 3 });
    expect(r.ergebnisse).toBe(2);
    expect(r.neu).toEqual([{ runde: 'r2', nr: 1, beginn: '2026-12-20T12:45:00.000Z', spieler_a: 'Luke Littler', spieler_b: 'Robert Owen', ziel: 3, sets_a: null, sets_b: null }]);
  });

  it('überschreibt ein eingetragenes Ergebnis nie, meldet aber die Abweichung', () => {
    const db = [spiel('x', 'r1', 1, 'Robert Owen', 'David Cameron', '2026-12-16T19:15:00.000Z', 3, 1)];
    const r = abgleichen(db, quelle.slice(0, 1), vorher);
    expect(r.aendern).toEqual([]);
    expect(r.ergebnisse).toBe(0);
    expect(r.abweichungen).toEqual(['Robert Owen – David Cameron: eingetragen 3:1, Sport1 3:2']);
  });

  it('läuft ein Spiel laut Sport1 schon vor der geplanten Zeit, ist sofort Tippschluss', () => {
    const jetzt = new Date('2026-12-16T19:50:00Z');
    const q = sport1Lesen(antwort([{ ...roh('2', 'ROUND_OF_128', '2026-12-16T20:15:00.000Z', 'Littler, Luke', 'Kist, Christian'), period: 'FIRST_SET', isLive: true }]));
    expect(q[0].laeuft).toBe(true);
    const db = [spiel('y', 'r1', 2, 'Luke Littler', 'Christian Kist', '2026-12-16T20:15:00.000Z')];
    expect(abgleichen(db, q, jetzt).aendern[0].felder).toEqual({ beginn: '2026-12-16T19:50:00.000Z' });
  });

  it('liefert den Zwischenstand eines laufenden Spiels in der Richtung der DB – und speichert ihn nicht', () => {
    const jetzt = new Date('2026-12-19T15:20:00Z');
    const q = sport1Lesen(antwort([{ ...roh('2', 'ROUND_OF_128', '2026-12-19T14:28:00.000Z', 'Ratajski, Krzysztof', 'Long, Jim'), period: 'FIRST_PERIOD', isLive: true, homeScore: 2, awayScore: 0 }]));
    expect([q[0].liveA, q[0].liveB, q[0].setsA, q[0].fertig]).toEqual([2, 0, null, false]);
    // In der DB steht die Paarung umgekehrt: Long – Ratajski → 0:2
    const db = [spiel('z', 'r1', 5, 'Jim Long', 'Krzysztof Ratajski', '2026-12-19T14:28:00.000Z')];
    const r = abgleichen(db, q, jetzt);
    expect(r.live).toEqual([['z', 0, 2]]);
    expect(r.aendern).toEqual([]);
    expect(r.ergebnisse).toBe(0);
  });

  it('kein Zwischenstand für fertige oder noch nicht begonnene Spiele', () => {
    const jetzt = new Date('2026-12-19T15:20:00Z');
    const q = sport1Lesen(antwort([
      { ...roh('1', 'ROUND_OF_128', '2026-12-19T13:35:00.000Z', 'Chisnall, Dave', 'Ashton, Lisa'), period: 'FULL_TIME', homeScore: 3, awayScore: 0 },
      { ...roh('3', 'ROUND_OF_128', '2026-12-19T16:00:00.000Z', 'Noppert, Danny', 'Hall, Tom'), period: 'PRE_MATCH', homeScore: 0, awayScore: 0 },
    ]));
    const db = [spiel('a', 'r1', 1, 'Dave Chisnall', 'Lisa Ashton', '2026-12-19T13:35:00.000Z'), spiel('b', 'r1', 2, 'Danny Noppert', 'Tom Hall', '2026-12-19T16:00:00.000Z')];
    expect(abgleichen(db, q, jetzt).live).toEqual([]);
  });

  it('macht ein Spiel, dessen Beginn vorbei ist, nie wieder auf', () => {
    const jetzt = new Date('2026-12-16T20:00:00Z');
    const db = [spiel('y', 'r1', 2, 'Luke Littler', 'Christian Kist', '2026-12-16T19:50:00.000Z')];
    const q = sport1Lesen(antwort([roh('2', 'ROUND_OF_128', '2026-12-16T20:15:00.000Z', 'Littler, Luke', 'Kist, Christian')]));
    expect(abgleichen(db, q, jetzt).aendern).toEqual([]);
  });
});

// Betreiber 11.12.2026: Anpfiff verschiebt sich mit dem Spiel davor (gespielt wird nacheinander auf einer Bühne).
describe('abgleichen: Anpfiff folgt dem Spiel davor', () => {
  const live = (o: object) => ({ ...o, period: 'SECOND_SET', isLive: true });
  const a = roh('1', 'ROUND_OF_128', '2026-12-11T20:15:00.000Z', 'Hopp, Max', 'Ritchie, Greg');
  const b = roh('2', 'ROUND_OF_128', '2026-12-11T21:15:00.000Z', 'Littler, Luke', 'Kist, Christian');
  const dbMit = (beginnB: string) => [
    spiel('x', 'r1', 1, 'Max Hopp', 'Greg Ritchie', '2026-12-11T20:15:00.000Z'),
    spiel('y', 'r1', 2, 'Luke Littler', 'Christian Kist', beginnB),
  ];
  const beginnVonY = (db: WmSpiel[], quelle: object[], jetzt: string) =>
    abgleichen(db, sport1Lesen(antwort(quelle)), new Date(jetzt)).aendern.find(x => x.id === 'y')?.felder.beginn;

  it('Spiel davor läuft laut Sport1 noch: Beginn wird NIE nach hinten geschoben (van Veen 13.12.2026)', () => {
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [live(a), b], '2026-12-11T21:10:00Z')).toBeUndefined();
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [live(a), b], '2026-12-11T21:14:00Z')).toBeUndefined();
  });
  it('Sport1 legt das Spiel kurz vorher später: Beginn bleibt (van Veen 13.12.2026)', () => {
    const spaeter = roh('2', 'ROUND_OF_128', '2026-12-11T21:25:00.000Z', 'Littler, Luke', 'Kist, Christian');
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [a, spaeter], '2026-12-11T20:15:00Z')).toBeUndefined();
  });
  it('Sport1 legt das Spiel lange vorher später: folgt', () => {
    const spaeter = roh('2', 'ROUND_OF_128', '2026-12-11T21:25:00.000Z', 'Littler, Luke', 'Kist, Christian');
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [a, spaeter], '2026-12-11T17:00:00Z')).toBe('2026-12-11T21:25:00.000Z');
  });
  it('Spiel davor läuft, Plan noch weit weg: bleibt', () => {
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [live(a), b], '2026-12-11T20:30:00Z')).toBeUndefined();
  });
  it('Spiel davor schon fertig: spätestens in 5 Minuten', () => {
    expect(beginnVonY(dbMit('2026-12-11T21:15:00.000Z'), [roh('1', 'ROUND_OF_128', '2026-12-11T20:15:00.000Z', 'Hopp, Max', 'Ritchie, Greg', 3, 1), b], '2026-12-11T20:50:00Z')).toBe('2026-12-11T20:55:00.000Z');
  });
  it('schon vorgezogener Beginn wandert nicht wieder nach hinten', () => {
    expect(beginnVonY(dbMit('2026-12-11T20:55:00.000Z'), [roh('1', 'ROUND_OF_128', '2026-12-11T20:15:00.000Z', 'Hopp, Max', 'Ritchie, Greg', 3, 1), b], '2026-12-11T20:52:00Z')).toBeUndefined();
  });
  it('nach einer Sitzungspause (mehr als 2 h) zählt das Spiel davor nicht', () => {
    const frueh = roh('1', 'ROUND_OF_128', '2026-12-11T13:00:00.000Z', 'Hopp, Max', 'Ritchie, Greg', 3, 1);
    const db = [spiel('x', 'r1', 1, 'Max Hopp', 'Greg Ritchie', '2026-12-11T13:00:00.000Z'), spiel('y', 'r1', 2, 'Luke Littler', 'Christian Kist', '2026-12-11T21:15:00.000Z')];
    expect(beginnVonY(db, [frueh, b], '2026-12-11T15:00:00Z')).toBeUndefined();
  });
});
