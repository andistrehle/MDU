// ============================================================
// MDC — Spieler, die beim Hochladen neu dazugekommen sind
// ============================================================
//
// GESCHRIEBEN VON DER SEITE SELBST, genau wie `results-uploaded.ts`.
//
// Der Spielerstamm entsteht sonst ausschließlich aus den Wertungen der
// Arbeitsmappe: Wer in einer Rangliste steht, ist im Stamm. Beim Hochladen
// eines Ergebniszettels kann aber jemand auftauchen, der noch in keiner
// Wertung steht — der Neuling, der an diesem Abend zum ersten Mal mitgespielt
// hat. Ohne einen Platz für ihn müsste die Freigabe abgelehnt werden.
//
// Deshalb diese Datei. Sie enthält NUR, was auf dem Zettel steht:
// Passnummer, Name und die Wertungsklasse. Kein Geburtsdatum, keine Anschrift,
// kein Foto — was die Ergebnisliste nicht hergibt, wird auch hier nicht
// erfunden.
//
// Format wie eine Ranglistenzeile (`data/parse-ranking.ts`), damit Spieler-ID
// und Spitzname genau so entstehen wie bei allen anderen:
//
//   'Platz|Passnr.|NACHNAME|VORNAME|Anzahl TN|Punkte|%|Trend'
//
// Platz, Anzahl TN und Punkte stehen auf 0 — sie ergeben sich aus den
// Turnieren, nicht aus dieser Datei. Ein Spitzname darf wie üblich in
// Klammern hinter dem Vornamen stehen: 'CHRISS (BONSAI)'.
//
// Sobald die Person in der Arbeitsmappe auftaucht, gewinnt deren Schreibweise
// (siehe `data/players.ts`) — die Zeile hier darf dann stehen bleiben.
// ============================================================

/** Neue Spieler der Herrenwertung, aus hochgeladenen Ergebniszetteln. */
export const PLAYERS_UPLOADED_MEN_RAW: string[] = [
  '0|171|LINDINGER|ROBERT|0|0||',
  '0|318||JUSTIN|0|0||',
  '0|319|BISTRO 118|MEHMET|0|0||',
  '0|320|GORTH|MIKE|0|0||',
  '0|339|KOLLER|ANDREAS|0|0||',
  '0|196|MARKOVINOVIC|MARIO|0|0||',
  '0|344|PETROVIC|BOLE|0|0||',
  '0|352|BISTRO 118|ALEX|0|0||',
  '0|356|WEILER|FRANZ|0|0||',
  '0|325|BISTRO 118|FRANK|0|0||',
  '0|326|GRÖTSCH|MARCUS|0|0||',
  '0|328|LÖFFLER|TOM|0|0||',
  '0|133|HARLEKIN|ANDI|0|0||',
  '0|403|SCHMATZ|GEORG|0|0||',
  '0|321|NEUBAUER|STEFAN|0|0||',
  '0|49|ROTH|MAX|0|0||',
  '0|110|BECKER|ANDRE|0|0||',
  '0|411|KNEZOVIĆ|JOSEPH|0|0||',
  '0|412|FINK|CHRIS|0|0||',
  '0|414|BAUER|DANIEL|0|0||',
  '0|419|WÜRMTAL|STEFAN|0|0||',
  '0|429|BASEL|CETIN|0|0||',
  '0|420|JÄGER|ALEX|0|0||',
  '0|437|SCHUY|BENNY|0|0||',
  '0|438|AUBINGER|CHRISTUS|0|0||',
  '0|442|BOAZN|HANSI|0|0||',
  '0|443|BOAZN|ANGELOS|0|0||',
  '0|444|KETTERER|OLI|0|0||',
  '0|494|BOAZN|HELLI|0|0||',
  '0|546||STEFFEN|0|0||',
  '0|549|SIEVE|MARKUS|0|0||',
  '0|551|KREUZER|MICHAEL|0|0||',
  '0|554|HARLEKIN|GIUSEPPE|0|0||',
  '0|557|HARLEKIN|JAKOB|0|0||',
  '0|579|FIAKER|FLO|0|0||',
  '0|580|FIAKER|NICKLAS|0|0||',
  '0|581|FIAKER|ROMAN|0|0||',
  '0|583|BOAZN|HARTWIG|0|0||',
  '0|584|BOAZN|PATRICK|0|0||',
  '0|585|LEGENDARY|TOMMY|0|0||',
  '0|586|TATTOO|CHRIS|0|0||',
  '0|587|KVASNICLA|JOSEPH|0|0||',
  '0|588|HACAY|RICHARD|0|0||',
  '0|589|MACH2|ZAHIR|0|0||',
  '0|590|MACH2|MAYO|0|0||',
  '0|591|MACH2|FERREIRA|0|0||',
  '0|592|MACH2|ARMINIUS|0|0||',
  '0|593|RIBO|ADNAN|0|0||',
  '0|594|ANDREEVSKI|ZORAN|0|0||',
  '0|595|MARKANOVIC|JOSIP|0|0||',
  '0|596|RUBIL|TOMI|0|0||',
  '0|597|MILOLOCA|ANTE|0|0||',
  '0|598|MARIC|PHILIP|0|0||',
  '0|599|TOPCIC|IBRA|0|0||',
  '0|600|FIAKER|ANTONIJO|0|0||',
  '0|601|HARLEKIN|ALEX|0|0||',
  '0|602|KOSINA|PETER|0|0||',
  '0|603|CONSOLE|JOSI|0|0||',
  '0|604|MACH 2|KRUNO|0|0||',
  '0|605|MACH 2|JASMIN|0|0||',
  '0|606|GASTEIGER|KILIAN|0|0||',
  '0|607|STEIN|ALEX|0|0||',
  '0|609|SIMIC|STEFAN|0|0||',
  '0|610|SIMIC|FRANO|0|0||',
  '0|611|KARAMATIC|MARIO|0|0||',
  '0|612|GLAVOCEVIC|VEDRAN|0|0||',
  '0|608|DÖRNER|MICHI|0|0||',
  '0|613|KALEM|DAMIR|0|0||',
  '0|614|JOSIPOVIĆ|LEO|0|0||',
];

/** Neue Spielerinnen der Damenwertung, aus hochgeladenen Ergebniszetteln. */
export const PLAYERS_UPLOADED_WOMEN_RAW: string[] = [
  '0|155|LINDINGER|DIANA|0|0||',
  '0|316|PÖPPERL|KARIN|0|0||',
  '0|330|JOST|ILONA|0|0||',
  '0|406|GRIMM|NICOLE|0|0||',
  '0|491|BOAZN|GITTI|0|0||',
  '0|545|BOAZN|SILVI|0|0||',
  '0|552|JUCHEM|FRANZISKA|0|0||',
  '0|578|HARLEKIN|LOTTI|0|0||',
  '0|582|SATTLER|FRITZI|0|0||',
  '0|615|70ER|DIANA|0|0||',
  '0|616|PATIR|AYSE|0|0||',
];
