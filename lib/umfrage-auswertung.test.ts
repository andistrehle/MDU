import { describe, expect, it } from 'vitest';
import { anteil, balken, mittel, prozent, stufen } from './umfrage-auswertung';

const sterne = { n: 123, werte: { '5': 81, '4': 32, '3': 6, '1': 4 } };
const skala = { n: 120, werte: { '10': 67, '9': 15, '8': 21, '7': 9, '6': 3, '5': 4, '1': 1 } };

describe('Umfrage-Auswertung', () => {
  it('Mittelwerte', () => {
    // (81·5 + 32·4 + 6·3 + 4·1) / 123 = 555 / 123 = 4,51 → 4,5
    expect(mittel(sterne)).toBe(4.5);
    // (670 + 135 + 168 + 63 + 18 + 20 + 1) / 120 = 1075 / 120 = 8,96 → 9,0
    expect(mittel(skala)).toBe(9);
    expect(mittel({ n: 3, werte: { '5': 1, nicht: 2 } })).toBe(5);
  });
  it('Anteil ohne „nutze ich nicht“', () => {
    // Spielbericht: (62 + 33) von (112 − 11) = 95/101 = 94 %
    expect(anteil({ n: 112, werte: { '5': 62, '4': 33, nicht: 11, '3': 6 } }, ['5', '4'], ['nicht'])).toBe(94);
    // Zurecht: (66 + 50) von 118 = 98 %
    expect(anteil({ n: 118, werte: { sehr: 66, meist: 50, oft_nicht: 2 } }, ['sehr', 'meist'])).toBe(98);
  });
  it('Balken in Optionsreihenfolge bzw. sortiert, fehlende = 0', () => {
    const opt = [{ wert: 'a', text: 'A' }, { wert: 'b', text: 'B' }, { wert: 'c', text: 'C' }];
    const z = { n: 10, werte: { b: 6, c: 6 } };
    expect(balken(z, opt).map(b => [b.wert, b.anzahl, b.prozent])).toEqual([['a', 0, 0], ['b', 6, 60], ['c', 6, 60]]);
    expect(balken(z, opt, true).map(b => b.wert)).toEqual(['b', 'c', 'a']);
  });
  it('Stufen und Prozent', () => {
    expect(stufen(skala, 0, 10).map(s => s.anzahl)).toEqual([0, 1, 0, 0, 0, 4, 3, 9, 21, 15, 67]);
    expect(prozent(1, 3)).toBe(33);
    expect(prozent(1, 0)).toBe(0);
  });
});
