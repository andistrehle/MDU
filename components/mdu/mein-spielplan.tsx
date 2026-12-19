'use client';

// ============================================================
// Mein Bereich → Mein Spielplan (Saison 2026/2027, vorläufig)
// ============================================================
// Für alle Mitglieder mit Team-Verknüpfung: die Spiele des eigenen Teams und
// der Plan der eigenen Liga. TCs (und die Ligaleitung) bekommen zusätzlich die
// Druckvorlagen für die TC-Sitzung: Team-Blatt mit Feldern für Datum/Uhrzeit
// und den Masterplan der Liga (lib/spielplan/printing.ts, gleiche Blätter wie
// im Admin-Bereich). Reine Anzeige — schreibt nichts.
// Aufgeräumt (Betreiber 30.11.2026, Klick-Umfrage): zwei Reiter „Spiele“ (kommende oben,
// gespielte mit Ergebnis hinter „Frühere Spiele (n)“, Liga-Plan nur als Link) und
// „Werkzeuge“ (Kalender, Drucken, Verlegen, TC-Sitzung; #werkzeuge in der Adresse).
// Ergebnisse rechnet der Server in app/mein-team/spielplan/page.tsx.
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { MemberShell, Notice, Muted, LoginLink } from '@/components/mdu/member-area';
import { TeamSpielplan27, type ErgebnisMap27 } from '@/components/mdu/spielplan-27';
import { useAuth } from '@/lib/auth/auth-context';
import { canEditTeam, hatTcRecht } from '@/lib/auth/roles';
import { useKapitaenNummern } from './captain-contact';
import { SpielVerlegen } from '@/components/mdu/spiel-verlegen';
import { zusagenFreigeschaltet, TC_SITZUNG_DRUCK } from '@/lib/features';
import { team27, findLiga27, venue27, spielplanDaten27, NEUE_SAISON, istTerminOffen } from '@/lib/data/saison-2027';
import { printTeam, printMaster } from '@/lib/spielplan/printing';
import { printTeamAktuell, printLigaAktuell } from '@/lib/spielplan/druck-aktuell';

type Reiter = 'spiele' | 'werkzeuge';

export function MeinSpielplan({ ergebnisse }: { ergebnisse: ErgebnisMap27 }) {
  const { user, loading } = useAuth();
  const [reiter, setReiter] = useState<Reiter>('spiele');
  const [frueher, setFrueher] = useState(false);
  const [vorwahl, setVorwahl] = useState<{ key: string; n: number } | null>(null);
  const nummern = useKapitaenNummern();
  useEffect(() => {
    const pruefe = () => setReiter(window.location.hash === '#werkzeuge' ? 'werkzeuge' : 'spiele');
    pruefe();
    // Aus der Glocke „Nachholtermin fehlt“: ?verlegen=<Heim|Gast> wählt das Spiel im Formular vor.
    const k = new URLSearchParams(window.location.search).get('verlegen');
    if (k) setVorwahl({ key: k, n: Date.now() });
    window.addEventListener('hashchange', pruefe);
    return () => window.removeEventListener('hashchange', pruefe);
  }, []);
  const waehle = (r: Reiter) => {
    setReiter(r);
    try { history.replaceState(null, '', r === 'werkzeuge' ? '#werkzeuge' : window.location.pathname); } catch { /* egal */ }
  };
  const teamId = user?.teamId ?? null;
  const t = teamId ? team27(teamId) : undefined;
  const liga = findLiga27(t?.league);
  const darfDrucken = !!teamId && canEditTeam(user, teamId);
  const daten = useMemo(() => spielplanDaten27(), []);
  const gespielt = useMemo(() => teamId ? Object.values(ergebnisse).filter(e => e.home === teamId || e.away === teamId).length : 0, [ergebnisse, teamId]);

  return (
    <MemberShell title="Mein Spielplan">
      {loading ? (
        <Muted>Lade …</Muted>
      ) : !user ? (
        <Notice title="Bitte einloggen">Dieser Bereich ist nur für angemeldete Mitglieder.{' '}<LoginLink /></Notice>
      ) : !teamId ? (
        <Notice title="Kein Team verknüpft">
          Deinem Konto ist noch kein Team zugeordnet. Den Spielplan aller Ligen findest du unter{' '}
          <Link href="/spielplan" style={{ color: 'var(--th-accent)', fontWeight: 700, textDecoration: 'none' }}>Spielplan</Link>.
        </Notice>
      ) : !t || !liga ? (
        <Notice title="Dein Team steht nicht im Spielplan">
          Für die {NEUE_SAISON.name} ist dein Team (noch) nicht im Spielplan. Bei Fragen melde dich bei der Ligaleitung.
        </Notice>
      ) : (
        <>
          {/* Team-Kopf */}
          <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px', marginBottom: 18 }}>
            <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 24, color: 'var(--th-text-strong)', textTransform: 'uppercase', lineHeight: 1.1 }}>{t.name}</div>
            <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', marginTop: 6 }}>
              <span style={{ color: liga.color, fontWeight: 700 }}>{liga.name}</span> · {NEUE_SAISON.name} · Heimspiele: {venue27(t.venueId)?.name ?? 'Spielort folgt'}
            </div>
          </div>

          <div role="tablist" style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--th-line-8)', marginBottom: 18 }}>
            {(['spiele', 'werkzeuge'] as const).map(r => (
              <button key={r} role="tab" aria-selected={reiter === r} type="button" onClick={() => waehle(r)} style={{
                fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 16, textTransform: 'uppercase', letterSpacing: '0.06em',
                background: 'none', border: 0, borderBottom: `3px solid ${reiter === r ? 'var(--th-accent)' : 'transparent'}`, marginBottom: -1,
                padding: '8px 14px', color: reiter === r ? 'var(--th-text-strong)' : 'var(--th-text-muted)', cursor: 'pointer',
              }}>{r === 'spiele' ? 'Spiele' : <>Werkzeuge <span style={{ fontFamily: 'var(--font-manrope)', fontWeight: 600, fontSize: 11.5, textTransform: 'none', letterSpacing: 0 }}>({hatTcRecht(user, t.id, 'verlegung') ? 'Kalender · Drucken · Verlegen' : 'Kalender · Drucken'})</span></>}</button>
            ))}
          </div>

          {reiter === 'spiele' ? (
            <>
            {zusagenFreigeschaltet(user) && <Link href="/mein-team/zusagen" style={{ display: 'block', background: 'var(--th-accent-a07)', border: '1px solid var(--th-accent-a25)', borderRadius: 14, padding: '14px 18px', marginBottom: 16, textDecoration: 'none', fontFamily: 'var(--font-manrope)', fontSize: 13.5, color: 'var(--th-text-body)' }}>
              <b style={{ color: 'var(--th-text-strong)' }}>✓ Team Manager:</b> Sag für die nächsten Spiele zu oder ab und sieh, wer im Team dabei ist →
            </Link>}

              <h2 style={h2}>Nächste Spiele</h2>
              <TeamSpielplan27 teamId={t.id} ergebnisse={ergebnisse} nur="offen" leer="Keine offenen Spiele mehr in dieser Saison."
                aktion={hatTcRecht(user, t.id, 'verlegung') ? k => {
                  // Kapitän des Gegners gleich am Spiel (Betreiber 19.12.2026: Nummer war nur unter „Teams“ zu finden).
                  const tc = nummern?.[k.split('|').find(x => x !== t.id) ?? ''];
                  const tel = tc?.phone.replace(/\s+/g, '');
                  const link: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5, color: 'var(--th-win)', textDecoration: 'none', whiteSpace: 'nowrap' };
                  return (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', alignItems: 'center' }}>
                  {tc && tel && <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)' }}>
                    Kapitän{tc.name ? ` ${tc.name}` : ''}: <a href={`tel:${tel}`} style={link}>📞 {tc.phone}</a>{' · '}
                    <a href={tc.whatsapp ?? `https://wa.me/${tel.replace(/[^\d]/g, '')}`} target="_blank" rel="noopener noreferrer" style={link}>WhatsApp</a>
                  </span>}
                  <button type="button" onClick={() => { setVorwahl({ key: k, n: Date.now() }); waehle('werkzeuge'); }}
                    style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', whiteSpace: 'nowrap', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5, color: 'var(--th-accent)' }}>
                    {istTerminOffen(k) ? '✎ Nachholtermin eintragen' : <>✎ Termin bearbeiten <span style={{ fontWeight: 500, fontSize: 11.5, color: 'var(--th-text-muted)' }}>(verlegen/Heimrecht)</span></>}
                  </button>
                  </div>
                  );
                } : undefined} />

              {gespielt > 0 && (
                <>
                  <button type="button" onClick={() => setFrueher(f => !f)} aria-expanded={frueher} style={{ ...btn(false), display: 'block', width: '100%', margin: '16px 0 12px' }}>
                    {frueher ? 'Frühere Spiele ausblenden ▴' : `Frühere Spiele anzeigen (${gespielt}) ▾`}
                  </button>
                  {frueher && <TeamSpielplan27 teamId={t.id} ergebnisse={ergebnisse} nur="gespielt" />}
                </>
              )}

              <Link href={`/spielplan#liga-${liga.code}`} style={{ display: 'block', marginTop: 20, fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 14, color: 'var(--th-accent)', textDecoration: 'none' }}>
                Spielplan der ganzen {liga.name} ›
              </Link>
            </>
          ) : (
            <>
            <KalenderAbo teamId={t.id} teamName={t.name} />

            {/* Spielplan drucken — aktueller Stand, für alle Mitglieder (Betreiber, 09.11.2026) */}
            <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px', marginBottom: 24 }}>
              <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)', marginBottom: 4 }}>Spielplan drucken</div>
              <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', lineHeight: 1.55, margin: '0 0 14px' }}>
                Mit allen aktuellen Terminen, Uhrzeiten und Spielorten – inklusive Verlegungen. Es öffnet sich ein neuer Tab mit dem Druckdialog, dort kannst du auch „Als PDF speichern“ wählen.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => printTeamAktuell(t.id)} style={btn(true)}>Unser Spielplan</button>
                <button type="button" onClick={() => printLigaAktuell(liga.code)} style={btn(false)}>Ganze {liga.name}</button>
                <button type="button" onClick={() => printTeamAktuell(t.id, true)} style={btn(false)}>Beides</button>
              </div>
            </div>

            {/* Spiel verlegen — TC/Ligaleitung (Migration 0050) */}
            {hatTcRecht(user, t.id, 'verlegung') && <SpielVerlegen teamId={t.id} vorwahl={vorwahl} />}

            {/* Druck für die TC-Sitzung — nur TC/Ligaleitung, außerhalb der Sitzungszeit aus (lib/features.ts) */}
            {TC_SITZUNG_DRUCK && darfDrucken && (
              <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px', marginBottom: 24 }}>
                <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)', marginBottom: 4 }}>Für die TC-Sitzung drucken</div>
                <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', lineHeight: 1.55, margin: '0 0 14px' }}>
                  Das Team-Blatt listet alle Spiele deines Teams mit Feldern für Datum und Uhrzeit. Im Masterplan der {liga.name} tragt ihr die Termine aller Spiele zusammen.
                  Es öffnet sich ein neuer Tab mit dem Druckdialog, dort kannst du auch „Als PDF speichern“ wählen.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => printTeam(daten, liga.code, t.name, false)} style={btn(true)}>Team-Blatt drucken</button>
                  <button type="button" onClick={() => printTeam(daten, liga.code, t.name, true)} style={btn(false)}>Team-Blatt + Masterplan</button>
                  <button type="button" onClick={() => printMaster(daten, liga.code)} style={btn(false)}>Nur Masterplan</button>
                </div>
              </div>
            )}
            </>
          )}
        </>
      )}
    </MemberShell>
  );
}

/** Spielplan des Teams in den eigenen Kalender (Abo oder Datei), lib/kalender-ics.ts. */
function KalenderAbo({ teamId, teamName }: { teamId: string; teamName: string }) {
  // Feste Adresse statt window.location: gleich auf Server und Browser, und ein
  // Abo soll immer auf die Live-Seite zeigen.
  const host = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.mdudarts.de').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const pfad = `${host}/kalender/${teamId}.ics`;
  const webcal = `webcal://${pfad}`;
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  return (
    <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px', marginBottom: 24 }}>
      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)', marginBottom: 4 }}>📅 Spieltage in meinen Kalender</div>
      <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', lineHeight: 1.55, margin: '0 0 14px' }}>
        Alle Spiele von {teamName} mit Datum, Uhrzeit und Spielort. Als <b>Abo</b> aktualisiert sich dein Kalender von selbst, wenn sich ein Termin ändert.
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <a href={webcal} style={{ ...btn(true), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>iPhone / Mac / Outlook abonnieren</a>
        <a href={google} target="_blank" rel="noreferrer" style={{ ...btn(false), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Google Kalender (Android)</a>
        <a href={`/kalender/${teamId}.ics`} download style={{ ...btn(false), textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Datei laden (.ics)</a>
      </div>
      <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', lineHeight: 1.5, margin: '12px 0 0' }}>
        Android: Im Google Kalender auf „Hinzufügen“ tippen — danach erscheinen die Spiele auch in der Kalender-App am Handy (ggf. den neuen Kalender in den Einstellungen unter „Synchronisieren“ einschalten).
        Die Datei fügt die Spiele einmalig ein, spätere Änderungen kommen dann nicht automatisch nach.
      </p>
    </div>
  );
}

const h2: React.CSSProperties = {
  fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 20, letterSpacing: '0.04em',
  textTransform: 'uppercase', color: 'var(--th-text-strong)', margin: '0 0 12px',
};

function btn(primary: boolean): React.CSSProperties {
  return {
    padding: '10px 16px', borderRadius: 8, cursor: 'pointer',
    fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13,
    background: primary ? 'var(--th-accent)' : 'transparent',
    color: primary ? '#fff' : 'var(--th-accent)',
    border: '1.5px solid var(--th-accent)',
  };
}
