// Mein Bereich → Mein Spielplan. Der Server legt die Ergebnisse 2026/27 bei (statisch,
// neu gebaut nach jedem Spielbericht über ergebnisSeitenMarkieren); alles Weitere im
// Browser: components/mdu/mein-spielplan.tsx.
import { MeinSpielplan } from '@/components/mdu/mein-spielplan';
import { ladeErgebnisse27 } from '@/lib/server/ergebnisse-2027';

export default async function MeinSpielplanPage() {
  const { byKey } = await ladeErgebnisse27();
  return <MeinSpielplan ergebnisse={byKey} />;
}
