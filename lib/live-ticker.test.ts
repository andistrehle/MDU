// Tests: Live-Ticker (lib/live-ticker.ts). Regeln vom Betreiber, 11.11.2026:
// offen = noch kein Ergebnis · live = Entwurf mit Ergebnissen · beendet = eingereicht.
// Stand = gewonnene Spiele. Spieltag läuft bis 4 Uhr früh weiter (Berliner Zeit).

import { describe, expect, it } from 'vitest';
import { anfangErreicht, highlightKurz, highlightsZuordnen, laufendeSpiele, spieleVon, vorschlagSpiel, meldungText, sortiereTicker, spieltagDatum, tickerAktiv, tickerEintrag, wechselErmitteln, type TickerAnzeige, type TickerBericht, type TickerPlan } from './live-ticker';

const plan = (key: string, uhrzeit: string | null = '20:00'): TickerPlan => ({ key, liga: 'a', home: key.split('|')[0], away: key.split('|')[1], uhrzeit });
const spiel = (nr: number, h: number | null, g: number | null) => ({ nr, doppel: nr === 9 || nr === 18, heim: ['H'], gast: ['G'], legsHeim: h, legsGast: g });

describe('Status und Stand', () => {
  it('ohne Bericht: offen, 0:0', () => {
    expect(tickerEintrag(plan('a|b'), null)).toMatchObject({ status: 'offen', standHeim: 0, standGast: 0, gespielt: 0 });
  });
  it('Entwurf ohne Ergebnis: offen', () => {
    expect(tickerEintrag(plan('a|b'), { status: 'draft', spiele: [spiel(1, null, null)] }).status).toBe('offen');
  });
  it('Entwurf mit Ergebnissen: live, Stand = gewonnene Spiele, Reihenfolge nach Spielnummer', () => {
    const b: TickerBericht = { status: 'draft', spiele: [spiel(3, 0, 2), spiel(1, 2, 1), spiel(2, 2, 0), spiel(4, null, null)] };
    const e = tickerEintrag(plan('a|b'), b);
    expect(e).toMatchObject({ status: 'live', standHeim: 2, standGast: 1, gespielt: 3 });
    expect(e.spiele.map(s => s.nr)).toEqual([1, 2, 3]);
  });
  it('eingereicht: beendet, bestätigt nur bei confirmed', () => {
    expect(tickerEintrag(plan('a|b'), { status: 'submitted', spiele: [spiel(1, 2, 0)] })).toMatchObject({ status: 'beendet', bestaetigt: false });
    expect(tickerEintrag(plan('a|b'), { status: 'confirmed', spiele: [spiel(1, 2, 0)] })).toMatchObject({ status: 'beendet', bestaetigt: true });
  });
});

describe('Spieltag (Berliner Zeit, bis 4 Uhr früh)', () => {
  it('Freitag 22:00 Berliner Zeit → Freitag', () => {
    expect(spieltagDatum(new Date('2026-11-13T21:00:00Z'))).toBe('2026-11-13');
  });
  it('Samstag 00:30 Berliner Zeit → noch Freitag', () => {
    expect(spieltagDatum(new Date('2026-11-13T23:30:00Z'))).toBe('2026-11-13');
  });
  it('Samstag 04:30 Berliner Zeit → Samstag', () => {
    expect(spieltagDatum(new Date('2026-11-14T03:30:00Z'))).toBe('2026-11-14');
  });
});

describe('Reihenfolge und Aktivität', () => {
  it('live zuerst (mehr gespielt vorn), dann beendet, dann offen nach Beginn', () => {
    const e = [
      tickerEintrag(plan('o1|x', '20:30'), null),
      tickerEintrag(plan('b|x'), { status: 'submitted', spiele: [spiel(1, 2, 0)] }),
      tickerEintrag(plan('l1|x'), { status: 'draft', spiele: [spiel(1, 2, 0)] }),
      tickerEintrag(plan('o2|x', '20:00'), null),
      tickerEintrag(plan('l2|x'), { status: 'draft', spiele: [spiel(1, 2, 0), spiel(2, 0, 2)] }),
    ];
    expect(sortiereTicker(e).map(x => x.key)).toEqual(['l2|x', 'l1|x', 'b|x', 'o2|x', 'o1|x']);
  });
  it('aktiv nur, wenn irgendwo ein Ergebnis steht', () => {
    expect(tickerAktiv([tickerEintrag(plan('a|b'), null)])).toBe(false);
    expect(tickerAktiv([tickerEintrag(plan('a|b'), { status: 'draft', spiele: [spiel(1, 2, 0)] })])).toBe(true);
    expect(tickerAktiv([])).toBe(false);
  });
});

describe('Meldung bei Standänderung', () => {
  const a = (status: 'offen' | 'live' | 'beendet', h: number, g: number): TickerAnzeige => ({
    key: 'x|y', liga: 'a', home: 'x', away: 'y', uhrzeit: '20:00', status, standHeim: h, standGast: g, gespielt: h + g, bestaetigt: false, spiele: [], highlights: [],
    homeName: 'Heim', awayName: 'Gast', ligaName: 'A Liga', ligaFarbe: '#000', ort: null, wertung: false,
  });
  it('erste Abfrage oder keine Änderung: nichts', () => {
    expect(meldungText(undefined, a('live', 1, 0))).toBeNull();
    expect(meldungText(a('live', 1, 0), a('live', 1, 0))).toBeNull();
  });
  it('Start, Führung, Ausgleich, Zwischenstand, Endstand', () => {
    expect(meldungText(a('offen', 0, 0), a('live', 1, 0))).toBe("Los geht's: Heim – Gast läuft live");
    expect(meldungText(a('live', 3, 3), a('live', 3, 4))).toBe('Gast gehen bei Heim 4:3 in Führung');
    expect(meldungText(a('live', 3, 4), a('live', 4, 4))).toBe('Ausgleich: Heim 4:4 Gast');
    expect(meldungText(a('live', 5, 4), a('live', 6, 4))).toBe('Heim 6:4 Gast');
    expect(meldungText(a('live', 9, 8), a('beendet', 10, 8))).toBe('Endstand: Heim 10:8 Gast');
  });
});

describe('Highlights im Live-Ticker', () => {
  const g = (game_no: number, home_slot: number | null, guest_slot: number | null, legs: [number | null, number | null], h2: number | null = null, g2: number | null = null) =>
    ({ game_no, home_slot, guest_slot, home_slot2: h2, guest_slot2: g2, legs_home: legs[0], legs_guest: legs[1] });
  const name = (side: 'home' | 'guest', slot: number) => `${side === 'home' ? 'H' : 'G'}${slot}`;

  it('ordnet dem letzten Spiel MIT Ergebnis der Person zu (auch Doppel), ohne Spiel → null', () => {
    const spiele = [g(1, 1, 1, [2, 0]), g(5, 1, 2, [1, 2]), g(9, 3, 1, [2, 1], 1, 4), g(13, 1, 3, [null, null])];
    const h = highlightsZuordnen([
      { side: 'home', slot: 1, type: '180', value: 1 },
      { side: 'guest', slot: 2, type: 'high_finish', value: 121 },
      { side: 'guest', slot: 7, type: 'short_leg', value: 15 },
    ], spiele, name);
    expect(h.map(x => [x.name, x.spiel])).toEqual([['H1', 9], ['G2', 5], ['G7', null]]);
    expect(h[0].seite).toBe('heim');
  });

  it('gleiche Einträge bekommen verschiedene Kennungen; Unbekanntes und leere Werte fallen weg', () => {
    const h = highlightsZuordnen([
      { side: 'home', slot: 2, type: 'high_finish', value: 100 },
      { side: 'home', slot: 2, type: 'high_finish', value: 100 },
      { side: 'home', slot: 2, type: 'quatsch', value: 3 },
      { side: 'home', slot: 2, type: '171', value: null },
    ], [], name);
    expect(h.map(x => x.id)).toEqual(['home:2:high_finish:100:1', 'home:2:high_finish:100:2']);
  });

  it('Kurztext', () => {
    expect(highlightKurz({ typ: '180', wert: 1 })).toBe('🎯 180');
    expect(highlightKurz({ typ: '180', wert: 2 })).toBe('🎯 2× 180');
    expect(highlightKurz({ typ: 'high_finish', wert: 121 })).toBe('💥 High Finish 121');
    expect(highlightKurz({ typ: 'short_leg', wert: 15 })).toBe('⚡ Short Leg 15 Darts');
  });
});

describe('Highlight: festgehaltenes Spiel', () => {
  const g = (game_no: number, home_slot: number | null, legs: [number | null, number | null], home_slot2: number | null = null) =>
    ({ game_no, home_slot, guest_slot: 1, home_slot2, guest_slot2: null, legs_home: legs[0], legs_guest: legs[1] });
  const spiele = [g(2, 1, [2, 0]), g(6, 1, [0, 2]), g(9, 3, [null, null], 1), g(14, 1, [null, null])];

  it('beim Eintragen gespeichertes Spiel bleibt, auch wenn die Person später weiterspielt', () => {
    const h = highlightsZuordnen([{ side: 'home', slot: 1, type: 'high_finish', value: 100, game_no: 2 }], spiele, () => 'X');
    expect(h[0].spiel).toBe(2);
  });

  it('Spiele der Person (inkl. Doppel) und Vorschlag = erstes noch offenes (das laufende)', () => {
    expect(spieleVon(spiele, 'home', 1)).toEqual([2, 6, 9, 14]);
    // H1: 2 und 6 fertig, 9 (Doppel) offen → 9 (Betreiber 14.11.: live wird vor dem Ergebnis eingetragen)
    expect(vorschlagSpiel(spiele, 'home', 1)).toBe(9);
    expect(vorschlagSpiel(spiele, 'home', 3)).toBe(9);
    expect(vorschlagSpiel(spiele, 'home', 7)).toBeNull();
  });
});

describe('Wechsel aus den Einzeln', () => {
  const namen = {
    heim: new Map([[1, 'Anna'], [2, 'Bert'], [3, 'Clara'], [4, 'Dora'], [5, 'Emil']]),
    gast: new Map([[1, 'Xaver'], [2, 'Yvonne'], [3, 'Zora'], [4, 'Willi'], [6, 'Vera']]),
  };
  // Spielplan-Positionen wie im Bogen: Spiel 2 = H2/G2, Spiel 6 = H2/G1, Spiel 11 = H2/G4, Spiel 15 = H2/G3
  const e = (nr: number, heimPos: number, gastPos: number, heimSlot: number, gastSlot: number) => ({ nr, heimPos, gastPos, heimSlot, gastSlot });

  it('ohne Wechsel: nichts', () => {
    expect(wechselErmitteln([e(2, 2, 2, 2, 2), e(6, 2, 1, 2, 1)], namen)).toEqual([]);
  });
  it('Ersatz kommt auf Position 2, später Rückwechsel des Stammspielers', () => {
    expect(wechselErmitteln([e(2, 2, 2, 2, 2), e(6, 2, 1, 5, 1), e(11, 2, 4, 5, 4), e(15, 2, 3, 2, 3)], namen)).toEqual([
      { seite: 'heim', nr: 6, position: 2, rein: 'Emil', raus: 'Bert', rueck: false },
      { seite: 'heim', nr: 15, position: 2, rein: 'Bert', raus: 'Emil', rueck: true },
    ]);
  });
  it('Gastwechsel, auch wenn die Spiele ungeordnet kommen; leere Plätze zählen nicht', () => {
    expect(wechselErmitteln([e(15, 2, 3, 2, 6), e(3, 3, 3, 3, 3), { nr: 7, heimPos: 3, gastPos: 4, heimSlot: null, gastSlot: null }], namen)).toEqual([
      { seite: 'gast', nr: 15, position: 3, rein: 'Vera', raus: 'Zora', rueck: false },
    ]);
  });
});

describe('High Finish nur an einem Spiel mit gewonnenem Leg (Fall Jolly Pirates V – Illuminati, 14.11.2026)', () => {
  // H4 spielt 4 (0:2 verloren) und 8; HF 105 wurde mit Spiel 4 gespeichert, gewonnen hat H4 erst Spiel 8 mit 2:1.
  const g = (game_no: number, legs: [number | null, number | null]) => ({ game_no, home_slot: 4, guest_slot: 1, home_slot2: null, guest_slot2: null, legs_home: legs[0], legs_guest: legs[1] });
  const hf = [{ side: 'home' as const, slot: 4, type: 'high_finish', value: 105, game_no: 4 }];

  it('Spiel 8 schon eingetragen → das HF steht bei Spiel 8', () => {
    expect(highlightsZuordnen(hf, [g(4, [0, 2]), g(8, [2, 1])], () => 'X')[0].spiel).toBe(8);
  });
  it('Spiel 8 noch ohne Ergebnis → vorerst ohne Spiel', () => {
    expect(highlightsZuordnen(hf, [g(4, [0, 2]), g(8, [null, null])], () => 'X')[0].spiel).toBeNull();
  });
  it('180 darf auch in einem verlorenen Spiel stehen', () => {
    expect(highlightsZuordnen([{ side: 'home', slot: 4, type: '180', value: 1, game_no: 4 }], [g(4, [0, 2]), g(8, [2, 1])], () => 'X')[0].spiel).toBe(4);
  });
  it('Vorschlag: laufendes Spiel 8; alles fertig → bei HF das letzte mit gewonnenem Leg', () => {
    expect(vorschlagSpiel([g(4, [0, 2]), g(8, [null, null])], 'home', 4, 'high_finish')).toBe(8);
    expect(vorschlagSpiel([g(4, [2, 1]), g(8, [0, 2])], 'home', 4, 'high_finish')).toBe(4);
    expect(vorschlagSpiel([g(4, [2, 1]), g(8, [0, 2])], 'home', 4, '180')).toBe(8);
  });
});

describe('laufendeSpiele', () => {
  // Zwei Boards (Betreiber 20.11.2026): die ersten zwei Partien ohne Ergebnis, Reihenfolge 1–18.
  const nr = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const g = (n: number, h: number | null, x: number | null) => ({ nr: n, doppel: false, heim: [`H${n}`], gast: [`G${n}`], legsHeim: h, legsGast: x });
  it('1 und 2 fertig → 3 und 4 laufen', () => {
    const r = laufendeSpiele([g(1, 1, 2), g(2, 2, 1), g(3, null, null), g(4, null, null)], nr);
    expect(r.map(x => x.nr)).toEqual([3, 4]);
    expect(r[0].heim).toEqual(['H3']);
  });
  it('Partie 4 vor 3 fertig → 3 und 5 laufen (Belfort, 20.11.2026)', () => {
    expect(laufendeSpiele([g(1, 1, 2), g(2, 2, 1), g(4, 1, 2)], nr).map(x => x.nr)).toEqual([3, 5]);
  });
  it('1–4 und 6 fertig → 5 und 7 laufen (Ohne Jackie, 20.11.2026)', () => {
    expect(laufendeSpiele([1, 2, 3, 4, 6].map(n => g(n, 3, 0)), nr).map(x => x.nr)).toEqual([5, 7]);
  });
  it('vor dem Doppel: nur noch eine offen → nur die; dann das Doppel allein; danach wieder zwei', () => {
    const D = [9];
    expect(laufendeSpiele([1, 2, 3, 4, 5, 6, 7].map(n => g(n, 2, 1)), nr, 2, D).map(x => x.nr)).toEqual([8]);
    expect(laufendeSpiele([1, 2, 3, 4, 5, 6, 7, 8].map(n => g(n, 2, 1)), [...nr, 10, 11], 2, D).map(x => x.nr)).toEqual([9]);
    expect(laufendeSpiele(nr.map(n => g(n, 2, 1)), [...nr, 10, 11], 2, D).map(x => x.nr)).toEqual([10, 11]);
  });
  it('Doppel ohne eingetragene Spieler = Pause; mit Spielern läuft es', () => {
    const vorher = [1, 2, 3, 4, 5, 6, 7, 8].map(n => g(n, 2, 1));
    const leer = { nr: 9, doppel: true, heim: [], gast: [], legsHeim: null, legsGast: null };
    expect(laufendeSpiele([...vorher, leer], nr, 2, [9])).toEqual([{ nr: 9, doppel: true, heim: [], gast: [], pause: true }]);
    expect(laufendeSpiele(vorher, nr, 2, [9])[0].pause).toBe(true);
    const besetzt = { ...leer, heim: ['Wolf', 'Ruhland'], gast: ['Lohsi', 'Obrstar'] };
    expect(laufendeSpiele([...vorher, besetzt], nr, 2, [9])[0]).toEqual({ nr: 9, doppel: true, heim: ['Wolf', 'Ruhland'], gast: ['Lohsi', 'Obrstar'] });
  });
  it('nur noch eine offen → eine; alles gespielt → nichts; anderes Board-Zahl', () => {
    expect(laufendeSpiele([1, 2, 3, 4, 5, 6, 7, 8].map(n => g(n, 2, 1)), nr).map(x => x.nr)).toEqual([9]);
    expect(laufendeSpiele(nr.map(n => g(n, 2, 1)), nr)).toEqual([]);
    expect(laufendeSpiele([], nr, 3).map(x => x.nr)).toEqual([1, 2, 3]);
  });
});

describe('Ticker startet mit Anfangszeit + Aufstellung', () => {
  const plan = { key: 'h|g', liga: 'a', home: 'h', away: 'g', uhrzeit: '20:00' };
  const entwurf = { status: 'draft', spiele: [] };
  it('Entwurf ohne Ergebnis, begonnen → live 0:0; nicht begonnen → offen; ohne Entwurf → offen', () => {
    expect(tickerEintrag(plan, entwurf, true).status).toBe('live');
    expect(tickerEintrag(plan, entwurf, true).standHeim).toBe(0);
    expect(tickerEintrag(plan, entwurf, false).status).toBe('offen');
    expect(tickerEintrag(plan, null, true).status).toBe('offen');
  });
  it('anfangErreicht rechnet in Berliner Zeit (Winter UTC+1)', () => {
    expect(anfangErreicht('2026-11-21', '20:30', new Date('2026-11-21T19:29:00Z'))).toBe(false);
    expect(anfangErreicht('2026-11-21', '20:30', new Date('2026-11-21T19:30:00Z'))).toBe(true);
    expect(anfangErreicht('2026-11-21', null, new Date('2026-11-21T19:00:00Z'))).toBe(true);
    expect(anfangErreicht('2026-11-21', '20:00', new Date('2026-11-22T01:00:00Z'))).toBe(true);
  });
});

describe('Highlight an einem Spiel, in dem die Person ausgewechselt wurde (Fall Ohne Jackie – Silberpfeile II, 04.12.2026)', () => {
  // H1 spielt 1 (1:3) und 5 (3:0); HF 123 wurde mit Spiel 10 gespeichert (laut Plan H1), dort spielte dann H5.
  const s = (game_no: number, home: number, legs: [number | null, number | null]) => ({ game_no, home_slot: home, guest_slot: 3, home_slot2: null, guest_slot2: null, legs_home: legs[0], legs_guest: legs[1] });
  const spiele = [s(1, 1, [1, 3]), s(5, 1, [3, 0]), s(10, 5, [0, 3]), s(14, 5, [null, null])];
  it('HF wandert zum letzten Spiel davor mit gewonnenem Leg', () => {
    expect(highlightsZuordnen([{ side: 'home', slot: 1, type: 'high_finish', value: 123, game_no: 10 }], spiele, () => 'X')[0].spiel).toBe(5);
  });
  it('180 wandert zum letzten fertigen Spiel davor', () => {
    expect(highlightsZuordnen([{ side: 'home', slot: 1, type: '180', value: 1, game_no: 10 }], [s(1, 1, [3, 0]), s(5, 1, [0, 3]), s(10, 5, [0, 3])], () => 'X')[0].spiel).toBe(5);
  });
  it('noch kein Spiel davor → das nächste eigene', () => {
    expect(highlightsZuordnen([{ side: 'home', slot: 5, type: '180', value: 1, game_no: 5 }], spiele, () => 'X')[0].spiel).toBe(10);
  });
});
