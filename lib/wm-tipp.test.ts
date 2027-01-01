import { describe, expect, it } from 'vitest';
import { tippsFuerWertung, sichtbareTipps, punkteSpiel, tippGueltig, moeglicheErgebnisse, punkteVorab, punkteBonus, rangliste, ausschnitt, spielplanLesen, vorabSchluss, vorabOffen, vorabVerlaengert, tippOffen, deutscherSchluss, deutscherOffen, deutscherSchlussSpieler, WM_START, gruppenRangliste, besteDeutsche, spieltage, aktuellerSpieltag, vorabVollstaendig, spieltagZeilen, erinnerungFaellig, fehlendeTipps, teilnahmeGruppen, kurzName, ausgeschieden, bonusStatus, bonusZaehlung, kuerzel, kuerzelFuer, tagesStand, nachtragSchluss, nachtragOffen, nachtragFrei, NACHTRAG_BIS, type Runde, type WmBonusZeile, type WmSpiel, type WmVorab, type WmZeile } from './wm-tipp';

const spiel = (id: string, runde: WmSpiel['runde'], a: string, b: string, sa: number | null, sb: number | null, ziel = 3): WmSpiel =>
  ({ id, runde, nr: 1, beginn: null, spieler_a: a, spieler_b: b, ziel, sets_a: sa, sets_b: sb });
const vorab = (user_id: string, x: Partial<WmVorab> = {}): WmVorab =>
  ({ user_id, vf: [], hf: [], finale: [], weltmeister: null, n180: null, neun_darter: null, bester_deutscher: null, ...x });

describe('Spielpunkte', () => {
  const s = spiel('1', 'r1', 'A', 'B', 3, 1);
  it('genaues Ergebnis 5, richtiger Sieger 3, falsch 0', () => {
    expect(punkteSpiel({ sets_a: 3, sets_b: 1 }, s)).toBe(5);
    expect(punkteSpiel({ sets_a: 3, sets_b: 0 }, s)).toBe(3);
    expect(punkteSpiel({ sets_a: 3, sets_b: 2 }, s)).toBe(3);
    expect(punkteSpiel({ sets_a: 1, sets_b: 3 }, s)).toBe(0);
  });
  it('offenes Spiel gibt nichts', () => {
    expect(punkteSpiel({ sets_a: 3, sets_b: 1 }, spiel('2', 'r1', 'A', 'B', 2, 1))).toBe(0);
    expect(punkteSpiel({ sets_a: 3, sets_b: 1 }, spiel('3', 'r1', 'A', 'B', null, null))).toBe(0);
  });
  it('gültige Tipps und Knöpfe', () => {
    expect(tippGueltig(3, 2, 3)).toBe(true);
    expect(tippGueltig(3, 3, 3)).toBe(false);
    expect(tippGueltig(2, 1, 3)).toBe(false);
    expect(moeglicheErgebnisse(3)).toEqual([[3, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3]]);
  });
});

describe('Vorab und Bonus', () => {
  const plan = [
    spiel('v1', 'vf', 'Littler', 'Humphries', 5, 2, 5), spiel('v2', 'vf', 'Price', 'Clemens', 5, 4, 5),
    spiel('h1', 'hf', 'Littler', 'Price', 6, 3, 6),
    spiel('f', 'f', 'Littler', 'van Gerwen', 7, 4, 7),
  ];
  it('VF 3 je Treffer, HF 5, Finale 8, Weltmeister 15', () => {
    const v = vorab('u', { vf: ['Littler', 'Clemens', 'Aspinall'], hf: ['littler', 'Humphries'], finale: ['Littler', 'Price'], weltmeister: 'Littler' });
    // VF: Littler + Clemens = 2×3 = 6 · HF: Littler (Groß/klein egal) = 5 · Finale: Littler = 8 · WM 15 → 34
    expect(punkteVorab(v, plan)).toEqual({ hf: 5, finale: 8, weltmeister: 15, summe: 28 });
  });
  it('180er: nächster 10, Platz 2 und 3 je 5, gleicher Abstand = gleicher Platz', () => {
    const b = punkteBonus([vorab('a', { n180: 1000 }), vorab('b', { n180: 980 }), vorab('c', { n180: 1020 }), vorab('d', { n180: 900 }), vorab('e', { n180: 1100 })],
      { n180: 1000, neun_darter: true, bester_deutscher: 'Clemens' });
    // Abstände: a 0 · b 20 · c 20 · d 100 · e 100 → a Platz 1 (10), b/c Platz 2 (5), d/e Platz 4 (0)
    expect([...b].map(([k, v]) => [k, v.n180])).toEqual([['a', 10], ['b', 5], ['c', 5], ['d', 0], ['e', 0]]);
  });
  it('Neun-Darter und bester Deutscher je 5', () => {
    const b = punkteBonus([vorab('a', { neun_darter: true, bester_deutscher: 'clemens' }), vorab('b', { neun_darter: false })],
      { n180: null, neun_darter: true, bester_deutscher: 'Clemens' });
    expect(b.get('a')).toEqual({ n180: 0, neunDarter: 5, besterDeutscher: 5 });
    expect(b.get('b')).toEqual({ n180: 0, neunDarter: 0, besterDeutscher: 0 });
  });
});

describe('Rangliste', () => {
  const spiele = [spiel('1', 'r1', 'A', 'B', 3, 1), spiel('2', 'r1', 'C', 'D', 0, 3)];
  const leute = [
    { user_id: 'x', name: 'Xaver', teamId: 't1', liga: 'a' },
    { user_id: 'y', name: 'Yvonne', teamId: 't2', liga: 'a' },
    { user_id: 'z', name: 'Zenzi', teamId: 't1', liga: 'b1' },
  ];
  const tipps = [
    { user_id: 'x', spiel_id: '1', sets_a: 3, sets_b: 1 }, { user_id: 'x', spiel_id: '2', sets_a: 1, sets_b: 3 }, // 5 + 3 = 8
    { user_id: 'y', spiel_id: '1', sets_a: 3, sets_b: 0 }, { user_id: 'y', spiel_id: '2', sets_a: 0, sets_b: 3 }, // 3 + 5 = 8
    { user_id: 'z', spiel_id: '1', sets_a: 0, sets_b: 3 },                                                       // 0
  ];
  it('gleiche Punkte, gleiche Genaue, gleiche Sieger → geteilter Platz', () => {
    const r = rangliste(leute, spiele, tipps, [], { n180: null, neun_darter: null, bester_deutscher: null });
    expect(r.map(z => [z.name, z.punkte, z.platz])).toEqual([['Xaver', 8, 1], ['Yvonne', 8, 1], ['Zenzi', 0, 3]]);
  });
  it('Ausschnitt je Team vergibt die Plätze neu', () => {
    const r = rangliste(leute, spiele, tipps, [], { n180: null, neun_darter: null, bester_deutscher: null });
    expect(ausschnitt(r, z => z.teamId === 't1').map(z => [z.name, z.platz])).toEqual([['Xaver', 1], ['Zenzi', 2]]);
  });
  it('mehr genaue Ergebnisse gewinnt bei Punktgleichheit', () => {
    const t = [
      { user_id: 'x', spiel_id: '1', sets_a: 3, sets_b: 1 },                                                       // 5
      { user_id: 'y', spiel_id: '1', sets_a: 3, sets_b: 0 }, { user_id: 'y', spiel_id: '2', sets_a: 2, sets_b: 3 }, // 3 + 3 = 6
      { user_id: 'z', spiel_id: '1', sets_a: 3, sets_b: 2 }, { user_id: 'z', spiel_id: '2', sets_a: 1, sets_b: 3 }, // 3 + 3 = 6
    ];
    const r = rangliste(leute, spiele, t, [vorab('x', { neun_darter: true })], { n180: null, neun_darter: true, bester_deutscher: null });
    // x: 5 + 5 (Neun-Darter) = 10 · y 6 · z 6 (gleich in allem → geteilt)
    expect(r.map(z => [z.name, z.punkte, z.platz])).toEqual([['Xaver', 10, 1], ['Yvonne', 6, 2], ['Zenzi', 6, 2]]);
  });
});

describe('Spielplan einfügen', () => {
  it('liest Zeilen, Ziel nach Runde, zählt je Runde', () => {
    const { spiele, fehler } = spielplanLesen('# Kommentar\nr1; 11.12.2026 20:00; Luke Littler; Darius Labanauskas\nr1\t12.12.2026 13:00\tA\tB\t3\nvf; 01.01.2027 19:30; C; D');
    expect(fehler).toEqual([]);
    expect(spiele).toEqual([
      { runde: 'r1', nr: 1, beginn: '2026-12-11T20:00:00+01:00', spieler_a: 'Luke Littler', spieler_b: 'Darius Labanauskas', ziel: 3 },
      { runde: 'r1', nr: 2, beginn: '2026-12-12T13:00:00+01:00', spieler_a: 'A', spieler_b: 'B', ziel: 3 },
      { runde: 'vf', nr: 1, beginn: '2027-01-01T19:30:00+01:00', spieler_a: 'C', spieler_b: 'D', ziel: 5 },
    ]);
  });
  it('meldet Fehler mit Zeilennummer', () => {
    const { fehler } = spielplanLesen('xx; 11.12.2026; A; B\nr1; 11/12/2026; A; B\nr1; 11.12.2026; A');
    expect(fehler).toHaveLength(3);
    expect(fehler[0]).toMatch(/^Zeile 1/);
  });
});

describe('Vorab-Schluss = Anpfiff des ersten Spiels', () => {
  const sp = (beginn: string | null) => ({ beginn });
  it('nimmt das früheste Spiel', () => {
    expect(vorabSchluss([sp('2026-12-12T13:00:00Z'), sp(null), sp('2026-12-11T19:15:00Z')])).toBe('2026-12-11T19:15:00.000Z');
    expect(vorabOffen(new Date('2026-12-11T19:14:59Z'), [sp('2026-12-11T19:15:00Z')])).toBe(true);
    expect(vorabOffen(new Date('2026-12-11T19:15:00Z'), [sp('2026-12-11T19:15:00Z')])).toBe(false);
  });
  it('ohne Spielplan gilt WM_START', () => {
    expect(vorabSchluss([sp(null)])).toBe(WM_START);
  });
});

// Betreiber 11.12.2026: Vortipps verlängert bis zum Beginn des Spiels von Luke Littler (drittes Spiel des Eröffnungsabends).
// Erwartete Zeiten von Hand: Spiel 1 20:15, Spiel 2 21:15, Littler 22:15 Berliner Zeit (= 19:15/20:15/21:15 UTC).
describe('Vorab-Schluss verlängert bis zum Spiel von Luke Littler', () => {
  const s = (nr: number, beginn: string | null, a: string, b: string) => ({ nr, runde: 'r1' as const, beginn, spieler_a: a, spieler_b: b });
  const abend = [
    s(1, '2026-12-11T19:15:00Z', 'Joe Cullen', 'Tommy Morris'),
    s(2, '2026-12-11T20:15:00Z', 'Max Hopp', 'Greg Ritchie'),
    s(3, '2026-12-11T21:15:00Z', 'Luke Littler', 'Christian Kist'),
    s(4, '2026-12-11T22:15:00Z', 'Jeffrey De Graaf', 'David Fidler'),
  ];
  it('Schluss = Beginn des Littler-Spiels, aus dem Spielplan', () => {
    expect(vorabSchluss(abend)).toBe('2026-12-11T21:15:00.000Z');
    expect(vorabVerlaengert(abend)).toBe(true);
  });
  it('Vortipp vor der neuen Frist angenommen, danach abgelehnt', () => {
    expect(vorabOffen(new Date('2026-12-11T21:14:59Z'), abend)).toBe(true);
    expect(vorabOffen(new Date('2026-12-11T21:15:00Z'), abend)).toBe(false);
    // auch nach Spiel 1 und 2 noch offen
    expect(vorabOffen(new Date('2026-12-11T20:30:00Z'), abend)).toBe(true);
  });
  it('Spiele 1 und 2 schließen weiter mit ihrem eigenen Beginn, Littler bis zu seinem', () => {
    const nachZwei = new Date('2026-12-11T20:16:00Z');
    expect(tippOffen(abend[0], nachZwei)).toBe(false);
    expect(tippOffen(abend[1], nachZwei)).toBe(false);
    expect(tippOffen(abend[2], nachZwei)).toBe(true);
    expect(tippOffen(abend[2], new Date('2026-12-11T21:15:00Z'))).toBe(false);
  });
  it('ohne Littler im Plan wieder das erste Spiel', () => {
    expect(vorabSchluss(abend.filter(x => x.nr !== 3))).toBe('2026-12-11T19:15:00.000Z');
    expect(vorabVerlaengert(abend.filter(x => x.nr !== 3))).toBe(false);
  });
});

describe('Spieltage, Tagessieger, Erinnerung', () => {
  const mit = (id: string, beginn: string | null, sa: number | null = null, sb: number | null = null): WmSpiel =>
    ({ id, runde: 'r1', nr: Number(id.replace(/\D/g, '')) || 1, beginn, spieler_a: 'A' + id, spieler_b: 'B' + id, ziel: 3, sets_a: sa, sets_b: sb });
  // 11.12. 20:15 und 23:30 Berlin (= 22:30Z) → beides Freitag; 12.12. 00:30 Berlin (= 11.12. 23:30Z) → Samstag
  const plan = [mit('s2', '2026-12-11T22:30:00Z'), mit('s1', '2026-12-11T19:15:00Z', 3, 1), mit('s3', '2026-12-11T23:30:00Z'), mit('s4', null)];

  it('ein Spieltag je Berliner Datum, ohne Beginn am Ende', () => {
    const t = spieltage(plan);
    expect(t.map(x => [x.nr, x.datum, x.spiele.map(s => s.id)])).toEqual([
      [1, '2026-12-11', ['s1', 's2']], [2, '2026-12-12', ['s3']], [3, null, ['s4']],
    ]);
  });
  it('vorn steht heute bzw. der nächste Tag', () => {
    const t = spieltage(plan);
    expect(aktuellerSpieltag(t, new Date('2026-12-10T12:00:00Z'))).toBe(0);
    expect(aktuellerSpieltag(t, new Date('2026-12-11T22:59:00Z'))).toBe(0); // 23:59 Berlin
    expect(aktuellerSpieltag(t, new Date('2026-12-11T23:01:00Z'))).toBe(1); // 00:01 Berlin
    expect(aktuellerSpieltag(spieltage(plan.slice(0, 3)), new Date('2027-01-10T12:00:00Z'))).toBe(1);
  });
  it('Vorab komplett erst mit allen Feldern', () => {
    const voll = vorab('u', { hf: ['a', 'b', 'c', 'd'], finale: ['a', 'b'], weltmeister: 'a', n180: 900, neun_darter: false, bester_deutscher: 'X' });
    expect(vorabVollstaendig(voll)).toBe(true);
    expect(vorabVollstaendig({ ...voll, neun_darter: null })).toBe(false);
    expect(vorabVollstaendig({ ...voll, hf: ['a', 'b', 'c', ''] })).toBe(false);
    expect(vorabVollstaendig(null)).toBe(false);
  });
  it('Tagessieger zählt nur die Spiele des Tages', () => {
    const z = (user_id: string, name: string): WmZeile => ({ user_id, name, teamId: null, liga: null, spiele: 99, genau: 9, sieger: 9, vorab: 15, bonus: 10, punkte: 124, platz: 1 });
    const tag = [mit('a1', '2026-12-12T19:00:00Z', 3, 1), mit('a2', '2026-12-12T20:00:00Z', 0, 3)];
    const tipps = [
      { user_id: 'x', spiel_id: 'a1', sets_a: 3, sets_b: 1 }, // 5
      { user_id: 'x', spiel_id: 'a2', sets_a: 3, sets_b: 0 }, // 0
      { user_id: 'y', spiel_id: 'a1', sets_a: 3, sets_b: 2 }, // 3
      { user_id: 'y', spiel_id: 'a2', sets_a: 1, sets_b: 3 }, // 3
      { user_id: 'w', spiel_id: 'anderes', sets_a: 3, sets_b: 0 },
    ];
    const r = spieltagZeilen([z('x', 'Xaver'), z('y', 'Yvonne'), z('w', 'Wastl')], tag, tipps);
    // x = 5, y = 6 → Yvonne vorn; Wastl hat an dem Tag nichts getippt
    expect(r.map(x => [x.name, x.punkte, x.platz])).toEqual([['Yvonne', 6, 1], ['Xaver', 5, 2]]);
  });
  it('Erinnerung höchstens 60 Minuten vor dem ersten Spiel des Tages', () => {
    const p = [mit('e1', '2026-12-12T19:00:00Z'), mit('e2', '2026-12-12T20:00:00Z')];
    expect(erinnerungFaellig(p, new Date('2026-12-12T17:55:00Z'))).toBeNull();
    expect(erinnerungFaellig(p, new Date('2026-12-12T18:00:00Z'))?.datum).toBe('2026-12-12');
    expect(erinnerungFaellig(p, new Date('2026-12-12T18:58:00Z'))?.spiele.map(s => s.id)).toEqual(['e1', 'e2']);
    expect(erinnerungFaellig(p, new Date('2026-12-12T19:00:00Z'))).toBeNull(); // erstes Spiel läuft
  });
  it('fehlende Tipps je Konto', () => {
    const p = [mit('f1', '2026-12-12T19:00:00Z'), mit('f2', '2026-12-12T20:00:00Z')];
    const m = fehlendeTipps(['u1', 'u2', 'u3'], p, [{ user_id: 'u1', spiel_id: 'f1' }, { user_id: 'u1', spiel_id: 'f2' }, { user_id: 'u2', spiel_id: 'f2' }, { user_id: 'u2', spiel_id: 'zz' }]);
    expect([...m]).toEqual([['u2', 1], ['u3', 2]]);
  });
});

describe('180er-Frage je Wertung', () => {
  it('im Team bekommt der Teambeste die 10 Punkte', () => {
    const t = [
      { user_id: 'a', name: 'A', teamId: 'x', liga: 'la' },
      { user_id: 'b', name: 'B', teamId: 'y', liga: 'la' },
      { user_id: 'c', name: 'C', teamId: 'y', liga: 'c' },
    ];
    const v = [vorab('a', { n180: 1000 }), vorab('b', { n180: 950 }), vorab('c', { n180: 900 })];
    const aw = { n180: 1001, neun_darter: null, bester_deutscher: null };
    // gesamt: a 10 (1 daneben), b 5 (51), c 5 (101; Platz 3)
    expect(rangliste(t, [], [], v, aw).map(z => [z.user_id, z.bonus])).toEqual([['a', 10], ['b', 5], ['c', 5]]);
    // Team y: b ist am nächsten dran → 10, c Platz 2 → 5
    expect(gruppenRangliste(t, z => z.teamId === 'y', [], [], v, aw).map(z => [z.user_id, z.bonus])).toEqual([['b', 10], ['c', 5]]);
    // Liga c: nur c → 10
    expect(gruppenRangliste(t, z => z.liga === 'c', [], [], v, aw).map(z => [z.user_id, z.bonus])).toEqual([['c', 10]]);
  });
});

describe('Bester Deutscher automatisch', () => {
  const D = ['Clemens', 'Schindler', 'Hopp'];
  it('erst fest, wenn kein Deutscher mehr drin ist; Gleichstand → beide', () => {
    const plan = [
      spiel('1', 'r1', 'Clemens', 'X', 3, 1), spiel('2', 'r1', 'Schindler', 'Y', 3, 2), spiel('3', 'r1', 'Hopp', 'Z', 0, 3),
      spiel('4', 'r2', 'Clemens', 'Q', null, null), spiel('5', 'r2', 'Schindler', 'R', 1, 3),
    ];
    expect(besteDeutsche(plan, D)).toBeNull(); // Clemens spielt noch
    plan[3] = spiel('4', 'r2', 'Clemens', 'Q', 2, 3);
    expect(besteDeutsche(plan, D)).toEqual(['Clemens', 'Schindler']); // beide in Runde 2 raus
  });
  it('Weltmeister steht fest, auch wenn es weiter oben noch Daten gäbe', () => {
    const plan = [spiel('1', 'hf', 'Clemens', 'X', 6, 2, 6), spiel('2', 'hf', 'Hopp', 'Y', 2, 6, 6), spiel('3', 'f', 'Clemens', 'Y', 7, 5, 7)];
    expect(besteDeutsche(plan, D)).toEqual(['Clemens']);
  });
  it('Punkte: automatisch für alle Gleichstände, Eintrag der Ligaleitung geht vor', () => {
    const plan = [spiel('1', 'r1', 'Clemens', 'X', 1, 3), spiel('2', 'r1', 'Hopp', 'Y', 2, 3), spiel('3', 'r1', 'Schindler', 'Z', 0, 3)];
    const v = [vorab('a', { bester_deutscher: 'Clemens' }), vorab('b', { bester_deutscher: 'hopp' }), vorab('c', { bester_deutscher: 'Schindler' })];
    const leer = { n180: null, neun_darter: null, bester_deutscher: null };
    // alle in Runde 1 raus → alle drei gleichauf
    const auto = besteDeutsche(plan, D);
    expect(auto).toEqual(['Clemens', 'Hopp', 'Schindler']);
    expect([...punkteBonus(v, { ...leer, bester_deutscher: 'Clemens' }, plan)].map(([k, x]) => [k, x.besterDeutscher])).toEqual([['a', 5], ['b', 0], ['c', 0]]);
  });
});

describe('Bester Deutscher: Punkte ohne Eintrag der Ligaleitung', () => {
  it('beide Gleichständigen bekommen 5', () => {
    const alleDeutschen = ['Gabriel Clemens', 'Max Hopp', 'Daniel Klose', 'Paul Krohne', 'Ricardo Pietreczko', 'Martin Schindler', 'Niko Springer', 'Leon Weber', 'Lukas Wenig'];
    const plan = alleDeutschen.map((n, i) => spiel(`d${i}`, 'r1', n, `X${i}`, i < 2 ? 3 : 0, i < 2 ? 0 : 3));
    plan.push(spiel('e1', 'r2', 'Gabriel Clemens', 'Y', 1, 3), spiel('e2', 'r2', 'Z', 'Max Hopp', 3, 2));
    const v = [vorab('a', { bester_deutscher: 'Gabriel Clemens' }), vorab('b', { bester_deutscher: 'Max Hopp' }), vorab('c', { bester_deutscher: 'Leon Weber' })];
    const b = punkteBonus(v, { n180: null, neun_darter: null, bester_deutscher: null }, plan);
    expect([...b].map(([k, x]) => [k, x.besterDeutscher])).toEqual([['a', 5], ['b', 5], ['c', 0]]);
  });
});

describe('teilnahmeGruppen', () => {
  const t = [
    { user_id: 'a', teamId: 'X' }, { user_id: 'b', teamId: 'X' }, { user_id: 'c', teamId: 'Y' }, { user_id: 'd', teamId: null },
  ];
  it('„nur Team“ fehlt in Gesamt/Liga, sichtbar nur fürs eigene Team', () => {
    const nur = new Set(['b', 'c', 'd']);
    const x = teilnahmeGruppen(t, nur, 'X');
    expect(x.offen.map(z => z.user_id)).toEqual(['a', 'd']); // d hat kein Team → zählt gesamt
    expect([...x.sichtbar].sort()).toEqual(['a', 'b', 'd']);
    expect([...teilnahmeGruppen(t, nur, null).sichtbar].sort()).toEqual(['a', 'd']);
  });
});

describe('kurzName', () => {
  it('Vorname + Initiale', () => {
    expect(kurzName({ first_name: 'Andreas', last_name: 'Strehle' })).toBe('Andreas S.');
    expect(kurzName({ first_name: 'Anna Lena', last_name: 'Özdemir' })).toBe('Anna Ö.');
  });
  it('ohne Vor-/Nachname aus der Spieler-Kennung, Passnummer weg', () => {
    expect(kurzName({ display_name: 'Andreas Super Admin', player_id: 'andreas-strehle' })).toBe('Andreas S.');
    expect(kurzName({ player_id: 'max-mueller-251' })).toBe('Max M.');
  });
  it('zuletzt der Kontoname', () => {
    expect(kurzName({ display_name: 'Tom Meier' })).toBe('Tom M.');
    expect(kurzName({ display_name: 'Tom' })).toBe('Tom');
    expect(kurzName({})).toBe('Ohne Namen');
  });
});

// Betreiber 11.12.2026 (Klick-Umfrage): „bester Deutscher“ schließt mit Max Hopps Spiel (Spiel 2, 21:15 Berlin = 20:15 UTC),
// alle anderen Vortipps erst mit Littler (22:15 Berlin = 21:15 UTC).
describe('bester Deutscher schließt früher', () => {
  const s = (nr: number, beginn: string, a: string, b: string) => ({ nr, runde: 'r1' as const, beginn, spieler_a: a, spieler_b: b });
  const abend = [
    s(1, '2026-12-11T19:15:00Z', 'Joe Cullen', 'Tommy Morris'),
    s(2, '2026-12-11T20:15:00Z', 'Max Hopp', 'Greg Ritchie'),
    s(3, '2026-12-11T21:15:00Z', 'Luke Littler', 'Christian Kist'),
  ];
  it('Schluss = Anpfiff des ersten Deutschen', () => {
    expect(deutscherSchluss(abend)).toBe('2026-12-11T20:15:00.000Z');
    expect(deutscherSchlussSpieler(abend)).toBe('Max Hopp');
  });
  it('vor Hopps Anpfiff offen, danach zu — der Rest bleibt offen', () => {
    expect(deutscherOffen(new Date('2026-12-11T20:14:59Z'), abend)).toBe(true);
    expect(deutscherOffen(new Date('2026-12-11T20:15:00Z'), abend)).toBe(false);
    expect(vorabOffen(new Date('2026-12-11T20:30:00Z'), abend)).toBe(true);
  });
  it('nie später als die übrigen Vortipps', () => {
    const spaet = [s(1, '2026-12-11T21:15:00Z', 'Luke Littler', 'Christian Kist'), s(2, '2026-12-11T23:00:00Z', 'Max Hopp', 'Greg Ritchie')];
    expect(deutscherSchluss(spaet)).toBe('2026-12-11T21:15:00.000Z');
  });
  it('vollständig ohne bester Deutscher, wenn die Frage zu ist', () => {
    const v = { user_id: 'u', vf: [], hf: ['A', 'B', 'C', 'D'], finale: ['A', 'B'], weltmeister: 'A', n180: 900, neun_darter: false, bester_deutscher: null };
    expect(vorabVollstaendig(v)).toBe(false);
    expect(vorabVollstaendig(v, true)).toBe(true);
  });
});

describe('Bonus-Tipps in der Tippübersicht', () => {
  const sp = (id: string, runde: Runde, a: string, b: string, sa: number | null, sb: number | null, ziel = 3): WmSpiel =>
    ({ id, runde, nr: 1, beginn: '2026-12-12T20:00:00+01:00', spieler_a: a, spieler_b: b, ziel, sets_a: sa, sets_b: sb });

  it('ausgeschieden = wer ein beendetes Spiel verloren hat', () => {
    const s = [sp('1', 'r1', 'Luke Littler', 'Max Hopp', 3, 1), sp('2', 'r1', 'Wessel Nijman', 'Niko Springer', 1, 2)];
    expect([...ausgeschieden(s)]).toEqual(['max hopp']);
  });

  it('bonusStatus: Treffer bei erreichter Runde, raus nach Niederlage, sonst offen', () => {
    const s = [
      sp('1', 'r1', 'Luke Littler', 'Max Hopp', 3, 1),
      sp('2', 'hf', 'Luke Littler', 'Gian van Veen', null, null, 6),
    ];
    expect(bonusStatus('Luke Littler', 'hf', s)).toBe('treffer');
    expect(bonusStatus('gian van veen', 'hf', s)).toBe('treffer');
    expect(bonusStatus('Max Hopp', 'hf', s)).toBe('raus');
    expect(bonusStatus('Wessel Nijman', 'hf', s)).toBe('offen');
    expect(bonusStatus('Luke Littler', 'weltmeister', s)).toBe('offen');
    expect(bonusStatus(null, 'finale', s)).toBe('offen');
  });

  it('bonusStatus bester Deutscher: Eintrag der Ligaleitung entscheidet, dann sind die anderen raus', () => {
    const a = { n180: null, neun_darter: null, bester_deutscher: 'Martin Schindler' };
    expect(bonusStatus('Martin Schindler', 'deutscher', [], a)).toBe('treffer');
    expect(bonusStatus('Niko Springer', 'deutscher', [], a)).toBe('raus');
    expect(bonusStatus('Niko Springer', 'deutscher', [], null)).toBe('offen');
  });

  it('bonusZaehlung zählt absteigend und rechnet die 180er-Spanne', () => {
    const z: WmBonusZeile[] = [
      ['u1', ['Luke Littler', 'Luke Humphries'], ['Luke Littler', 'Luke Humphries'], 'Luke Littler', 1100, true, 'Martin Schindler'],
      ['u2', ['luke littler', 'Gian van Veen'], ['Luke Littler', 'Gian van Veen'], 'Luke Littler', 1200, false, 'Niko Springer'],
      ['u3', [], [], 'Luke Humphries', 1150, true, null],
    ];
    const r = bonusZaehlung(z);
    expect(r.weltmeister).toEqual([['Luke Littler', 2], ['Luke Humphries', 1]]);
    expect(r.hf[0]).toEqual(['Luke Littler', 2]);
    expect(r.deutscher).toEqual([['Martin Schindler', 1], ['Niko Springer', 1]]);
    expect(r.neunJa).toBe(2);
    expect(r.neunNein).toBe(1);
    expect(r.n180).toEqual({ min: 1100, max: 1200, mitte: 1150 });
  });
});

describe('Tippübersicht im Kicktipp-Aufbau', () => {
  const sp = (id: string, a: string, b: string, beginn: string, sa: number | null, sb: number | null): WmSpiel =>
    ({ id, runde: 'r1', nr: 1, beginn, spieler_a: a, spieler_b: b, ziel: 3, sets_a: sa, sets_b: sb });
  const keine = { n180: null, neun_darter: null, bester_deutscher: null };

  it('Kürzel: drei Buchstaben des Nachnamens, ohne „van“', () => {
    expect(kuerzel('Luke Littler')).toBe('LIT');
    expect(kuerzel('Gian van Veen')).toBe('VEE');
    expect(kuerzel('Raymond van Barneveld')).toBe('BAR');
    expect(kuerzel('Dirk van Duijvenbode')).toBe('DUI');
  });

  it('gleiche Kürzel am selben Tag werden vierstellig', () => {
    const k = kuerzelFuer([sp('1', 'Luke Humphries', 'Max Hopp', 'x', null, null), sp('2', 'Luke Humbert', 'Ricardo Pietreczko', 'x', null, null)]);
    expect(k.get('Luke Humphries')).toBe('HUMP');
    expect(k.get('Luke Humbert')).toBe('HUMB');
    expect(k.get('Max Hopp')).toBe('HOP');
  });

  // Tag 1: g1 A–B 3:1. Tag 2: g2 C–D 3:0.
  // u1: g1 3:1 genau (5), g2 kein Tipp → nach Tag 1: 5, nach Tag 2: 5
  // u2: g1 3:2 Sieger (3), g2 3:0 genau (5) → nach Tag 1: 3, nach Tag 2: 8
  const spiele = [sp('g1', 'Anton A', 'Bert B', '2026-12-11T20:00:00Z', 3, 1), sp('g2', 'Carl C', 'Dirk D', '2026-12-12T20:00:00Z', 3, 0)];
  const tipps = [
    { spiel_id: 'g1', user_id: 'u1', sets_a: 3, sets_b: 1 },
    { spiel_id: 'g1', user_id: 'u2', sets_a: 3, sets_b: 2 },
    { spiel_id: 'g2', user_id: 'u2', sets_a: 3, sets_b: 0 },
  ];
  const leute = [{ user_id: 'u1', name: 'Uli', teamId: null, liga: null }, { user_id: 'u2', name: 'Udo', teamId: null, liga: null }];
  const zeilen = rangliste(leute, spiele, tipps, [], keine);

  it('Tag 2: u2 klettert von Platz 2 auf 1, P = Punkte des Tages, G = Gesamt', () => {
    const r = tagesStand(zeilen, spiele, { nr: 2, datum: '2026-12-12', spiele: [spiele[1]] }, tipps);
    expect(r).toEqual([
      { user_id: 'u2', name: 'Udo', platz: 1, vorher: 2, punkteTag: 5, gesamt: 8 },
      { user_id: 'u1', name: 'Uli', platz: 2, vorher: 1, punkteTag: 0, gesamt: 5 },
    ]);
  });

  it('zurückgeblättert auf Tag 1 zählt der spätere Tag nicht mit', () => {
    const r = tagesStand(zeilen, spiele, { nr: 1, datum: '2026-12-11', spiele: [spiele[0]] }, tipps);
    expect(r).toEqual([
      { user_id: 'u1', name: 'Uli', platz: 1, vorher: 1, punkteTag: 5, gesamt: 5 },
      { user_id: 'u2', name: 'Udo', platz: 2, vorher: 1, punkteTag: 3, gesamt: 3 },
    ]);
  });
});

describe('Nachtrag der Vorab-Tipps für Nachzügler', () => {
  const r = (runde: Runde, beginn: string, a = 'A', b = 'B') => ({ runde, beginn, spieler_a: a, spieler_b: b });
  const plan = [r('r1', '2026-12-11T19:20:00Z'), r('r1', '2026-12-19T22:15:00Z'), r('r2', '2026-12-20T14:00:00Z'), r('r2', '2026-12-20T12:30:00Z')];
  it('Schluss = erstes Spiel der 2. Runde, ohne Plan fester Wert', () => {
    expect(nachtragSchluss(plan)).toBe('2026-12-20T12:30:00.000Z');
    expect(nachtragSchluss([])).toBe(NACHTRAG_BIS);
  });
  it('offen erst nach dem Vorab-Schluss und bis zur 2. Runde', () => {
    expect(nachtragOffen(new Date('2026-12-11T19:00:00Z'), plan)).toBe(false); // Vorab noch regulär offen
    expect(nachtragOffen(new Date('2026-12-13T18:00:00Z'), plan)).toBe(true);
    expect(nachtragOffen(new Date('2026-12-20T12:29:59Z'), plan)).toBe(true);
    expect(nachtragOffen(new Date('2026-12-20T12:30:00Z'), plan)).toBe(false);
  });
  it('frei sind nur leere Felder', () => {
    const f = nachtragFrei({ user_id: 'u', vf: [], hf: ['X', 'Y'], finale: [], weltmeister: null, n180: 800, neun_darter: null, bester_deutscher: '' });
    expect(f.hf).toEqual([false, false, true, true]);
    expect(f.finale).toEqual([true, true]);
    expect(f).toMatchObject({ weltmeister: true, n180: false, neun_darter: true, bester_deutscher: true });
    expect(nachtragFrei(null).hf).toEqual([true, true, true, true]);
  });
});

describe('Tipp „nur Team“ (0092)', () => {
  const tipps = [
    { user_id: 'a', spiel_id: 's1', sets_a: 5, sets_b: 3, nur_team: true },
    { user_id: 'a', spiel_id: 's2', sets_a: 5, sets_b: 1 },
    { user_id: 'b', spiel_id: 's1', sets_a: 2, sets_b: 5 },
  ];
  const teamVon = (id: string) => (id === 'a' ? 'bazis' : 'andere');
  it('zählt nur in der Team-Wertung', () => {
    expect(tippsFuerWertung(tipps, true)).toHaveLength(3);
    expect(tippsFuerWertung(tipps, false).map(t => t.user_id + t.spiel_id)).toEqual(['as2', 'bs1']);
  });
  it('ist nur fürs eigene Team sichtbar, mit Kennzeichen', () => {
    const begonnen = new Set(['s1']), alle = new Set(['a', 'b']);
    expect(sichtbareTipps(tipps, begonnen, alle, teamVon, 'bazis')).toEqual([['s1', 'a', 5, 3, 1], ['s1', 'b', 2, 5]]);
    expect(sichtbareTipps(tipps, begonnen, alle, teamVon, 'andere')).toEqual([['s1', 'b', 2, 5]]);
    expect(sichtbareTipps(tipps, begonnen, alle, teamVon, null)).toEqual([['s1', 'b', 2, 5]]);
  });
  it('zweiter Tipp zum selben Spiel (0093): im Team gilt der Team-Tipp, sonst der normale', () => {
    const zwei = [
      { user_id: 'a', spiel_id: 's1', sets_a: 5, sets_b: 2 },
      { user_id: 'a', spiel_id: 's1', sets_a: 2, sets_b: 5, nur_team: true },
      { user_id: 'b', spiel_id: 's1', sets_a: 5, sets_b: 3 },
    ];
    expect(tippsFuerWertung(zwei, true).map(t => `${t.user_id}${t.sets_a}:${t.sets_b}`)).toEqual(['a2:5', 'b5:3']);
    expect(tippsFuerWertung(zwei, false).map(t => `${t.user_id}${t.sets_a}:${t.sets_b}`)).toEqual(['a5:2', 'b5:3']);
    const begonnen = new Set(['s1']), alle = new Set(['a', 'b']);
    expect(sichtbareTipps(zwei, begonnen, alle, teamVon, 'andere')).toEqual([['s1', 'a', 5, 2], ['s1', 'b', 5, 3]]);
    expect(sichtbareTipps(zwei, begonnen, alle, teamVon, 'bazis')).toEqual([['s1', 'a', 5, 2], ['s1', 'a', 2, 5, 1], ['s1', 'b', 5, 3]]);
  });
});
