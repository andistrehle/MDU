import { describe, it, expect } from 'vitest';
import { doppelAusBericht, doppelPaare, haeufigstesDoppel, erfolgreichstesDoppel, doppelJeSpieler, type DoppelSpiel } from './doppel-statistik';

const d = (a: string, b: string, lf: number, la: number): DoppelSpiel => ({ a, b, nameA: a.toUpperCase(), nameB: b.toUpperCase(), lf, la });

describe('doppelAusBericht', () => {
  const spieler = [
    { side: 'home' as const, slot: 1, name: 'Anna', player_id: 'anna' },
    { side: 'home' as const, slot: 2, name: 'Bert', player_id: null },
    { side: 'home' as const, slot: 3, name: 'nicht besetzt', player_id: null },
    { side: 'guest' as const, slot: 1, name: 'Gabi', player_id: 'gabi' },
    { side: 'guest' as const, slot: 2, name: 'Hans', player_id: 'hans' },
  ];
  const spiele = [
    { game_type: 'single', home_slot: 1, guest_slot: 1, legs_home: 2, legs_guest: 0 },
    { game_type: 'double', home_slot: 1, home_slot2: 2, guest_slot: 1, guest_slot2: 2, legs_home: 2, legs_guest: 1 },
    { game_type: 'double', home_slot: 1, home_slot2: 2, guest_slot: 1, guest_slot2: 2, legs_home: null, legs_guest: null }, // noch kein Ergebnis
    { game_type: 'double', home_slot: 1, home_slot2: 4, guest_slot: 1, guest_slot2: 2, legs_home: 0, legs_guest: 2 },       // Platz 4 nicht eingetragen
  ];

  it('nimmt nur gespielte Doppel mit zwei eingetragenen Spielern, aus Sicht der Seite', () => {
    expect(doppelAusBericht('home', spieler, spiele)).toEqual([{ a: 'anna', b: 'name:Bert', nameA: 'Anna', nameB: 'Bert', lf: 2, la: 1 }]);
    expect(doppelAusBericht('guest', spieler, spiele)).toEqual([
      { a: 'gabi', b: 'hans', nameA: 'Gabi', nameB: 'Hans', lf: 1, la: 2 },
      { a: 'gabi', b: 'hans', nameA: 'Gabi', nameB: 'Hans', lf: 2, la: 0 },
    ]);
  });

  it('„nicht besetzt“ spielt kein Doppel', () => {
    const mit = [{ game_type: 'double', home_slot: 1, home_slot2: 3, guest_slot: 1, guest_slot2: 2, legs_home: 0, legs_guest: 2 }];
    expect(doppelAusBericht('home', spieler, mit)).toEqual([]);
  });
});

describe('Paarungen', () => {
  // a+b: 4 Doppel, 2 Siege (Legs 6:5) · a+c: 3 Doppel, 3 Siege (6:1) · c+d: 1 Doppel, 1 Sieg (2:0)
  const spiele = [
    d('a', 'b', 2, 0), d('b', 'a', 2, 1), d('a', 'b', 1, 2), d('a', 'b', 1, 2),
    d('a', 'c', 2, 0), d('c', 'a', 2, 1), d('a', 'c', 2, 0),
    d('c', 'd', 2, 0),
  ];
  const paare = doppelPaare(spiele);

  it('fasst beide Reihenfolgen zu einer Paarung zusammen, häufigste zuerst', () => {
    expect(paare.map(p => [p.key, p.spiele, p.siege, p.niederlagen, p.lf, p.la])).toEqual([
      ['a+b', 4, 2, 2, 6, 5],
      ['a+c', 3, 3, 0, 6, 1],
      ['c+d', 1, 1, 0, 2, 0],
    ]);
    expect(paare[0].namen).toEqual(['A', 'B']);
  });

  it('häufigstes Doppel = die meisten gemeinsamen Spiele', () => {
    expect(haeufigstesDoppel(paare)?.key).toBe('a+b');
    expect(haeufigstesDoppel([])).toBeNull();
  });

  it('erfolgreichstes Doppel = beste Quote ab 3 Spielen — c+d (1 von 1) zählt nicht', () => {
    expect(erfolgreichstesDoppel(paare)?.key).toBe('a+c');
  });

  it('ohne Paarung mit 3 gemeinsamen Doppeln gibt es kein erfolgreichstes', () => {
    expect(erfolgreichstesDoppel(doppelPaare([d('a', 'b', 2, 0), d('a', 'b', 2, 0), d('c', 'd', 2, 0)]))).toBeNull();
  });

  it('gleiche Quote: mehr Siege gewinnt, dann die Legdifferenz', () => {
    // x+y: 3 von 3 · v+w: 4 von 4 → v+w
    const p1 = doppelPaare([d('x', 'y', 2, 0), d('x', 'y', 2, 0), d('x', 'y', 2, 0), d('v', 'w', 2, 1), d('v', 'w', 2, 1), d('v', 'w', 2, 1), d('v', 'w', 2, 1)]);
    expect(erfolgreichstesDoppel(p1)?.key).toBe('v+w');
    // beide 3 von 3: x+y Legs 6:0, v+w Legs 6:3 → x+y
    const p2 = doppelPaare([d('v', 'w', 2, 1), d('v', 'w', 2, 1), d('v', 'w', 2, 1), d('x', 'y', 2, 0), d('x', 'y', 2, 0), d('x', 'y', 2, 0)]);
    expect(erfolgreichstesDoppel(p2)?.key).toBe('x+y');
  });

  it('je Spieler: Doppel, Siege, Niederlagen und Zahl der Partner', () => {
    // a: 7 Doppel (4 mit b: 2 S / 2 N, 3 mit c: 3 S) = 5:2, Partner b und c
    // c: 4 Doppel (3 mit a, 1 mit d) = 4:0 · b: 4 Doppel = 2:2 · d: 1 Doppel = 1:0
    expect(doppelJeSpieler(spiele).map(z => [z.id, z.spiele, z.siege, z.niederlagen, z.partner])).toEqual([
      ['a', 7, 5, 2, 2],
      ['c', 4, 4, 0, 2],
      ['b', 4, 2, 2, 1],
      ['d', 1, 1, 0, 1],
    ]);
  });
});
