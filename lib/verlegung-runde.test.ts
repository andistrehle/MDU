import { describe, expect, it } from 'vitest';
import { freigabeGrund, freigabeText } from './verlegung-runde';
import { HINRUNDE_ENDE } from './mannschaftswechsel';
import { SAISON_START, SAISON_ENDE, alleBegegnungen27 } from './data/saison-2027';

// Grenzen 2026/27: Hinrunde endet So 24.01.2027. Erwartungen von Hand aus Spielbedingungen 7.2.
const G = { saisonStart: SAISON_START, saisonEnde: SAISON_ENDE, hinrundeEnde: HINRUNDE_ENDE };

describe('Verlegen nur innerhalb der eigenen Runde', () => {
  it('Hinrundenspiel in der Hinrunde: machen die TCs unter sich aus', () => {
    expect(freigabeGrund('2027-01-02', 'hin', G)).toBeNull();
    expect(freigabeGrund('2027-01-24', 'hin', G)).toBeNull();
  });
  it('Hinrundenspiel nach dem 24.01.2027: Ligaleitung muss freigeben (Fall Illuminati – DC Animals, 19.03.2027)', () => {
    expect(freigabeGrund('2027-01-25', 'hin', G)).toBe('nach_hinrunde');
    expect(freigabeGrund('2027-03-19', 'hin', G)).toBe('nach_hinrunde');
  });
  it('Rückrundenspiel darf bis zum letzten Spielwochenende frei verlegt werden', () => {
    expect(freigabeGrund('2027-03-19', 'rueck', G)).toBeNull();
    expect(freigabeGrund(SAISON_ENDE, 'rueck', G)).toBeNull();
  });
  it('außerhalb der Saison braucht jede Runde die Freigabe', () => {
    expect(freigabeGrund('2020-01-01', 'hin', G)).toBe('vor_saison');
    expect(freigabeGrund('2099-01-01', 'rueck', G)).toBe('nach_saison');
    expect(freigabeGrund('2099-01-01', 'hin', G)).toBe('nach_saison');
  });
  it('nennt das Ende der Hinrunde im Text', () => {
    expect(freigabeText('nach_hinrunde', G)).toContain('24.01.2027');
    expect(freigabeText('nach_saison', G)).toContain('außerhalb der Saison');
  });
  it('die feste Grenze passt zum Plan: kein Hinrunden-Wochenende endet nach dem 24.01.2027', () => {
    const letztes = alleBegegnungen27().filter(b => b.half === 'hin').map(b => b.sun).sort().at(-1);
    expect(letztes).toBe('2027-01-24');
  });
});
