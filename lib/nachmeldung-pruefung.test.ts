import { describe, expect, it } from 'vitest';
import { antwortTeilen, eigeneZeilen, gleicherName, hoeherklassigText, ligaName, ligaStufe, quellenSauber, widerspruchText, type Eigene } from './nachmeldung-pruefung';

const leer: Eigene = { mdu: [], mdc: [] };
const aSpieler: Eigene = { mdu: [{ name: 'Max Muster', passnummer: 'MDU 26-0101', kader27: [], team26: [{ team: 'Black Storm', liga: 'a1' }] }], mdc: [] };

describe('ligaStufe / ligaName', () => {
  it('ordnet La > A > B1 = B2 > C', () => {
    expect(ligaStufe('la')).toBe(4);
    expect(ligaStufe('a2')).toBe(3);
    expect(ligaStufe('b1')).toBe(2);
    expect(ligaStufe('b2')).toBe(2);
    expect(ligaStufe('c')).toBe(1);
    expect(ligaStufe(null)).toBe(0);
  });
  it('nennt die Liga beim Namen', () => {
    expect(ligaName('la')).toBe('La Liga');
    expect(ligaName('b1')).toBe('B1-Liga');
    expect(ligaName('c')).toBe('C-Liga');
  });
});

describe('gleicherName', () => {
  it('sieht über Umlaute, Akzente und Groß/Klein hinweg', () => {
    expect(gleicherName('Jörg', 'Müller', 'joerg', 'MUELLER')).toBe(true);
    expect(gleicherName('René', 'Groß', 'Rene', 'Gross')).toBe(true);
    expect(gleicherName('Mike', 'Groth', 'Michael', 'Groth')).toBe(false);
    expect(gleicherName('', 'Groth', '', 'Groth')).toBe(false);
  });
});

describe('eigeneZeilen', () => {
  it('nichts gefunden = keine Zeile', () => expect(eigeneZeilen(leer)).toEqual([]));
  it('MDC-Register ohne Turnier (Fall Mike Groth)', () => {
    expect(eigeneZeilen({ mdu: [], mdc: [{ name: 'Mike Groth', passNr: 199, saisons: [] }] }))
      .toEqual(['MDC (Munich Darts Challenge): im Register (Passnr. 199), bisher kein Turnier gespielt.']);
  });
  it('MDC mit Starts und Siegen', () => {
    expect(eigeneZeilen({ mdu: [], mdc: [{ name: 'X Y', passNr: 7, saisons: [{ saison: '2025/26', starts: 12, besterPlatz: 1, siege: 2 }] }] }))
      .toEqual(['MDC 2025/26: 12 Turniere (Passnr. 7), bester Platz 1, 2 Siege.']);
  });
  it('MDU-Team 2025/26 mit Liga', () => {
    expect(eigeneZeilen(aSpieler)).toEqual(['MDU 2025/26: gemeldet bei Black Storm (A1-Liga).']);
  });
  it('warnt bei mehreren Namensgleichen', () => {
    const z = eigeneZeilen({ mdu: [aSpieler.mdu[0], { name: 'Max Muster', passnummer: null, kader27: [{ team: 'Bazis', liga: 'c' }], team26: [] }], mdc: [] });
    expect(z[0]).toBe('Achtung: 2 MDU-Spieler mit diesem Namen – nicht sicher, wer gemeint ist.');
    expect(z).toHaveLength(3);
  });
});

describe('widerspruchText', () => {
  it('„Keine“ angegeben, aber A-Liga gespielt', () => {
    expect(widerspruchText('none', aSpieler)).toBe('Angabe in der Nachmeldung: „Keine“ letzte Liga – in den MDU-Daten steht er aber in der A-Liga.');
  });
  it('zu niedrig angegeben', () => expect(widerspruchText('c_liga', aSpieler)).toContain('C-Liga – in den MDU-Daten steht er aber in der A-Liga'));
  it('richtig oder höher angegeben = kein Widerspruch', () => {
    expect(widerspruchText('a_liga', aSpieler)).toBeNull();
    expect(widerspruchText('la_liga', aSpieler)).toBeNull();
  });
  it('ohne Fund und bei mehreren Namensgleichen kein Widerspruch', () => {
    expect(widerspruchText('none', leer)).toBeNull();
    expect(widerspruchText('none', { mdu: [aSpieler.mdu[0], aSpieler.mdu[0]], mdc: [] })).toBeNull();
  });
});

describe('hoeherklassigText', () => {
  it('A-Liga-Spieler zu einem B1-Team', () => expect(hoeherklassigText('b1', aSpieler)).toBe('Höherklassig: stand in der A-Liga, das neue Team spielt in der B-Liga (Spielbedingungen 4).'));
  it('gleiche oder höhere Zielliga = nichts', () => {
    expect(hoeherklassigText('a', aSpieler)).toBeNull();
    expect(hoeherklassigText('la', aSpieler)).toBeNull();
  });
});

describe('quellenSauber', () => {
  it('nur https, je Adresse einmal, Titel notfalls der Hostname', () => {
    expect(quellenSauber([
      { titel: 'BEDV', url: 'https://www.bedv.de/x' }, { titel: 'doppelt', url: 'https://www.bedv.de/x' },
      { titel: '', url: 'https://www.dsab.de/y' }, { titel: 'böse', url: 'javascript:alert(1)' }, { url: 'http://unsicher.de' },
    ])).toEqual([{ titel: 'BEDV', url: 'https://www.bedv.de/x' }, { titel: 'dsab.de', url: 'https://www.dsab.de/y' }]);
  });
});

describe('antwortTeilen', () => {
  it('liest die Kopfzeile', () => {
    expect(antwortTeilen('WIDERSPRUCH: ja\nSpielt beim BEDV.')).toEqual({ widerspruch: true, text: 'Spielt beim BEDV.' });
    expect(antwortTeilen('WIDERSPRUCH: nein\n\nNichts gefunden.')).toEqual({ widerspruch: false, text: 'Nichts gefunden.' });
  });
  it('ohne Kopfzeile bleibt der Text', () => expect(antwortTeilen('Nur Text')).toEqual({ widerspruch: false, text: 'Nur Text' }));
});
