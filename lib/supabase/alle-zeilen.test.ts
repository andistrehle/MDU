import { describe, expect, it } from 'vitest';
import { alleZeilen, SEITE } from './alle-zeilen';

describe('alleZeilen', () => {
  it('holt über die 1000er-Grenze hinaus alle Zeilen (Fall Einzelrangliste, 05.12.2026: 1080 Spiele)', async () => {
    const zeilen = Array.from({ length: 1080 }, (_, i) => ({ id: i }));
    const abgefragt: [number, number][] = [];
    const r = await alleZeilen<{ id: number }>(async (von, bis) => { abgefragt.push([von, bis]); return { data: zeilen.slice(von, bis + 1), error: null }; });
    expect(r.data).toHaveLength(1080);
    expect(abgefragt).toEqual([[0, SEITE - 1], [SEITE, 2 * SEITE - 1]]);
  });
  it('genau 1000 → fragt noch einmal nach und hört bei der leeren Seite auf', async () => {
    const zeilen = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
    const r = await alleZeilen(async (von, bis) => ({ data: zeilen.slice(von, bis + 1), error: null }));
    expect(r.data).toHaveLength(1000);
  });
  it('Fehler wird weitergegeben', async () => {
    const r = await alleZeilen(async () => ({ data: null, error: { message: 'kaputt' } }));
    expect(r.error?.message).toBe('kaputt');
  });
});
