// ============================================================
// „nicht besetzt“ — eine Mannschaft tritt zu dritt an (Betreiber 03.12.2026, Klick-Umfrage)
// ============================================================
// Spielbedingungen Ziffer 12: Mit mindestens drei Spielern ist eine Mannschaft angetreten.
// Fehlt einer, steht auf seiner Position (eine von H1–H4 bzw. G1–G4, je Seite höchstens
// EINE) der Platzhalter „nicht besetzt“ — als Spielerzeile ohne Passnummer/Profil, damit
// Formular, Tablet, Zusammenführen und Anzeige ohne Sonderweg funktionieren.
// • Jedes Einzel gegen „nicht besetzt“ ist kampflos verloren: 0:2 (La Liga 0:3), der
//   Gegner gewinnt es — es zählt für ihn in der Einzelrangliste wie ein normaler Sieg.
// • Für den Platzhalter selbst zählt nirgends etwas (keine Rangliste, keine Statistik).
// • Doppel bestreiten die Anwesenden; „nicht besetzt“ ist dort nicht wählbar.
// • Ein Ersatzspieler (5–8) darf die Position später übernehmen (Nachzügler).
// • Stehen in einem Einzel beide Seiten auf „nicht besetzt“, gibt es kein Ergebnis —
//   dann bitte die Ligaleitung fragen (der Bericht lässt sich so nicht absenden).
// Nur zwei Spieler da = Nichtantritt, trägt wie bisher die Ligaleitung als Wertung ein.
// ============================================================

import type { ReportGame, ReportPlayer } from '@/lib/supabase/match-reports';

export const NICHT_BESETZT = 'nicht besetzt';

export const istNichtBesetzt = (name: string | null | undefined) =>
  !!name && name.trim().toLowerCase() === NICHT_BESETZT;

type Seite = 'home' | 'guest';
const p = (liste: ReportPlayer[], slot: number | null) => (slot == null ? undefined : liste.find(x => x.slot === slot));
const nb = (liste: ReportPlayer[], slot: number | null) => istNichtBesetzt(p(liste, slot)?.name);

/** Legs eines kampflos verlorenen Einzels (Sieger, Verlierer). */
export const kampflosLegs = (bestOf: 3 | 5): [number, number] => [bestOf === 5 ? 3 : 2, 0];

/** Ist dieses Spiel kampflos (genau eine Seite „nicht besetzt“)? Gibt die fehlende Seite zurück. */
export function kampflosSeite(g: ReportGame, heim: ReportPlayer[], gast: ReportPlayer[]): Seite | null {
  if (g.game_type !== 'single') return null;
  const h = nb(heim, g.home_slot), a = nb(gast, g.guest_slot);
  return h && !a ? 'home' : a && !h ? 'guest' : null;
}

/**
 * Trägt in jedes Einzel mit „nicht besetzt“ das kampflose Ergebnis ein (überschreibt auch ein
 * anders eingetragenes — anders kann es nicht ausgehen). Gibt dieselbe Liste zurück, wenn sich
 * nichts ändert (für React-State ohne Schleife).
 */
export function kampflosAuffuellen(games: ReportGame[], heim: ReportPlayer[], gast: ReportPlayer[], bestOf: 3 | 5): ReportGame[] {
  const [sieg, null_] = kampflosLegs(bestOf);
  let anders = false;
  const neu = games.map(g => {
    const s = kampflosSeite(g, heim, gast);
    if (!s) return g;
    const lh = s === 'home' ? null_ : sieg, lg = s === 'home' ? sieg : null_;
    if (g.legs_home === lh && g.legs_guest === lg) return g;
    anders = true;
    return { ...g, legs_home: lh, legs_guest: lg };
  });
  return anders ? neu : games;
}

/**
 * Nimmt kampflose Ergebnisse zurück, die nicht mehr kampflos sind, weil „nicht besetzt“ auf einen
 * anderen Platz gewandert ist oder dort jetzt ein Spieler steht (12.12.2026: Black Storm – Dart's Vaders,
 * „nicht besetzt“ nacheinander auf G1–G4 gewählt → 16 Einzel blieben 2:0 stehen). Nur Einzel, die noch
 * genau das kampflose Ergebnis tragen, werden geleert — ein von Hand eingetragenes bleibt.
 */
export function kampflosZuruecknehmen(
  games: ReportGame[], alt: { heim: ReportPlayer[]; gast: ReportPlayer[] }, neu: { heim: ReportPlayer[]; gast: ReportPlayer[] }, bestOf: 3 | 5,
): ReportGame[] {
  const [sieg, null_] = kampflosLegs(bestOf);
  let anders = false;
  const n = games.map(g => {
    const vorher = kampflosSeite(g, alt.heim, alt.gast);
    if (!vorher || kampflosSeite(g, neu.heim, neu.gast) === vorher) return g;
    const lh = vorher === 'home' ? null_ : sieg, lg = vorher === 'home' ? sieg : null_;
    if (g.legs_home !== lh || g.legs_guest !== lg) return g;
    anders = true;
    return { ...g, legs_home: null, legs_guest: null };
  });
  return anders ? n : games;
}

/** Prüft die Regeln oben. Gibt die erste Meldung zurück (mit Ort wie im Formular), sonst null. */
export function nichtBesetztFehler(games: ReportGame[], heim: ReportPlayer[], gast: ReportPlayer[], bestOf: 3 | 5): { text: string; ort: string } | null {
  for (const [liste, pre] of [[heim, 'H'], [gast, 'G']] as const) {
    const leer = liste.filter(x => istNichtBesetzt(x.name));
    if (leer.some(x => x.slot > 4)) return { text: `„${NICHT_BESETZT}“ gibt es nur auf ${pre}1–${pre}4 – Ersatzplätze bitte einfach leer lassen.`, ort: 'aufstellung' };
    if (leer.length > 1) return { text: `Auf ${pre}1–${pre}4 darf höchstens ein Platz „${NICHT_BESETZT}“ sein – mit nur zwei Spielern ist die Mannschaft nicht angetreten (bitte die Ligaleitung informieren).`, ort: 'aufstellung' };
  }
  const [sieg] = kampflosLegs(bestOf);
  for (const g of games) {
    if (g.game_type === 'double') {
      if (nb(heim, g.home_slot) || nb(heim, g.home_slot2) || nb(gast, g.guest_slot) || nb(gast, g.guest_slot2)) {
        return { text: `Spiel ${g.game_no} (Doppel): „${NICHT_BESETZT}“ kann kein Doppel spielen – bitte zwei anwesende Spieler wählen.`, ort: `spiel-${g.game_no}` };
      }
      continue;
    }
    if (nb(heim, g.home_slot) && nb(gast, g.guest_slot)) {
      return { text: `Spiel ${g.game_no}: Auf beiden Seiten „${NICHT_BESETZT}“ – bitte einen Ersatzspieler einsetzen oder die Ligaleitung fragen.`, ort: `spiel-${g.game_no}` };
    }
    const s = kampflosSeite(g, heim, gast);
    if (s && !((s === 'home' ? g.legs_guest : g.legs_home) === sieg && (s === 'home' ? g.legs_home : g.legs_guest) === 0)) {
      return { text: `Spiel ${g.game_no}: Gegen „${NICHT_BESETZT}“ ist das Spiel kampflos ${s === 'home' ? `0:${sieg}` : `${sieg}:0`}.`, ort: `spiel-${g.game_no}` };
    }
  }
  return null;
}
