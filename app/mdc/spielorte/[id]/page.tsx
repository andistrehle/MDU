import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, MapPin, Phone, Target } from 'lucide-react';
import { Dartboard } from '@/components/mdc/dartboard';
import {
  PHONES_PUBLIC, VENUES, getVenue, nextEveningsForVenue, venueMapsUrl, venueWeekdayLabel,
} from '@/data/venues';
import { tournamentsAtVenue } from '@/data/tournament-results';
import { getPlayer, playerName } from '@/data/players';
import { RUNNING_SEASON, todayInMunich } from '@/data/season';
import { formatDate, formatNumber, formatTime, weekdayName } from '@/lib/mdc/format';
import { mdcPath } from '@/lib/mdc/site';
import { mdcSeite } from '@/lib/mdc/metadata';
import { MetaZeile } from '@/components/mdc/meta-zeile';

export function generateStaticParams() {
  return VENUES.map(venue => ({ id: venue.id }));
}

export async function generateMetadata(
  props: { params: Promise<{ id: string }> },
): Promise<Metadata> {
  const { id } = await props.params;
  const venue = getVenue(id);
  if (!venue) return { title: 'Spielort' };
  return mdcSeite({
    pfad: `/spielorte/${venue.id}`,
    title: venue.name,
    description: `MDC-Spielort ${venue.name} in ${venue.zip} ${venue.city}: `
      + `${venueWeekdayLabel(venue)} ab ${venue.time} Uhr`
      + (venue.boards === null ? '.' : `, ${venue.boards} Dartautomaten.`),
  });
}

/**
 * Zeigt die nächsten vier Termine ab heute — muss also mit dem Datum mitgehen.
 * Stündlich statt halbstündlich: Es sind elf Seiten, und ein Termin ändert
 * sich nur zum Tageswechsel (siehe `app/mdc/layout.tsx`).
 */
export const revalidate = 3600;

export default async function SpielortDetailPage(
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const venue = getVenue(id);
  if (!venue) notFound();

  // Kommende Termine ergeben sich aus dem festen Spieltag des Lokals —
  // eine Terminliste führt die MDC nicht.
  const heute = todayInMunich();
  const termine = nextEveningsForVenue(venue.id, heute, 4);

  // Gespielte Turniere dieses Lokals — beide Saisons, neueste zuerst.
  const gespielt = tournamentsAtVenue(venue.id);
  const starts = gespielt.reduce((sum, t) => sum + t.participants, 0);
  const laufend = gespielt.filter(t => t.seasonId === RUNNING_SEASON.id).length;

  return (
    <>
      <section className="mdc-hero">
        <Dartboard className="mdc-hero-board mdc-spin-slow" showNumbers={false} tone="brand" />
        <div className="mdc-shell" style={{ position: 'relative', zIndex: 2, paddingBlock: '36px 44px' }}>
          <Link href={mdcPath('/spielorte')} className="mdc-chip" style={{ marginBottom: 18 }}>
            <ArrowLeft size={13} />
            Alle Spielorte
          </Link>

          <span className="mdc-kicker">{venue.zip} {venue.city}</span>
          <h1 className="mdc-display mdc-h2" style={{ marginTop: 12 }}>{venue.name}</h1>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
            <span className="mdc-chip mdc-chip-red">
              {venueWeekdayLabel(venue)} · {formatTime(venue.time)}
            </span>
          </div>
        </div>
      </section>

      <section className="mdc-section">
        <div className="mdc-shell" style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>

          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
            <div className="mdc-card" style={{ padding: '20px' }}>
              <MapPin size={19} style={{ color: 'var(--mdc-red)' }} />
              <h2 className="mdc-display" style={{ fontSize: '1.05rem', marginTop: 10 }}>Adresse</h2>
              <p style={{ marginTop: 7, color: 'var(--mdc-ink-soft)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                {venue.street}<br />{venue.zip} {venue.city}
              </p>
              <a
                href={venueMapsUrl(venue)}
                target="_blank"
                rel="noreferrer noopener"
                className="mdc-btn mdc-btn-ghost mdc-btn-sm"
                style={{ marginTop: 14 }}
              >
                Auf der Karte
                <ExternalLink size={14} />
              </a>
            </div>

            <div className="mdc-card" style={{ padding: '20px' }}>
              <Phone size={19} style={{ color: 'var(--mdc-red)' }} />
              <h2 className="mdc-display" style={{ fontSize: '1.05rem', marginTop: 10 }}>Kontakt</h2>
              {PHONES_PUBLIC ? (
                <ul style={{ marginTop: 7 }}>
                  {venue.phones.map(phone => (
                    <li key={phone} className="mdc-num" style={{ color: 'var(--mdc-ink-soft)', fontSize: '0.95rem' }}>
                      <a href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ marginTop: 7, fontSize: '0.88rem', color: 'var(--mdc-ink-soft)', lineHeight: 1.6 }}>
                  Die Nummern des Lokals liegen vor, sind aber noch nicht
                  freigegeben — überwiegend Mobilnummern. Der Betreiber
                  entscheidet, ob sie öffentlich stehen.
                </p>
              )}
            </div>

            <div className="mdc-card" style={{ padding: '20px' }}>
              <Target size={19} style={{ color: 'var(--mdc-red)' }} />
              <h2 className="mdc-display" style={{ fontSize: '1.05rem', marginTop: 10 }}>Spielbetrieb</h2>
              <p style={{ marginTop: 7, color: 'var(--mdc-ink-soft)', fontSize: '0.9rem', lineHeight: 1.7 }}>
                {venue.boards === null
                  ? 'Anzahl der Dartautomaten noch nicht bekannt'
                  : `${venue.boards} Dartautomaten`}<br />
                {venueWeekdayLabel(venue)}, Start {formatTime(venue.time)}<br />
                {gespielt.length > 0
                  ? `${gespielt.length} ausgewertete Ranking-Turniere`
                  : 'noch keine ausgewerteten Turniere'}
              </p>
            </div>
          </div>

          {termine.length > 0 && (
            <div>
              <h2 className="mdc-display mdc-h3" style={{ marginBottom: 6 }}>Nächste Termine</h2>
              <p style={{ color: 'var(--mdc-ink-soft)', fontSize: '0.88rem', marginBottom: 16 }}>
                {venueWeekdayLabel(venue)}, in der Regel ab {formatTime(venue.time)}. Anmelden
                im Lokal bis kurz vor dem Start — einen Meldestand führt die MDC nicht.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {/* Ein abgesagter Abend bleibt stehen, durchgestrichen und mit
                    Grund: „steht nicht da" würde nicht sagen, ob er ausfällt
                    oder man sich verzählt hat. */}
                {termine.map(abend => (
                  <span
                    key={`${abend.date}-${abend.zusatz ? 'z' : 'f'}`}
                    className="mdc-card"
                    style={{
                      padding: '10px 14px', display: 'inline-flex', gap: 8, alignItems: 'baseline',
                      flexWrap: 'wrap',
                      borderColor: abend.abgesagt ? 'var(--mdc-line)' : undefined,
                    }}
                  >
                    <span
                      className="mdc-display"
                      style={{
                        fontSize: '0.95rem',
                        textDecoration: abend.abgesagt ? 'line-through' : undefined,
                        color: abend.abgesagt ? 'var(--mdc-ink-dim)' : undefined,
                      }}
                    >
                      {abend.date === heute ? 'Heute' : weekdayName(abend.date)}
                    </span>
                    <span
                      className="mdc-num"
                      style={{
                        fontSize: '0.84rem', color: 'var(--mdc-ink-dim)',
                        textDecoration: abend.abgesagt ? 'line-through' : undefined,
                      }}
                    >
                      {formatDate(abend.date)}
                    </span>
                    {/* Die Uhrzeit steht hier nur, wenn sie von der üblichen
                        abweicht — die normale steht oben im Kopf der Seite. */}
                    {(abend.zusatz || abend.statt) && !abend.abgesagt && (
                      <span style={{
                        fontSize: '0.78rem',
                        color: abend.statt ? 'var(--mdc-red-deep)' : 'var(--mdc-ink-dim)',
                      }}>
                        · {formatTime(abend.time)}
                        {abend.statt ? ` statt ${formatTime(abend.statt)}` : ''}
                      </span>
                    )}
                    {abend.abgesagt && (
                      <span style={{ fontSize: '0.78rem', color: 'var(--mdc-red-deep)' }}>
                        Fällt aus{abend.note ? `: ${abend.note}` : ''}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {gespielt.length > 0 && (
            <div>
              <h2 className="mdc-display mdc-h3" style={{ marginBottom: 6 }}>
                Gespielte Turniere
              </h2>
              <p style={{ color: 'var(--mdc-ink-soft)', fontSize: '0.88rem', marginBottom: 16 }}>
                {gespielt.length} Ranking-Turniere mit {formatNumber(starts)} Starts, davon{' '}
                {laufend} in der laufenden Saison {RUNNING_SEASON.label} — hier die
                letzten zehn.
              </p>

              <div className="mdc-card">
                <table className="mdc-table">
                  <thead>
                    <tr>
                      <th>Datum</th>
                      <th className="mdc-td-num">Starter</th>
                      <th className="mdc-hide-narrow">Sieger</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gespielt.slice(0, 10).map(t => {
                      const sieger = t.results[0].playerId ? getPlayer(t.results[0].playerId) : undefined;
                      return (
                        <tr key={t.id}>
                          <td className="mdc-cell-name">
                            <Link href={mdcPath(`/turniere/ergebnisse/${t.id}`)} className="mdc-cell-link">
                              <span className="mdc-num">{formatDate(t.date)}</span>
                              <MetaZeile teile={[
                                `Sieger: ${sieger ? playerName(sieger) : `Passnr. ${t.results[0].passNr}`}`,
                              ]} />
                            </Link>
                          </td>
                          <td className="mdc-td-num mdc-num">{t.participants}</td>
                          <td className="mdc-hide-narrow">
                            {sieger
                              ? <Link href={mdcPath(`/spieler/${sieger.id}`)}>{playerName(sieger)}</Link>
                              : `Passnr. ${t.results[0].passNr}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Link
                href={mdcPath('/turniere/ergebnisse')}
                className="mdc-btn mdc-btn-ghost mdc-btn-sm"
                style={{ marginTop: 16 }}
              >
                Alle {gespielt.length} Turniere ansehen
              </Link>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
