import { describe, expect, it } from 'vitest';
import { glockenZiel } from './glocken-ziel';

describe('glockenZiel', () => {
  it('Spielbericht für die Ligaleitung → Bericht im Admin-Modus', () => {
    expect(glockenZiel({ action_url: '/admin/spielberichte', related_entity_type: 'match_report', related_entity_id: 'abc' }))
      .toBe('/mein-bereich/spielberichte?id=abc&from=admin');
  });
  it('Spielbericht für den Kapitän → Bericht', () => {
    expect(glockenZiel({ action_url: '/mein-bereich/spielberichte/uebersicht', related_entity_type: 'match_report', related_entity_id: 'abc' }))
      .toBe('/mein-bereich/spielberichte?id=abc');
  });
  it('anderes Ziel bleibt', () => {
    expect(glockenZiel({ action_url: '/spielbericht/a--b', related_entity_type: 'match_report', related_entity_id: 'abc' })).toBe('/spielbericht/a--b');
    expect(glockenZiel({ action_url: '/news#x', related_entity_type: null, related_entity_id: null })).toBe('/news#x');
  });
});
