import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DesktopHeader } from '@/components/mdu/desktop-header';
import { Footer } from '@/components/mdu/footer';
import { PageBanner } from '@/components/mdu/page-banner';
import { BASIS_FRAGEN, type Frage } from '@/lib/umfrage';
import { UMFRAGE_ERGEBNIS as E } from '@/lib/data/umfrage-website-2026';
import { anteil, balken, mittel, stufen, type Zaehlung } from '@/lib/umfrage-auswertung';
import { ANGEBOT, PREISE, SAISON_NORMAL_CENTS, angebotAktiv, euroText } from '@/lib/premium';

// ============================================================
// Ergebnisse der Website-Umfrage November 2026 (Betreiber, 01.12.2026, per Klick-Umfrage)
// ============================================================
// Highlights oben, „Ihr habt gesagt – wir haben gemacht“, was als Nächstes kommt, ausgewählte
// Stimmen (anonym, leicht geglättet), dann jede Frage als Balken. Zahlen fest aus
// lib/data/umfrage-website-2026.ts, Rechnung lib/umfrage-auswertung.ts (getestet).
// Öffentlich seit 18.12.2026 (ERGEBNIS_LIVE, Betreiber per Klick-Umfrage); davor nur mit ?vorschau=1.
// ============================================================

const ERGEBNIS_LIVE = true;

export const metadata: Metadata = {
  title: 'Ergebnisse der Website-Umfrage',
  description: 'Was 143 Darterinnen und Darter über mdudarts.de denken – und was wir daraus machen.',
  robots: { index: false, follow: false },
};

type Params = { searchParams: Promise<{ vorschau?: string }> };

const F = E.fragen as unknown as Record<string, Zaehlung>;
const frage = (id: string) => BASIS_FRAGEN.find(f => f.id === id) as Frage;

const STIMMEN: { text: string; wer: string }[] = [
  { text: 'Habe gestern den Live-Ticker genutzt – einfach super! Bin total begeistert.', wer: 'Spieler' },
  { text: 'Kein Papierkram mehr, alles sehr übersichtlich.', wer: 'Teamcaptain' },
  { text: 'Einfach alles digital – 100-mal besser als per Hand schreiben.', wer: 'Spieler' },
  { text: 'Ohne großes Einloggen schnell zu meinem Team und mit dem Team schreiben und organisieren.', wer: 'Co-Captain' },
  { text: 'Man kann sich vorab schon Gedanken um die Spieler anderer Teams machen und sich vorbereiten.', wer: 'Spieler' },
  { text: 'Gesamtpaket sehr gut gelungen. Im Gegensatz zu früher sehr professionell – danke!', wer: 'Spieler' },
];

const GEMACHT: { ihr: string; wir: React.ReactNode }[] = [
  { ihr: '„Man muss sich zu viel durch alles prügeln.“',
    wir: <>Spielplan, Ergebnisse, Tabellen und Teams haben jetzt <b>Liga-Knöpfe</b> – es erscheint nur noch deine Liga statt aller fünf. Dazu oben die <b>Suche</b> (Lupe) und auf der Startseite die Karte <b>„Dein Team“</b> mit nächstem Spiel, letztem Ergebnis und Tabellenplatz.</> },
  { ihr: '„Es fehlen Querverbindungen – und beim Zurückgehen landet man ganz woanders.“',
    wir: <>Spiele, Kader, Statistik und Spielberichte sind jetzt untereinander <b>verlinkt</b>, und „Zurück“ bringt dich wieder genau an die Stelle, von der du kamst.</> },
  { ihr: '„Termine meiner Mannschaft als Download für den eigenen Kalender.“',
    wir: <>Gibt es schon: <Link href="/mein-team/spielplan#werkzeuge">Mein Spielplan → Werkzeuge</Link> – als Abo aktualisiert sich dein Kalender sogar von selbst. „Mein Spielplan“ ist außerdem aufgeräumt: kommende Spiele oben, gespielte mit Ergebnis darunter.</> },
  { ihr: 'Viel Lob für den Live-Ticker.',
    wir: <>Jetzt mit <b>Live-Tabelle</b> („als wäre jetzt Schluss“), Auswechslungen und dem roten Live-Band auf jeder Seite. Und zu jedem Spiel gibt es einen eigenen <b>Spielbericht zum Lesen</b>.</> },
];

// Lob für den Team Manager (Betreiber 18.12.2026): Rückmeldungen von Teams an den Betreiber, NICHT aus der Umfrage —
// deshalb ein eigener Abschnitt und nicht unter „Eure Stimmen“. Das Angebot blendet sich nach dem 06.01. beim nächsten Neubau aus.
const TM_LOB = [
  'Super für die Team-Organisation.',
  'Klasse Tool, um sein Team zu managen.',
  'Der Captain weiß jederzeit, ob genug Leute zusammen sind.',
  'Die digitale Mannschaftskasse ist klasse.',
  'Die Gegneranalyse ist super, um sich vorzubereiten.',
  'Die nächsten Spiele immer im Blick.',
  'Wenn alle ein Konto haben, macht es richtig viel Sinn.',
];

// Die Umfrage ist vom November — was sich seither messbar getan hat, steht als „Stand …“ daneben (Betreiber 18.12.2026).
// Quellen: Spieltagsbericht 11.–13.12. (Live-Quote), app_installationen, push_subscriptions. Die Umfragezahlen selbst bleiben.
const STAND = '18.12.2026';
const SEITHER = { liveVon: '13 von 15', liveWann: '11.–13.12.', appGeraete: 130, pushGeraete: 96 };

// Seit dem Ende der Umfrage (28.11.) dazugekommen — ohne Zitat, deshalb nicht unter „Ihr habt gesagt“.
const NEU_SEITHER: React.ReactNode[] = [
  <><b>Tablet im Lokal</b> für alle Teams – einmal koppeln, am Spieltag trägt jeder am Tisch ein. <Link href="/faq#tablet-im-lokal">So geht&apos;s</Link></>,
  <><b>Heim und Gast</b> können den Spielbericht eintragen – wer gerade Zeit hat.</>,
  <><b>Highlights aller Ligen</b> und ein Ligavergleich auf einer Seite. <Link href="/ligen/uebergreifend">Ansehen</Link></>,
  <><b>Spiel verlegen</b>, auch wenn der neue Termin noch nicht feststeht.</>,
];

const NAECHSTES = [
  { titel: 'Turnier- und Eventkalender', text: 'Platz 1 eurer Wünsche – Turniere und Events in und um München an einem Ort.', stimmen: F.wunsch.werte.kalender },
  { titel: 'Live-Ergebnisse per WhatsApp', text: 'Läuft schon als Test in einer Team-Gruppe: jedes Spiel landet sofort im Chat.', stimmen: F.wunsch.werte.whatsapp },
  { titel: 'Schwarzes Brett', text: 'Spieler gesucht, Team gesucht, Flohmarkt.', stimmen: F.wunsch.werte.brett },
];

export default async function UmfrageErgebnissePage({ searchParams }: Params) {
  if (!ERGEBNIS_LIVE && (await searchParams).vorschau !== '1') notFound();
  const sterne = mittel(F.gesamt), empf = mittel(F.empfehlen);
  const kacheln = [
    { wert: `${sterne.toFixed(1).replace('.', ',')} ★`, text: 'Gesamtnote (von 5)' },
    { wert: `${empf.toFixed(1).replace('.', ',')}`, text: 'Weiterempfehlen (von 10)' },
    { wert: `${anteil(F.zurecht, ['sehr', 'meist'])} %`, text: 'finden sich gut zurecht' },
    { wert: `${anteil(F.spielbericht, ['5', '4'], ['nicht'])} %`, text: 'zufrieden mit dem digitalen Spielbericht' },
    { wert: `${anteil(F.bericht, ['immer', 'manchmal'])} %`, text: 'lesen den Spieltagsbericht' },
  ];

  return (
    <div style={{ background: 'var(--th-bg-page)', color: 'var(--th-text-strong)', minHeight: '100vh', position: 'relative', isolation: 'isolate' }}>
      <style>{CSS}</style>
      <DesktopHeader activeHref="/news" />
      <PageBanner eyebrow="Umfrage" title="Eure Meinung zur Website" boardRight="max(20px, calc(50vw - 300px))" />
      <div className="ue-wrap">
        {!ERGEBNIS_LIVE && <div className="ue-vorschau">Vorschau – noch nicht veröffentlicht</div>}
        <p className="ue-lead">
          Vom 15. bis 28. November haben <b>{E.teilgenommen} von euch</b> bei der Umfrage zu mdudarts.de mitgemacht. Danke dafür! 🎯
          Hier ist, was dabei herauskam – und was wir daraus machen.
        </p>

        <div className="ue-kacheln">
          {kacheln.map(k => <div key={k.text} className="ue-kachel"><div className="ue-zahl">{k.wert}</div><div className="ue-ktext">{k.text}</div></div>)}
        </div>

        <h2 className="ue-h2">Ihr habt gesagt – wir haben gemacht</h2>
        <div className="ue-liste">
          {GEMACHT.map(g => (
            <div key={g.ihr} className="ue-gemacht"><div className="ue-ihr">{g.ihr}</div><div className="ue-wir">{g.wir}</div></div>
          ))}
        </div>

        <p className="ue-klein" style={{ marginTop: 14 }}>Und seit der Umfrage ist noch dazugekommen:</p>
        <ul className="ue-lob">
          {NEU_SEITHER.map((n, i) => <li key={i}>{n}</li>)}
        </ul>

        <h2 className="ue-h2">Eure Stimmen</h2>
        <div className="ue-stimmen">
          {STIMMEN.map(s => <figure key={s.text} className="ue-stimme"><blockquote>„{s.text}“</blockquote><figcaption>– {s.wer}</figcaption></figure>)}
        </div>
        <p className="ue-klein">
          Bei „Was nervt dich?“ schrieben 15 von 18 sinngemäß „nichts“ oder „passt alles“. Kritik gab es vor allem an der Übersicht (siehe oben – erledigt).
          Einzelne wünschen sich die Pokalspiele zurück und die Doppel wieder in der Mitte des Spielabends.
        </p>

        <h2 className="ue-h2">Und der Team Manager?</h2>
        <p className="ue-klein">
          {F.team_manager.werte.ja} von {F.team_manager.n} sagen in der Umfrage: Unser Team nutzt ihn schon. Und das hören wir von den Teams, die ihn haben:
        </p>
        <ul className="ue-lob">
          {TM_LOB.map(t => <li key={t}>{t}</li>)}
        </ul>
        <div className="ue-tm">
          <b>Wie, du hast den Team Manager noch nicht?</b>
          <div className="ue-wir">
            Dann teste ihn einfach 14 Tage kostenlos und unverbindlich. Gefällt er dir nicht, endet der Test von selbst – du musst nichts kündigen.
          </div>
          {angebotAktiv() && (
            <div className="ue-angebot">
              🎄 <b>{ANGEBOT.name}:</b> Der Saisonpass für die restliche Saison kostet bis {ANGEBOT.bisText} nur{' '}
              <b>{euroText(ANGEBOT.cents)}</b> statt <s>{euroText(SAISON_NORMAL_CENTS)}</s> – oder wie gehabt {euroText(PREISE.monat.cents)} im Monatsabo.
            </div>
          )}
          <Link href="/mein-team/premium" className="ue-knopf">14 Tage kostenlos testen</Link>
        </div>

        <h2 className="ue-h2">Was als Nächstes kommt</h2>
        <p className="ue-klein">Eure drei Top-Wünsche ({F.wunsch.n} haben gewählt, je bis zu drei Kreuze):</p>
        <div className="ue-liste">
          {NAECHSTES.map((n, i) => (
            <div key={n.titel} className="ue-next"><span className="ue-platz">{i + 1}</span><div><b>{n.titel}</b> <span className="ue-klein">· {n.stimmen} Stimmen</span><div className="ue-klein" style={{ marginTop: 2 }}>{n.text}</div></div></div>
          ))}
        </div>

        <p className="ue-klein" style={{ marginTop: 10 }}>
          Schon erledigt: „Mehr Statistiken“ ({F.wunsch.werte.statistik} Stimmen) – die <Link href="/ligen/uebergreifend">Highlights aller Ligen mit Ligavergleich</Link> gibt es seit Dezember.
        </p>

        <h2 className="ue-h2">Alle Fragen im Detail</h2>
        <p className="ue-klein">Prozent beziehen sich auf alle, die die jeweilige Frage beantwortet haben (n). Bei „mehrere möglich“ ergeben die Balken zusammen mehr als 100 %. Die Zahlen sind der Stand der Umfrage im November – wo sich seither viel getan hat, steht es dabei.</p>

        <Gruppe titel="Wer hat mitgemacht?">
          <Fragebalken id="rolle" />
          <Fragebalken id="haeufigkeit" />
          <Fragebalken id="geraet" hinweis={`In der Umfrage hatten ${F.geraet.werte.app} von euch die MDU als App auf dem Startbildschirm. Stand ${STAND}: auf rund ${SEITHER.appGeraete} Geräten.`} />
        </Gruppe>

        <Gruppe titel="Aussehen und Bedienung">
          <Fragebalken id="modus" hinweis="Umschalten zwischen Old School (hell) und New Design (dunkel) geht oben in der Kopfzeile." />
          <Sterne />
          <Fragebalken id="zurecht" />
        </Gruppe>

        <Gruppe titel="Funktionen">
          <Fragebalken id="bereiche" sortiert mehrere />
          <Fragebalken id="spielbericht" />
          <Fragebalken id="push" hinweis={<>Stand {STAND}: auf {SEITHER.pushGeraete} Geräten eingeschaltet. Wie das geht, steht in den <Link href="/faq#push">FAQ</Link>.</>} />
          <Fragebalken id="bericht" />
          <Fragebalken id="ticker" hinweis={<>Das war im November, kurz nach dem Start. Inzwischen ist er angekommen: Am Wochenende {SEITHER.liveWann} wurden <b>{SEITHER.liveVon} Begegnungen</b> live eingetragen. Er läuft an jedem Spielabend unter <Link href="/live">mdudarts.de/live</Link>.</>} />
          <Fragebalken id="wunsch" sortiert mehrere />
        </Gruppe>

        <Gruppe titel="Team Manager">
          <Fragebalken id="team_manager" />
          <Fragebalken id="tm_nein" titel="Und wer „Nein“ gesagt hat:" hinweis={<>{F.tm_nein.werte.stur} bleiben stur – wir nehmen&apos;s sportlich 😄 Für alle anderen: <Link href="/mein-team/premium">14 Tage kostenlos testen</Link>.</>} />
        </Gruppe>

        <Gruppe titel="Weiterempfehlen">
          <Skala />
        </Gruppe>

        <p className="ue-klein" style={{ marginTop: 28 }}>
          Die Umfrage war anonym. {E.teilgenommen} Teilnahmen, davon {E.ned}× „Geh ma ned auf&apos;n Wecker“ 😄 – auch das zählt.
        </p>
      </div>
      <Footer />
    </div>
  );
}

function Gruppe({ titel, children }: { titel: string; children: React.ReactNode }) {
  return <section className="ue-gruppe"><h3 className="ue-h3">{titel}</h3>{children}</section>;
}

function Fragebalken({ id, sortiert, mehrere, titel, hinweis }: { id: string; sortiert?: boolean; mehrere?: boolean; titel?: string; hinweis?: React.ReactNode }) {
  const f = frage(id), z = F[id];
  const opt = (f.optionen ?? []).filter(o => o.wert !== 'sonst' && !(id === 'bereiche' && o.wert === 'nicht'));
  const b = balken(z, opt, sortiert);
  const max = Math.max(...b.map(x => x.prozent), 1);
  return (
    <div className="ue-frage">
      <div className="ue-ftitel">{titel ?? f.frage} <span className="ue-n">n = {z.n}{mehrere ? ' · mehrere möglich' : ''}</span></div>
      {b.map(x => (
        <div key={x.wert} className="ue-zeile">
          <div className="ue-label">{x.text}</div>
          <div className="ue-spur"><div className="ue-balken" style={{ width: `${(x.prozent / max) * 100}%` }} /></div>
          <div className="ue-wert">{x.prozent} %</div>
        </div>
      ))}
      {hinweis && <div className="ue-hinweis">{hinweis}</div>}
    </div>
  );
}

function Sterne() {
  const z = F.gesamt, s = stufen(z, 1, 5).reverse(), max = Math.max(...s.map(x => x.anzahl), 1);
  return (
    <div className="ue-frage">
      <div className="ue-ftitel">{frage('gesamt').frage} <span className="ue-n">n = {z.n} · Ø {mittel(z).toFixed(1).replace('.', ',')} ★</span></div>
      {s.map(x => (
        <div key={x.stufe} className="ue-zeile">
          <div className="ue-label" aria-label={`${x.stufe} Sterne`}>{'★'.repeat(x.stufe)}<span style={{ opacity: 0.25 }}>{'★'.repeat(5 - x.stufe)}</span></div>
          <div className="ue-spur"><div className="ue-balken" style={{ width: `${(x.anzahl / max) * 100}%` }} /></div>
          <div className="ue-wert">{Math.round((x.anzahl / z.n) * 100)} %</div>
        </div>
      ))}
    </div>
  );
}

function Skala() {
  const z = F.empfehlen, s = stufen(z, 0, 10), max = Math.max(...s.map(x => x.anzahl), 1);
  const begeistert = anteil(z, ['9', '10']);
  return (
    <div className="ue-frage">
      <div className="ue-ftitel">{frage('empfehlen').frage} <span className="ue-n">n = {z.n} · Ø {mittel(z).toFixed(1).replace('.', ',')}</span></div>
      <div className="ue-saeulen" role="img" aria-label={s.map(x => `${x.stufe}: ${x.anzahl}`).join(', ')}>
        {s.map(x => (
          <div key={x.stufe} className="ue-saeule">
            <div className="ue-sanz">{x.anzahl || ''}</div>
            <div className="ue-sbalken" style={{ height: `${(x.anzahl / max) * 100}%` }} />
            <div className="ue-sstufe">{x.stufe}</div>
          </div>
        ))}
      </div>
      <div className="ue-hinweis">{begeistert} % geben eine 9 oder 10 – „sofort, ich schick&apos;s in die Teamgruppe“.</div>
    </div>
  );
}

const CSS = `
.ue-wrap{max-width:760px;margin:0 auto;padding:24px 16px 80px;font-family:var(--font-manrope)}
.ue-vorschau{display:inline-block;background:#9A6B00;color:#fff;font-weight:800;font-size:12px;border-radius:6px;padding:4px 10px;margin-bottom:12px}
.ue-lead{font-size:16px;line-height:1.6;color:var(--th-text-body,var(--th-text-strong));margin:0 0 18px}
.ue-kacheln{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.ue-kachel{background:var(--th-bg-card);border:1px solid var(--th-line-6);border-radius:14px;padding:14px 14px 12px}
.ue-zahl{font-family:var(--font-saira-condensed);font-weight:900;font-size:30px;line-height:1;color:var(--th-accent)}
.ue-ktext{font-size:12.5px;color:var(--th-text-muted);margin-top:6px;line-height:1.35}
.ue-h2{font-family:var(--font-saira-condensed);font-weight:900;font-size:21px;text-transform:uppercase;letter-spacing:.04em;margin:34px 0 10px}
.ue-h3{font-family:var(--font-saira-condensed);font-weight:800;font-size:16px;text-transform:uppercase;letter-spacing:.06em;color:var(--th-text-muted);margin:0 0 10px}
.ue-klein{font-size:13px;color:var(--th-text-muted);line-height:1.55;margin:0 0 10px}
.ue-liste{display:flex;flex-direction:column;gap:10px}
.ue-gemacht{background:var(--th-bg-card);border:1px solid var(--th-line-6);border-radius:12px;padding:12px 14px}
.ue-ihr{font-style:italic;color:var(--th-text-muted);font-size:13.5px}
.ue-wir{font-size:14.5px;line-height:1.55;margin-top:6px}
.ue-wir a,.ue-hinweis a,.ue-klein a,.ue-lob a{color:var(--th-accent);font-weight:700;text-decoration:none}
.ue-next{display:flex;gap:12px;align-items:flex-start;background:var(--th-bg-card);border:1px solid var(--th-line-6);border-radius:12px;padding:12px 14px;font-size:14.5px}
.ue-platz{flex-shrink:0;width:28px;height:28px;border-radius:50%;background:var(--th-accent);color:#fff;font-weight:900;display:flex;align-items:center;justify-content:center;font-family:var(--font-saira-condensed);font-size:17px}
.ue-stimmen{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:10px;margin-bottom:12px}
.ue-stimme{margin:0;background:var(--th-bg-card);border-left:3px solid var(--th-accent);border-radius:8px;padding:12px 14px}
.ue-stimme blockquote{margin:0;font-size:14.5px;line-height:1.5}
.ue-stimme figcaption{font-size:12px;color:var(--th-text-muted);margin-top:6px}
.ue-lob{list-style:none;margin:0 0 12px;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:8px}
.ue-lob li{background:var(--th-bg-card);border:1px solid var(--th-line-6);border-radius:10px;padding:10px 12px 10px 34px;font-size:14.5px;line-height:1.45;position:relative}
.ue-lob li::before{content:'✓';position:absolute;left:12px;top:10px;color:var(--th-accent);font-weight:900}
.ue-tm{background:var(--th-bg-card);border:1px solid var(--th-accent);border-radius:12px;padding:14px;font-size:15.5px}
.ue-angebot{margin-top:10px;font-size:14.5px;line-height:1.55}
.ue-knopf{display:inline-block;margin-top:12px;background:var(--th-accent);color:#fff;font-weight:800;font-size:14.5px;border-radius:10px;padding:10px 16px;text-decoration:none}
.ue-gruppe{margin-top:24px}
.ue-frage{background:var(--th-bg-card);border:1px solid var(--th-line-6);border-radius:12px;padding:14px;margin-bottom:12px}
.ue-ftitel{font-weight:800;font-size:14.5px;margin-bottom:10px;line-height:1.35}
.ue-n{font-weight:500;font-size:12px;color:var(--th-text-faint);white-space:nowrap}
.ue-zeile{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) 44px;gap:10px;align-items:center;padding:4px 0}
.ue-label{font-size:13.5px;line-height:1.3;color:var(--th-text-body,var(--th-text-strong))}
.ue-spur{height:12px;border-radius:6px;background:var(--th-line-4)}
.ue-balken{height:100%;border-radius:6px;background:var(--th-accent);min-width:2px}
.ue-wert{font-family:var(--font-jetbrains-mono);font-size:12.5px;font-weight:700;text-align:right}
.ue-hinweis{font-size:12.5px;color:var(--th-text-muted);margin-top:10px;line-height:1.5}
.ue-saeulen{display:grid;grid-template-columns:repeat(11,1fr);gap:4px;align-items:end;height:150px;margin-top:6px}
.ue-saeule{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}
.ue-sanz{font-family:var(--font-jetbrains-mono);font-size:11px;font-weight:700;margin-bottom:3px}
.ue-sbalken{width:100%;background:var(--th-accent);border-radius:4px 4px 0 0;min-height:2px}
.ue-sstufe{font-size:11.5px;color:var(--th-text-muted);margin-top:4px}
@media (max-width:520px){.ue-zeile{grid-template-columns:minmax(0,1fr) 38px;row-gap:4px}.ue-label{grid-column:1/-1}.ue-spur{grid-column:1}}
`;
