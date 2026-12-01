// ============================================================
// Auswertung einer abgeschlossenen Umfrage (rein, getestet)
// ============================================================
// Aus Zählungen je Frage → Balken mit Anteil, Mittelwerte für Sterne (1–5) und Skala (0–10).
// Anteile in ganzen Prozent bezogen auf die Antworten DIESER Frage. Bei Mehrfachauswahl
// summieren sich die Anteile nicht auf 100 (je Person mehrere Kreuze).
// ============================================================

export interface Zaehlung { n: number; werte: Readonly<Record<string, number>> }
export interface Balken { wert: string; text: string; anzahl: number; prozent: number }

export const prozent = (teil: number, ganz: number) => (ganz > 0 ? Math.round((teil / ganz) * 100) : 0);

/** Balken in der Reihenfolge der Optionen; `sortiert` = nach Anzahl absteigend (bei Gleichstand Optionsreihenfolge). */
export function balken(z: Zaehlung, optionen: readonly { wert: string; text: string }[], sortiert = false): Balken[] {
  const b = optionen.map(o => ({ wert: o.wert, text: o.text, anzahl: z.werte[o.wert] ?? 0, prozent: prozent(z.werte[o.wert] ?? 0, z.n) }));
  return sortiert ? b.map((x, i) => ({ x, i })).sort((a, c) => c.x.anzahl - a.x.anzahl || a.i - c.i).map(({ x }) => x) : b;
}

/** Mittelwert über Zahlen-Antworten (Sterne/Skala), eine Nachkommastelle. Nicht-Zahlen zählen nicht. */
export function mittel(z: Zaehlung): number {
  let summe = 0, anzahl = 0;
  for (const [w, n] of Object.entries(z.werte)) { const v = Number(w); if (Number.isFinite(v)) { summe += v * n; anzahl += n; } }
  return anzahl ? Math.round((summe / anzahl) * 10) / 10 : 0;
}

/** Anteil der Antworten mit einem der Werte, bezogen auf alle Antworten ohne `ausser` (z. B. „nutze ich nicht“). */
export function anteil(z: Zaehlung, werte: string[], ausser: string[] = []): number {
  const ganz = z.n - ausser.reduce((s, w) => s + (z.werte[w] ?? 0), 0);
  return prozent(werte.reduce((s, w) => s + (z.werte[w] ?? 0), 0), ganz);
}

/** Verteilung einer Skala von..bis (fehlende Stufen = 0), für das kleine Säulendiagramm. */
export const stufen = (z: Zaehlung, von: number, bis: number) =>
  Array.from({ length: bis - von + 1 }, (_, i) => ({ stufe: von + i, anzahl: z.werte[String(von + i)] ?? 0 }));
