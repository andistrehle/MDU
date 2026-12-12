'use client';

// ============================================================
// Mein Bereich — Spielberichte-Übersicht (nur Liste, kein Bogen)
// ============================================================

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MemberShell, Notice, Muted, LoginLink } from '@/components/mdu/member-area';
import { useAuth } from '@/lib/auth/auth-context';
import { canUploadMatchReport, hatTcRecht } from '@/lib/auth/roles';
import { findTeam } from '@/lib/data';
import { team27 } from '@/lib/data/saison-2027';
import {
  listMyReports, confirmReport, bestaetigendesTeam, ladeAenderungen,
  REPORT_STATUS_LABELS, type MatchReport,
} from '@/lib/supabase/match-reports';
import { cleanupReportUploads } from '@/lib/supabase/match-report-uploads';
import { FOTOS_AUFBEWAHREN } from '@/lib/ocr/aufbewahrung';
import { BerichtAenderungen, type BerichtAenderung } from '@/components/mdu/bericht-aenderungen';
import { useSprungZuBericht } from '@/components/mdu/sprung-zu-bericht';
import { getOcrAvailability } from '@/lib/supabase/match-report-uploads';

export default function SpielberichteUebersichtPage() {
  const { user, loading } = useAuth();
  // Kapitän, Co-Captain (Spielberichte), Vertreter für ein Spiel, Ligaleitung.
  const allowed = canUploadMatchReport(user, user?.teamId ?? '') || !!user?.vertretungen?.length
    || user?.role === 'league_admin' || user?.role === 'super_admin';
  const darfBestaetigen = hatTcRecht(user, user?.teamId, 'spielberichte');

  const [alleRows, setRows] = useState<MatchReport[] | null>(null);
  // Was die Heimmannschaft nach dem Einreichen noch geändert hat — damit man weiß, was man bestätigt (19.11.2026).
  const [aenderungen, setAenderungen] = useState<Map<string, BerichtAenderung[]>>(new Map());
  useEffect(() => { if (user) void ladeAenderungen().then(setAenderungen); }, [user, alleRows]);
  useSprungZuBericht(!!alleRows);
  // Kapitänsmodus: auch Ligaleitungs-Konten mit eigenem Team sehen hier nur die
  // Berichte ihres Teams — alle anderen stehen unter Admin → Spielberichte.
  const eigenesTeam = user?.teamId ?? null;
  const rows = alleRows && eigenesTeam ? alleRows.filter(x => x.home_team_id === eigenesTeam || x.guest_team_id === eigenesTeam) : alleRows;
  const [busy, setBusy] = useState(false);
  const [ocrAvail, setOcrAvail] = useState(false);

  useEffect(() => { if (allowed) listMyReports().then(setRows); }, [allowed]);
  useEffect(() => { if (allowed) getOcrAvailability().then(a => setOcrAvail(a.enabled)); }, [allowed]);

  const myId = user?.id;
  const myTeamId = user?.teamId;
  // Alle Berichte, an denen mein Team beteiligt ist (Heim ODER Gast).
  const allReports = (rows ?? [])
    .filter(r => r.home_captain_user_id === myId || (myTeamId && (r.guest_team_id === myTeamId || r.home_team_id === myTeamId)))
    .sort((a, b) => (b.matchday ?? -1) - (a.matchday ?? -1) || (b.match_date ?? '').localeCompare(a.match_date ?? ''));
  const toReview = (rows ?? [])
    .filter(r => darfBestaetigen && bestaetigendesTeam(r) === myTeamId && r.status === 'submitted')
    .sort((a, b) => (b.matchday ?? -1) - (a.matchday ?? -1) || (b.match_date ?? '').localeCompare(a.match_date ?? ''));
  // Seit 03.12.2026 dürfen beide Teams den Entwurf anlegen — wer ihn angelegt hat
  // (home_captain_user_id), sagt deshalb nichts mehr darüber, wer bestätigt. Bestätigen
  // muss immer `bestaetigendesTeam`, auch wenn man den Bericht selbst begonnen hat
  // (12.12.2026, Funny Darters fehlte der Knopf). Heim/Gast nach der Team-Kennung.
  const isOwner = (r: MatchReport) => myTeamId ? r.home_team_id === myTeamId : r.home_captain_user_id === myId;
  const eintragend = (r: MatchReport) => myTeamId ? bestaetigendesTeam(r) !== myTeamId : r.home_captain_user_id === myId;

  async function onConfirm(id: string) {
    // Unwiderrufliche Aktion: Bericht wird gesperrt + Original-Fotos gelöscht.
    if (!window.confirm(FOTOS_AUFBEWAHREN
      ? 'Ergebnis endgültig bestätigen?\n\nDanach ist der Bericht gesperrt. Das lässt sich nicht rückgängig machen.'
      : 'Ergebnis endgültig bestätigen?\n\nDanach ist der Bericht gesperrt und die hochgeladenen Original-Fotos werden gelöscht. Das lässt sich nicht rückgängig machen.')) return;
    setBusy(true);
    const res = await confirmReport(id);
    // Nach Bestätigung die hochgeladenen Original-Fotos löschen (Datenschutz);
    // best effort, Fehler blockieren die Bestätigung nicht — aber sichtbar machen.
    if (!res.error) {
      const cleanup = await cleanupReportUploads(id);
      if (cleanup.error) console.warn('Original-Uploads konnten nach Bestätigung nicht gelöscht werden:', cleanup.error);
    }
    setRows(await listMyReports());
    setBusy(false);
  }

  return (
    <MemberShell title="Spielberichte">
      {loading ? <Muted>Lade …</Muted>
        : !user ? <Notice title="Bitte einloggen">Nur mit Konto verfügbar.{' '}<LoginLink /></Notice>
        : !allowed ? <Notice title="Keine Berechtigung">Spielberichte sind für Teamkapitäne und die Ligaleitung.</Notice>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link href="/mein-bereich/spielberichte" style={{ display: 'inline-block', padding: '11px 20px', borderRadius: 8, background: 'var(--th-accent)', color: '#fff', border: '1px solid var(--th-accent-hover)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13, letterSpacing: '0.04em', textTransform: 'uppercase', textDecoration: 'none' }}>
                ＋ Neuer Spielbericht
              </Link>
              <Link href="/spielberichte/vorlage" style={{ display: 'inline-block', padding: '11px 20px', borderRadius: 8, background: 'transparent', color: 'var(--th-accent)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13, letterSpacing: '0.04em', textTransform: 'uppercase', textDecoration: 'none' }}>
                Druckvorlage (PDF)
              </Link>
              {ocrAvail && (
                <Link href="/mein-bereich/spielberichte/ocr" style={{ display: 'inline-block', padding: '11px 20px', borderRadius: 8, background: 'transparent', color: 'var(--th-accent)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13, letterSpacing: '0.04em', textTransform: 'uppercase', textDecoration: 'none' }}>
                  Foto/PDF hochladen
                </Link>
              )}
            </div>

            {/* Zu prüfen (als Gegner) */}
            {toReview.length > 0 && (
              <Card title={`Zu prüfen (Gegner) · ${toReview.length}`}>
                {toReview.map(r => (
                  <div key={r.id} id={`bericht-${r.id}`} style={{ padding: '10px 0', borderBottom: '1px solid var(--th-line-4)' }}>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-text-strong)' }}>{r.home_team_name} {r.spiele_home}:{r.spiele_guest} {r.guest_team_name}</div>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)' }}>{r.league_label}{r.match_date ? ` · ${new Date(r.match_date).toLocaleDateString('de-DE')}` : ''}</div>
                    <BerichtAenderungen liste={aenderungen.get(r.id)} style={{ marginTop: 6 }} />
                    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <Link href={`/mein-bereich/spielberichte?id=${r.id}`} style={{ ...btn, color: 'var(--th-accent)', borderColor: 'var(--th-accent)', textDecoration: 'none' }}>Ansehen</Link>
                      <button onClick={() => onConfirm(r.id)} disabled={busy} style={{ ...btn, color: 'var(--th-win)', borderColor: 'var(--th-win)' }}>Bestätigen</button>
                      <Link href={`/mein-bereich/spielberichte?id=${r.id}&propose=1`} style={{ ...btn, color: 'var(--th-gold)', borderColor: 'var(--th-gold)', textDecoration: 'none' }}>Änderung anfordern</Link>
                    </div>
                  </div>
                ))}
                <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', margin: '6px 0 0' }}>Das Ergebnis ist bereits übernommen. Eine Änderungsanforderung informiert die Heimmannschaft.</p>
              </Card>
            )}

            {/* Übersicht: alle Berichte mit Beteiligung (Heim & Gast) */}
            <Card title="Alle Spielberichte">
              {rows === null ? <Muted>Lade …</Muted>
                : allReports.length === 0 ? <Muted>Noch keine Spielberichte vorhanden.</Muted>
                : (
                  <>
                    {/* Desktop: Tabelle */}
                    <table className="mdu-desktop-only" style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-manrope)', fontSize: 12.5 }}>
                      <thead>
                        <tr style={{ textAlign: 'left', color: 'var(--th-text-faint)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          <th style={h}>Liga</th><th style={h}>Sptg.</th><th style={h}>Datum</th><th style={h}>Rolle</th><th style={h}>Heim</th><th style={h}>Gast</th><th style={h}>Erg.</th><th style={h}>Status</th><th style={h}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {allReports.map(r => (
                          <tr key={r.id} style={{ borderTop: '1px solid var(--th-line-4)' }}>
                            <td style={d}>{r.league_label ?? '–'}</td>
                            <td style={d}>{r.matchday ?? '–'}</td>
                            <td style={d}>{r.match_date ? new Date(r.match_date).toLocaleDateString('de-DE') : '–'}</td>
                            <td style={{ ...d, fontWeight: 700, color: isOwner(r) ? 'var(--th-accent)' : 'var(--th-text-muted)' }}>{isOwner(r) ? 'Heim' : 'Gast'}</td>
                            <td style={{ ...d, fontWeight: 700, color: 'var(--th-text-strong)' }}>{r.home_team_name}</td>
                            <td style={d}>{r.guest_team_name}</td>
                            <td style={{ ...d, fontWeight: 700 }}>{r.spiele_home}:{r.spiele_guest}</td>
                            <td style={{ ...d, fontWeight: 700, color: r.status === 'confirmed' ? 'var(--th-win)' : r.status === 'changes_requested' ? 'var(--th-gold)' : 'var(--th-text-muted)' }}>{REPORT_STATUS_LABELS[r.status]}</td>
                            <td style={d}><Link href={`/mein-bereich/spielberichte?id=${r.id}`} style={{ fontWeight: 700, color: 'var(--th-accent)', textDecoration: 'none', whiteSpace: 'nowrap' }}>{eintragend(r) && r.status !== 'confirmed' ? 'Bearbeiten' : 'Ansehen'}</Link></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Mobile: kompakte Karten (kein horizontales Scrollen) */}
                    <div className="mdu-mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {allReports.map(r => (
                        <Link key={r.id} href={`/mein-bereich/spielberichte?id=${r.id}`} style={{ textDecoration: 'none', border: '1px solid var(--th-line-6)', borderRadius: 10, padding: '10px 12px', display: 'block' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ flexShrink: 0, fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 13, color: 'var(--th-accent)' }}>{r.matchday ?? '–'}. Sp.</span>
                            <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {shortName(r.home_team_id, r.home_team_name)} <span style={{ color: 'var(--th-accent)' }}>{r.spiele_home}:{r.spiele_guest}</span> {shortName(r.guest_team_id, r.guest_team_name)}
                            </span>
                            <span style={{ flexShrink: 0, fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 10, textTransform: 'uppercase', color: r.status === 'confirmed' ? 'var(--th-win)' : r.status === 'changes_requested' ? 'var(--th-gold)' : 'var(--th-text-muted)' }}>{REPORT_STATUS_LABELS[r.status]}</span>
                          </div>
                          <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: 'var(--th-text-muted)', marginTop: 3 }}>
                            {r.league_label}{r.match_date ? ` · ${new Date(r.match_date).toLocaleDateString('de-DE')}` : ''} · {isOwner(r) ? 'Heim' : 'Gast'}
                          </div>
                        </Link>
                      ))}
                    </div>
                  </>
                )}
            </Card>
          </div>
        )}
    </MemberShell>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px' }}>
      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11, letterSpacing: '0.14em', color: 'var(--th-accent)', textTransform: 'uppercase', marginBottom: 12 }}>{title}</div>
      {children}
    </div>
  );
}

function shortName(teamId: string | null, name: string): string {
  return (teamId ? (team27(teamId)?.short ?? findTeam(teamId)?.short) : null) ?? name.slice(0, 3).toUpperCase();
}

const h: React.CSSProperties = { padding: '5px 8px', fontWeight: 700, whiteSpace: 'nowrap' };
const d: React.CSSProperties = { padding: '8px 8px', whiteSpace: 'nowrap', color: 'var(--th-text-body)' };
const btn: React.CSSProperties = { padding: '8px 16px', borderRadius: 8, cursor: 'pointer', background: 'transparent', border: '1.5px solid', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12 };
