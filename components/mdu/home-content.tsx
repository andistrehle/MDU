import Image from 'next/image';
import Link from 'next/link';
import { berichtPfad } from '@/lib/spieltag';
import { SOCIAL_LINKS } from '@/lib/site-config';
import { DesktopHeader } from '@/components/mdu/desktop-header';
import { Footer } from '@/components/mdu/footer';
import { Icon } from '@/components/mdu/icon';
import { TeamLink } from '@/components/mdu/team-link';
import { NewsArticleCard } from '@/components/mdu/news-article-card';
import { HeroFullbleed } from '@/components/mdu/hero-fullbleed';
import { getHomepageNews } from '@/lib/server/news-data';
import { ladeSpieltagBanner } from '@/lib/server/spieltag-banner';
import { SpieltagBanner } from '@/components/mdu/spieltag-banner';
import { TeamManagerBanner } from '@/components/mdu/team-manager-banner';
import { LiveBand } from '@/components/mdu/live-ticker';
import { DeinTeam } from '@/components/mdu/dein-team';
import { EventsKarte } from '@/components/mdu/events-karte';
import { ladeKalender } from '@/lib/server/events';
import { WmTippHinweis } from '@/components/mdu/wm-tipp-hinweis';
import { ladeDeinTeam } from '@/lib/server/dein-team';
import { PREMIUM_OEFFENTLICH, TM_START } from '@/lib/premium';
import {
  getRecentResults,
  findLeague,
  getExtendedTeam,
  formatMatchDate,
} from '@/lib/data';
import { TeamChip27 } from '@/components/mdu/spielplan-27';
import { NaechsteSpieleRotator } from '@/components/mdu/naechste-spiele-rotator';
import { naechstesWochenende27, wochenendeText, terminKurz, LIGEN_2027, team27, findLiga27, NEUE_SAISON } from '@/lib/data/saison-2027';
import { ladeErgebnisse27, ladeEinzel27 } from '@/lib/server/ergebnisse-2027';
import { hlRanglisteAlle } from '@/lib/ligauebergreifend';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mdudarts.de';

const ORG_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'SportsOrganization',
  name: 'Münchner Dart Union',
  alternateName: ['MDU', 'MDU München'],
  url: SITE_URL,
  logo: `${SITE_URL}/mdu-logo.webp`,
  sport: 'Darts',
  email: 'kontakt@mdudarts.de',
  areaServed: 'München',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Zenettistraße 30',
    postalCode: '80337',
    addressLocality: 'München',
    addressCountry: 'DE',
  },
  sameAs: [SOCIAL_LINKS.facebook, SOCIAL_LINKS.instagram].filter(Boolean),
};

/**
 * Startseiten-Inhalt, wiederverwendbar mit zwei Hero-Varianten:
 *  - 'classic'   → klassischer Hero + weiße Desktop-Navbar (die LIVE-Startseite).
 *  - 'fullbleed' → alternative Design-Vorschau: Full-bleed-Bild + Floating-Navbar.
 * Alles unterhalb des Heros ist identisch, damit die Vorschau die ECHTE Seite zeigt.
 */
/** Team-Manager-Start: 7 Tage ab TM_START.datum (Seite wird alle 10 Min neu gebaut). */
function tmBannerAktiv(): boolean {
  const tage = (Date.now() - Date.parse(`${TM_START.datum}T00:00:00+01:00`)) / 86_400_000;
  return PREMIUM_OEFFENTLICH && tage >= 0 && tage < TM_START.tage;
}

export async function HomeContent({ hero = 'classic' }: { hero?: 'classic' | 'fullbleed' }) {
  // Letzte Spiele: sobald es Ergebnisse 2026/27 aus den Spielberichten gibt,
  // stehen diese da (neueste zuerst); vorher wie bisher das Archiv 2025/26.
  const { byKey: erg27 } = await ladeErgebnisse27();
  const recent27 = Object.values(erg27)
    .sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? ''))
    .slice(0, 5)
    .map(e => ({ homeTeamId: e.home, awayTeamId: e.away, leagueName: findLiga27(team27(e.home)?.league)?.name ?? '', date: e.datum, result: { home: e.spieleHome, away: e.spieleAway }, offen: !e.bestaetigt, neu: true as const, bericht: e.wertung ? null : berichtPfad(e.key) }));
  // Je Liga die Ergebnisse ihres letzten Spielwochenendes (Woche des neuesten Ergebnisses), neueste zuerst.
  const woche = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const letzte27 = LIGEN_2027.map(liga => {
    const alle = Object.values(erg27).filter(e => team27(e.home)?.league === liga.code && e.datum)
      .sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? ''));
    const w = alle[0] ? woche(alle[0].datum!) : null;
    return { liga, spiele: alle.filter(e => w && woche(e.datum!) === w) };
  }).filter(g => g.spiele.length > 0);
  const recent = recent27.length
    ? recent27
    : getRecentResults(undefined, 5).map(m => ({ homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, leagueName: findLeague(m.leagueId)?.name ?? m.leagueId, date: m.date, result: m.result, offen: false, neu: false as const, bericht: null }));
  // Nächstes Spielwochenende der Saison 2026/27 (vorläufiger Plan), alle Ligen.
  const naechstes = naechstesWochenende27();
  const [newsArticles, banner, deinTeam, einzel, events] = await Promise.all([getHomepageNews(), ladeSpieltagBanner(), ladeDeinTeam(), ladeEinzel27(), ladeKalender()]);
  // Top 3 der Highlights über alle Ligen (Seite /ligen/uebergreifend, Betreiber 13.12.2026).
  const hlTop = hlRanglisteAlle(Object.values(einzel.jeLiga).flat(), t => team27(t)?.league, einzel.spieleJeTeam).filter(p => p.pos <= 3).slice(0, 5);
  const tmBanner = tmBannerAktiv();

  return (
    <div style={{ background: 'var(--th-bg-page)', color: 'var(--th-text-strong)', minHeight: '100vh' }}>
      {hero === 'classic' && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_JSONLD) }} />
      )}

      {hero === 'fullbleed' ? (
        <HeroFullbleed />
      ) : (
        <>
          <DesktopHeader activeHref="/" />
          <LiveBand />
          {banner && <SpieltagBanner daten={banner} />}
          {tmBanner && <TeamManagerBanner />}
          <DeinTeam teams={deinTeam} />

          {/* Hero */}
          <section style={{ position: 'relative', overflow: 'hidden', background: 'var(--th-bg-page)', borderBottom: '1px solid var(--th-line-4)' }}>
            <div aria-hidden className="mdu-hero-dartboard" style={{
              position: 'absolute', right: 'max(0px, calc((100vw - 1280px) / 2 - 40px))', top: '50%', transform: 'translateY(-50%)',
              width: 1250, height: 1250, pointerEvents: 'none',
              WebkitMaskImage: 'radial-gradient(circle closest-side at 50% 50%, #000 0%, #000 70%, transparent 92%)',
              maskImage: 'radial-gradient(circle closest-side at 50% 50%, #000 0%, #000 70%, transparent 92%)',
            }}>
              <Image
                src="/mdu-hero-dartboard-2.webp"
                unoptimized
                alt=""
                width={1250}
                height={1250}
                priority
                style={{ width: 1250, height: 1250, objectFit: 'cover', objectPosition: 'center' }}
              />
            </div>
            <div aria-hidden style={{
              position: 'absolute', inset: 0, pointerEvents: 'none',
              background: 'linear-gradient(90deg, var(--th-bg-page) 28%, var(--th-veil-50) 55%, transparent 80%)',
            }} />

            <div className="mdu-hero-grid" style={{
              maxWidth: 1280, margin: '0 auto', padding: '52px 28px 56px', position: 'relative',
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, alignItems: 'center', minHeight: 400,
            }}>
              <div className="mdu-hero-inner" style={{ position: 'relative', zIndex: 2 }}>
                <div className="mdu-kicker" style={{ marginBottom: 16 }}>München · Dart-Liga</div>
                <h1 className="mdu-hero-title" style={{
                  fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 96,
                  lineHeight: 0.92, letterSpacing: '-0.005em', color: 'var(--th-text-strong)', margin: 0,
                  textTransform: 'uppercase',
                }}>
                  <span className="mdu-wordmark-solid">Münchner</span><br />
                  <span className="mdu-wordmark-accent">Dart</span>{' '}
                  <span className="mdu-wordmark-solid">Union</span>
                </h1>
                <div className="mdu-hero-subtitle" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 22, color: 'var(--th-text-strong)', marginTop: 18, letterSpacing: '0.01em' }}>
                  Dart. Leidenschaft. Gemeinschaft.
                </div>
                <p className="mdu-hero-desc" style={{ fontFamily: 'var(--font-manrope)', fontSize: 15, color: 'var(--th-text-muted)', margin: '14px 0 0', maxWidth: 440, lineHeight: 1.6 }}>
                  Die offizielle Liga-Seite für den organisierten Dartsport in München.
                </p>
                <div className="mdu-hero-cta" style={{ display: 'flex', gap: 14, marginTop: 34 }}>
                  <Link href="/ligen" data-tour="ligen-btn" style={{
                    padding: '14px 28px', background: 'var(--th-accent)', color: '#fff',
                    borderRadius: 6, fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13,
                    letterSpacing: '0.1em', textTransform: 'uppercase',
                    boxShadow: '0 8px 22px var(--th-accent-a40)', textDecoration: 'none', display: 'inline-block',
                  }}>
                    Ligen Übersicht
                  </Link>
                  <Link href="/ergebnisse" style={{
                    padding: '14px 28px', background: 'transparent', color: 'var(--th-text-strong)',
                    border: '1.5px solid var(--th-line-18)', borderRadius: 6,
                    fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13,
                    letterSpacing: '0.1em', textTransform: 'uppercase', textDecoration: 'none', display: 'inline-block',
                  }}>
                    Aktuelle Ergebnisse
                  </Link>
                </div>
              </div>
              <div className="mdu-hero-spacer" style={{ minHeight: 400 }} />
            </div>
          </section>

        </>
      )}

      {/* Quick Access — Spielplan + Tabellen */}
      <div className="mdu-quickbar-outer" data-tour="quickbar" style={{ maxWidth: 1280, margin: '-46px auto 0', padding: '0 28px', position: 'relative', zIndex: 5 }}>
        <div className="mdu-quick-bar" style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr',
          background: 'linear-gradient(180deg, var(--th-bg-card), var(--th-bg-header))',
          border: '1px solid var(--th-line-6)', borderRadius: 14, padding: 8,
          boxShadow: '0 24px 48px rgba(0,0,0,0.5)', gap: 0,
        }}>
          {[
            { icon: 'calendar', title: 'Spielplan', sub: 'Saison 2026/27', href: '/spielplan' },
            { icon: 'bar',      title: 'Tabellen',  sub: 'Saison 2026/27',             href: '/tabellen'  },
          ].map((item, idx) => (
            <Link
              key={item.title}
              href={item.href}
              className="mdu-card-hover"
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: '18px 22px',
                textDecoration: 'none', borderRadius: 10,
                borderRight: idx === 0 ? '1px solid var(--th-line-4)' : 'none',
              }}
            >
              <div style={{
                width: 44, height: 44, borderRadius: 10, flexShrink: 0,
                background: 'var(--th-accent-a12)', border: '1px solid var(--th-accent-a25)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--th-loss)',
              }}>
                <Icon name={item.icon} size={22} stroke={2} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 16, color: 'var(--th-text-strong)' }}>{item.title}</div>
                <div className="mdu-quickcard-sub" style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-body)', marginTop: 2 }}>{item.sub}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Hinweis-Karten bewusst UNTER Kopfbild und Schnellleiste (Betreiber 20.12.2026): oben steht nur „Dein Team“. */}
      <div style={{ marginTop: 8 }}>
        <WmTippHinweis />
        <EventsKarte eintraege={events.eintraege} heute={events.heute} />
      </div>

      {/* Aktuelles + Nächste Spiele */}
      <section className="mdu-two-col mdu-section-pad" style={{ maxWidth: 1280, margin: '0 auto', padding: '56px 28px 70px', display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 36 }}>
        <div data-tour="news">
          <div style={{ marginBottom: 18 }}>
            <h2 className="section-heading" style={{ margin: 0 }}>Aktuelles</h2>
          </div>
          {/* Drei Reiter, die alle 5 s wechseln (Betreiber, 01.11.2026) — derselbe
              Umschalter wie bei „Nächste Spiele“. Reihenfolge nach Aktualität. */}
          <NaechsteSpieleRotator label="Aktuelles wählen" gruppen={newsArticles.reihenfolge
            .map(code => [code, ({ spieltag: 'Spieltagsberichte', news: 'News', features: 'Features' })[code], newsArticles[code]] as const)
            .filter(([, , l]) => l.length > 0).map(([code, name, l]) => ({
            code, name, color: 'var(--th-accent)',
            inhalt: l.map(a => <NewsArticleCard key={a.id} article={a} />),
          }))} />
          <Link href="/news" style={{
            marginTop: 18, display: 'inline-flex', alignItems: 'center', gap: 6,
            fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none',
          }}>
            Alle News anzeigen <Icon name="arrow-right" size={14} stroke={2.5} />
          </Link>
        </div>

        <div data-tour="matches">
          {/* ── Nächste Spiele (Saison 2026/27, vorläufig) ───── */}
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 6 }}>
            <h2 className="section-heading" style={{ margin: 0 }}>Nächste Spiele</h2>
            <Link href="/spielplan" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none' }}>
              Alle anzeigen
            </Link>
          </div>
          {naechstes && (
            <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', margin: '0 0 14px' }}>
              {naechstes.nurUnterDerWoche ? 'Diese Woche' : <>Wochenende {wochenendeText(naechstes.fri, naechstes.sun)}</>}
            </p>
          )}
          <div className="mdu-home-match-preview">
            {!naechstes || !naechstes.spiele.length ? (
              <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 14, color: 'var(--th-text-muted)', padding: '16px 0' }}>
                Keine anstehenden Spiele.
              </div>
            ) : (
              // Je Liga eine Gruppe (nach Termin sortiert); die Ligen wechseln sich ab.
              <NaechsteSpieleRotator gruppen={LIGEN_2027.map(liga => {
                const spiele = naechstes.spiele.filter(x => x.liga.code === liga.code)
                  .sort((x, y) => `${x.termin?.datum ?? ''}${x.termin?.uhrzeit ?? ''}`.localeCompare(`${y.termin?.datum ?? ''}${y.termin?.uhrzeit ?? ''}`));
                return {
                  code: liga.code, name: liga.name, color: liga.color, anzahl: spiele.length,
                  inhalt: spiele.map(({ spiel, termin }) => (
                    <div key={spiel.home + spiel.away} className="mdu-match-card" style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)' }}>
                      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12, color: 'var(--th-text-muted)', marginBottom: 8 }}>
                        {termin ? <>{terminKurz(termin)}{termin.uhrzeit ? ' Uhr' : ''}{termin.vorlaeufig ? ' (wird geprüft)' : ''}</> : 'Termin folgt'}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', alignItems: 'center', gap: 8 }}>
                        <TeamChip27 id={spiel.home} />
                        <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 12, color: 'var(--th-text-faint)' }}>VS</span>
                        <TeamChip27 id={spiel.away} align="right" />
                      </div>
                    </div>
                  )),
                };
              }).filter(g => g.anzahl > 0)} />
            )}
          </div>

          {/* ── Letzte Spiele ──────────────────────────────── */}
          {recent.length > 0 && (
            <div style={{ marginTop: 36 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 18 }}>
                <div>
                  <h2 className="section-heading" style={{ margin: 0 }}>Letzte Spiele</h2>
                  <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', marginTop: 6 }}>{recent27.length ? `Saison ${NEUE_SAISON.kurz}` : 'Saison 2025/26 · Archiv'}</div>
                </div>
                <Link href={recent27.length ? '/ergebnisse' : '/ergebnisse/2025-26'} style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none' }}>
                  Alle anzeigen
                </Link>
              </div>
              {letzte27.length ? (
                // Wie „Nächste Spiele“: je Liga eine Gruppe (das letzte Spielwochenende dieser Liga), die Ligen wechseln sich ab.
                <div className="mdu-home-match-preview">
                  <NaechsteSpieleRotator gruppen={letzte27.map(g => ({
                    code: g.liga.code, name: g.liga.name, color: g.liga.color, anzahl: g.spiele.length,
                    inhalt: g.spiele.map(e => (
                      <div key={e.key} className="mdu-match-card" style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)' }}>
                        <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12, color: 'var(--th-text-muted)', marginBottom: 8 }}>
                          {e.datum ? formatMatchDate(e.datum) : ''}{!e.bestaetigt && <span style={{ color: '#9A6B00' }}> · noch nicht bestätigt</span>}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', alignItems: 'center', gap: 8 }}>
                          <TeamChip27 id={e.home} />
                          {e.wertung
                            ? <span style={ergebnisStil}>{e.spieleHome}&thinsp;:&thinsp;{e.spieleAway}</span>
                            : <Link href={berichtPfad(e.key)} title="Spielbericht ansehen" style={{ ...ergebnisStil, textDecoration: 'none' }}>{e.spieleHome}&thinsp;:&thinsp;{e.spieleAway}{!e.bestaetigt && <span style={{ color: '#9A6B00' }}>*</span>}</Link>}
                          <TeamChip27 id={e.away} align="right" />
                        </div>
                      </div>
                    )),
                  }))} />
                </div>
              ) : (
              <div className="mdu-home-match-preview" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {recent.map((m, i) => {
                    const home   = m.neu ? { name: team27(m.homeTeamId)?.name ?? m.homeTeamId } : getExtendedTeam(m.homeTeamId);
                    const away   = m.neu ? { name: team27(m.awayTeamId)?.name ?? m.awayTeamId } : getExtendedTeam(m.awayTeamId);
                    return (
                      <div
                        key={i}
                        className="mdu-match-card"
                        style={{
                          padding: '14px 20px', borderRadius: 12,
                          background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)',
                        }}
                      >
                        <div style={{
                          fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 11,
                          letterSpacing: '0.16em', color: 'var(--th-text-muted)', textTransform: 'uppercase',
                          marginBottom: 10,
                        }}>
                          {m.leagueName}
                          {m.date && (
                            <span style={{ color: 'var(--th-text-faint)' }}> · {formatMatchDate(m.date)}</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <TeamLink teamId={m.homeTeamId} teamName={home.name} style={{ flex: 1, minWidth: 0 }}>
                            <span className="mdu-link-name" style={{
                              fontFamily: 'var(--font-manrope)', fontWeight: 700,
                              fontSize: 13, color: 'var(--th-text-strong)', minWidth: 0,
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                              {home.name}
                            </span>
                          </TeamLink>
                          <span style={{
                            fontFamily: 'var(--font-jetbrains-mono)', fontWeight: 700,
                            fontSize: 15, color: 'var(--th-text-strong)', flexShrink: 0,
                            padding: '2px 10px', background: 'var(--th-line-6)',
                            borderRadius: 6, letterSpacing: '0.05em',
                          }}>
                            {m.bericht
                              ? <Link href={m.bericht} title="Spielbericht ansehen" style={{ color: 'inherit', textDecoration: 'none' }}>{m.result?.home ?? '—'}&thinsp;:&thinsp;{m.result?.away ?? '—'}{m.offen && <span title="Vom Gegner noch nicht bestätigt" style={{ color: '#9A6B00' }}>*</span>}</Link>
                              : <>{m.result?.home ?? '—'}&thinsp;:&thinsp;{m.result?.away ?? '—'}{m.offen && <span title="Vom Gegner noch nicht bestätigt" style={{ color: '#9A6B00' }}>*</span>}</>}
                          </span>
                          <TeamLink teamId={m.awayTeamId} teamName={away.name} style={{ flex: 1, minWidth: 0, justifyContent: 'flex-end' }}>
                            <span className="mdu-link-name" style={{
                              fontFamily: 'var(--font-manrope)', fontWeight: 700,
                              fontSize: 13, color: 'var(--th-text-body)', textAlign: 'right', minWidth: 0,
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                              {away.name}
                            </span>
                          </TeamLink>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Highlights aller Ligen (Top 3) → /ligen/uebergreifend ── */}
          {hlTop.length > 0 && (
            <div style={{ marginTop: 36 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 14 }}>
                <div>
                  <h2 className="section-heading" style={{ margin: 0 }}>Highlights · alle Ligen</h2>
                  <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', marginTop: 6 }}>Saison {NEUE_SAISON.kurz} · 180er, 171er, High Finishes, Short Legs</div>
                </div>
                <Link href="/ligen/uebergreifend" style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-accent)', textDecoration: 'none' }}>
                  Ligaübergreifend
                </Link>
              </div>
              <Link href="/ligen/uebergreifend" className="mdu-match-card" style={{ display: 'block', textDecoration: 'none', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', overflow: 'hidden' }}>
                {hlTop.map((p, i) => {
                  const t = team27(p.zeile.teamId);
                  return (
                    <div key={p.zeile.key} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr) auto', alignItems: 'center', gap: 10, padding: '11px 16px', borderTop: i ? '1px solid var(--th-line-4)' : 'none' }}>
                      <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 16, color: 'var(--th-gold, #B8860B)' }}>{p.pos}.</span>
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 14, color: 'var(--th-text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.zeile.name}</span>
                        <span style={{ display: 'block', fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t?.name ?? p.zeile.teamId}{t ? ` · ${findLiga27(t.league)?.name ?? ''}` : ''}
                        </span>
                      </span>
                      <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 20, color: 'var(--th-text-strong)' }}>{Math.round(p.wert)}<span style={{ fontFamily: 'var(--font-manrope)', fontWeight: 600, fontSize: 11, color: 'var(--th-text-faint)', marginLeft: 3 }}>Pkt.</span></span>
                    </div>
                  );
                })}
              </Link>
            </div>
          )}
        </div>
      </section>

      <Footer />
    </div>
  );
}

const ergebnisStil: React.CSSProperties = {
  fontFamily: 'var(--font-jetbrains-mono)', fontWeight: 700, fontSize: 15, color: 'var(--th-text-strong)',
  padding: '2px 10px', background: 'var(--th-line-6)', borderRadius: 6, letterSpacing: '0.05em', whiteSpace: 'nowrap',
};
