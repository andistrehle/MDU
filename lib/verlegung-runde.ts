// ============================================================
// Verlegen nur innerhalb der eigenen Runde (Betreiber 18.12.2026; Spielbedingungen 7.2; Anlass Illuminati – DC Animals,
// Hinrundenspiel vom 19.12.2026 auf den 19.03.2027 verlegt und ohne Ligaleitung übernommen).
// Ein Spiel muss in SEINER Hin- bzw. Rückrunde nachgeholt werden. Liegt der neue Termin danach (oder überhaupt
// außerhalb der Saison), geht die Verlegung nach der Bestätigung des Gegners an die Ligaleitung zur Freigabe —
// von selbst übernommen wird sie nicht. Die Ligaleitung selbst („Termin direkt ändern“) ist nicht gebunden.
// Rein, ohne Spielplan-Import (Browser + Server).
// ============================================================

export type FreigabeGrund = 'vor_saison' | 'nach_saison' | 'nach_hinrunde';

export interface RundenGrenzen { saisonStart: string; saisonEnde: string; hinrundeEnde: string }

/** Warum die Ligaleitung freigeben muss — oder null, wenn die TCs den Termin unter sich ausmachen dürfen. */
export function freigabeGrund(datum: string, half: 'hin' | 'rueck', g: RundenGrenzen): FreigabeGrund | null {
  if (datum < g.saisonStart) return 'vor_saison';
  if (datum > g.saisonEnde) return 'nach_saison';
  if (half === 'hin' && datum > g.hinrundeEnde) return 'nach_hinrunde';
  return null;
}

const tag = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Der Grund in Worten, als Satzteil nach „weil …“ / „Termin …“. */
export function freigabeText(grund: FreigabeGrund, g: RundenGrenzen): string {
  return grund === 'nach_hinrunde'
    ? `der Termin nach dem Ende der Hinrunde (${tag(g.hinrundeEnde)}) liegt – ein Hinrundenspiel muss in der Hinrunde nachgeholt werden`
    : 'der Termin außerhalb der Saison liegt';
}
