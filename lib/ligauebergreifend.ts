// ============================================================
// Ligaübergreifende Statistiken 2026/27 — reine Rechnung
// (Seite /ligen/uebergreifend, Karte auf der Startseite; Betreiber 13.12.2026, Klick-Umfrage)
// ============================================================
//
// Ligavergleich: je Liga die Highlights aller gespielten Begegnungen (180er/171er nach Anzahl,
// HF/SL je Eintrag einer — wie in der Einzelrangliste), dazu Highlights je Begegnung, höchstes
// Finish und kürzestes Leg. Die Liga einer Begegnung ist die Liga der Heimmannschaft.
// Highlight-Rangliste über alle Ligen: dieselbe Rechnung wie „Alle Ligen“ in der Einzelrangliste
// (La Liga × ⅔ und × Liga-Faktor, Gleichstand → mehr Highlights, sonst geteilter Platz).
// ============================================================

import { hlGesamtWert, ligaFaktor, type EinzelZeile } from '@/lib/einzelrangliste-2027';

export interface LigaVergleich {
  liga: string;
  /** gespielte Begegnungen (ohne Wertungen) */
  begegnungen: number;
  b180: number; b171: number; hf: number; sl: number;
  /** Summe der vier */
  highlights: number;
  /** Highlights je Begegnung, null ohne Begegnung */
  jeBegegnung: number | null;
  /** höchstes Finish / kürzestes Leg (Darts) eines Spielers dieser Liga */
  besterHf: number | null;
  kuerzestesSl: number | null;
}

/**
 * @param ligaVon Team-Kennung → Liga
 * @param begegnungen gespielte Begegnungen je Liga
 */
export function ligaVergleich(zeilen: EinzelZeile[], ligen: string[], ligaVon: (teamId: string) => string | undefined, begegnungen: Record<string, number>): LigaVergleich[] {
  const out = new Map<string, LigaVergleich>(ligen.map(l => [l, { liga: l, begegnungen: begegnungen[l] ?? 0, b180: 0, b171: 0, hf: 0, sl: 0, highlights: 0, jeBegegnung: null, besterHf: null, kuerzestesSl: null }]));
  for (const z of zeilen) {
    for (const [key, a] of Object.entries(z.hlJeBegegnung)) {
      const v = out.get(ligaVon(key.split('|')[0]) ?? '');
      if (!v) continue;
      v.b180 += a.b180; v.b171 += a.b171; v.hf += a.hf; v.sl += a.sl;
    }
    const v = out.get(ligaVon(z.teamId) ?? '');
    if (!v) continue;
    if (z.highFinish != null) v.besterHf = Math.max(v.besterHf ?? 0, z.highFinish);
    if (z.shortLeg != null) v.kuerzestesSl = v.kuerzestesSl == null ? z.shortLeg : Math.min(v.kuerzestesSl, z.shortLeg);
  }
  for (const v of out.values()) {
    v.highlights = v.b180 + v.b171 + v.hf + v.sl;
    v.jeBegegnung = v.begegnungen > 0 ? v.highlights / v.begegnungen : null;
  }
  return [...out.values()];
}

export interface HlPlatz { zeile: EinzelZeile; pos: number; wert: number }

const hlAnzahl = (z: EinzelZeile) => z.b180 + z.b171 + z.hfAnzahl + z.slAnzahl;

/** Highlight-Rangliste über alle Ligen (wie „Highlights (alle)“ · „Alle Ligen“). */
export function hlRanglisteAlle(zeilen: EinzelZeile[], ligaVon: (teamId: string) => string | undefined, abende: Record<string, number>): HlPlatz[] {
  const wert = (z: EinzelZeile) => { const l = ligaVon(z.teamId); return hlGesamtWert(z.hlPunkte, l, ligaFaktor(abende, l)); };
  const vgl = (x: EinzelZeile, y: EinzelZeile) => Math.round((wert(y) - wert(x)) * 1000) || (hlAnzahl(y) - hlAnzahl(x));
  const s = zeilen.filter(z => z.hlPunkte > 0).sort((x, y) => vgl(x, y) || x.name.localeCompare(y.name, 'de'));
  let pos = 0;
  return s.map((z, i) => { if (i === 0 || vgl(s[i - 1], z) !== 0) pos = i + 1; return { zeile: z, pos, wert: wert(z) }; });
}
