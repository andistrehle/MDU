// ============================================================
// Alle Zeilen einer Abfrage holen, nicht nur die ersten 1000.
// ============================================================
// Supabase (PostgREST) liefert je Abfrage höchstens 1000 Zeilen — OHNE Fehler, der Rest fehlt
// einfach. Am 05.12.2026 hatte match_report_games 1080 Zeilen: In der Einzelrangliste fehlten
// still die Einzel der neuesten Berichte (Hinweis Thomas Küblböck, Treff Nix Freimann). Deshalb
// jede Abfrage über Spiel-/Spieler-/Protokollzeilen ALLER Berichte über diesen Helfer, mit
// eindeutiger Sortierung (sonst kann .range Zeilen doppelt oder gar nicht liefern).
// ============================================================

export const SEITE = 1000;

type Antwort = { data: unknown[] | null; error: { message: string } | null };

/** `abfrage(von, bis)` muss die Abfrage mit `.order('id').range(von, bis)` zurückgeben. */
export async function alleZeilen<T>(abfrage: (von: number, bis: number) => PromiseLike<Antwort>): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (let von = 0; ; von += SEITE) {
    const { data, error } = await abfrage(von, von + SEITE - 1);
    if (error) return { data: out, error };
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < SEITE) return { data: out, error: null };
  }
}
