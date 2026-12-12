import { describe, expect, it } from 'vitest';
import { leereSpiele, leereSpieler } from './kiosk';
import { istNichtBesetzt, kampflosAuffuellen, kampflosSeite, kampflosZuruecknehmen, nichtBesetztFehler, NICHT_BESETZT } from './nicht-besetzt';
import { berechneEinzel } from './einzelrangliste-2027';

const mit = (side: 'home' | 'guest', namen: Record<number, string>) =>
  leereSpieler(side).map(p => ({ ...p, name: namen[p.slot] ?? '' }));

const heim = mit('home', { 1: 'A', 2: 'B', 3: 'C', 4: NICHT_BESETZT });
const gast = mit('guest', { 1: 'W', 2: 'X', 3: 'Y', 4: 'Z' });

describe('nicht besetzt', () => {
  it('erkennt den Platzhalter unabhängig von Groß-/Kleinschreibung', () => {
    expect(istNichtBesetzt(' Nicht besetzt ')).toBe(true);
    expect(istNichtBesetzt('Nicht')).toBe(false);
    expect(istNichtBesetzt(null)).toBe(false);
  });

  it('H4 fehlt: die vier Einzel der Position 4 (Spiele 4, 8, 13, 17) gehen kampflos 0:2 an den Gast', () => {
    const g = kampflosAuffuellen(leereSpiele(), heim, gast, 3);
    const kampflos = g.filter(x => kampflosSeite(x, heim, gast) === 'home').map(x => x.game_no);
    expect(kampflos).toEqual([4, 8, 13, 17]);
    for (const no of kampflos) expect(g.find(x => x.game_no === no)).toMatchObject({ legs_home: 0, legs_guest: 2 });
    // alle anderen bleiben offen
    expect(g.filter(x => x.legs_home != null)).toHaveLength(4);
  });

  it('La Liga (Best of 5): kampflos 0:3', () => {
    const g = kampflosAuffuellen(leereSpiele(), heim, gast, 5);
    expect(g.find(x => x.game_no === 4)).toMatchObject({ legs_home: 0, legs_guest: 3 });
  });

  it('ändert sich nichts, kommt dieselbe Liste zurück', () => {
    const g = kampflosAuffuellen(leereSpiele(), heim, gast, 3);
    expect(kampflosAuffuellen(g, heim, gast, 3)).toBe(g);
  });

  it('Nachzügler: übernimmt H5 die Position 4, ist das Spiel nicht mehr kampflos', () => {
    const h = mit('home', { 1: 'A', 2: 'B', 3: 'C', 4: NICHT_BESETZT, 5: 'E' });
    const g = leereSpiele().map(x => (x.game_no === 17 ? { ...x, home_slot: 5 } : x));
    expect(kampflosSeite(g.find(x => x.game_no === 17)!, h, gast)).toBeNull();
    expect(kampflosSeite(g.find(x => x.game_no === 13)!, h, gast)).toBe('home');
  });

  it('höchstens ein Platz je Seite, nur auf 1–4', () => {
    const zwei = mit('home', { 1: 'A', 2: 'B', 3: NICHT_BESETZT, 4: NICHT_BESETZT });
    expect(nichtBesetztFehler(leereSpiele(), zwei, gast, 3)?.text).toMatch(/höchstens ein Platz/);
    const ersatz = mit('home', { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 6: NICHT_BESETZT });
    expect(nichtBesetztFehler(leereSpiele(), ersatz, gast, 3)?.text).toMatch(/Ersatzplätze/);
  });

  it('kein Doppel mit „nicht besetzt“', () => {
    const g = kampflosAuffuellen(leereSpiele(), heim, gast, 3).map(x => (x.game_no === 9 ? { ...x, home_slot: 1, home_slot2: 4, guest_slot: 1, guest_slot2: 2 } : x));
    expect(nichtBesetztFehler(g, heim, gast, 3)).toMatchObject({ ort: 'spiel-9' });
  });

  it('ein anderes Ergebnis gegen „nicht besetzt“ wird abgelehnt, das kampflose nicht', () => {
    const falsch = leereSpiele().map(x => (x.game_no === 4 ? { ...x, legs_home: 2, legs_guest: 1 } : x));
    expect(nichtBesetztFehler(falsch, heim, gast, 3)).toMatchObject({ ort: 'spiel-4' });
    expect(nichtBesetztFehler(kampflosAuffuellen(leereSpiele(), heim, gast, 3), heim, gast, 3)).toBeNull();
  });

  it('beide Seiten „nicht besetzt“ im selben Einzel → Meldung', () => {
    const g4 = mit('guest', { 1: 'W', 2: 'X', 3: 'Y', 4: NICHT_BESETZT });
    expect(nichtBesetztFehler(leereSpiele(), heim, g4, 3)).toMatchObject({ ort: 'spiel-4' });
  });

  it('Einzelrangliste: der Gegner bekommt den Sieg (3 Punkte, 2:0 Legs), der Platzhalter taucht nicht auf', () => {
    const games = kampflosAuffuellen(leereSpiele(), heim, gast, 3).filter(x => x.game_no === 4);
    const m = berechneEinzel([{ id: 'r', homeTeam: 'h', guestTeam: 'g', bestaetigt: true, datum: '2026-12-04', players: [...heim, ...gast], games, highlights: [] }]);
    expect([...m.values()].map(z => z.name)).toEqual(['Z']);
    const z = m.get('name:g:z')!;
    expect(z).toMatchObject({ singles: 1, wins: 1, points: 3, legsWon: 2, legsLost: 0 });
    expect(z.verlauf[0].gegner).toBe(NICHT_BESETZT);
  });
});

describe('nicht besetzt verschoben oder ersetzt', () => {
  // Fall Black Storm – Dart's Vaders (12.12.2026): „nicht besetzt“ wanderte G1 → G2 → G3 → G4,
  // am Ende standen 16 Einzel 2:0 statt nur der vier von G4.
  it('wandert „nicht besetzt“ von H4 auf H3, fallen die Ergebnisse von H4 weg, die von H3 kommen dazu', () => {
    const alt = { heim, gast };
    const g4 = kampflosAuffuellen(leereSpiele(), heim, gast, 3);
    const neuHeim = mit('home', { 1: 'A', 2: 'B', 3: NICHT_BESETZT, 4: '' });
    const neu = { heim: neuHeim, gast };
    const g = kampflosAuffuellen(kampflosZuruecknehmen(g4, alt, neu, 3), neuHeim, gast, 3);
    const offen = (no: number) => g.find(x => x.game_no === no)!;
    // Position 4 (Spiele 4, 8, 13, 17) wieder offen
    for (const no of [4, 8, 13, 17]) expect(offen(no)).toMatchObject({ legs_home: null, legs_guest: null });
    // genau vier kampflose Einzel, alle für Position 3
    const kampflos = g.filter(x => x.legs_home != null);
    expect(kampflos).toHaveLength(4);
    for (const x of kampflos) expect(x.home_slot).toBe(3);
  });

  it('steht auf dem Platz jetzt ein Spieler, wird das kampflose Ergebnis geleert', () => {
    const g4 = kampflosAuffuellen(leereSpiele(), heim, gast, 3);
    const neuHeim = mit('home', { 1: 'A', 2: 'B', 3: 'C', 4: 'D' });
    const g = kampflosZuruecknehmen(g4, { heim, gast }, { heim: neuHeim, gast }, 3);
    expect(g.filter(x => x.legs_home != null)).toHaveLength(0);
  });

  it('ein von Hand anders eingetragenes Ergebnis bleibt stehen', () => {
    const g4 = kampflosAuffuellen(leereSpiele(), heim, gast, 3).map(x => (x.game_no === 4 ? { ...x, legs_home: 2, legs_guest: 1 } : x));
    const neuHeim = mit('home', { 1: 'A', 2: 'B', 3: 'C', 4: 'D' });
    const g = kampflosZuruecknehmen(g4, { heim, gast }, { heim: neuHeim, gast }, 3);
    expect(g.find(x => x.game_no === 4)).toMatchObject({ legs_home: 2, legs_guest: 1 });
  });

  it('ändert sich nichts an „nicht besetzt“, kommt dieselbe Liste zurück', () => {
    const g4 = kampflosAuffuellen(leereSpiele(), heim, gast, 3);
    const neuGast = mit('guest', { 1: 'W', 2: 'X', 3: 'Y', 4: 'Q' });
    expect(kampflosZuruecknehmen(g4, { heim, gast }, { heim, gast: neuGast }, 3)).toBe(g4);
  });
});
