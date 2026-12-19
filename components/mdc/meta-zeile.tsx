// ============================================================
// MDC — die kleine graue Zeile unter dem Namen (Handy-Ansicht)
// ============================================================
//
// Am Handy fallen in den Tabellen die meisten Spalten weg; was dort stand,
// rückt als eine graue Zeile unter den Namen:
//
//   Nr. 146 · 41 TN · Ø 150,80 · 2,50 % · 120,66 €
//
// Bis 19.12.2026 war das EIN Textstück, und der Browser brach es um, wo
// gerade Platz war — mitten in einer Angabe. Auf der Rangliste stand dann
// „120,66" am Zeilenende und das „€" allein darunter (vom Betreiber
// gemeldet). Genauso konnte „41" von „TN" oder „28" von „Starter"
// getrennt werden.
//
// Deshalb bekommt jede Angabe hier ihren eigenen Kasten, der nicht umbrechen
// darf (`.mdc-meta-teil`): Getrennt wird nur ZWISCHEN den Angaben. Der
// Trenner „·" hängt am Ende der vorangehenden Angabe und bleibt damit auf
// der vollen Zeile stehen, statt die nächste anzuführen — so herum liest es
// sich wie im Satz.
//
// Neue Handy-Zeilen bitte über diese Komponente bauen und nicht wieder als
// einen zusammengesetzten String: Die Teile sind der ganze Punkt.
// ============================================================

import { Fragment, type ReactNode } from 'react';

export function MetaZeile({
  teile,
  nurSchmal = true,
}: {
  /** Je Eintrag eine Angabe. Leere Einträge fallen weg — so darf der Aufrufer
   *  ohne Umstand `bedingung && '…'` schreiben. */
  teile: ReactNode[];
  /** Normalerweise steht die Zeile nur am Handy (am PC gibt es die Spalten).
   *  `false` zeigt sie immer. */
  nurSchmal?: boolean;
}) {
  const echte = teile.filter(t => t !== null && t !== undefined && t !== false && t !== '');
  if (echte.length === 0) return null;

  return (
    <span className={nurSchmal ? 'mdc-narrow-only mdc-row-meta' : 'mdc-row-meta'}>
      {echte.map((teil, i) => (
        <Fragment key={i}>
          <span className="mdc-meta-teil">
            {teil}
            {i < echte.length - 1 ? ' ·' : ''}
          </span>
          {i < echte.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </span>
  );
}
