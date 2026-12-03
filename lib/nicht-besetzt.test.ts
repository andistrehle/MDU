import { describe, expect, it } from 'vitest';
import { leereSpiele, leereSpieler } from './kiosk';
import { istNichtBesetzt, kampflosAuffuellen, kampflosSeite, nichtBesetztFehler, NICHT_BESETZT } from './nicht-besetzt';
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
