import { describe, expect, it } from 'vitest';
import { anfangszeit, zeitFehler, UHRZEIT } from './termin-zeit';

describe('anfangszeit', () => {
  it('ohne Änderung gilt die Zeit des Lokals', () => {
    expect(anfangszeit('19:30')).toEqual({ time: '19:30', statt: null });
    expect(anfangszeit('19:30', null)).toEqual({ time: '19:30', statt: null });
    expect(anfangszeit('19:30', { time: null })).toEqual({ time: '19:30', statt: null });
  });

  it('mit Änderung gilt die neue Zeit, die alte steht als „statt" daneben', () => {
    // Der Fall Fiakerstüberl am 24.12.2026.
    expect(anfangszeit('19:30', { time: '22:00' })).toEqual({ time: '22:00', statt: '19:30' });
  });

  it('eine Änderung auf dieselbe Zeit zählt nicht', () => {
    // Sonst stünde „19:30 Uhr · statt 19:30 Uhr" auf der Seite. Das passiert,
    // wenn das Lokal später dauerhaft auf diese Zeit umgestellt wird.
    expect(anfangszeit('19:30', { time: '19:30' })).toEqual({ time: '19:30', statt: null });
  });

  it('unbrauchbare Zeiten werden übergangen statt angezeigt', () => {
    expect(anfangszeit('19:30', { time: '25:00' })).toEqual({ time: '19:30', statt: null });
    expect(anfangszeit('19:30', { time: '9:30' })).toEqual({ time: '19:30', statt: null });
    expect(anfangszeit('19:30', { time: '' })).toEqual({ time: '19:30', statt: null });
  });
});

describe('UHRZEIT', () => {
  it('nimmt nur HH:MM von 00:00 bis 23:59', () => {
    for (const gut of ['00:00', '09:05', '19:30', '22:00', '23:59']) {
      expect(UHRZEIT.test(gut), gut).toBe(true);
    }
    for (const schlecht of ['24:00', '23:60', '9:30', '19.30', '1930', '19:3', '']) {
      expect(UHRZEIT.test(schlecht), schlecht).toBe(false);
    }
  });
});

describe('zeitFehler', () => {
  const lage = {
    festerTag: true, abgesagt: false, normal: '19:30', neu: '22:00', lokal: 'Fiakerstüberl',
  };

  it('lässt die Verlegung eines festen Abends durch', () => {
    expect(zeitFehler(lage)).toBeNull();
  });

  it('verweist aufs Ansetzen, wenn an dem Wochentag nichts stattfindet', () => {
    const satz = zeitFehler({ ...lage, festerTag: false });
    expect(satz).toContain('ohnehin kein Ranking');
    expect(satz).toContain('Termin ansetzen');
  });

  it('verweist auf die Absage, wenn der Abend abgesagt ist', () => {
    // Wichtiger als die Reihenfolge der Sätze: Es darf keine Zeit für einen
    // Abend gesetzt werden, den die Seite durchgestrichen zeigt.
    const satz = zeitFehler({ ...lage, abgesagt: true });
    expect(satz).toContain('abgesagt');
  });

  it('merkt an, wenn keine Zeit dasteht oder sie falsch geschrieben ist', () => {
    expect(zeitFehler({ ...lage, neu: '' })).toContain('neue Anfangszeit');
    expect(zeitFehler({ ...lage, neu: '22 Uhr' })).toContain('22:00');
    expect(zeitFehler({ ...lage, neu: '24:15' })).toContain('22:00');
  });

  it('nimmt die unveränderte Zeit nicht an', () => {
    const satz = zeitFehler({ ...lage, neu: '19:30' });
    expect(satz).toContain('19:30');
    expect(satz).toContain('Ranking absagen');
  });

  it('prüft erst den Tag, dann die Uhrzeit', () => {
    // Ein Wirt, der am falschen Tag eine unsinnige Zeit einträgt, soll zuerst
    // hören, dass der Tag nicht passt — die Uhrzeit wäre dann ohnehin egal.
    expect(zeitFehler({ ...lage, festerTag: false, neu: 'bla' })).toContain('ohnehin kein Ranking');
  });
});
