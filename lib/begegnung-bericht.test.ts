import { describe, expect, it } from 'vitest';
import { begegnungFakten, bilanzen, vorlageText } from './begegnung-bericht';
import type { BegegnungDaten } from './spieltag-bericht';
import type { Ergebnis27 } from './tabelle-2027';

const e: Ergebnis27 = {
  key: 'h|g', home: 'h', away: 'g', spieleHome: 2, spieleAway: 1, legsHome: 5, legsAway: 3, ptsHome: 3, ptsAway: 0,
  abzugHome: 0, abzugAway: 0, bestaetigt: true, wertung: null, datum: '2026-11-28', reportId: 'r',
};
const d: BegegnungDaten = {
  key: 'h|g', liga: 'b1', spieltag: 3, e,
  spieler: [
    { side: 'home', slot: 1, name: 'Anton', playerId: null }, { side: 'home', slot: 2, name: 'Berta', playerId: null },
    { side: 'guest', slot: 1, name: 'Carl', playerId: null }, { side: 'guest', slot: 2, name: 'Dora', playerId: null },
  ],
  spiele: [
    { nr: 2, doppel: false, heim: [2], gast: [2], legsHeim: 1, legsGast: 2 },
    { nr: 1, doppel: false, heim: [1], gast: [1], legsHeim: 2, legsGast: 0 },
    { nr: 9, doppel: true, heim: [1, 2], gast: [1, 2], legsHeim: 2, legsGast: 1 },
    { nr: 10, doppel: false, heim: [1], gast: [2], legsHeim: null, legsGast: null },
  ],
  highlights: [
    { side: 'home', slot: 1, type: '180', value: 2 },
    { side: 'guest', slot: 2, type: 'short_leg', value: 18 },
  ],
};

describe('Einzelbericht: Fakten', () => {
  it('Bilanz je Spieler: Einzel, Legs, Doppel, Highlights', () => {
    // Anton: Spiel 1 gewonnen 2:0, Doppel gewonnen · Berta: Spiel 2 verloren 1:2, Doppel gewonnen
    expect(bilanzen(d, 'home').map(b => [b.name, b.einzelS, b.einzelN, b.legsFor, b.legsAgainst, b.doppelS, b.b180])).toEqual([
      ['Anton', 1, 0, 2, 0, 1, 2], ['Berta', 0, 1, 1, 2, 1, 0],
    ]);
    // Dora: Spiel 2 gewonnen 2:1 → vor Carl (0:1)
    expect(bilanzen(d, 'guest').map(b => [b.name, b.einzelS, b.doppelN, b.sl])).toEqual([['Dora', 1, 1, [18]], ['Carl', 0, 1, []]]);
  });
  it('Verlauf nach Spielnummer, Stand nach dem ersten Doppel, offene Spiele fehlen', () => {
    const f = begegnungFakten({ d, heim: 'Heim', gast: 'Gast', liga: 'B1 Liga', datum: e.datum, bestOf: 3 });
    expect(f.verlauf.zwischenstaende).toBe('1:0 1:1 2:1');
    expect(f.verlauf.standNachDerErstenHaelfte).toBe('2:1');
    expect(f.spiele.map(s => [s.nr, s.heim, s.legs, s.standDanach])).toEqual([[1, 'Anton', '2:0', '1:0'], [2, 'Berta', '1:2', '1:1'], [9, 'Anton / Berta', '2:1', '2:1']]);
    expect(f.ergebnis.sieger).toBe('heim');
    expect(f.spielerHeim[0]).toMatchObject({ name: 'Anton', einzel: '1:0', doppel: '1:0', '180er': 2 });
  });
  it('Tabelle: Platz vorher erst ab einem Spiel', () => {
    const z = (team: string, pos: number, sp: number, pts: number) => ({ pos, team, sp, s: 0, u: 0, n: 0, spieleFor: 0, spieleAgainst: 0, legsFor: 0, legsAgainst: 0, pts, abzug: 0, offen: 0 });
    const f = begegnungFakten({ d, heim: 'Heim', gast: 'Gast', liga: 'B1', datum: null, bestOf: 3,
      tabelleVorher: [z('g', 1, 1, 3), z('h', 2, 0, 0)], tabelleNachher: [z('h', 1, 1, 3), z('g', 2, 2, 3)] });
    expect(f.tabelle).toEqual({ heim: { platzVorher: null, platzNachher: 1, punkte: 3, spiele: 1, teams: 2 }, gast: { platzVorher: 1, platzNachher: 2, punkte: 3, spiele: 2, teams: 2 } });
  });
  it('Tabelle: Platz nur vorläufig, wenn ein Team dahinter mit weniger Spielen gleichziehen kann (Fall DC Animals, 05.12.2026)', () => {
    const z = (team: string, pos: number, sp: number, pts: number) => ({ pos, team, sp, s: 0, u: 0, n: 0, spieleFor: 0, spieleAgainst: 0, legsFor: 0, legsAgainst: 0, pts, abzug: 0, offen: 0 });
    // h = 4 Spiele/12 Pkt an der Spitze; i (Illuminati) 3 Spiele/9 Pkt — mit dem Nachholspiel 12 → vorläufig.
    // x: 2 Spiele/3 Pkt käme höchstens auf 9 → keine Gefahr. g (Gast) 4 Spiele, niemand dahinter mit weniger Spielen.
    const nachher = [z('h', 1, 4, 12), z('i', 2, 3, 9), z('g', 3, 4, 5), z('x', 4, 2, 3)];
    const f = begegnungFakten({ d, heim: 'Heim', gast: 'Gast', liga: 'A', datum: '2026-12-04', bestOf: 3, tabelleNachher: nachher, namen: id => id.toUpperCase(),
      offenesSpiel: id => (id === 'i' ? { datum: '2026-12-05', spieltag: d.spieltag - 1 } : { datum: '2026-11-14', spieltag: d.spieltag - 2 }) });
    expect(f.tabelle?.heim?.verfolgerMitWenigerSpielen?.[0].offenesSpiel).toEqual({ datum: '2026-12-05', wochentag: 'Samstag', art: 'spielt nur ein paar Tage später (kein Nachholspiel)' });
    expect(f.tabelle?.gast?.verfolgerMitWenigerSpielen?.[0].offenesSpiel?.art).toBe('Nachholspiel eines früheren Spieltags');
    expect(f.tabelle?.heim).toMatchObject({ platzNachher: 1, vorlaeufig: true, verfolgerMitWenigerSpielen: [{ team: 'I', platz: 2, punkte: 9, spiele: 3 }] });
    expect(f.tabelle?.gast).toMatchObject({ platzNachher: 3, vorlaeufig: true, verfolgerMitWenigerSpielen: [{ team: 'X', platz: 4, punkte: 3, spiele: 2 }] });
    expect(vorlageText(f).inhalt.join(' ')).toContain('steht danach vorerst auf Platz 1');
    const sicher = begegnungFakten({ d, heim: 'Heim', gast: 'Gast', liga: 'A', datum: null, bestOf: 3, tabelleNachher: [z('h', 1, 4, 12), z('i', 2, 3, 6), z('g', 3, 4, 5)] });
    expect(sicher.tabelle?.heim).not.toHaveProperty('vorlaeufig');
  });
  it('Vorlage ohne Claude nennt Sieger und Highlights', () => {
    const t = vorlageText(begegnungFakten({ d, heim: 'Heim', gast: 'Gast', liga: 'B1 Liga', datum: null, bestOf: 3 }));
    expect(t.titel).toBe('Heim gewinnt 2:1 gegen Gast');
    expect(t.inhalt).toContain('## Highlights');
    expect(t.inhalt.join(' ')).toContain('Anton: 2× 180.');
  });
});
