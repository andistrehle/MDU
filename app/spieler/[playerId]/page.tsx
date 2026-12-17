import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { DesktopHeader } from '@/components/mdu/desktop-header';
import { Footer } from '@/components/mdu/footer';
import { Pill } from '@/components/mdu/pill';
import { Icon } from '@/components/mdu/icon';
import {
  SEASONS, getCurrentSeason,
  findPlayer, getPlayerDisplayName, getPlayerInitials,
  getPlayerSeasonStats, getTeamAssignmentsForPlayer,
  findTeam, findLeague, getTeamAssignment, getCurrentCompetitionForTeam,
  formatWinRate,
} from '@/lib/data';
import { shade } from '@/lib/utils';
import { loadPublicPlayerProfile } from '@/lib/supabase/profiles';
import { getDbPlayer, getRosterTeamForPlayer } from '@/lib/server/season-data';
import { SaisonUmschalter } from '@/components/mdu/saison-umschalter';
import { ladeEinzel27 } from '@/lib/server/ergebnisse-2027';
import type { EinzelSpiel, HighlightsAbend } from '@/lib/einzelrangliste-2027';
import { spielSlug } from '@/lib/spieltag';
import { HighlightDiagramm, type DiagrammSpieltag } from '@/components/mdu/highlight-diagramm';
import { team27, findLiga27, venue27, alleBegegnungen27, istArchivParam, datumText, NEUE_SAISON, ARCHIV_SAISON, SAISON_START } from '@/lib/data/saison-2027';

export default async function PlayerProfilePage(
  props: { params: Promise<{ playerId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> },
) {
  const { playerId } = await props.params;
  const sp = await props.searchParams;
  const season = getCurrentSeason();

  // Bestehende Spieler laufen unverändert über den statischen Stamm. Spieler,
  // die es dort nicht gibt (per Nachmeldung angelegt), werden aus der DB geholt
  // (Phase 2, Stufe 2) — sonst 404 wie bisher.
  const staticPlayer = findPlayer(playerId);
  const dbProfile = staticPlayer ? null : await getDbPlayer(playerId);
  const player = staticPlayer ?? dbProfile?.player;
  if (!player) {
    // Umbenannter Spieler (Admin → Spieler, Migration 0071): die alte Adresse leitet dauerhaft auf die neue.
    const { data: alias } = supabaseAdmin
      ? await supabaseAdmin.from('player_id_aliases').select('neu').eq('alt', playerId).maybeSingle()
      : { data: null };
    const neu = (alias as { neu?: string } | null)?.neu;
    if (neu && neu !== playerId) {
      const q = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])) as [string, string][]).toString();
      permanentRedirect(`/spieler/${neu}${q ? `?${q}` : ''}`);
    }
    notFound();
  }

  const displayName = getPlayerDisplayName(player);
  const archivStats = getPlayerSeasonStats(player.id, season.id);

  // Saison 2026/2027: Kader aus der DB. Standard ist die neue Saison; wer dort
  // in keinem Kader steht, sieht zuerst das Archiv 2025/26 (?saison=2025-26).
  const [r27, einzel27] = await Promise.all([getRosterTeamForPlayer(NEUE_SAISON.id, player.id), ladeEinzel27()]);
  // Bilanz 2026/27 aus den Spielberichten (lib/server/ergebnisse-2027.ts).
  const e27 = einzel27.byPlayer[player.id] ?? null;
  const t27 = r27 ? team27(r27.teamId) : undefined;
  const archiv = istArchivParam(sp?.saison) || (!t27 && sp?.saison !== '2026-27');
  const neuHref = t27 ? `/spieler/${player.id}` : `/spieler/${player.id}?saison=2026-27`;
  const archivHref = `/spieler/${player.id}?saison=${ARCHIV_SAISON.slug}`;
  // In der neuen Saison gibt es noch keine Statistik — die Werte 2025/26 nur im Archiv.
  const stats = archiv ? archivStats : null;

  // Vom Spieler selbst gepflegte Angaben — nur mit erteilter Einwilligung
  // öffentlich zeigen; sonst Fallback auf die (kuratierten) Stammdaten.
  const publicExtras = await loadPublicPlayerProfile(player.id);
  const shownNickname = publicExtras.nickname ?? player.nickname ?? null;
  const shownPhotoUrl = publicExtras.photoUrl ?? player.photoUrl;

  // Current team / competition context. Für DB-Spieler kommt das aktuelle Team
  // aus den DB-Zuordnungen (der Spieler hat keine offiziellen Stats).
  const dbCurrentTeamId = dbProfile
    ? (dbProfile.assignments.find(a => a.seasonId === season.id)?.teamId
        ?? dbProfile.assignments[0]?.teamId ?? null)
    : null;
  const archivTeam  = archivStats?.teamId ? findTeam(archivStats.teamId)
                    : dbCurrentTeamId ? findTeam(dbCurrentTeamId) : undefined;
  const competition = archivTeam ? getCurrentCompetitionForTeam(archivTeam.id, season.id) : null;
  // Angezeigtes Team: im Archiv das Team 2025/26, sonst das Team 2026/27.
  const team: { id: string; name: string; color: string } | undefined = archiv
    ? archivTeam
    : (t27 ? { id: t27.id, name: t27.name, color: t27.color } : undefined);
  const teamColor   = team?.color ?? '#9AA4B2';
  const leagueName  = archiv
    ? (competition?.league?.name ?? 'Noch nicht verfügbar')
    : (findLiga27(t27?.league)?.name ?? 'Noch nicht verfügbar');

  // Team history (all seasons this player has an assignment). Statisch aus den
  // Stamm-Zuordnungen, für DB-Spieler aus den DB-Zuordnungen.
  const rawHistory: { seasonId: string; teamId: string; isCaptain?: boolean }[] =
    dbProfile ? dbProfile.assignments : getTeamAssignmentsForPlayer(player.id);
  const history = [
    ...(r27 && t27 ? [{ seasonId: NEUE_SAISON.id, teamId: r27.teamId, isCaptain: r27.isCaptain }] : []),
    ...rawHistory.filter(a => a.seasonId !== NEUE_SAISON.id),
  ]
    .map(a => {
      const neu = a.seasonId === NEUE_SAISON.id;
      const histTeam   = neu ? (team27(a.teamId) ?? findTeam(a.teamId)) : (findTeam(a.teamId) ?? team27(a.teamId));
      const seasonName = SEASONS.find(s => s.id === a.seasonId)?.name ?? a.seasonId;
      const histLeague = neu
        ? findLiga27(team27(a.teamId)?.league)
        : findLeague(getTeamAssignment(a.teamId, a.seasonId)?.leagueId ?? '');
      return {
        seasonId: a.seasonId,
        seasonName,
        teamId: a.teamId,
        href: neu ? `/teams/${a.teamId}` : `/teams/${a.teamId}?saison=${ARCHIV_SAISON.slug}`,
        teamName: histTeam?.name ?? a.teamId,
        teamColor: histTeam?.color ?? '#9AA4B2',
        leagueName: histLeague?.name ?? '',
        isCaptain: a.isCaptain ?? false,
      };
    })
    // Newest season first
    .sort((a, b) => b.seasonName.localeCompare(a.seasonName, 'de'));

  const hasOfficial = stats?.hasOfficialStats ?? false;
  // Passnummer: in der neuen Saison die aktuelle aus dem Kader, im Archiv die damalige.
  const shownLicense = archiv ? player.licenseNumber : (r27?.licenseNumber ?? player.licenseNumber);

  return (
    <div style={{ background: 'var(--th-bg-deep)', color: 'var(--th-text-strong)', minHeight: '100vh' }}>
      <DesktopHeader activeHref="/teams" />

      {/* ── Hero ─────────────────────────────────────────── */}
      <div style={{
        position: 'relative', overflow: 'hidden',
        background: `linear-gradient(180deg, ${shade(teamColor, -0.55)}22 0%, var(--th-bg-deep) 100%), var(--th-bg-deep)`,
        borderBottom: '1px solid var(--th-line-6)',
      }}>
        <div aria-hidden style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: `radial-gradient(circle at 18% 40%, ${teamColor}22, transparent 55%)`,
        }} />

        <div style={{ maxWidth: 1100, margin: '0 auto', padding: '34px 32px 30px', position: 'relative' }}>
          {/* Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-dim)', marginBottom: 24, flexWrap: 'wrap' }}>
            <Link href="/" style={{ color: 'var(--th-text-dim)', textDecoration: 'none' }}>Startseite</Link>
            <Icon name="chevron" size={12} />
            <Link href="/teams" style={{ color: 'var(--th-text-dim)', textDecoration: 'none' }}>Teams</Link>
            {team && (
              <>
                <Icon name="chevron" size={12} />
                <Link href={`/teams/${team.id}`} style={{ color: 'var(--th-text-dim)', textDecoration: 'none' }}>{team.name}</Link>
              </>
            )}
            <Icon name="chevron" size={12} />
            <span style={{ color: 'var(--th-text-strong)' }}>{displayName}</span>
          </div>
          <SaisonUmschalter archiv={archiv} neuHref={neuHref} archivHref={archivHref} style={{ marginTop: -8 }} />

          {/* Identity */}
          <div className="mdu-team-hero-flex" style={{ display: 'flex', alignItems: 'flex-end', gap: 28 }}>
            <PlayerPhoto name={displayName} initials={getPlayerInitials(player)} color={teamColor} photoUrl={shownPhotoUrl} />

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                {team && <Pill tone="red">{leagueName}</Pill>}
                {stats?.rank === 1 && <Pill tone="gold">Ranglisten-Erster</Pill>}
                {(archiv ? history.some(h => h.seasonId === season.id && h.isCaptain) : !!r27?.isCaptain) && <Pill tone="blue">Teamkapitän</Pill>}
              </div>
              <h1 className="mdu-team-name" style={{
                fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 64,
                lineHeight: 0.92, letterSpacing: '-0.005em', color: 'var(--th-text-strong)',
                margin: 0, textTransform: 'uppercase',
              }}>
                {displayName}
              </h1>
              {shownNickname && (
                <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 15, color: 'var(--th-text-muted)', marginTop: 8 }}>
                  „{shownNickname}“
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 14, fontFamily: 'var(--font-manrope)', fontSize: 14, color: 'var(--th-text-body)', flexWrap: 'wrap' }}>
                {team && (
                  <Link href={`/teams/${team.id}`} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--th-text-body)', textDecoration: 'none' }}>
                    <Icon name="users" size={14} stroke={2} /> {team.name}
                  </Link>
                )}
                {stats?.rank !== null && stats?.rank !== undefined && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="bar" size={14} stroke={2} /> Rang {stats.rank}{stats.points !== null ? ` · ${stats.points} Pkt.` : ''}
                  </span>
                )}
                {shownLicense && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 12, color: 'var(--th-text-dim)' }}>
                    {shownLicense}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* KPI strip */}
          <div className="mdu-kpi-strip" style={{
            marginTop: 34, display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 1,
            background: 'var(--th-line-6)', border: '1px solid var(--th-line-6)',
            borderRadius: 14, overflow: 'hidden',
          }}>
            {(archiv ? [
              { n: stats?.rank != null ? `${stats.rank}.` : '—', l: 'Rang', c: stats?.rank === 1 ? 'var(--th-gold)' : undefined },
              { n: hasOfficial ? String(stats!.singlesPlayed) : '—', l: 'Einzelspiele' },
              { n: hasOfficial ? String(stats!.singlesWon) : '—', l: 'Gewonnen' },
              { n: hasOfficial ? String(stats!.singlesLost) : '—', l: 'Verloren' },
              { n: stats ? formatWinRate(stats.winRate) : '—', l: 'Siegquote' },
              { n: stats?.points != null ? String(stats.points) : '—', l: 'Punkte' },
            ] : [
              // Saison 2026/27: aus den digitalen Spielberichten (Einzelrangliste der Liga).
              { n: e27 ? `${e27.pos}.` : '—', l: 'Rang', c: e27?.pos === 1 ? 'var(--th-gold)' : undefined },
              { n: e27 ? String(e27.singles) : '—', l: 'Einzelspiele' },
              { n: e27 ? String(e27.wins) : '—', l: 'Gewonnen' },
              { n: e27 ? String(e27.losses) : '—', l: 'Verloren' },
              { n: e27 ? formatWinRate(e27.singles ? (e27.wins / e27.singles) * 100 : null) : '—', l: 'Siegquote' },
              { n: e27 ? String(e27.points) : '—', l: 'Punkte' },
            ])            .map((s, i) => (
              <div key={i} style={{ background: 'var(--th-bg-card3)', padding: '18px 16px' }}>
                <div style={{
                  fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 28,
                  color: s.c ?? 'var(--th-text-strong)', lineHeight: 1,
                }}>
                  {s.n}
                </div>
                <div style={{
                  fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700,
                  letterSpacing: '0.18em', color: 'var(--th-text-dim)', textTransform: 'uppercase', marginTop: 8,
                }}>
                  {s.l}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Body ─────────────────────────────────────────── */}
      <div className="mdu-section-pad" style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 32px 64px' }}>
        <div className="mdu-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>

          {!archiv && (
            <Card accent={teamColor} title={NEUE_SAISON.name}>
              {t27 ? (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <StatRow label="Team" value={t27.name} />
                  <StatRow label="Liga" value={leagueName} />
                  <StatRow label="Spielort" value={venue27(t27.venueId)?.name ?? '–'} last={!e27} />
                  {e27 ? (
                    <>
                      <StatRow label="Einzelrangliste" value={`Platz ${e27.pos} · ${findLiga27(e27.liga)?.name ?? ''}`} />
                      <StatRow label="Punkte" value={String(e27.points)} />
                      <StatRow label="Einzel (S–N)" value={`${e27.singles} (${e27.wins}–${e27.losses})`} />
                      <StatRow label="Legs" value={`${e27.legsWon}:${e27.legsLost}`} />
                      <StatRow label="180er" value={String(e27.b180)} />
                      <StatRow label="171er" value={String(e27.b171)} />
                      <StatRow label="High Finishes" value={e27.hfAnzahl ? `${e27.hfAnzahl} · höchstes ${e27.highFinish}` : '0'} />
                      <StatRow label="Short Legs" value={e27.slAnzahl ? `${e27.slAnzahl} · kürzestes ${e27.shortLeg} Darts` : '0'} last />
                      <div style={{ marginTop: 12, fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', lineHeight: 1.6 }}>
                        {e27.offen > 0 && <><span style={{ color: '#9A6B00', fontWeight: 800 }}>*</span> Enthält Ergebnisse, die der Gegner noch nicht bestätigt hat.{' '}</>}
                        <Link href={`/ligen/${e27.liga}?tab=einzelrangliste`} style={{ color: 'var(--th-accent)', fontWeight: 700, textDecoration: 'none' }}>Ganze Einzelrangliste</Link>
                      </div>
                    </>
                  ) : (
                    <div style={{ marginTop: 12, fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)', lineHeight: 1.6 }}>
                      Noch keine Einzel gespielt — Saisonstart am Wochenende ab {datumText(SAISON_START)}.{' '}
                      <Link href={`/teams/${t27.id}`} style={{ color: 'var(--th-accent)', fontWeight: 700, textDecoration: 'none' }}>Spielplan des Teams</Link>
                    </div>
                  )}
                </div>
              ) : (
                <Empty>In der {NEUE_SAISON.name} (noch) in keinem gemeldeten Kader.</Empty>
              )}
            </Card>
          )}

          {!archiv && (
            <Card accent={teamColor} title={ARCHIV_SAISON.name}>
              {archivStats ? (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <StatRow label="Ranglistenplatz" value={archivStats.rank != null ? `#${archivStats.rank}` : '–'} />
                  <StatRow label="Punkte" value={archivStats.points != null ? String(archivStats.points) : '–'} last />
                </div>
              ) : (
                <Empty>Keine Statistik aus der {ARCHIV_SAISON.name}.</Empty>
              )}
              <Link href={archivHref} style={{ display: 'inline-block', marginTop: 12, color: 'var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
                Ganze Saison 2025/26 ansehen →
              </Link>
            </Card>
          )}

          {!archiv && t27 && (
            <Card accent={teamColor} title={`Highlights · ${NEUE_SAISON.name}`}>
              <HighlightDiagramm spieltage={highlightSpieltage(t27.id, e27?.hlJeBegegnung ?? {})} />
            </Card>
          )}

          {!archiv && t27 && (
            <Card accent={teamColor} title={`Formkurve · ${NEUE_SAISON.name}`}>
              {e27 && e27.verlauf.length > 0 ? (
                <>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {e27.verlauf.slice(-5).map((v, i) => <FormBadge key={i} outcome={v.legs > v.legsGegner ? 'W' : 'L'} />)}
                  </div>
                  <div style={{ marginTop: 8, fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: 'var(--th-text-faint)' }}>
                    Die letzten {Math.min(5, e27.verlauf.length)} Einzel, ältestes links, neuestes rechts (S = gewonnen, N = verloren).
                  </div>
                  <div style={{ marginTop: 18 }}>
                    <SubLabel>Siegquote je Spieltag</SubLabel>
                    <SiegquoteKurve verlauf={e27.verlauf} farbe="var(--th-accent)" />
                  </div>
                  <div style={{ marginTop: 18 }}>
                    <SubLabel>Letzte Ergebnisse</SubLabel>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {[...e27.verlauf].reverse().slice(0, 5).map((v, i) => <EinzelZeile27 key={i} v={v} />)}
                    </div>
                    {e27.verlauf.length > 5 && (
                      <details style={{ marginTop: 10 }}>
                        <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontSize: 12.5, fontWeight: 700, color: 'var(--th-accent)' }}>
                          Alle {e27.verlauf.length} Einzel anzeigen
                        </summary>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                          {[...e27.verlauf].reverse().slice(5).map((v, i) => <EinzelZeile27 key={i} v={v} />)}
                        </div>
                      </details>
                    )}
                    <div style={{ marginTop: 8, fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: 'var(--th-text-faint)' }}>
                      Antippen öffnet den ganzen Spielbericht.
                    </div>
                  </div>
                </>
              ) : (
                <Empty>Noch keine Einzel in der {NEUE_SAISON.name}.</Empty>
              )}
            </Card>
          )}

          {archiv && <>
          {/* Saisonstatistik */}
          <Card accent={teamColor} title={`Saisonstatistik · ${season.name}`}>
            {stats ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <StatRow label="Ranglistenplatz" value={stats.rank != null ? `#${stats.rank}` : '–'} />
                <StatRow label="Punkte" value={stats.points != null ? String(stats.points) : '–'} />
                <StatRow label="Einzelspiele" value={hasOfficial ? String(stats.singlesPlayed) : '–'} />
                <StatRow label="Gewonnen" value={hasOfficial ? String(stats.singlesWon) : '–'} valueColor="#22C55E" />
                <StatRow label="Verloren" value={hasOfficial ? String(stats.singlesLost) : '–'} valueColor="#EF4444" />
                <StatRow label="Siegquote" value={formatWinRate(stats.winRate)} />
                <StatRow label="Leg-Bilanz" value={stats.legBalance ?? '–'} last />
              </div>
            ) : (
              <Empty>Noch keine Saisonstatistik verfügbar.</Empty>
            )}
            {!hasOfficial && stats && (
              <div style={{ marginTop: 12, fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-faint)', fontStyle: 'italic' }}>
                Dieser Spieler ist (noch) nicht in der offiziellen Einzelrangliste gelistet.
              </div>
            )}
          </Card>

          {/* Formkurve */}
          <Card accent={teamColor} title="Formkurve">
            {stats && stats.form.length > 0 ? (
              <div style={{ display: 'flex', gap: 6 }}>
                {stats.form.map((f, i) => (
                  <FormBadge key={i} outcome={f} />
                ))}
              </div>
            ) : (
              <Empty>Noch keine Formdaten verfügbar.</Empty>
            )}

            {/* Letzte Ergebnisse */}
            <div style={{ marginTop: 20 }}>
              <SubLabel>Letzte Ergebnisse</SubLabel>
              {stats && stats.recentResults.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {stats.recentResults.map((r, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'var(--font-manrope)', fontSize: 13 }}>
                      <FormBadge outcome={r.outcome} />
                      <span style={{ fontFamily: 'var(--font-jetbrains-mono)', fontWeight: 700, color: 'var(--th-text-strong)' }}>{r.result}</span>
                      <span style={{ color: 'var(--th-text-muted)' }}>vs {r.opponent}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty>Noch keine Einzelergebnisse verfügbar.</Empty>
              )}
            </div>
          </Card>

          {/* Darts-Spezialwerte */}
          <Card accent={teamColor} title="Darts-Spezialwerte">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
              <SpecialTile label="180er" value={stats?.oneEighties} />
              <SpecialTile label="171er" value={stats?.oneSeventyOnes} />
              <SpecialTile label="High Finishes" value={stats?.highFinishes} />
              <SpecialTile label="Short Legs" value={stats?.shortLegs} />
            </div>
            <div style={{ marginTop: 12, fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-faint)', fontStyle: 'italic' }}>
              Spezialwerte werden noch nicht erfasst — vorbereitet für kommende Saisons.
            </div>
          </Card>

          </>}

          {/* Mannschaftshistorie */}
          <Card accent={teamColor} title="Mannschaftshistorie">
            {history.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {history.map((h, i) => (
                  <Link key={i} href={h.href} style={{
                    display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none',
                    padding: '10px 12px', borderRadius: 10,
                    background: 'var(--th-line-4)', border: '1px solid var(--th-line-6)',
                  }}>
                    <span style={{
                      width: 6, height: 34, borderRadius: 3, flexShrink: 0, background: h.teamColor,
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13, color: 'var(--th-text-strong)' }}>
                        {h.teamName}
                        {h.isCaptain && (
                          <span title="Teamkapitän" style={{ marginLeft: 8, fontSize: 9, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--th-gold)', background: 'rgba(232,184,74,0.12)', border: '1px solid rgba(232,184,74,0.3)', borderRadius: 3, padding: '1px 5px' }}>Kapitän</span>
                        )}
                      </div>
                      <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-muted)', marginTop: 2 }}>
                        {h.seasonName}{h.leagueName ? ` · ${h.leagueName}` : ''}
                      </div>
                    </div>
                    <Icon name="chevron" size={14} stroke={2} style={{ color: 'var(--th-text-faint2)', flexShrink: 0 }} />
                  </Link>
                ))}
              </div>
            ) : (
              <Empty>Noch keine Mannschaftshistorie verfügbar.</Empty>
            )}
          </Card>

          {/* Historische Statistiken — prepared empty section */}
          <div style={{ gridColumn: '1 / -1' }}>
            <Card accent={teamColor} title="Historische Statistiken">
              <Empty>
                Saisonübergreifende Statistiken werden vorbereitet — sobald frühere Saisons
                erfasst sind, erscheinen sie hier.
              </Empty>
            </Card>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}

// ── Server-rendered building blocks ───────────────────────────

function Card({ title, accent, children }: { title: string; accent: string; children: React.ReactNode }) {
  return (
    <div style={{
      background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)',
      borderRadius: 14, padding: '20px 22px',
    }}>
      <div style={{
        fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11,
        letterSpacing: '0.16em', color: accent, textTransform: 'uppercase', marginBottom: 16,
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function StatRow({ label, value, valueColor, last }: { label: string; value: string; valueColor?: string; last?: boolean }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '9px 0', borderBottom: last ? 'none' : '1px solid var(--th-line-4)',
    }}>
      <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)' }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 17, color: valueColor ?? 'var(--th-text-strong)' }}>{value}</span>
    </div>
  );
}

function SpecialTile({ label, value }: { label: string; value: number | null | undefined }) {
  const shown = value != null ? String(value) : '–';
  return (
    <div style={{
      textAlign: 'center', background: 'var(--th-line-4)', border: '1px solid var(--th-line-6)',
      borderRadius: 10, padding: '14px 8px',
    }}>
      <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 26, color: value != null ? 'var(--th-text-strong)' : 'var(--th-text-faint2)', lineHeight: 1 }}>
        {shown}
      </div>
      <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--th-text-faint)', marginTop: 6 }}>
        {label}
      </div>
    </div>
  );
}

/** Siegquote der Saison nach jedem Spieltag (kumuliert, nur Einzel). Betreiber, 25.10.2026. */
/** Alle bisherigen Spieltage des Teams (Termin bis heute, oder schon mit Highlights) mit den Highlights des Spielers. */
function highlightSpieltage(teamId: string, je: Record<string, HighlightsAbend>): DiagrammSpieltag[] {
  const heute = new Date().toISOString().slice(0, 10);
  return alleBegegnungen27()
    .filter(b => b.home === teamId || b.away === teamId)
    .map(b => ({ b, datum: b.termin?.datum ?? b.fri }))
    .filter(({ b, datum }) => (datum <= heute && !b.terminOffen) || je[b.key])
    .sort((x, y) => x.datum.localeCompare(y.datum))
    .map(({ b, datum }) => {
      const heim = b.home === teamId;
      const g = team27(heim ? b.away : b.home);
      const h = je[b.key] ?? { b180: 0, b171: 0, hf: 0, sl: 0 };
      return { nr: b.spieltag, datum, gegner: g?.short ?? g?.name ?? (heim ? b.away : b.home), heim, ...h };
    });
}

function SiegquoteKurve({ verlauf, farbe }: { verlauf: EinzelSpiel[]; farbe: string }) {
  const stJe = new Map(alleBegegnungen27().map(b => [b.key, b.spieltag]));
  const jeSt = new Map<number, { s: number; n: number }>();
  for (const v of verlauf) {
    const st = v.begegnung ? stJe.get(v.begegnung) : undefined;
    if (st == null) continue;
    const z = jeSt.get(st) ?? { s: 0, n: 0 };
    z.n += 1; if (v.legs > v.legsGegner) z.s += 1;
    jeSt.set(st, z);
  }
  let s = 0, n = 0;
  const punkte = [...jeSt.entries()].sort(([a], [b]) => a - b).map(([st, z]) => {
    s += z.s; n += z.n;
    return { st, quote: Math.round((s / n) * 100), s, n };
  });
  if (!punkte.length) return null;
  const W = 320, H = 150, L = 34, R = 14, T = 14, B = 26;
  const maxSt = Math.max(...punkte.map(p => p.st)), minSt = Math.min(...punkte.map(p => p.st));
  const x = (st: number) => maxSt === minSt ? L + (W - L - R) / 2 : L + ((st - minSt) / (maxSt - minSt)) * (W - L - R);
  const y = (q: number) => T + (1 - q / 100) * (H - T - B);
  const letzter = punkte[punkte.length - 1];
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Siegquote je Spieltag: ${punkte.map(p => `${p.st}. Spieltag ${p.quote} %`).join(', ')}`} style={{ display: 'block', fontFamily: 'var(--font-manrope)' }}>
        {[0, 50, 100].map(q => (
          <g key={q}>
            <line x1={L} x2={W - R} y1={y(q)} y2={y(q)} stroke="var(--th-line-8)" strokeWidth={1} strokeDasharray={q === 0 ? undefined : '3 4'} />
            <text x={L - 6} y={y(q) + 3.5} textAnchor="end" fontSize={10} fill="var(--th-text-faint)">{q} %</text>
          </g>
        ))}
        {punkte.length > 1 && (
          <polyline points={punkte.map(p => `${x(p.st)},${y(p.quote)}`).join(' ')} fill="none" stroke={farbe} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {punkte.map(p => (
          <g key={p.st}>
            <circle cx={x(p.st)} cy={y(p.quote)} r={4.5} fill={farbe} stroke="var(--th-bg-card)" strokeWidth={2}>
              <title>{`${p.st}. Spieltag: ${p.quote} % (${p.s} von ${p.n} Einzeln gewonnen)`}</title>
            </circle>
            <circle cx={x(p.st)} cy={y(p.quote)} r={14} fill="transparent"><title>{`${p.st}. Spieltag: ${p.quote} % (${p.s} von ${p.n} Einzeln gewonnen)`}</title></circle>
            <text x={x(p.st)} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--th-text-faint)">{p.st}.</text>
          </g>
        ))}
        <text x={Math.min(x(letzter.st), W - R - 2)} y={y(letzter.quote) + (letzter.quote > 85 ? 18 : -9)} textAnchor={punkte.length > 1 ? 'end' : 'middle'} fontSize={11} fontWeight={800} fill="var(--th-text-strong)">{letzter.quote} %</text>
      </svg>
      <figcaption style={{ marginTop: 4, fontSize: 11.5, color: 'var(--th-text-faint)', fontFamily: 'var(--font-manrope)' }}>
        Gewonnene Einzel der Saison bis einschließlich des jeweiligen Spieltags (x-Achse: Spieltag).
      </figcaption>
    </figure>
  );
}

function EinzelZeile27({ v }: { v: EinzelSpiel }) {
  const inhalt = (
    <>
      <FormBadge outcome={v.legs > v.legsGegner ? 'W' : 'L'} />
      <span style={{ fontFamily: 'var(--font-jetbrains-mono)', fontWeight: 700, color: 'var(--th-text-strong)' }}>{v.legs}:{v.legsGegner}{v.offen && <span title="noch nicht bestätigt" style={{ color: '#9A6B00' }}>*</span>}</span>
      <span style={{ flex: 1, color: 'var(--th-text-muted)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>vs {v.gegner} <span style={{ color: 'var(--th-text-faint)' }}>({team27(v.gegnerTeam)?.name ?? v.gegnerTeam})</span></span>
      {v.begegnung && <span aria-hidden style={{ color: 'var(--th-text-faint)' }}>›</span>}
    </>
  );
  const stil: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'var(--font-manrope)', fontSize: 13 };
  if (!v.begegnung) return <div style={stil}>{inhalt}</div>;
  return (
    <Link href={`/spielbericht/${spielSlug(v.begegnung)}${v.spielNr ? `#spiel-${v.spielNr}` : ''}`} style={{ ...stil, textDecoration: 'none' }}>
      {inhalt}
    </Link>
  );
}

function FormBadge({ outcome }: { outcome: 'W' | 'L' }) {
  // W = gewonnenes Einzelspiel, L = verlorenes — kein Unentschieden bei Spielern
  const color = outcome === 'W' ? '#22C55E' : '#EF4444';
  const label = outcome === 'W' ? 'S' : 'N';
  return (
    <span style={{
      width: 28, height: 28, borderRadius: 7,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 15,
      color, background: `${color}1A`, border: `1px solid ${color}40`,
    }}>
      {label}
    </span>
  );
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 10,
      letterSpacing: '0.14em', color: 'var(--th-text-dim)', textTransform: 'uppercase', marginBottom: 10,
    }}>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-faint)', fontStyle: 'italic', padding: '6px 0' }}>
      {children}
    </div>
  );
}

function PlayerPhoto({ name, initials, color, photoUrl }: { name: string; initials: string; color: string; photoUrl?: string }) {
  return (
    <div className="mdu-team-logo" style={{
      width: 132, height: 132, borderRadius: '24%', flexShrink: 0,
      background: photoUrl ? 'var(--th-bg-inset)' : `linear-gradient(135deg, ${color}, ${shade(color, -0.5)})`,
      border: '2px solid var(--th-gold)',
      boxShadow: `0 24px 60px ${color}50, inset 0 2px 0 rgba(255,255,255,0.2)`,
      display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
      fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 52, color: '#F5F6FA',
    }}>
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top', display: 'block' }} />
      ) : initials}
    </div>
  );
}
