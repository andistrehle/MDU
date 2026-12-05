// ============================================================
// Einzelbericht je Begegnung 2026/27 (Betreiber, 29.11.2026, per Klick-Umfrage)
// ============================================================
// Reine Rechnung: aus einem Spielbericht die Fakten, aus denen Claude den
// Text schreibt (lib/server/begegnung-bericht.ts). Claude bekommt NUR diese
// Zahlen — nichts erfinden. Die Vorlage ohne Claude baut ebenfalls hierauf.
// Ausführlich mit Zwischenüberschriften (Verlauf, Spieler, Highlights, Tabelle).
// ============================================================

import { spielverlauf, type BegegnungDaten } from '@/lib/spieltag-bericht';
import type { TabellenZeile } from '@/lib/tabelle-2027';
import { istNichtBesetzt } from '@/lib/nicht-besetzt';

type Seite = 'home' | 'guest';

export interface SpielerBilanz {
  name: string;
  /** gespielte Einzel: Siege/Niederlagen, Legs dafür/dagegen */
  einzelS: number; einzelN: number; legsFor: number; legsAgainst: number;
  doppelS: number; doppelN: number;
  b180: number; b171: number; hf: number[]; sl: number[];
}

export interface FaktenEingabe {
  d: BegegnungDaten;
  heim: string; gast: string; liga: string;
  datum: string | null;
  ort?: string | null;
  derby?: boolean;
  bestOf: 3 | 5;
  /** Tabelle der Liga ohne diese Begegnung bzw. mit ihr (nur Spiele bis zum selben Datum) */
  tabelleVorher?: TabellenZeile[];
  tabelleNachher?: TabellenZeile[];
  /** Hinspiel derselben Paarung, falls schon gespielt (aus Sicht dieses Spiels: Heim:Gast) */
  hinspiel?: { spiele: string; datum: string | null } | null;
  namen?: (teamId: string) => string;
  /** Frühestes noch offenes Spiel eines Teams bis zu diesem Spieltag (für „spielt erst am …“ statt „Nachholspiel“). */
  offenesSpiel?: (teamId: string) => { datum: string | null; spieltag: number } | null;
}

const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const wochentag = (datum: string | null) => (datum ? WOCHENTAGE[new Date(`${datum}T12:00:00Z`).getUTCDay()] : null);

export function bilanzen(d: BegegnungDaten, side: Seite): SpielerBilanz[] {
  const m = new Map<number, SpielerBilanz>();
  const z = (slot: number): SpielerBilanz | null => {
    const p = d.spieler.find(x => x.side === side && x.slot === slot);
    if (!p || istNichtBesetzt(p.name)) return null;
    let b = m.get(slot);
    if (!b) { b = { name: p.name, einzelS: 0, einzelN: 0, legsFor: 0, legsAgainst: 0, doppelS: 0, doppelN: 0, b180: 0, b171: 0, hf: [], sl: [] }; m.set(slot, b); }
    return b;
  };
  for (const g of d.spiele) {
    if (g.legsHeim == null || g.legsGast == null) continue;
    const [f, a] = side === 'home' ? [g.legsHeim, g.legsGast] : [g.legsGast, g.legsHeim];
    const slots = side === 'home' ? g.heim : g.gast;
    for (const s of g.doppel ? slots : slots.slice(0, 1)) {
      const b = z(s);
      if (!b) continue;
      if (g.doppel) { if (f > a) b.doppelS += 1; else b.doppelN += 1; }
      else { b.legsFor += f; b.legsAgainst += a; if (f > a) b.einzelS += 1; else b.einzelN += 1; }
    }
  }
  for (const h of d.highlights) {
    if (h.side !== side || h.value == null) continue;
    const b = z(h.slot);
    if (!b) continue;
    if (h.type === '180') b.b180 += h.value;
    else if (h.type === '171') b.b171 += h.value;
    else if (h.type === 'high_finish') b.hf.push(h.value);
    else if (h.type === 'short_leg') b.sl.push(h.value);
  }
  // Reihenfolge: Einzelsiege ↓, Niederlagen ↑, Legdifferenz ↓
  return [...m.values()].sort((a, b) => (b.einzelS - a.einzelS) || (a.einzelN - b.einzelN)
    || ((b.legsFor - b.legsAgainst) - (a.legsFor - a.legsAgainst)) || a.name.localeCompare(b.name, 'de'));
}

const platz = (t: TabellenZeile[] | undefined, id: string) => t?.find(z => z.team === id) ?? null;

/**
 * Teams HINTER diesem, die weniger Spiele haben und mit ihren Nachholspielen (je 3 Punkte) gleichziehen oder
 * vorbeiziehen könnten (Betreiber 05.12.2026: „Illuminati spielt einen Tag später und kann sich die Spitze
 * zurückholen“) — dann ist der Platz nur vorläufig. Höchstens drei, die mit den meisten Punkten zuerst.
 */
export function verfolgerMitWenigerSpielen(t: TabellenZeile[], id: string): TabellenZeile[] {
  const ich = t.find(z => z.team === id);
  if (!ich) return [];
  return t.filter(z => z.team !== id && z.pos > ich.pos && z.sp < ich.sp && z.pts + 3 * (ich.sp - z.sp) >= ich.pts)
    .sort((a, b) => b.pts - a.pts || a.pos - b.pos).slice(0, 3);
}

/** Fakten als JSON für Claude. Nur Zahlen und Namen, nichts Gewertetes. */
export function begegnungFakten(x: FaktenEingabe) {
  const { d } = x;
  const v = spielverlauf(d.spiele);
  const name = (side: Seite, slot: number) => d.spieler.find(p => p.side === side && p.slot === slot)?.name ?? '?';
  const gespielt = [...d.spiele].filter(g => g.legsHeim != null && g.legsGast != null).sort((a, b) => a.nr - b.nr);
  const nachNr = new Map(gespielt.map((g, i) => [g.nr, v.staende[i]]));
  const standNach = (nr: number) => { const s = nachNr.get(nr); return s ? `${s[0]}:${s[1]}` : null; };
  const sp = (b: SpielerBilanz) => ({
    name: b.name,
    einzel: `${b.einzelS}:${b.einzelN}`, legsEinzel: `${b.legsFor}:${b.legsAgainst}`,
    doppel: b.doppelS + b.doppelN ? `${b.doppelS}:${b.doppelN}` : null,
    '180er': b.b180 || null, '171er': b.b171 || null,
    highFinishes: b.hf.length ? b.hf : null, shortLegsDarts: b.sl.length ? b.sl : null,
  });
  const tab = (id: string) => {
    const vor = platz(x.tabelleVorher, id), nach = platz(x.tabelleNachher, id);
    if (!nach) return null;
    // Höchstens 3 Tage nach diesem Spiel = für Leser „spielt morgen/am Wochenende“, auch wenn es im Plan ein verlegtes Spiel ist.
    const bald = (datum: string | null) => !!datum && !!x.datum && datum >= x.datum && (Date.parse(datum) - Date.parse(x.datum)) / 864e5 <= 3;
    const hinter = verfolgerMitWenigerSpielen(x.tabelleNachher!, id).map(z => {
      const o = x.offenesSpiel?.(z.team);
      // Betreiber 05.12.2026: „Das ist kein Nachholspiel, sondern einfach einen Tag später.“
      const offen = o ? { datum: o.datum, wochentag: wochentag(o.datum),
        art: bald(o.datum) ? 'spielt nur ein paar Tage später (kein Nachholspiel)' : o.spieltag < d.spieltag ? 'Nachholspiel eines früheren Spieltags' : 'späterer Spieltag' } : null;
      return { team: x.namen?.(z.team) ?? z.team, platz: z.pos, punkte: z.pts, spiele: z.sp, ...(offen ? { offenesSpiel: offen } : {}) };
    });
    return { platzVorher: vor && vor.sp > 0 ? vor.pos : null, platzNachher: nach.pos, punkte: nach.pts, spiele: nach.sp, teams: x.tabelleNachher!.length,
      ...(hinter.length ? { vorlaeufig: true, verfolgerMitWenigerSpielen: hinter } : {}) };
  };
  const sieger = d.e.spieleHome > d.e.spieleAway ? 'heim' : d.e.spieleAway > d.e.spieleHome ? 'gast' : 'unentschieden';
  return {
    liga: x.liga, spieltag: d.spieltag, datum: x.datum, spielstaette: x.ort ?? null, derby: !!x.derby,
    heim: x.heim, gast: x.gast,
    ergebnis: { spiele: `${d.e.spieleHome}:${d.e.spieleAway}`, legs: `${d.e.legsHome}:${d.e.legsAway}`, sieger, tabellenpunkteHeim: d.e.ptsHome, tabellenpunkteGast: d.e.ptsAway },
    modus: `18 Spiele: 16 Einzel und 2 Doppel (Nr. 9 und 18), Best of ${x.bestOf} Legs`,
    verlauf: {
      zwischenstaende: v.staende.map(([a, b]) => `${a}:${b}`).join(' '),
      standNachDerErstenHaelfte: standNach(9),
      fuehrungswechsel: v.fuehrungswechsel,
      groessterRueckstandDesSiegers: v.groessterRueckstand,
      entschiedenNachSpiel: v.entschiedenNach,
    },
    spiele: gespielt.map(g => ({
      nr: g.nr, art: g.doppel ? 'Doppel' : 'Einzel',
      heim: g.heim.map(s => name('home', s)).join(' / '), gast: g.gast.map(s => name('guest', s)).join(' / '),
      legs: `${g.legsHeim}:${g.legsGast}`, sieger: g.legsHeim! > g.legsGast! ? 'heim' : 'gast', standDanach: standNach(g.nr),
    })),
    spielerHeim: bilanzen(d, 'home').map(sp),
    spielerGast: bilanzen(d, 'guest').map(sp),
    tabelle: x.tabelleNachher ? { heim: tab(d.e.home), gast: tab(d.e.away) } : null,
    hinspiel: x.hinspiel ?? null,
  };
}

export type BegegnungFakten = ReturnType<typeof begegnungFakten>;

/** Stabiler Fingerabdruck der Fakten: ändert sich nur, wenn sich am Bericht etwas ändert. */
export const faktenText = (f: BegegnungFakten) => JSON.stringify(f);

// ── Vorlage ohne Claude ──────────────────────────────────────

const liste = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);

function hlText(s: BegegnungFakten['spielerHeim'][number]): string[] {
  const t: string[] = [];
  if (s['180er']) t.push(s['180er'] === 1 ? 'eine 180' : `${s['180er']}× 180`);
  if (s['171er']) t.push(s['171er'] === 1 ? 'eine 171' : `${s['171er']}× 171`);
  for (const v of s.highFinishes ?? []) t.push(`ein ${v}er Finish`);
  for (const v of s.shortLegsDarts ?? []) t.push(`ein ${v}-Darter`);
  return t;
}

/** Schlichter Text aus den Fakten, falls Claude nicht erreichbar ist (ehrlich als `vorlage` vermerkt). */
export function vorlageText(f: BegegnungFakten): { titel: string; inhalt: string[] } {
  const [h, g] = f.ergebnis.spiele.split(':').map(Number);
  const titel = f.ergebnis.sieger === 'unentschieden' ? `${f.heim} und ${f.gast} trennen sich ${f.ergebnis.spiele}`
    : f.ergebnis.sieger === 'heim' ? `${f.heim} gewinnt ${h}:${g} gegen ${f.gast}` : `${f.gast} gewinnt ${g}:${h} bei ${f.heim}`;
  const inhalt: string[] = [];
  inhalt.push(`Am ${f.spieltag}. Spieltag der ${f.liga} trafen ${f.heim} und ${f.gast} aufeinander. Endstand: **${f.ergebnis.spiele}** nach Spielen, ${f.ergebnis.legs} nach Legs.`);
  inhalt.push('## Spielverlauf');
  inhalt.push(`Nach dem ersten Doppel stand es ${f.verlauf.standNachDerErstenHaelfte ?? '–'}.${f.verlauf.entschiedenNachSpiel ? ` Entschieden war die Begegnung nach dem ${f.verlauf.entschiedenNachSpiel}. Spiel.` : ''}`);
  inhalt.push('## Spieler');
  for (const [team, sp] of [[f.heim, f.spielerHeim], [f.gast, f.spielerGast]] as const) {
    const beste = sp.filter(s => Number(s.einzel.split(':')[0]) > 0).slice(0, 2);
    if (beste.length) inhalt.push(`Bei ${team}: ${liste(beste.map(s => `${s.name} (${s.einzel} Einzel, ${s.legsEinzel} Legs)`))}.`);
  }
  const hl = [...f.spielerHeim, ...f.spielerGast].map(s => ({ s, t: hlText(s) })).filter(x => x.t.length);
  if (hl.length) {
    inhalt.push('## Highlights');
    inhalt.push(hl.map(x => `${x.s.name}: ${liste(x.t)}.`).join(' '));
  }
  if (f.tabelle?.heim && f.tabelle.gast) {
    inhalt.push('## Tabelle');
    const th = f.tabelle.heim, tg = f.tabelle.gast;
    const verfolger = [...(th.verfolgerMitWenigerSpielen ?? []), ...(tg.verfolgerMitWenigerSpielen ?? [])]
      .filter((z, i, a) => a.findIndex(y => y.team === z.team) === i);
    inhalt.push(`${f.heim} steht danach ${th.vorlaeufig ? 'vorerst ' : ''}auf Platz ${th.platzNachher}, ${f.gast} ${tg.vorlaeufig ? (th.vorlaeufig ? 'zunächst ' : 'vorerst ') : ''}auf Platz ${tg.platzNachher}.`
      + (verfolger.length ? ` ${liste(verfolger.map(z => `${z.team} (${z.spiele} Spiele)`))} ${verfolger.length > 1 ? 'haben' : 'hat'} noch weniger Spiele und ${verfolger.length > 1 ? 'können' : 'kann'} noch vorbeiziehen.` : ''));
  }
  return { titel, inhalt };
}
