import { describe, expect, it } from 'vitest';
import { ANGEBOT, SAISON_NORMAL_CENTS, angebotAktiv, saisonBetragOk, saisonCents, saisonPreisText } from './premium';

// Weihnachtsangebot (Betreiber 18.12.2026): 39,99 € bis einschließlich 06.01.2027 Berliner Zeit, danach 49 €.
// Berlin ist im Winter UTC+1: 06.01. 23:59 Berlin = 22:59 UTC, 07.01. 00:00 Berlin = 06.01. 23:00 UTC.
const LETZTE_MINUTE = new Date('2027-01-06T22:59:00Z');
const ERSTE_DANACH = new Date('2027-01-06T23:00:00Z');

describe('Weihnachtsangebot Saisonpass', () => {
  it('gilt heute und bis zur letzten Minute des 06.01.2027 in Berlin', () => {
    expect(angebotAktiv(new Date('2026-12-18T12:00:00Z'))).toBe(true);
    expect(angebotAktiv(LETZTE_MINUTE)).toBe(true);
    expect(saisonCents(LETZTE_MINUTE)).toBe(3999);
  });
  it('endet mit dem 07.01.2027 in Berlin, dann wieder 49 €', () => {
    expect(angebotAktiv(ERSTE_DANACH)).toBe(false);
    expect(saisonCents(ERSTE_DANACH)).toBe(4900);
    expect(saisonCents(new Date('2027-03-01T12:00:00Z'))).toBe(4900);
  });
  it('nimmt bei PayPal während des Angebots nur den Angebotspreis', () => {
    expect(saisonBetragOk(3999, LETZTE_MINUTE)).toBe(true);
    expect(saisonBetragOk(4900, LETZTE_MINUTE)).toBe(false);
    expect(saisonBetragOk(100, LETZTE_MINUTE)).toBe(false);
  });
  it('nimmt den Angebotspreis noch einen Tag nach dem Ende, danach nicht mehr', () => {
    expect(saisonBetragOk(3999, ERSTE_DANACH)).toBe(true);
    expect(saisonBetragOk(4900, ERSTE_DANACH)).toBe(true);
    expect(saisonBetragOk(3999, new Date('2027-01-07T22:59:00Z'))).toBe(true);
    expect(saisonBetragOk(3999, new Date('2027-01-07T23:00:00Z'))).toBe(false);
  });
  it('nennt in festen Texten Angebot, Enddatum und den Preis danach', () => {
    const t = saisonPreisText(LETZTE_MINUTE);
    expect(t).toContain('39,99');
    expect(t).toContain(ANGEBOT.bisText);
    expect(t).toContain('49,00');
    expect(saisonPreisText(ERSTE_DANACH)).not.toContain('39,99');
    expect(SAISON_NORMAL_CENTS).toBe(4900);
  });
});
