import type { Metadata } from 'next';
import Link from 'next/link';
import { DesktopHeader } from '@/components/mdu/desktop-header';
import { PageBanner } from '@/components/mdu/page-banner';
import { Footer } from '@/components/mdu/footer';
import { Einzelrangliste27 } from '@/components/mdu/einzelrangliste-27';
import { LIGEN_2027, NEUE_SAISON, team27 } from '@/lib/data/saison-2027';
import { ladeEinzel27, ladeErgebnisse27 } from '@/lib/server/ergebnisse-2027';
import { ligaVergleich } from '@/lib/ligauebergreifend';

// Ligaübergreifende Statistiken 2026/27 (Betreiber 13.12.2026, Klick-Umfrage): Highlight-Listen über alle
// Ligen (dieselbe Rechnung wie „Alle Ligen“ in der Einzelrangliste) + Ligavergleich (lib/ligauebergreifend.ts).
// Statisch, neu gebaut über ergebnisSeitenMarkieren.

export const metadata: Metadata = { title: 'Ligaübergreifend' };

const ligaVon = (t: string) => team27(t)?.league;
const eins = (n: number | null) => n == null ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export default async function LigauebergreifendPage() {
  const [einzel, { byKey }] = await Promise.all([ladeEinzel27(), ladeErgebnisse27()]);
  const alle = Object.values(einzel.jeLiga).flat().map(z => ({ ...z, verlauf: [] }));
  const begegnungen: Record<string, number> = {};
  for (const e of Object.values(byKey)) {
    if (e.wertung) continue;
    const l = ligaVon(e.home);
    if (l) begegnungen[l] = (begegnungen[l] ?? 0) + 1;
  }
  const vergleich = ligaVergleich(alle, LIGEN_2027.map(l => l.code), ligaVon, begegnungen);
  const summe = vergleich.reduce((s, v) => ({ b: s.b + v.begegnungen, h: s.h + v.highlights, b180: s.b180 + v.b180, b171: s.b171 + v.b171, hf: s.hf + v.hf, sl: s.sl + v.sl }), { b: 0, h: 0, b180: 0, b171: 0, hf: 0, sl: 0 });

  const karte: React.CSSProperties = { background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, overflow: 'hidden' };
  const h2: React.CSSProperties = { fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 26, letterSpacing: '0.02em', textTransform: 'uppercase', color: 'var(--th-text-strong)', margin: '0 0 12px' };
  const th: React.CSSProperties = { padding: '9px 10px', fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--th-text-muted)', textAlign: 'right', whiteSpace: 'nowrap', borderBottom: '1px solid var(--th-line-4)' };
  const td: React.CSSProperties = { padding: '10px', fontFamily: 'var(--font-jetbrains-mono)', fontSize: 13, color: 'var(--th-text-body)', textAlign: 'right', whiteSpace: 'nowrap', borderBottom: '1px solid var(--th-line-4)' };

  return (
    <div style={{ background: 'var(--th-bg-page)', color: 'var(--th-text-strong)', minHeight: '100vh', position: 'relative', isolation: 'isolate' }}>
      <DesktopHeader activeHref="/ligen" />
      <PageBanner eyebrow={NEUE_SAISON.name} title="Ligaübergreifend" boardRight="max(28px, calc(50vw - 612px))"
        breadcrumb={<Link href="/ligen" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5, color: 'var(--th-text-muted)', textDecoration: 'none' }}>‹ Ligen</Link>} />

      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '28px 16px 80px' }}>
        <section style={{ marginBottom: 36 }}>
          <h2 style={h2}>Highlights aller Ligen</h2>
          <div style={karte}>
            <Einzelrangliste27 zeilen={alle} alle={alle} abende={einzel.spieleJeTeam} nurGesamt />
          </div>
        </section>

        <section>
          <h2 style={h2}>Ligavergleich</h2>
          <div style={karte}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: 'left' }}>Liga</th>
                    <th style={th} title="Gespielte Begegnungen mit Spielbericht">Begegn.</th>
                    <th style={th}>180</th>
                    <th style={th}>171</th>
                    <th style={th} title="High Finishes">HF</th>
                    <th style={th} title="Short Legs">SL</th>
                    <th style={th} title="Highlights je Begegnung">je Begegn.</th>
                    <th style={th} title="Höchstes Finish">Höchstes HF</th>
                    <th style={th} title="Kürzestes Leg in Darts">Kürzestes SL</th>
                  </tr>
                </thead>
                <tbody>
                  {vergleich.map(v => {
                    const liga = LIGEN_2027.find(l => l.code === v.liga)!;
                    return (
                      <tr key={v.liga}>
                        <td style={{ ...td, textAlign: 'left', fontFamily: 'var(--font-manrope)', fontWeight: 700 }}>
                          <Link href={`/ligen/${v.liga}?tab=einzelrangliste`} style={{ color: 'var(--th-text-strong)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span aria-hidden style={{ width: 4, height: 16, borderRadius: 2, background: liga.color }} />{liga.name}
                          </Link>
                        </td>
                        <td style={td}>{v.begegnungen}</td>
                        <td style={td}>{v.b180}</td>
                        <td style={td}>{v.b171}</td>
                        <td style={td}>{v.hf}</td>
                        <td style={td}>{v.sl}</td>
                        <td style={{ ...td, fontWeight: 800, color: 'var(--th-text-strong)' }}>{eins(v.jeBegegnung)}</td>
                        <td style={td}>{v.besterHf ?? '–'}</td>
                        <td style={td}>{v.kuerzestesSl != null ? `${v.kuerzestesSl} D.` : '–'}</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td style={{ ...td, textAlign: 'left', fontFamily: 'var(--font-manrope)', fontWeight: 800, color: 'var(--th-text-strong)', borderBottom: 'none' }}>Alle Ligen</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{summe.b}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{summe.b180}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{summe.b171}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{summe.hf}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{summe.sl}</td>
                    <td style={{ ...td, fontWeight: 800, color: 'var(--th-text-strong)', borderBottom: 'none' }}>{eins(summe.b ? summe.h / summe.b : null)}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{Math.max(0, ...vergleich.map(v => v.besterHf ?? 0)) || '–'}</td>
                    <td style={{ ...td, borderBottom: 'none' }}>{vergleich.some(v => v.kuerzestesSl != null) ? `${Math.min(...vergleich.flatMap(v => v.kuerzestesSl ?? []))} D.` : '–'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ margin: 0, padding: '10px 14px', borderTop: '1px solid var(--th-line-4)', fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: 'var(--th-text-faint)', lineHeight: 1.5 }}>
              Gezählt werden die Highlights aus allen eingereichten Spielberichten, je Begegnung bei der Liga der Heimmannschaft. 180er und 171er nach Anzahl, High Finishes und Short Legs je Eintrag einer. Die La Liga spielt Best of 5, also mehr Legs je Abend – dort fallen je Begegnung naturgemäß mehr Highlights.
            </p>
          </div>
        </section>
      </div>
      <Footer />
    </div>
  );
}
