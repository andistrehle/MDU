'use server';

// ============================================================
// MDC — Beitrag bei Facebook einstellen
// ============================================================
//
// Der Text kommt aus `lib/mdc/facebook-post.ts` und steht vorher am
// Bildschirm; abgeschickt wird nur, was dort bestätigt wurde — auch hier
// entscheidet der Mensch, nicht die Seite.
//
// Wie bei allen Verwaltungsaktionen wird der Zugang selbst nachgeprüft: Eine
// Aktion ist eine eigene Adresse im Netz und darf sich nicht darauf verlassen,
// dass der Proxy vor ihr aufgepasst hat.
// ============================================================

import {
  facebookStatus, posteAufFacebook, posteBilderAufFacebook, FacebookFehler,
} from '@/lib/mdc/facebook-api';
import { aktuellerFacebookPost } from '@/lib/mdc/facebook-post';
import { bildDatenAus, ranglisteBild } from '@/lib/mdc/facebook-bild';
import { MDC_ORIGIN } from '@/lib/mdc/site';
import { darfVerwalten } from '@/lib/mdc/zugang';

export type PostErgebnis =
  | { ok: true; url: string }
  | { ok: false; fehler: string };

/**
 * Zugang: zentral in `lib/mdc/zugang.ts`.
 *
 * Bis 23.12.2026 stand hier eine eigene Prüfung, die NUR die
 * `Authorization`-Kopfzeile las. Seit 13.12.2026 kommt man aber auch über das
 * Formular der Abweisungsseite herein (`?zugang=…` an der Adresse, siehe
 * `proxy.ts`) — wer diesen Weg nahm, bekam hier „Kein Zugang" zu sehen,
 * obwohl die Seite aufging. `darfVerwalten()` liest beide Wege.
 */
const zugangGeprueft = darfVerwalten;

export async function posteRangliste(text: string): Promise<PostErgebnis> {
  if (!await zugangGeprueft()) return { ok: false, fehler: 'Kein Zugang zur Turnierverwaltung.' };

  const status = facebookStatus();
  if (!status.canPost) {
    return { ok: false, fehler: `Facebook ist nicht eingerichtet: ${status.missing.join(', ')}.` };
  }

  const inhalt = text.trim();
  if (inhalt.length < 20) {
    return { ok: false, fehler: 'Der Beitrag ist leer oder viel zu kurz.' };
  }
  // Facebook nimmt sehr lange Beiträge an, aber irgendwo ist Schluss — und ein
  // abgeschnittener Beitrag mitten in der Rangliste wäre das Schlechteste.
  if (inhalt.length > 60000) {
    return { ok: false, fehler: 'Der Beitrag ist zu lang für Facebook.' };
  }

  try {
    // Mit Bildern, wenn es welche gibt — der Beitrag soll bei Facebook so
    // aussehen wie hier am Bildschirm. Nur wenn die Wertung noch leer ist,
    // bleibt es beim reinen Text mit Vorschaubild der Seite.
    const post = aktuellerFacebookPost();
    const bilder = post
      ? await Promise.all(
        (['men', 'women'] as const)
          .filter(division => post.daten[division].length > 0)
          .map(async division => ({
            name: `mdc-rangliste-${division === 'men' ? 'herren' : 'damen'}-${post.daten.stand}.png`,
            daten: new Uint8Array(
              await ranglisteBild(bildDatenAus(post.daten, division)).arrayBuffer(),
            ),
          })),
      )
      : [];

    const beitrag = bilder.length
      ? await posteBilderAufFacebook(inhalt, bilder)
      : await posteAufFacebook(inhalt, `${MDC_ORIGIN}/rangliste`);
    return { ok: true, url: beitrag.url };
  } catch (fehler) {
    if (fehler instanceof FacebookFehler) return { ok: false, fehler: fehler.message };
    console.error('[mdc] Facebook-Beitrag fehlgeschlagen', fehler);
    return {
      ok: false,
      fehler: 'Der Beitrag konnte nicht eingestellt werden. Bitte noch einmal versuchen — '
        + 'oder den Text kopieren und von Hand einstellen.',
    };
  }
}
