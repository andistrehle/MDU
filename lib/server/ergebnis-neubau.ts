// Ergebnis-Seiten (Tabellen, Ergebnisse, Spielplan, Liga-, Team-, Spieler- und
// Berichtsseiten) zum Neubau markieren. Neu gebaut wird erst beim nächsten
// Aufruf der jeweiligen Seite — kein Schwall an ISR-Schreibvorgängen.
// Danach (nach der Antwort, `after`) den Einzelbericht der geänderten Begegnung
// schreiben lassen (Migration 0076, lib/server/begegnung-bericht.ts).
import 'server-only';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { nachziehen } from '@/lib/server/begegnung-bericht';
import { nachzueglerPruefen } from '@/lib/server/spieltag-nachzuegler';

export function ergebnisSeitenMarkieren() {
  revalidatePath('/');
  revalidatePath('/tabellen');
  revalidatePath('/ergebnisse');
  revalidatePath('/spielplan');
  revalidatePath('/ligen/[code]', 'page');
  revalidatePath('/ligen/uebergreifend');
  revalidatePath('/teams/[id]', 'page');
  revalidatePath('/spieler/[playerId]', 'page');
  revalidatePath('/spielbericht/[spiel]', 'page');
  revalidatePath('/mein-team/spielplan');
  try {
    after(async () => {
      try { await nachzueglerPruefen(); } catch (e) { console.error('Nachzügler-Prüfung fehlgeschlagen', e); }
      try { await nachziehen(1); } catch (e) { console.error('Einzelbericht nachziehen fehlgeschlagen', e); }
    });
  } catch { /* außerhalb einer Anfrage: der stündliche Lauf holt es nach */ }
}
