'use client';

// ============================================================
// Mein Bereich — Spielbericht erfassen (MDU 4er-Bogen, online)
// ============================================================

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { MemberShell, Notice, Muted, LoginLink } from '@/components/mdu/member-area';
import { useAuth } from '@/lib/auth/auth-context';
import { canUploadMatchReport, hatTcRecht, istVertreter } from '@/lib/auth/roles';
import {
  NEUE_SAISON, LIGEN_2027, alleBegegnungen27, begegnungKey, team27, venue27, findLiga27, wochenendeText,
  type Begegnung27,
} from '@/lib/data/saison-2027';
import { istNichtBesetzt, kampflosAuffuellen, kampflosZuruecknehmen, kampflosSeite, nichtBesetztFehler, NICHT_BESETZT } from '@/lib/nicht-besetzt';
import { ladeKader, type KaderOption } from '@/lib/supabase/season-teams';
import { ladeAufstellungen } from '@/lib/supabase/zusagen';
import { zusagenFuerTeam } from '@/lib/features';
import { sendeLive, abonniereAktionen, type LiveStand } from '@/lib/spielbericht-live';
import { zusammenfuehren, gleicherStand as gleicherMergeStand, type MergeStand } from '@/lib/spielbericht-merge';
import { supabase } from '@/lib/supabase/client';
import { LiveAnzeige, LIVE_HINTERGRUND } from '@/components/mdu/live-anzeige';
import { LigaTickerLeiste, LiveTeilenKnopf } from '@/components/mdu/live-ticker';
import { spieleVon, vorschlagSpiel, spieltagDatum } from '@/lib/live-ticker';
import { getOcrAvailability, ladeBerichtFotos } from '@/lib/supabase/match-report-uploads';
import { KORREKTUR_MIN, KORREKTUR_TAGE, unterschiede, gleicherStand, datumDe, heuteBerlin, type Korrektur, type KorrekturStand } from '@/lib/spielbericht-korrektur';
import {
  GAME_SCHEDULE, legResults, bestOfFuerLiga, computeTotals,
  createReport, updateReport, submitReport, notifyReportChange, protokolliereSpeichern, berichtZeitstempel,
  getReport, getReportPlayers, getReportGames, getReportHistory, HISTORY_ACTION_LABELS,
  submitGuestProposal, computePlayerRanking, adminBestaetigen, meldeProtest, PROTEST_MIN,
  ladeKorrektur, frageKorrekturAn, entscheideKorrektur, findeBerichtZurBegegnung, laufenderEntwurf, abgeschickteBegegnungen,
  HIGHLIGHT_TYPES, HIGHLIGHT_TYPE_LABELS, HIGHLIGHT_VALUE_CONFIG,
  type ReportPlayer, type ReportGame, type ReportHeaderDraft, type LegResult, type ReportHistoryEntry,
  type HighlightEntry, type HighlightType, highlightHinzufuegen,
} from '@/lib/supabase/match-reports';

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8]; // 4 Starter + bis zu 4 Wechsel

// Saison 2026/27: Ein Spielbericht gehört immer zu einer Begegnung des
// Spielplans (Heim + Gast). Liga, Spieltag, Teams und Spielort kommen daraus;
// Datum und Spielort bleiben änderbar (Verlegung). Kader aus der DB 2026/27
// inkl. Nachmeldungen. Tabelle + Ergebnisse rechnen daraus (lib/server/ergebnisse-2027.ts).
type RosterOption = KaderOption;
const BEGEGNUNGEN = alleBegegnungen27();

/** Vorgabe fürs Spieldatum: fester Termin, sonst heute (falls im Plan-Wochenende), sonst der Freitag. */
function vorgabeDatum(b: Begegnung27, heute: string): string {
  if (b.termin) return b.termin.datum;
  return heute >= b.fri && heute <= b.sun ? heute : b.fri;
}

function emptyPlayers(side: 'home' | 'guest'): ReportPlayer[] {
  return SLOTS.map(slot => ({ side, slot, pass_no: '', name: '', player_id: null, points: 0 }));
}
function emptyGames(): ReportGame[] {
  return GAME_SCHEDULE.map(s => ({
    game_no: s.no, game_type: s.type,
    home_slot: s.homeSlot ?? null, guest_slot: s.guestSlot ?? null,
    home_slot2: null, guest_slot2: null, legs_home: null, legs_guest: null,
  }));
}
function legToResult(g: ReportGame): LegResult | '' {
  if (g.legs_home == null || g.legs_guest == null) return '';
  return `${g.legs_home}:${g.legs_guest}` as LegResult;
}

export default function SpielberichtePage() {
  return (
    <Suspense fallback={<MemberShell title="Spielbericht erfassen"><Muted>Lade …</Muted></MemberShell>}>
      <SpielberichteInner />
    </Suspense>
  );
}

function SpielberichteInner() {
  const { user, loading } = useAuth();
  const router = useRouter();
  // Kapitän, Co-Captain (Spielberichte), Vertreter für ein Heimspiel (Migration 0062), Ligaleitung.
  const allowed = canUploadMatchReport(user, user?.teamId ?? '') || !!user?.vertretungen?.length || (user ? user.role === 'league_admin' || user.role === 'super_admin' : false);
  // Vertreter ohne eigenes Spielbericht-Recht: nur die Begegnungen, für die er ernannt ist.
  const nurVertretung = !hatTcRecht(user, user?.teamId, 'spielberichte');

  const [regId, setRegId] = useState<string | null>(null);
  const [seasonId, setSeasonId] = useState<string>('');
  const [header, setHeader] = useState<ReportHeaderDraft>({
    season_id: null, league_label: '', matchday: null, match_date: null, venue: '',
    home_team_id: null, guest_team_id: null, home_team_name: '', guest_team_name: '',
    tc_home: '', tc_guest: '', protest: false, protest_note: '', highlights: [],
  });
  const [homePlayers, setHomePlayers] = useState<ReportPlayer[]>(emptyPlayers('home'));
  const [guestPlayers, setGuestPlayers] = useState<ReportPlayer[]>(emptyPlayers('guest'));
  const [games, setGames] = useState<ReportGame[]>(emptyGames());
  const [busy, setBusy] = useState(false);
  const [ocrAvail, setOcrAvail] = useState(false);
  // Meldung — mit `ort` steht sie direkt an der Stelle, zu der sie gehört (Betreiber, 25.10.2026:
  // „immer da, wo man es direkt sieht“), und die Seite scrollt dorthin; ohne `ort` oben.
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; ort?: string } | null>(null);
  useEffect(() => {
    if (!msg?.ort) return;
    document.getElementById(`hinweis-${msg.ort}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [msg]);
  const hinweis = (ort: string) => msg?.ort === ort ? <Meldung id={`hinweis-${ort}`} kind={msg.kind} text={msg.text} /> : null;
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [confirmTeam, setConfirmTeam] = useState<string | null>(null);
  const [loadedStatus, setLoadedStatus] = useState<string | null>(null);
  const [changeNote, setChangeNote] = useState<string | null>(null);
  const [history, setHistory] = useState<ReportHistoryEntry[]>([]);
  const [proposing, setProposing] = useState(false);       // Gast erstellt Vorschlag
  const [proposalNote, setProposalNote] = useState('');
  const [proposedGames, setProposedGames] = useState<ReportGame[] | null>(null); // Vorschlag des Gegners (für Heim sichtbar)
  const [baseGames, setBaseGames] = useState<ReportGame[] | null>(null);         // Ausgangswerte zum Vorschlag (Vergleich)
  const [submitBase, setSubmitBase] = useState<ReportGame[] | null>(null);       // Momentaufnahme beim Start des Vorschlags
  // Korrektur eines BESTÄTIGTEN Berichts (Migration 0061): TC fragt an, der andere TC bestätigt.
  const [wertung, setWertung] = useState<string | null>(null);
  const [korrektur, setKorrektur] = useState<Korrektur | null>(null);   // offene Anfrage
  const [korrFrist, setKorrFrist] = useState<string | null>(null);      // letzter Tag zum Anfragen
  const [korrigieren, setKorrigieren] = useState(false);                // Korrekturmodus (Formular offen)
  const [korrBasis, setKorrBasis] = useState<KorrekturStand | null>(null);
  const [korrGrund, setKorrGrund] = useState('');
  const [korrNotiz, setKorrNotiz] = useState('');
  // Original-Fotos des Papierbogens (nur bei Foto-Upload): Kapitäne beider Teams + Ligaleitung.
  const [hatFotos, setHatFotos] = useState(false);
  const [fotos, setFotos] = useState<{ id: string; url: string }[] | null>(null);
  const [fotoMsg, setFotoMsg] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const idParam = searchParams.get('id');
  const proposeParam = searchParams.get('propose');
  // Ligaleitung: Begegnung vorbelegen (aus Admin → Spielberichte, „Bericht hinzufügen").
  const begegnungParam = searchParams.get('begegnung');
  // „Formular leeren“ setzt ?neu=1: dann NICHT wieder in den laufenden Bericht springen.
  const neuParam = searchParams.get('neu') === '1';
  // Aus der Admin-Konsole hierher gesprungen? Dann Rückweg anbieten (REV-036).
  const fromAdmin = searchParams.get('from') === 'admin';
  // Zwei Modi (vom Betreiber festgelegt, 13.10.2026): Unter „Mein Bereich“ ist
  // auch ein Ligaleitungs-Konto mit eigenem Team im KAPITÄNSMODUS — nur die
  // eigenen Begegnungen, Ablauf wie bei jedem TC (Gegner bestätigt). Der
  // ADMIN-MODUS (alle Begegnungen, fremde Berichte bearbeiten, direkt
  // bestätigen) gilt nur aus Admin → Spielberichte (?from=admin) — oder für
  // Ligaleitungs-Konten ohne eigenes Team.
  const adminKonto = user?.role === 'league_admin' || user?.role === 'super_admin';
  const isAdminRole = adminKonto && (fromAdmin || !user?.teamId);
  // Admin bearbeitet fremden Bericht → Kapitäne benachrichtigen.
  const adminEditsForeign = isAdminRole && !!ownerId && ownerId !== user?.id;
  // Eintragende Seite = das Team, das NICHT bestätigt. Bearbeiten darf, wer dort
  // Spielbericht-Rechte hat (Kapitän, Co-Captain) oder für genau dieses Spiel Vertreter ist.
  const eintragTeam = (confirmTeam ?? header.guest_team_id) === header.guest_team_id ? header.home_team_id : header.guest_team_id;
  // Seit 03.12.2026 (Migration 0077): Solange der Bericht ENTWURF ist, dürfen beide Teams eintragen (ein gemeinsamer Bericht);
  // wer absendet, macht das andere Team zum bestätigenden.
  const imEntwurf = !loadedStatus || loadedStatus === 'draft';
  const darfEintragen = !header.home_team_id ? ownerId === user?.id
    : hatTcRecht(user, eintragTeam, 'spielberichte') || istVertreter(user, `${header.home_team_id}|${header.guest_team_id}`)
      || (imEntwurf && (hatTcRecht(user, header.home_team_id, 'spielberichte') || hatTcRecht(user, header.guest_team_id, 'spielberichte')));
  // Nur-Lese-Ansicht: Gegenseite ODER bereits bestätigter Bericht (außer Admin).
  const readOnly = !isAdminRole && ((!!ownerId && !darfEintragen) || loadedStatus === 'confirmed');

  // Korrektur (Migration 0061): TC von Heim ODER Gast, bestätigter Bericht, bis 7 Tage nach dem Spiel.
  const meinTeamDabei = !!user?.teamId && (user.teamId === header.home_team_id || user.teamId === header.guest_team_id) && hatTcRecht(user, user.teamId, 'spielberichte');
  // korrFrist kommt nur, wenn der Server antwortet (fehlt Migration 0061, bleibt die Karte weg).
  const kannKorrekturAnfragen = !!regId && loadedStatus === 'confirmed' && !isAdminRole && meinTeamDabei && !wertung && !korrektur && !!korrFrist;
  const fristOffen = !!korrFrist && heuteBerlin() <= korrFrist;
  const teamVon = (id: string | null) => (id === header.home_team_id ? header.home_team_name : id === header.guest_team_id ? header.guest_team_name : 'Team');
  const jetztStand = (): KorrekturStand => ({ players: [...homePlayers, ...guestPlayers], games, highlights: header.highlights ?? [] });

  const totals = useMemo(() => computeTotals(games), [games]);
  // Foto-Upload bleibt bei der hier gewählten Begegnung (Ligaleitung lädt auch
  // den Bogen eines anderen Teams hoch, z. B. wenn ihn ein Kapitän schickt).
  const ocrHref = (() => {
    const q = new URLSearchParams();
    const key = header.home_team_id && header.guest_team_id ? begegnungKey(header.home_team_id, header.guest_team_id) : begegnungParam;
    if (key) q.set('begegnung', key);
    if (fromAdmin) q.set('from', 'admin');
    const qs = q.toString();
    return `/mein-bereich/spielberichte/ocr${qs ? `?${qs}` : ''}`;
  })();
  // Ligaleitung: direkt als bestätigt speichern (sonst muss der Gegner bestätigen).
  const [adminDirekt, setAdminDirekt] = useState(false);
  // La Liga: Best of 5 (3:0 … 0:3), sonst Best of 3 — Einzel UND Doppel (Spielbedingungen Ziffer 2).
  const bestOf = bestOfFuerLiga(header.league_label);
  const legOptionen = legResults(bestOf);
  const ranking = useMemo(
    () => computePlayerRanking(games, [...homePlayers, ...guestPlayers], header.home_team_name || 'Heim', header.guest_team_name || 'Gast'),
    [games, homePlayers, guestPlayers, header.home_team_name, header.guest_team_name],
  );
  // Live-Ansicht (Monitor im Lokal): jeder Stand geht sofort an das zweite
  // Fenster (lib/spielbericht-live.ts) — nur im Browser, nichts an den Server.
  const liveStand: LiveStand = {
    homeTeamId: header.home_team_id, guestTeamId: header.guest_team_id,
    homeName: header.home_team_name, guestName: header.guest_team_name,
    liga: header.league_label ?? '', datum: header.match_date, ort: header.venue ?? '',
    homePlayers, guestPlayers, games, highlights: header.highlights ?? [], bestOf, zeit: 0,
  };
  useEffect(() => {
    if (!header.home_team_id && !header.guest_team_id) return;
    sendeLive({
      homeTeamId: header.home_team_id, guestTeamId: header.guest_team_id,
      homeName: header.home_team_name, guestName: header.guest_team_name,
      liga: header.league_label ?? '', datum: header.match_date, ort: header.venue ?? '',
      homePlayers, guestPlayers, games, highlights: header.highlights ?? [], bestOf, zeit: Date.now(), bearbeitbar: !readOnly,
    });
  }, [header, homePlayers, guestPlayers, games, bestOf, readOnly]);
  // „nicht besetzt“ (zu dritt angetreten): Einzel dieser Position stehen sofort kampflos drin (lib/nicht-besetzt.ts).
  useEffect(() => {
    if (readOnly) return;
    const n = kampflosAuffuellen(games, homePlayers, guestPlayers, bestOf);
    if (n !== games) setGames(n);
  }, [games, homePlayers, guestPlayers, bestOf, readOnly]);
  // Aufstellung von Hand geändert: wandert „nicht besetzt“ weiter oder steht dort jetzt ein Spieler,
  // fallen die kampflosen Ergebnisse des alten Platzes wieder weg (lib/nicht-besetzt.ts).
  const aufstellungSetzen = (seite: 'home' | 'guest') => (f: (a: ReportPlayer[]) => ReportPlayer[]) => {
    const alt = { heim: homePlayers, gast: guestPlayers };
    const neu = seite === 'home' ? { heim: f(homePlayers), gast: guestPlayers } : { heim: homePlayers, gast: f(guestPlayers) };
    if (seite === 'home') setHomePlayers(neu.heim); else setGuestPlayers(neu.gast);
    setGames(gs => kampflosZuruecknehmen(gs, alt, neu, bestOf));
  };
  // Live-Modus (Tablet): die Anzeige im Vollbild, Eingabe direkt durch Antippen.
  const [liveModus, setLiveModus] = useState(false);
  // Live-Ticker der eigenen Liga (ohne das eigene Spiel) — erscheint nur, wenn dort gerade etwas läuft.
  const tickerLiga = header.home_team_id ? team27(header.home_team_id)?.league ?? null : null;
  const tickerOhne = header.home_team_id && header.guest_team_id ? `${header.home_team_id}|${header.guest_team_id}` : null;
  const [leisteDa, setLeisteDa] = useState(false);

  // Vorschlag des Gegners je Spiel-Nr. (zum farblichen Markieren der Abweichungen).
  const proposedByNo = useMemo(() => {
    const m = new Map<number, ReportGame>();
    (proposedGames ?? []).forEach(g => m.set(g.game_no, g));
    return m;
  }, [proposedGames]);
  const baseByNo = useMemo(() => {
    const m = new Map<number, ReportGame>();
    (baseGames ?? []).forEach(g => m.set(g.game_no, g));
    return m;
  }, [baseGames]);

  // Kader beider Teams (Saison des Berichts, Standard 2026/27).
  const [homeRoster, setHomeRoster] = useState<RosterOption[]>([]);
  const [guestRoster, setGuestRoster] = useState<RosterOption[]>([]);
  const kaderSaison = header.season_id || NEUE_SAISON.id;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [h, g] = await Promise.all([
        header.home_team_id ? ladeKader(kaderSaison, header.home_team_id) : Promise.resolve([]),
        header.guest_team_id ? ladeKader(kaderSaison, header.guest_team_id) : Promise.resolve([]),
      ]);
      if (cancelled) return;
      setHomeRoster(h); setGuestRoster(g);
      // TC aus dem Kader vorbelegen, solange nichts eingetragen ist.
      setHeader(x => ({
        ...x,
        tc_home: x.tc_home?.trim() ? x.tc_home : (h.find(o => o.isCaptain)?.name ?? ''),
        tc_guest: x.tc_guest?.trim() ? x.tc_guest : (g.find(o => o.isCaptain)?.name ?? ''),
      }));
    })();
    return () => { cancelled = true; };
  }, [kaderSaison, header.home_team_id, header.guest_team_id]);

  // Aufstellungen aus dem Team Manager (beide Teams, falls hinterlegt) — zum
  // Übernehmen in H1–H8 / G1–G8. Nur 2026/27-Begegnungen aus dem Plan.
  const [tmAufstellung, setTmAufstellung] = useState<{ key: string; home: string[] | null; guest: string[] | null } | null>(null);
  useEffect(() => {
    const key = header.home_team_id && header.guest_team_id ? begegnungKey(header.home_team_id, header.guest_team_id) : '';
    // Nur mit Team Manager (Premium) im EIGENEN Team.
    if (!key || !(zusagenFuerTeam(user?.teamId) || user?.teamManager) || !BEGEGNUNGEN.some(b => b.key === key)) { queueMicrotask(() => setTmAufstellung(null)); return; }
    let weg = false;
    void ladeAufstellungen(key).then(a => { if (!weg) setTmAufstellung({ key, ...a }); });
    return () => { weg = true; };
  }, [header.home_team_id, header.guest_team_id, user?.teamId, user?.teamManager]);

  function aufstellungUebernehmen() {
    if (!tmAufstellung) return;
    const fuelle = (lineup: string[] | null, roster: RosterOption[], set: typeof setHomePlayers) => {
      if (!lineup) return 0;
      set(arr => arr.map(p => {
        const id = lineup[p.slot - 1];
        if (!id) return p;
        const opt = roster.find(o => o.id === id);
        const name = opt?.name ?? (id.startsWith('name:') ? id.slice(5) : '');
        if (!name) return p;
        return { ...p, player_id: opt ? id : null, name, pass_no: opt?.passNo ?? p.pass_no };
      }));
      return lineup.filter(Boolean).length;
    };
    const h = fuelle(tmAufstellung.home, homeRoster, setHomePlayers);
    const g = fuelle(tmAufstellung.guest, guestRoster, setGuestPlayers);
    setMsg({ kind: 'ok', text: `Aufstellung übernommen – Heim: ${h ? `${h} Spieler` : 'nichts hinterlegt'} · Gast: ${g ? `${g} Spieler` : 'nichts hinterlegt'}. Bitte kurz prüfen.`, ort: 'aufstellung' });
  }

  // Wählbare Begegnungen: Kapitän alle Spiele des eigenen Teams — seit 03.12.2026 darf auch der Gast
  // eintragen (Betreiber), wer absendet, lässt den Gegner bestätigen. Vertreter: nur das eingeteilte
  // Heimspiel. Ligaleitung im Admin-Modus: alle.
  // Schon abgeschickte Begegnungen fallen aus der Auswahl (Betreiber 05.12.2026: „nur kommende Spiele“). Vergangene OHNE
  // abgeschickten Bericht bleiben drin — sonst ließe sich ein vergessener Bericht nicht mehr nachreichen.
  const [abgeschickt, setAbgeschickt] = useState<Set<string>>(new Set());
  useEffect(() => { if (user) void abgeschickteBegegnungen(NEUE_SAISON.id).then(setAbgeschickt); }, [user]);
  const gewaehlt = header.home_team_id && header.guest_team_id ? begegnungKey(header.home_team_id, header.guest_team_id) : '';
  const begegnungen = useMemo(() => {
    const own = isAdminRole ? null : user?.teamId ?? null;
    return BEGEGNUNGEN.filter(b => !own || (nurVertretung ? b.home === own && istVertreter(user, b.key) : b.home === own || b.away === own))
      .filter(b => b.key === gewaehlt || !abgeschickt.has(b.key));
  }, [isAdminRole, user, nurVertretung, abgeschickt, gewaehlt]);

  function onBegegnung(key: string) {
    const b = BEGEGNUNGEN.find(x => x.key === key);
    if (!b) return;
    // Ein Bericht ist offen (?id=…) und es wird eine ANDERE Begegnung gewählt: nicht in den offenen Bericht
    // schreiben, sondern frisch über die Begegnung laden (findet einen schon begonnenen Bericht selbst).
    if (idParam && regId && (header.home_team_id !== b.home || header.guest_team_id !== b.away)) {
      router.replace(`/mein-bereich/spielberichte?begegnung=${encodeURIComponent(key)}${fromAdmin ? '&from=admin' : ''}`);
      return;
    }
    const now = new Date();
    const heute = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setHeader(h => ({
      ...h,
      league_label: findLiga27(b.liga)?.name ?? b.liga,
      matchday: b.spieltag,
      match_date: vorgabeDatum(b, heute),
      venue: venue27(team27(b.home)?.venueId)?.name ?? '',
      home_team_id: b.home, home_team_name: team27(b.home)?.name ?? b.home,
      guest_team_id: b.away, guest_team_name: team27(b.away)?.name ?? b.away,
      tc_home: '', tc_guest: '', highlights: [], protest: false, protest_note: '',
    }));
    setHomePlayers(emptyPlayers('home'));
    setGuestPlayers(emptyPlayers('guest'));
    // Neue Begegnung = neuer Bericht: keine Ergebnisse der vorigen Partie
    // übernehmen, und ein vorher zwischengespeicherter Entwurf (andere
    // Begegnung) wird nicht überschrieben — gespeichert wird als neuer Bericht.
    setGames(emptyGames());
    if (!idParam) setRegId(null);
    // Hat das andere Team (oder ein Tablet) schon angefangen, dort weitermachen statt neu anzulegen (Migration 0077).
    if (!idParam && b.home && b.away) void findeBerichtZurBegegnung(NEUE_SAISON.id, b.home, b.away).then(v => {
      if (v) router.replace(`/mein-bereich/spielberichte?id=${v}${fromAdmin ? '&from=admin' : ''}`);
    });
  }

  /** „Formular leeren“: alles zurück auf Anfang (ein gespeicherter Bericht in der DB bleibt unberührt). */
  function formularLeeren() {
    if (!confirm('Formular wirklich leeren? Alle Eingaben dieser Seite werden entfernt. Bereits in der Datenbank gespeicherte Berichte bleiben erhalten.')) return;
    setHeader({
      season_id: NEUE_SAISON.id, league_label: '', matchday: null, match_date: null, venue: '',
      home_team_id: null, guest_team_id: null, home_team_name: '', guest_team_name: '',
      tc_home: '', tc_guest: '', protest: false, protest_note: '', highlights: [],
    });
    setHomePlayers(emptyPlayers('home'));
    setGuestPlayers(emptyPlayers('guest'));
    setGames(emptyGames());
    setMsg(null);
    try { if (sicherungsKey) localStorage.removeItem(sicherungsKey); } catch { /* egal */ }
    setWiederhergestellt(null);
    if (idParam) router.push('/mein-bereich/spielberichte' + (fromAdmin ? '?from=admin' : '?neu=1'));
    else setRegId(null);
  }

  // ── Sicherung gegen Datenverlust (Neuladen, Tab zu, Akku leer) ──────
  // Jeder Stand liegt zusätzlich im localStorage dieses Geräts; nach dem
  // Neuladen wird er automatisch wiederhergestellt (Hinweis mit „Verwerfen“).
  // Solange etwas nicht in der Datenbank gespeichert ist, fragt der Browser
  // beim Schließen/Neuladen nach. Gelöscht wird die Sicherung nach jedem
  // erfolgreichen Speichern/Absenden.
  const [geladenFuer, setGeladenFuer] = useState<string | null>(null);
  const geladen = geladenFuer === (idParam ?? 'neu');
  const [wiederhergestellt, setWiederhergestellt] = useState<number | null>(null);
  // Sicherung, die NICHT zurückgeholt wird, weil der Bericht hier nur zum Lesen ist (z. B. schon bestätigt).
  // Vorher wurde sie trotzdem eingesetzt: Das Formular zeigte Eingaben, die nie in der DB standen, und
  // speichern ging nicht (Short Leg Manuel Rauch, Spartans VI – Freibad Bazis, 13.12.2026).
  type Sicherung = { header: ReportHeaderDraft; homePlayers: ReportPlayer[]; guestPlayers: ReportPlayer[]; games: ReportGame[]; regId: string | null; zeit: number };
  const [liegtNurHier, setLiegtNurHier] = useState<{ d: Sicherung; liste: string[] } | null>(null);
  // Stand direkt nach dem Laden (je Bericht) — Vergleich für „ungespeichert“.
  const basisRef = useRef<{ key: string; json: string } | null>(null);
  const sicherungsKey = user ? `mdu-sb-entwurf:${user.id}:${idParam ?? 'neu'}` : null;
  const standJson = JSON.stringify({ header, homePlayers, guestPlayers, games });
  const [ungespeichert, setUngespeichert] = useState(false);
  useEffect(() => {
    if (!geladen || !sicherungsKey) return;
    if (basisRef.current?.key !== sicherungsKey) {
      basisRef.current = { key: sicherungsKey, json: standJson };
      try {
        const roh = localStorage.getItem(sicherungsKey);
        const d = roh ? JSON.parse(roh) as Sicherung : null;
        const frisch = d && Date.now() - d.zeit < 3 * 24 * 3600 * 1000;
        // Neues Formular: Hat die Sicherung schon einen Bericht in der DB, gehört sie NICHT hierher — der Bericht
        // öffnet sich über seine ?id= bzw. über die Begegnungs-Auswahl. Sonst sprang das leere Formular am
        // nächsten Tag in den alten (schon abgesendeten) Bericht zurück (Treff Nix Freimann, 05.12.2026).
        if (d && !idParam && d.regId) { localStorage.removeItem(sicherungsKey); return; }
        if (d && frisch && JSON.stringify({ header: d.header, homePlayers: d.homePlayers, guestPlayers: d.guestPlayers, games: d.games }) !== standJson) {
          if (readOnly) {
            // Nur-Lese-Ansicht: nicht einsetzen, sondern zeigen, was auf dem Gerät liegt, und den Weg zum Speichern nennen.
            const liste = unterschiede(
              { players: [...homePlayers, ...guestPlayers], games, highlights: header.highlights ?? [] },
              { players: [...d.homePlayers, ...d.guestPlayers], games: d.games, highlights: d.header?.highlights ?? [] });
            if (liste.length) queueMicrotask(() => setLiegtNurHier({ d, liste }));
            else localStorage.removeItem(sicherungsKey);
            return;
          }
          queueMicrotask(() => {
            setHeader(d.header); setHomePlayers(d.homePlayers); setGuestPlayers(d.guestPlayers); setGames(d.games);
            if (d.regId) setRegId(r => r ?? d.regId);
            setWiederhergestellt(d.zeit);
          });
        }
      } catch { /* kein Speicher */ }
      return;
    }
    if (uebernommenRef.current) {
      // Gerade vom anderen Gerät übernommen (ohne eigene offene Eingaben): das IST der gespeicherte Stand.
      uebernommenRef.current = false;
      basisRef.current = { key: sicherungsKey, json: standJson };
      letzterAutoKey.current = `${idParam ?? 'neu'}#${games.map(g => `${g.game_no}:${g.legs_home ?? ''}:${g.legs_guest ?? ''}`).join(',')}`;
      queueMicrotask(() => setUngespeichert(false));
      return;
    }
    const anders = basisRef.current.json !== standJson;
    queueMicrotask(() => setUngespeichert(anders));
    if (!anders) return;
    try { localStorage.setItem(sicherungsKey, JSON.stringify({ header, homePlayers, guestPlayers, games, regId, zeit: Date.now() })); } catch { /* voll/privat */ }
  }, [geladen, sicherungsKey, standJson, header, homePlayers, guestPlayers, games, regId, idParam, readOnly]);
  useEffect(() => {
    if (!ungespeichert || readOnly) return;
    const warnen = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warnen);
    return () => window.removeEventListener('beforeunload', warnen);
  }, [ungespeichert, readOnly]);
  function sicherungErledigt() {
    if (sicherungsKey) basisRef.current = { key: sicherungsKey, json: standJson };
    setUngespeichert(false);
    setWiederhergestellt(null);
    try { if (sicherungsKey) localStorage.removeItem(sicherungsKey); } catch { /* egal */ }
  }
  // ── Automatisch zwischenspeichern (Live-Ticker, Betreiber 11.11.2026) ──────
  // Nur Entwürfe der eintragenden Seite, nicht im Admin-Modus, nicht beim Vorschlag/
  // bei einer Korrektur. Ausgelöst von jedem neuen/geänderten Ergebnis, 3 s gebündelt.
  // Schlägt es fehl (Netz im Lokal), bleibt alles wie bisher auf dem Gerät und es wird
  // nach 15 s erneut versucht. Hat inzwischen jemand anders gespeichert, wird NICHT
  // überschrieben, sondern gemeldet. Absenden bleibt Handarbeit.
  const zeitstempelRef = useRef<string | null>(null);

  // ── Zweites Gerät: zusammenführen statt Konflikt (Betreiber, 20.11.2026, lib/spielbericht-merge.ts) ──
  // Tablet im Lokal, Handy und dieses Formular schreiben in denselben Entwurf. `serverBasis` ist der
  // Server-Stand, den dieses Formular zuletzt geladen oder geschrieben hat. Alle 3 s wird nachgesehen,
  // ob ein anderes Gerät gespeichert hat; dann werden dessen Eingaben übernommen (eigene bleiben).
  const serverBasis = useRef<MergeStand<ReportPlayer> | null>(null);
  const meinStandRef = useRef<MergeStand<ReportPlayer>>({ heim: homePlayers, gast: guestPlayers, games, highlights: header.highlights ?? [] });
  meinStandRef.current = { heim: homePlayers, gast: guestPlayers, games, highlights: header.highlights ?? [] };
  const uebernommenRef = useRef(false);
  const leererStand = (): MergeStand<ReportPlayer> => ({ heim: emptyPlayers('home'), gast: emptyPlayers('guest'), games: emptyGames(), highlights: [] });
  function alsStand(ps: ReportPlayer[], gs: ReportGame[], hl: HighlightEntry[]): MergeStand<ReportPlayer> {
    const seite = (side: 'home' | 'guest') => SLOTS.map(slot => ps.find(p => p.side === side && p.slot === slot) ?? { side, slot, pass_no: '', name: '', player_id: null, points: 0 });
    return { heim: seite('home'), gast: seite('guest'), games: GAME_SCHEDULE.map(s => gs.find(g => g.game_no === s.no) ?? emptyGames().find(g => g.game_no === s.no)!), highlights: hl };
  }
  async function holeServerStand(id: string) {
    const r = await getReport(id);
    if (!r) return null;
    const [ps, gs] = await Promise.all([getReportPlayers(id), getReportGames(id)]);
    return { stand: alsStand(ps, gs, r.highlights ?? []), updatedAt: r.updated_at ?? null, status: r.status, forfeit: r.forfeit ?? null };
  }
  function standSetzen(s: MergeStand<ReportPlayer>) {
    const voll = (liste: ReportPlayer[], side: 'home' | 'guest') => SLOTS.map(slot => liste.find(p => p.slot === slot) ?? { side, slot, pass_no: '', name: '', player_id: null, points: 0 });
    setHomePlayers(voll(s.heim, 'home')); setGuestPlayers(voll(s.gast, 'guest')); setGames(s.games);
    setHeader(h => ({ ...h, highlights: s.highlights }));
  }
  const [autoStatus, setAutoStatus] = useState<{ art: 'ok' | 'fehler' | 'konflikt'; zeit: number } | null>(null);
  // Löst das Autospeichern aus: Ergebnisse UND Spieler je Partie (Betreiber 20.11.2026 — sonst landeten die Doppel-Paare
  // erst mit dem Doppel-Ergebnis in der DB und der Live-Ticker zeigte während des Doppels „Pause“).
  const ergebnisKey = games.map(g => `${g.game_no}:${g.legs_home ?? ''}:${g.legs_guest ?? ''}:${g.home_slot ?? ''}.${g.home_slot2 ?? ''}.${g.guest_slot ?? ''}.${g.guest_slot2 ?? ''}`).join(',')
    + '|' + [...homePlayers, ...guestPlayers].map(p => `${p.side[0]}${p.slot}=${p.name.trim()}`).join(',');
  // Aufstellung eingetragen (Betreiber 21.11.2026): dann gibt es den Entwurf schon VOR dem ersten Ergebnis — sonst sah das
  // Tablet im Lokal (oder ein zweites Handy) die Aufstellung nicht und alle trugen sie doppelt ein.
  const hatAufstellung = [...homePlayers, ...guestPlayers].some(p => p.name.trim());
  const hatErgebnis = games.some(g => g.legs_home != null && g.legs_guest != null);
  const autoErlaubt = geladen && !readOnly && !isAdminRole && !proposing && !korrigieren && !wertung
    && (!loadedStatus || loadedStatus === 'draft') && !!header.home_team_id && !!header.guest_team_id
    && (hatErgebnis || hatAufstellung);
  const autoLaeuft = useRef(false);
  const letzterAutoKey = useRef<string | null>(null);
  async function autoSpeichern(): Promise<boolean> {
    if (autoLaeuft.current || busy) return false;
    if (protestFehler()) return false;
    autoLaeuft.current = true;
    try {
      const players = [...homePlayers, ...guestPlayers];
      const payload: ReportHeaderDraft = { ...header, season_id: seasonId || header.season_id };
      let id = regId;
      let geschrieben: MergeStand<ReportPlayer> = meinStandRef.current;
      if (!id && header.home_team_id && header.guest_team_id && (header.season_id ?? NEUE_SAISON.id) === NEUE_SAISON.id) {
        // Hat inzwischen ein anderes Gerät (Tablet) den Bericht angelegt? Dann dort hinein zusammenführen.
        const vorhanden = await findeBerichtZurBegegnung(NEUE_SAISON.id, header.home_team_id, header.guest_team_id);
        if (vorhanden) { id = vorhanden; setRegId(vorhanden); serverBasis.current = leererStand(); zeitstempelRef.current = 'neu'; }
      }
      if (id) {
        const jetzt = await berichtZeitstempel(id);
        if (zeitstempelRef.current && jetzt && jetzt !== zeitstempelRef.current) {
          // Ein anderes Gerät hat gespeichert (Tablet, Handy): dessen Stand holen und die eigenen Eingaben darüberlegen.
          const s = await holeServerStand(id);
          if (!s || s.status !== 'draft' || s.forfeit) { setAutoStatus({ art: 'konflikt', zeit: Date.now() }); return false; }
          geschrieben = zusammenfuehren(serverBasis.current ?? s.stand, meinStandRef.current, s.stand);
          standSetzen(geschrieben);
        }
        const { error } = await updateReport(id, { ...payload, highlights: geschrieben.highlights }, [...geschrieben.heim, ...geschrieben.gast], geschrieben.games, { neuBauen: false });
        if (error) { setAutoStatus({ art: 'fehler', zeit: Date.now() }); return false; }
      } else {
        payload.confirm_team_id = user?.teamId && user.teamId === header.guest_team_id ? header.home_team_id : header.guest_team_id;
        const r = await createReport(payload, players, games);
        if (r.error || !r.id) { setAutoStatus({ art: 'fehler', zeit: Date.now() }); return false; }
        id = r.id; setRegId(r.id);
      }
      serverBasis.current = geschrieben;
      void protokolliereSpeichern(id, geschrieben.games, liveModus, erfassungLesen());
      zeitstempelRef.current = await berichtZeitstempel(id);
      sicherungErledigt();
      setAutoStatus({ art: 'ok', zeit: Date.now() });
      // Start-Push erst mit dem ersten Ergebnis (der Merker im Gerät würde sonst schon beim Aufstellungs-Speichern gesetzt).
      // Kampflose Einzel gegen „nicht besetzt“ zählen nicht als Start des Abends.
      if (geschrieben.games.some(g => g.legs_home != null && g.legs_guest != null && !kampflosSeite(g, geschrieben.heim, geschrieben.gast))) void meldeLiveStart(id);
      return true;
    } catch { setAutoStatus({ art: 'fehler', zeit: Date.now() }); return false; }
    finally { autoLaeuft.current = false; }
  }
  useEffect(() => {
    if (!autoErlaubt || !ungespeichert || autoStatus?.art === 'konflikt') return;
    // Ausgangsstand je Bericht merken: geladene Ergebnisse lösen nichts aus, erst neue.
    const fuer = idParam ?? 'neu';
    if (letzterAutoKey.current === null || !letzterAutoKey.current.startsWith(`${fuer}#`)) letzterAutoKey.current = `${fuer}#${regId ? ergebnisKey : ''}`;
    if (letzterAutoKey.current === `${fuer}#${ergebnisKey}` && autoStatus?.art !== 'fehler') return;
    const t = setTimeout(() => {
      void autoSpeichern().then(ok => { if (ok) letzterAutoKey.current = `${fuer}#${ergebnisKey}`; });
    }, autoStatus?.art === 'fehler' ? 15000 : 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoErlaubt, ungespeichert, ergebnisKey, autoStatus, idParam]);

  // Nachsehen, ob ein anderes Gerät gespeichert hat — alle 3 s, solange der Bericht ein Entwurf ist und
  // hier bearbeitet werden kann. Ein Zeitstempel ist eine winzige Abfrage; nur bei einer Änderung wird
  // der ganze Stand geholt. Gibt es noch keinen Bericht, wird nach einem vom Tablet angelegten gesucht.
  const syncAn = geladen && !readOnly && !proposing && !korrigieren && !wertung && (!loadedStatus || loadedStatus === 'draft')
    && !!header.home_team_id && !!header.guest_team_id;
  const syncLaeuft = useRef(false);
  useEffect(() => {
    if (!syncAn) return;
    const t = setInterval(() => {
      if (syncLaeuft.current || autoLaeuft.current || busy || document.visibilityState === 'hidden') return;
      syncLaeuft.current = true;
      void (async () => {
        try {
          let id = regId;
          if (!id) {
            if ((header.season_id ?? NEUE_SAISON.id) !== NEUE_SAISON.id) return;
            const vorhanden = await findeBerichtZurBegegnung(NEUE_SAISON.id, header.home_team_id!, header.guest_team_id!);
            if (!vorhanden) return;
            id = vorhanden; setRegId(vorhanden); serverBasis.current = leererStand(); zeitstempelRef.current = 'neu';
          }
          const jetzt = await berichtZeitstempel(id);
          if (!jetzt || jetzt === zeitstempelRef.current || autoLaeuft.current) return;
          const s = await holeServerStand(id);
          if (!s || autoLaeuft.current) return;
          if (s.status !== 'draft' || s.forfeit) { await loadExisting(id); setMsg({ kind: 'ok', text: 'Der Spielbericht wurde auf einem anderen Gerät abgesendet.', ort: 'aktionen' }); return; }
          const basis = serverBasis.current ?? s.stand;
          const mein = meinStandRef.current;
          const ohneEigenes = gleicherMergeStand(mein, basis);
          zeitstempelRef.current = s.updatedAt;
          serverBasis.current = s.stand;
          if (ohneEigenes) uebernommenRef.current = true;
          standSetzen(ohneEigenes ? s.stand : zusammenfuehren(basis, mein, s.stand));
          if (autoStatus?.art === 'konflikt') setAutoStatus(null);
        } catch { /* nächster Versuch in 3 s */ } finally { syncLaeuft.current = false; }
      })();
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncAn, regId, busy, header.home_team_id, header.guest_team_id, header.season_id]);

  // Eingaben aus dem zweiten Fenster (Monitor/Fernseher, Maus von überall; Betreiber 20.11.2026):
  // Das Fenster schickt Aktionen über den BroadcastChannel, ausgeführt werden sie HIER — dieselben
  // Funktionen wie beim Antippen im Live-Modus, gespeichert wird wie sonst auch.
  useEffect(() => {
    if (readOnly) return;
    return abonniereAktionen(a => {
      if (a.typ === 'legs') setGameLegs(a.no, a.res);
      else if (a.typ === 'slot') setGameSlot(a.no, a.feld, a.slot);
      else if (a.typ === 'highlight') setHeader(x => ({ ...x, highlights: highlightHinzufuegen(x.highlights ?? [], a.h) }));
      else if (a.typ === 'highlight_weg') removeHighlight(a.index);
    });
  }, [readOnly]);

  /** Start-Push „Live-Ticker läuft“ — der Server entscheidet, ob es der erste Live-Stand des Abends ist. */
  async function meldeLiveStart(id: string) {
    const merker = `mdu-live-start:${id}`;
    try { if (sessionStorage.getItem(merker)) return; sessionStorage.setItem(merker, '1'); } catch { /* egal */ }
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!token) return;
    void fetch('/api/live/start', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reportId: id }) }).catch(() => {});
  }

  // ── Erfassung mitschreiben (Admin → Erfassung, Migration 0055) ──────
  // Wann kam auf diesem Gerät das erste und das letzte Spielergebnis dazu?
  // Geladene Stände zählen nicht, nur Eingaben. Liegt im localStorage, weil
  // wer live tippt, oft erst am Ende in die Datenbank speichert.
  // Schlüssel = Begegnung (je Begegnung ein Bericht). Früher „neu“ für jeden neuen Bericht — dann erbte der
  // nächste Bericht auf dem Gerät die Zeiten des vorigen und galt als „live“ (Silberpfeile II, 22.11.2026).
  const erfassungKey = user && header.home_team_id && header.guest_team_id
    ? `mdu-sb-erfassung:${user.id}:${header.home_team_id}|${header.guest_team_id}` : null;
  const gefuellt = games.filter(g => g.legs_home != null && g.legs_guest != null).length;
  const gefuelltRef = useRef<{ key: string; n: number } | null>(null);
  useEffect(() => {
    if (!geladen || !erfassungKey || readOnly) return;
    const vorher = gefuelltRef.current;
    gefuelltRef.current = { key: erfassungKey, n: gefuellt };
    if (vorher?.key !== erfassungKey || gefuellt <= vorher.n) return;
    try {
      const alt = JSON.parse(localStorage.getItem(erfassungKey) ?? 'null') as { erstes: number } | null;
      const jetzt = Date.now();
      localStorage.setItem(erfassungKey, JSON.stringify({ erstes: alt?.erstes ?? jetzt, letztes: jetzt }));
    } catch { /* nur Statistik */ }
  }, [geladen, erfassungKey, gefuellt, readOnly]);
  function erfassungLesen(): { erstes: number; letztes: number } | null {
    try { return erfassungKey ? JSON.parse(localStorage.getItem(erfassungKey) ?? 'null') : null; } catch { return null; }
  }
  /** Sicherung aus der Nur-Lese-Ansicht als Korrektur übernehmen (TC, bestätigter Bericht, Frist offen). */
  function sicherungAlsKorrektur() {
    if (!liegtNurHier) return;
    const d = liegtNurHier.d;
    setKorrBasis(jetztStand()); setKorrigieren(true); setKorrGrund(''); setMsg(null);
    setHomePlayers(d.homePlayers); setGuestPlayers(d.guestPlayers); setGames(d.games);
    setHeader(h => ({ ...h, highlights: d.header?.highlights ?? h.highlights }));
    setLiegtNurHier(null);
  }
  function sicherungVerwerfen() {
    try { if (sicherungsKey) localStorage.removeItem(sicherungsKey); } catch { /* egal */ }
    window.location.reload();
  }

  // OCR-Verfügbarkeit (für den optionalen „Foto/PDF hochladen"-Einstieg).
  useEffect(() => { if (allowed) getOcrAvailability().then(a => setOcrAvail(a.enabled)); }, [allowed]);

  // Laden: bestehenden Bericht (?id=…) ODER neues Formular mit Defaults.
  // Reagiert auf id-Wechsel (auch bei In-Page-Navigation aus der Liste).
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    (async () => {
      if (idParam) {
        await loadExisting(idParam);
      } else {
        if (cancelled) return;
        // Läuft gerade ein Bericht des eigenen Teams (Entwurf von heute), direkt dort weitermachen (Betreiber 28.12.2026) —
        // nicht im Admin-Modus, nicht nach „Formular leeren“, nicht wenn eine Begegnung vorgegeben ist.
        if (!begegnungParam && !neuParam && !isAdminRole && user?.teamId) {
          const lauf = await laufenderEntwurf(NEUE_SAISON.id, user.teamId, spieltagDatum(new Date()));
          if (cancelled) return;
          const key = lauf ? begegnungKey(lauf.home, lauf.guest) : '';
          const darf = !!lauf && (nurVertretung ? lauf.home === user.teamId && istVertreter(user, key) : true);
          if (lauf && darf) { router.replace(`/mein-bereich/spielberichte?id=${lauf.id}`); return; }
        }
        setRegId(null);
        setOwnerId(null); setConfirmTeam(null);
        setLoadedStatus(null);
        setChangeNote(null);
        setHistory([]);
        setProposedGames(null); setProposing(false); setProposalNote('');
        setBaseGames(null); setSubmitBase(null);
        setWertung(null); setKorrektur(null); setKorrFrist(null); setKorrigieren(false); setKorrBasis(null); setKorrGrund(''); setKorrNotiz('');
        setSeasonId(NEUE_SAISON.id);
        setHeader({
          season_id: NEUE_SAISON.id, league_label: '', matchday: null, match_date: null, venue: '',
          home_team_id: null, guest_team_id: null, home_team_name: '', guest_team_name: '',
          tc_home: '', tc_guest: '', protest: false, protest_note: '', highlights: [],
        });
        setHomePlayers(emptyPlayers('home'));
        setGuestPlayers(emptyPlayers('guest'));
        setGames(emptyGames());
        if (begegnungParam && BEGEGNUNGEN.some(b => b.key === begegnungParam)) {
          // Gibt es schon einen Bericht (z. B. vom Kapitän begonnen), dort weitermachen statt neu anlegen.
          const b = BEGEGNUNGEN.find(x => x.key === begegnungParam)!;
          const vorhanden = await findeBerichtZurBegegnung(NEUE_SAISON.id, b.home, b.away);
          if (cancelled) return;
          if (vorhanden) { router.replace(`/mein-bereich/spielberichte?id=${vorhanden}${fromAdmin ? '&from=admin' : ''}`); return; }
          onBegegnung(begegnungParam);
        }
      }
      if (!cancelled) setGeladenFuer(idParam ?? 'neu');
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, idParam, begegnungParam]);

  async function loadExisting(id: string) {
    const r = await getReport(id);
    if (!r) return;
    setRegId(r.id);
    zeitstempelRef.current = r.updated_at ?? null;
    setOwnerId(r.home_captain_user_id);
    setConfirmTeam(r.confirm_team_id ?? null);
    setLoadedStatus(r.status);
    setChangeNote(r.guest_change_note ?? null);
    // Vorschlagsmodus automatisch, wenn per ?propose=1 geöffnet und man Gast-Kapitän ist.
    // Gegenseite = Kapitän/Co-Captain des bestätigenden Teams (nicht, wer eintragen darf).
    const bestaetigt = r.confirm_team_id ?? r.guest_team_id;
    const guestViewer = !isAdminRole && hatTcRecht(user, bestaetigt, 'spielberichte') && user?.teamId === bestaetigt;
    setProposing(proposeParam === '1' && guestViewer);
    setProposalNote('');
    setProposedGames(r.proposed_changes && r.proposed_changes.length
      ? GAME_SCHEDULE.map(s => r.proposed_changes!.find(g => g.game_no === s.no)
          ?? { game_no: s.no, game_type: s.type, home_slot: s.homeSlot ?? null, guest_slot: s.guestSlot ?? null, home_slot2: null, guest_slot2: null, legs_home: null, legs_guest: null })
      : null);
    setBaseGames(r.proposal_base && r.proposal_base.length
      ? GAME_SCHEDULE.map(s => r.proposal_base!.find(g => g.game_no === s.no)
          ?? { game_no: s.no, game_type: s.type, home_slot: s.homeSlot ?? null, guest_slot: s.guestSlot ?? null, home_slot2: null, guest_slot2: null, legs_home: null, legs_guest: null })
      : null);
    setSubmitBase(null);
    setSeasonId(r.season_id ?? '');
    setHatFotos(!!(r as { ocr_upload_id?: string | null }).ocr_upload_id); setFotos(null); setFotoMsg(null);
    getReportHistory(id).then(setHistory);
    setWertung(r.forfeit ?? null);
    setKorrigieren(false); setKorrBasis(null); setKorrGrund(''); setKorrNotiz('');
    if (r.status === 'confirmed') ladeKorrektur(id).then(k => { setKorrektur(k.korrektur); setKorrFrist(k.frist); });
    else { setKorrektur(null); setKorrFrist(null); }
    setHeader({
      season_id: r.season_id, league_label: r.league_label ?? '', matchday: r.matchday, match_date: r.match_date,
      venue: r.venue ?? '', home_team_id: r.home_team_id, guest_team_id: r.guest_team_id,
      home_team_name: r.home_team_name, guest_team_name: r.guest_team_name,
      tc_home: r.tc_home ?? '', tc_guest: r.tc_guest ?? '', protest: r.protest, protest_note: r.protest_note ?? '',
      highlights: r.highlights ?? [],
    });
    const ps = await getReportPlayers(id);
    const gs = await getReportGames(id);
    setHomePlayers(SLOTS.map(slot => ps.find(p => p.side === 'home' && p.slot === slot) ?? { side: 'home', slot, pass_no: '', name: '', player_id: null, points: 0 }));
    setGuestPlayers(SLOTS.map(slot => ps.find(p => p.side === 'guest' && p.slot === slot) ?? { side: 'guest', slot, pass_no: '', name: '', player_id: null, points: 0 }));
    const loadedGames = GAME_SCHEDULE.map(s => gs.find(g => g.game_no === s.no) ?? { game_no: s.no, game_type: s.type, home_slot: s.homeSlot ?? null, guest_slot: s.guestSlot ?? null, home_slot2: null, guest_slot2: null, legs_home: null, legs_guest: null });
    setGames(loadedGames);
    serverBasis.current = alsStand(ps, gs, r.highlights ?? []);
    // Bei ?propose=1 die aktuellen Werte als Vergleichsbasis sichern.
    if (proposeParam === '1' && guestViewer) setSubmitBase(loadedGames.map(g => ({ ...g })));
  }

  function setH<K extends keyof ReportHeaderDraft>(k: K, v: ReportHeaderDraft[K]) { setHeader(h => ({ ...h, [k]: v })); }

  // ── Highlights (strukturiert) ──────────────────────────────
  const [hlPick, setHlPick] = useState('');      // "home:3"
  const [hlType, setHlType] = useState<HighlightType>('180');
  const [hlValue, setHlValue] = useState('');
  const [hlSpielWahl, setHlSpielWahl] = useState<number | null>(null);
  // Highlight bearbeiten (Betreiber 21.11.2026): Index des Eintrags, der gerade in den Feldern oben steht.
  const [hlEdit, setHlEdit] = useState<number | null>(null);
  const hlPickSide = hlPick ? (hlPick.split(':')[0] as 'home' | 'guest') : null, hlPickSlot = hlPick ? Number(hlPick.split(':')[1]) : null;
  const hlMeineSpiele = hlPickSide && hlPickSlot ? spieleVon(games, hlPickSide, hlPickSlot) : [];
  const hlSpiel = hlSpielWahl != null && hlMeineSpiele.includes(hlSpielWahl) ? hlSpielWahl : (hlPickSide && hlPickSlot ? vorschlagSpiel(games, hlPickSide, hlPickSlot, hlType) : null);
  const highlightPlayerOptions = [
    ...homePlayers.filter(p => p.name.trim() && !istNichtBesetzt(p.name)).map(p => ({ key: `home:${p.slot}`, label: `H${p.slot} · ${p.name}` })),
    ...guestPlayers.filter(p => p.name.trim() && !istNichtBesetzt(p.name)).map(p => ({ key: `guest:${p.slot}`, label: `G${p.slot} · ${p.name}` })),
  ];
  function addHighlight() {
    if (!hlPick) { setMsg({ kind: 'err', text: 'Bitte einen Spieler für das Highlight wählen.', ort: 'highlight' }); return; }
    const [side, slotStr] = hlPick.split(':');
    const cfg = HIGHLIGHT_VALUE_CONFIG[hlType];
    const value = Number(hlValue);
    if (!value || value < cfg.min || value > cfg.max) {
      setMsg({ kind: 'err', text: `Bitte ${cfg.label} zwischen ${cfg.min} und ${cfg.max} angeben.`, ort: 'highlight' }); return;
    }
    const entry: HighlightEntry = { side: side as 'home' | 'guest', slot: Number(slotStr), type: hlType, value, game_no: hlSpiel };
    const bearbeitet = hlEdit;
    setHeader(h => ({ ...h, highlights: highlightHinzufuegen((h.highlights ?? []).filter((_, j) => j !== bearbeitet), entry) }));
    setHlValue(''); setMsg(null); setHlEdit(null);
  }
  function editHighlight(i: number) {
    const hl = (header.highlights ?? [])[i];
    if (!hl) return;
    setHlEdit(i); setHlPick(`${hl.side}:${hl.slot}`); setHlType(hl.type); setHlValue(hl.value != null ? String(hl.value) : ''); setHlSpielWahl(hl.game_no ?? null);
  }
  function removeHighlight(i: number) {
    setHeader(h => ({ ...h, highlights: (h.highlights ?? []).filter((_, j) => j !== i) }));
    setHlEdit(e => (e == null ? e : e === i ? null : e > i ? e - 1 : e));
  }
  function setGameLegs(no: number, res: string) {
    setGames(arr => arr.map(g => {
      if (g.game_no !== no) return g;
      if (!res) return { ...g, legs_home: null, legs_guest: null };
      const [a, b] = res.split(':').map(Number);
      return { ...g, legs_home: a, legs_guest: b };
    }));
  }
  function setGameSlot(no: number, field: 'home_slot' | 'guest_slot' | 'home_slot2' | 'guest_slot2', v: number | null) {
    setGames(arr => {
      const g0 = arr.find(g => g.game_no === no);
      // Einzel: Wer an einer Position eingewechselt wird, steht automatisch auch
      // in den FOLGENDEN Einzeln dieser Position (solange dort noch kein Ergebnis
      // steht). Wird der Stammspieler später wieder eingesetzt (Rückwechsel),
      // gilt das genauso ab diesem Spiel. Spielbedingungen: Ersatz bleibt an
      // seine Position gebunden, Rückwechsel nur auf derselben Position.
      const folge = g0?.game_type === 'single' && (field === 'home_slot' || field === 'guest_slot') && v != null;
      const pos = folge ? (field === 'home_slot' ? GAME_SCHEDULE.find(x => x.no === no)?.homeSlot : GAME_SCHEDULE.find(x => x.no === no)?.guestSlot) : null;
      return arr.map(g => {
        if (g.game_no === no) return { ...g, [field]: v };
        if (!folge || pos == null || g.game_type !== 'single' || g.game_no < no || g.legs_home != null) return g;
        const p = field === 'home_slot' ? GAME_SCHEDULE.find(x => x.no === g.game_no)?.homeSlot : GAME_SCHEDULE.find(x => x.no === g.game_no)?.guestSlot;
        return p === pos ? { ...g, [field]: v } : g;
      });
    });
  }

  // aktive (in der Aufstellung gewählte) Slots je Seite
  function activeSlots(side: 'home' | 'guest'): number[] {
    return (side === 'home' ? homePlayers : guestPlayers).filter(p => p.name.trim()).map(p => p.slot);
  }

  /**
   * Erlaubte Spieler-Slots für ein Einzel an fester Position:
   *  • der Startspieler dieser Position
   *  • Wechselspieler (5–8), die noch ungebunden ODER genau an diese Position gebunden sind
   * (Wechselspieler bindet sich beim ersten Einsatz fest an eine Position.)
   */
  function singlesAllowed(side: 'home' | 'guest', position: number): number[] {
    const subPos = new Map<number, Set<number>>();
    for (const g of games) {
      if (g.game_type !== 'single') continue;
      const sch = GAME_SCHEDULE.find(s => s.no === g.game_no);
      const pos = side === 'home' ? sch?.homeSlot : sch?.guestSlot;
      const slot = side === 'home' ? g.home_slot : g.guest_slot;
      if (pos == null || slot == null || slot <= 4) continue;
      if (!subPos.has(slot)) subPos.set(slot, new Set());
      subPos.get(slot)!.add(pos);
    }
    return activeSlots(side).filter(slot => {
      if (slot === position) return true;       // Startspieler dieser Position
      if (slot <= 4) return false;              // andere Startspieler nicht erlaubt
      const ps = subPos.get(slot);              // Wechselspieler
      if (!ps || ps.size === 0) return true;    // noch ungebunden
      return ps.size === 1 && ps.has(position); // fest an genau diese Position gebunden
    });
  }

  /** Erlaubte Slots für ein Doppel: aktiv, nicht der Partner, nicht im anderen Doppel verwendet. */
  function doublesAllowed(side: 'home' | 'guest', currentGameNo: number, partnerSlot: number | null): number[] {
    const usedElsewhere = new Set<number>();
    for (const g of games) {
      if (g.game_type !== 'double' || g.game_no === currentGameNo) continue;
      const slots = side === 'home' ? [g.home_slot, g.home_slot2] : [g.guest_slot, g.guest_slot2];
      slots.forEach(s => { if (s != null) usedElsewhere.add(s); });
    }
    // „nicht besetzt“ spielt kein Doppel (lib/nicht-besetzt.ts).
    const leer = new Set((side === 'home' ? homePlayers : guestPlayers).filter(p => istNichtBesetzt(p.name)).map(p => p.slot));
    return activeSlots(side).filter(s => s !== partnerSlot && !usedElsewhere.has(s) && !leer.has(s));
  }

  function playerName(side: 'home' | 'guest', slot: number | null): string {
    if (slot == null) return '?';
    const arr = side === 'home' ? homePlayers : guestPlayers;
    return arr.find(p => p.slot === slot)?.name.trim() || `${side === 'home' ? 'H' : 'G'}${slot}`;
  }

  function validate(): { text: string; ort: string } | null {
    if (!header.home_team_id || !header.guest_team_id) return { text: 'Bitte die Begegnung wählen.', ort: 'kopf' };
    if ((header.season_id ?? NEUE_SAISON.id) === NEUE_SAISON.id && !BEGEGNUNGEN.some(b => b.home === header.home_team_id && b.away === header.guest_team_id)) {
      return { text: 'Diese Begegnung steht nicht im Spielplan 2026/27. Bitte die Begegnung aus der Liste wählen.', ort: 'kopf' };
    }
    if (!header.match_date) return { text: 'Bitte Datum angeben.', ort: 'kopf' };
    for (let i = 1; i <= 4; i++) {
      if (!homePlayers.find(p => p.slot === i)?.name.trim()) return { text: `Bitte Heimspieler H${i} angeben.`, ort: 'aufstellung' };
      if (!guestPlayers.find(p => p.slot === i)?.name.trim()) return { text: `Bitte Gastspieler G${i} angeben.`, ort: 'aufstellung' };
    }
    // Jede Partie muss vollständig besetzt sein — sonst laufen die Einzelpunkte
    // ins Leere (Doppel Nr. 9/18 brauchen je zwei Spieler pro Seite).
    for (const g of games) {
      const isDouble = g.game_type === 'double';
      if (g.home_slot == null || g.guest_slot == null || (isDouble && (g.home_slot2 == null || g.guest_slot2 == null))) {
        return { text: `Spiel ${g.game_no}${isDouble ? ' (Doppel)' : ''}: Bitte für beide Seiten die Spieler zuordnen.`, ort: `spiel-${g.game_no}` };
      }
      // Im Doppel müssen die beiden Partner je Seite verschieden sein (kann durch
      // OCR-Übernahme/nachträglich geänderte Aufstellung sonst durchrutschen).
      if (isDouble && (g.home_slot === g.home_slot2 || g.guest_slot === g.guest_slot2)) {
        return { text: `Spiel ${g.game_no} (Doppel): Pro Seite müssen zwei verschiedene Spieler stehen.`, ort: `spiel-${g.game_no}` };
      }
    }
    const nb = nichtBesetztFehler(games, homePlayers, guestPlayers, bestOf);
    if (nb) return nb;
    const ohne = games.find(g => g.legs_home == null);
    if (ohne) return { text: `Spiel ${ohne.game_no}: Ergebnis fehlt – bitte alle 18 Spielergebnisse eintragen.`, ort: `spiel-${ohne.game_no}` };
    const falsch = games.find(g => !(legOptionen as readonly string[]).includes(legToResult(g)));
    if (falsch) return { text: `Spiel ${falsch.game_no}: ${legToResult(falsch)} passt nicht zu Best of ${bestOf}${bestOf === 5 ? ' (La Liga)' : ''}. Bitte das Ergebnis neu wählen.`, ort: `spiel-${falsch.game_no}` };
    return null;
  }

  async function persist(): Promise<string | null> {
    const players = [...homePlayers, ...guestPlayers];
    const payload: ReportHeaderDraft = { ...header, season_id: seasonId || header.season_id };
    if (!regId) {
      // Bestätigen muss das ANDERE Team: Trägt der Gast ein, bestätigt das Heimteam.
      payload.confirm_team_id = user?.teamId && user.teamId === header.guest_team_id ? header.home_team_id : header.guest_team_id;
    }
    if (regId) {
      // Entwurf, an dem ein anderes Gerät (Tablet) inzwischen gespeichert hat: erst zusammenführen,
      // sonst überschriebe der Knopf dessen letzte Eingaben.
      let geschrieben: MergeStand<ReportPlayer> = { heim: homePlayers, gast: guestPlayers, games, highlights: header.highlights ?? [] };
      if (!loadedStatus || loadedStatus === 'draft') {
        const jetzt = await berichtZeitstempel(regId);
        if (zeitstempelRef.current && jetzt && jetzt !== zeitstempelRef.current) {
          const s = await holeServerStand(regId);
          if (s && s.status !== 'draft') { setMsg({ kind: 'err', text: 'Der Spielbericht wurde inzwischen auf einem anderen Gerät abgesendet. Bitte neu laden.', ort: 'aktionen' }); return null; }
          if (s) { geschrieben = zusammenfuehren(serverBasis.current ?? s.stand, geschrieben, s.stand); standSetzen(geschrieben); }
        }
      }
      // Entwürfe zählen noch nicht → kein Neubau der Ergebnisseiten (Absenden baut selbst neu).
      const { error } = await updateReport(regId, { ...payload, highlights: geschrieben.highlights }, [...geschrieben.heim, ...geschrieben.gast], geschrieben.games, { neuBauen: !!loadedStatus && loadedStatus !== 'draft' });
      if (error) { setMsg({ kind: 'err', text: error, ort: 'aktionen' }); return null; }
      serverBasis.current = geschrieben;
      void protokolliereSpeichern(regId, geschrieben.games, liveModus, erfassungLesen());
      zeitstempelRef.current = await berichtZeitstempel(regId);
      return regId;
    }
    const { id, error } = await createReport(payload, players, games);
    if (error || !id) { setMsg({ kind: 'err', text: error ?? 'Speichern fehlgeschlagen.', ort: 'aktionen' }); return null; }
    void protokolliereSpeichern(id, games, liveModus, erfassungLesen());
    setRegId(id);
    zeitstempelRef.current = await berichtZeitstempel(id);
    return id;
  }

  /** Protest nie ohne Begründung (Betreiber, 25.10.2026). */
  function protestFehler(): string | null {
    if (!header.protest) return null;
    return (header.protest_note ?? '').trim().length < PROTEST_MIN
      ? `Protest nur mit Begründung: bitte mindestens ${PROTEST_MIN} Zeichen schreiben – oder den Haken bei „Protest eingelegt“ entfernen.`
      : null;
  }

  async function onSaveDraft() {
    const pf = protestFehler();
    if (pf) { setMsg({ kind: 'err', text: pf, ort: 'protest' }); return; }
    setBusy(true); setMsg(null);
    const id = await persist();
    if (id && adminEditsForeign) await notifyReportChange(id, 'changed');
    setBusy(false);
    if (id) { sicherungErledigt(); setMsg({ kind: 'ok', text: 'Als Entwurf gespeichert.', ort: 'aktionen' }); }
  }
  async function onSubmit() {
    const pf = protestFehler();
    const v = pf ? { text: pf, ort: 'protest' } : validate();
    if (v) { setMsg({ kind: 'err', ...v }); return; }
    setBusy(true); setMsg(null);
    const id = await persist();
    if (!id) { setBusy(false); return; }
    // Ligaleitung ändert einen schon bestätigten Bericht: bleibt bestätigt.
    const bleibtBestaetigt = isAdminRole && loadedStatus === 'confirmed';
    // Wer absendet, lässt das ANDERE Team bestätigen (Migration 0077) — nur beim ersten Absenden eines Entwurfs.
    const bestaetiger = !isAdminRole && imEntwurf && user?.teamId
      ? (user.teamId === header.guest_team_id ? header.home_team_id : header.guest_team_id) : null;
    const { error } = bleibtBestaetigt ? { error: null } : adminDirekt ? await adminBestaetigen(id) : await submitReport(id, bestaetiger);
    if (!error && bleibtBestaetigt) await notifyReportChange(id, 'changed');
    if (!error && adminEditsForeign && !adminDirekt && !bleibtBestaetigt) await notifyReportChange(id, 'changed');
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: error, ort: 'aktionen' }); return; }
    // Protest: Ligaleitung (Glocke + E-Mail) und Gegner-TC sofort informieren — einmal je Protest.
    if (header.protest) await meldeProtest(id);
    sicherungErledigt();
    router.push(adminEditsForeign || fromAdmin || adminDirekt ? '/admin/spielberichte' : '/mein-bereich/spielberichte/uebersicht');
  }

  /** Gast: Vorschlag (geänderte Ergebnisse) absenden. */
  async function onSubmitProposal() {
    if (!regId) return;
    if (!proposalNote.trim()) { setMsg({ kind: 'err', text: 'Bitte beschreibe kurz deinen Änderungswunsch.', ort: 'vorschlag' }); return; }
    setBusy(true); setMsg(null);
    const { error } = await submitGuestProposal(regId, games, submitBase ?? games, proposalNote.trim());
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: error, ort: 'vorschlag' }); return; }
    router.push('/mein-bereich/spielberichte/uebersicht');
  }

  /** Korrekturmodus öffnen: aktueller Stand ist die Vergleichsbasis. */
  function korrekturStarten() {
    setKorrBasis(jetztStand()); setKorrigieren(true); setKorrGrund(''); setMsg(null);
  }
  function korrekturAbbrechen() {
    setKorrigieren(false); setMsg(null);
    if (regId) void loadExisting(regId);
  }
  /** TC: Korrektur mit Begründung anfragen — der Bericht selbst bleibt, bis der andere TC bestätigt. */
  async function onKorrekturAnfragen() {
    if (!regId) return;
    if (korrBasis && gleicherStand(korrBasis, jetztStand())) { setMsg({ kind: 'err', text: 'Du hast noch nichts geändert.', ort: 'korrektur' }); return; }
    const v = validate();
    if (v) { setMsg({ kind: 'err', ...v }); return; }
    if (korrGrund.trim().length < KORREKTUR_MIN) { setMsg({ kind: 'err', text: `Bitte begründe die Korrektur (mindestens ${KORREKTUR_MIN} Zeichen) – der Gegner und die Ligaleitung sehen den Grund.`, ort: 'korrektur' }); return; }
    setBusy(true); setMsg(null);
    const { error } = await frageKorrekturAn(regId, korrGrund.trim(), jetztStand());
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: error, ort: 'korrektur' }); return; }
    try { if (sicherungsKey) localStorage.removeItem(sicherungsKey); } catch { /* egal */ }
    await loadExisting(regId);
    setMsg({ kind: 'ok', text: 'Korrektur angefragt. Der Gegner und die Ligaleitung sind benachrichtigt – bis zur Bestätigung gilt der bisherige Stand.', ort: 'korrektur-status' });
  }
  /** Anderer TC / Ligaleitung entscheidet, Antragsteller zieht zurück. */
  async function onKorrekturEntscheiden(aktion: 'bestaetigen' | 'ablehnen' | 'zurueckziehen') {
    if (!korrektur || !regId) return;
    if (aktion === 'bestaetigen' && !confirm('Korrektur übernehmen?\n\nDer Spielbericht wird geändert, Tabellen und Ranglisten rechnen neu.')) return;
    if (aktion === 'zurueckziehen' && !confirm('Korrektur-Anfrage zurückziehen?')) return;
    setBusy(true); setMsg(null);
    const { error } = await entscheideKorrektur(korrektur.id, aktion, korrNotiz.trim());
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: error, ort: 'korrektur-status' }); return; }
    await loadExisting(regId);
    setMsg({ kind: 'ok', ort: 'korrektur-status', text: aktion === 'bestaetigen' ? 'Korrektur übernommen – der Bericht ist geändert, Tabellen und Ranglisten rechnen neu.' : aktion === 'ablehnen' ? 'Korrektur abgelehnt – der Bericht bleibt, wie er ist.' : 'Anfrage zurückgezogen.' });
  }

  /** Heim: Vorschlag des Gegners in den Bogen übernehmen (noch nicht gespeichert). */
  function applyProposal() {
    if (!proposedGames) return;
    setGames(proposedGames);
    setProposedGames(null);
    setMsg({ kind: 'ok', text: 'Vorschlag übernommen — bitte prüfen und anschließend „Spielbericht absenden".', ort: 'aktionen' });
  }

  const liveBearbeiten = {
    legOptionen: legOptionen as readonly string[],
    slotOptionen: (no: number, feld: 'home_slot' | 'guest_slot' | 'home_slot2' | 'guest_slot2') => {
      const g = games.find(x => x.game_no === no);
      const seite = feld.startsWith('home') ? 'home' as const : 'guest' as const;
      if (!g) return [];
      if (g.game_type === 'single') {
        const pos = GAME_SCHEDULE.find(x => x.no === no);
        const p = seite === 'home' ? pos?.homeSlot : pos?.guestSlot;
        return p != null ? singlesAllowed(seite, p) : activeSlots(seite);
      }
      const partner = feld === 'home_slot' ? g.home_slot2 : feld === 'home_slot2' ? g.home_slot : feld === 'guest_slot' ? g.guest_slot2 : g.guest_slot;
      return doublesAllowed(seite, no, partner);
    },
    onLegs: setGameLegs,
    onSlot: setGameSlot,
    onHighlight: (h: HighlightEntry) => setHeader(x => ({ ...x, highlights: highlightHinzufuegen(x.highlights ?? [], h) })),
    onHighlightWeg: removeHighlight,
  };

  return (
    <MemberShell title="Spielbericht erfassen">
      {liveModus && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 2147483000, overflow: 'auto', color: '#fff', fontFamily: 'var(--font-manrope)', background: LIVE_HINTERGRUND }}>
          <div style={{ paddingBottom: leisteDa ? 110 : 72 }}><LiveAnzeige s={liveStand} bearbeiten={readOnly ? undefined : liveBearbeiten} /></div>
          <LigaTickerLeiste liga={tickerLiga} ohneKey={tickerOhne} fest dunkel alleLigen onSichtbar={setLeisteDa} />
          <div style={{ position: 'fixed', right: 12, bottom: leisteDa ? 46 : 12, zIndex: 3, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {!readOnly && (
              <button type="button" disabled={busy} onClick={() => void onSaveDraft()} style={liveLeiste}>{busy ? 'Speichert …' : ungespeichert ? (autoStatus?.art === 'fehler' ? '⚠ Nicht gespeichert – erneut' : autoStatus?.art === 'konflikt' ? '⚠ Neu laden nötig' : '💾 Zwischenspeichern') : autoStatus?.art === 'ok' ? '✓ Automatisch gespeichert' : '✓ Gespeichert'}</button>
            )}
            <LiveTeilenKnopf heim={header.home_team_id} gast={header.guest_team_id} heimName={header.home_team_name} gastName={header.guest_team_name} stil={{ ...liveLeiste, background: '#25D366' }} />
            <button type="button" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {}); }} style={liveLeiste}>⛶ Vollbild</button>
            <button type="button" onClick={() => { setLiveModus(false); if (document.fullscreenElement) void document.exitFullscreen(); }} style={{ ...liveLeiste, background: 'rgba(255,255,255,0.18)' }}>✕ Zurück zum Formular</button>
          </div>
        </div>
      )}
      {!liveModus && tickerLiga && <LigaTickerLeiste liga={tickerLiga} ohneKey={tickerOhne} />}
      {fromAdmin && (
        <Link href="/admin/spielberichte" style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16,
          fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13,
          color: 'var(--th-accent)', textDecoration: 'none',
        }}>
          ← Zurück zur Admin-Konsole
        </Link>
      )}
      {!loading && adminKonto && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16, padding: '10px 14px', borderRadius: 12, fontFamily: 'var(--font-manrope)', fontSize: 13,
          background: isAdminRole ? 'rgba(232,184,74,0.14)' : 'var(--th-accent-a07)', border: `1px solid ${isAdminRole ? 'rgba(232,184,74,0.45)' : 'var(--th-accent-a25)'}`, color: 'var(--th-text-body)' }}>
          <strong style={{ color: 'var(--th-text-strong)' }}>{isAdminRole ? 'Admin-Modus' : 'Kapitänsmodus'}</strong>
          <span>{isAdminRole ? 'Alle Begegnungen, Berichte für andere Teams anlegen und bearbeiten.' : 'Die Spiele deines Teams — eintragen dürfen Heim und Gast, wer absendet, lässt den Gegner bestätigen.'}</span>
          {!isAdminRole && <Link href="/admin/spielberichte" style={{ marginLeft: 'auto', color: 'var(--th-accent)', fontWeight: 800, textDecoration: 'none' }}>Für andere Teams → Admin</Link>}
        </div>
      )}
      {loading ? <Muted>Lade …</Muted>
        : !user ? <Notice title="Bitte einloggen">Spielberichte sind nur mit Konto verfügbar.{' '}<LoginLink /></Notice>
        : !allowed ? <Notice title="Keine Berechtigung">Spielberichte erfassen dürfen Teamkapitäne und die Ligaleitung.</Notice>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}>
            {!idParam && ocrAvail && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 12, background: 'var(--th-accent-a07)', border: '1px solid var(--th-accent-a25)' }}>
                <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                  Lieber per Foto? Lade den ausgefüllten Papier-Bogen hoch — die Daten werden automatisch erkannt.
                </span>
                <Link href={ocrHref} style={{ flexShrink: 0, padding: '9px 16px', borderRadius: 8, background: 'transparent', color: 'var(--th-accent)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                  📷 Foto/PDF hochladen
                </Link>
              </div>
            )}
            {liegtNurHier && (
              <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 16px', borderRadius: 12, background: 'rgba(232,184,74,0.14)', border: '1px solid rgba(232,184,74,0.5)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', lineHeight: 1.5 }}>
                <span>
                  <strong style={{ color: 'var(--th-text-strong)' }}>Nicht gespeichert:</strong> Auf diesem Gerät liegen Eingaben vom{' '}
                  {new Date(liegtNurHier.d.zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr, die nie im Spielbericht angekommen sind.
                  {loadedStatus === 'confirmed' ? ' Der Bericht ist bestätigt und hier nur zum Lesen – unten siehst du den gespeicherten Stand.' : ' Du kannst den Bericht hier nicht bearbeiten – unten siehst du den gespeicherten Stand.'}
                </span>
                <ul style={{ margin: 0, paddingLeft: 18 }}>{liegtNurHier.liste.map((t, i) => <li key={i}>{t}</li>)}</ul>
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {adminKonto && !isAdminRole && regId && (
                    <Link href={`/mein-bereich/spielberichte?id=${regId}&from=admin`} style={{ ...ghost, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: 'var(--th-gold)', borderColor: 'var(--th-gold)' }}>Im Admin-Modus öffnen und speichern</Link>
                  )}
                  {kannKorrekturAnfragen && fristOffen && !korrigieren && (
                    <button type="button" onClick={sicherungAlsKorrektur} style={{ ...ghost, color: 'var(--th-gold)', borderColor: 'var(--th-gold)' }}>Als Korrektur anfragen</button>
                  )}
                  <button type="button" onClick={sicherungVerwerfen} style={ghost}>Verwerfen</button>
                </span>
              </div>
            )}
            {wiederhergestellt && (
              <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 12, background: 'rgba(232,184,74,0.14)', border: '1px solid rgba(232,184,74,0.5)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <span><strong style={{ color: 'var(--th-text-strong)' }}>Stand wiederhergestellt</strong> — deine Eingaben von {new Date(wiederhergestellt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr waren noch nicht gespeichert und sind wieder da.</span>
                <button type="button" onClick={sicherungVerwerfen} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--th-text-muted)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5, textDecoration: 'underline' }}>Verwerfen</button>
              </div>
            )}
            {!readOnly && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 12, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-8)' }}>
                <span style={{ flex: '1 1 260px', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', lineHeight: 1.5 }}>
                  <strong style={{ color: 'var(--th-text-strong)' }}>Live-Anzeige:</strong> Am Tablet „Live-Modus“ – alles groß, Ergebnis, Spieler und Highlights direkt antippen. Am Laptop mit Monitor „Zweites Fenster“ aufs Zweitbild ziehen.
                </span>
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" disabled={!header.home_team_id} onClick={() => { setLiveModus(true); void document.documentElement.requestFullscreen?.().catch(() => {}); }}
                    style={{ flexShrink: 0, padding: '9px 16px', borderRadius: 8, cursor: header.home_team_id ? 'pointer' : 'not-allowed', opacity: header.home_team_id ? 1 : 0.5, background: 'var(--th-accent)', color: '#fff', border: 'none', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                    📺 Live-Modus (hier eingeben)
                  </button>
                  <button type="button" onClick={() => window.open('/mein-bereich/spielberichte/live', 'mdu-live', 'popup,width=1280,height=760')}
                    style={{ flexShrink: 0, padding: '9px 16px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--th-accent)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                    Zweites Fenster
                  </button>
                  <LiveTeilenKnopf heim={header.home_team_id} gast={header.guest_team_id} heimName={header.home_team_name} gastName={header.guest_team_name} />
                </span>
              </div>
            )}
            {msg && !msg.ort && <div role={msg.kind === 'err' ? 'alert' : 'status'} style={{ padding: '10px 14px', borderRadius: 8, fontFamily: 'var(--font-manrope)', fontSize: 13, background: msg.kind === 'err' ? 'rgba(212,0,0,0.10)' : 'rgba(34,197,94,0.10)', border: `1px solid ${msg.kind === 'err' ? 'rgba(212,0,0,0.35)' : 'rgba(34,197,94,0.35)'}`, color: msg.kind === 'err' ? '#E24B4A' : 'var(--th-win)' }}>{msg.text}</div>}

            {loadedStatus === 'changes_requested' && changeNote && (
              <div style={{ padding: '11px 15px', borderRadius: 10, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.4)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <strong style={{ color: 'var(--th-gold)' }}>Änderungswunsch des Gegners:</strong> {changeNote}
              </div>
            )}

            {readOnly && !proposing && loadedStatus !== 'confirmed' && (
              <div style={{ padding: '11px 15px', borderRadius: 10, background: 'var(--th-accent-a07)', border: '1px solid var(--th-accent-a25)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                Nur-Lese-Ansicht — den Bericht hat der Gegner eingetragen. Du kannst ihn bestätigen oder unten einen Änderungsvorschlag eintragen.
              </div>
            )}
            {korrigieren && (
              <div style={{ padding: '11px 15px', borderRadius: 10, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.4)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--th-gold)' }}>Korrekturmodus:</strong> Ändere Aufstellung, Spieler je Spiel, Ergebnisse und Highlights so, wie es richtig ist. Kopfdaten und Protest bleiben. Unten die Begründung eintragen und absenden – der Gegner bestätigt, erst dann gilt die Korrektur.
              </div>
            )}
            {(korrektur || (kannKorrekturAnfragen && !korrigieren) || msg?.ort === 'korrektur-status') && (
              <KorrekturKarte
                korrektur={korrektur} teamVon={teamVon} busy={busy} notiz={korrNotiz} setNotiz={setKorrNotiz}
                anfragen={kannKorrekturAnfragen && !korrigieren ? { frist: korrFrist, offen: fristOffen, los: korrekturStarten } : null}
                entscheiden={onKorrekturEntscheiden} hinweis={hinweis('korrektur-status')}
              />
            )}
            {proposing && (
              <div style={{ padding: '11px 15px', borderRadius: 10, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.4)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <strong style={{ color: 'var(--th-gold)' }}>Vorschlagsmodus:</strong> Passe die Ergebnisse an, wie sie deiner Meinung nach lauten. Dein Vorschlag wird dem Heim-Kapitän angezeigt – er entscheidet über die Übernahme.
              </div>
            )}
            {readOnly && !proposing && proposedGames && loadedStatus === 'submitted' && (
              <div style={{ padding: '11px 15px', borderRadius: 10, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.4)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <strong style={{ color: 'var(--th-gold)' }}>Antwort der Heimmannschaft:</strong> Der Bericht wurde nach deinem Vorschlag erneut eingereicht. <span style={{ color: 'var(--th-win)', fontWeight: 700 }}>Grün ✓</span> = dein Vorschlag wurde übernommen, <span style={{ color: '#A77A00', fontWeight: 700 }}>Gold ➜</span> = weicht noch ab (Badge = dein Vorschlag). Du kannst final <strong>bestätigen</strong> oder erneut eine <strong>Änderung anfordern</strong>.
              </div>
            )}

            {regId && hatFotos && (
              <div style={{ padding: '12px 15px', borderRadius: 10, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--th-text-strong)' }}>Original-Bogen (Foto)</strong>
                  {!fotos && (
                    <button type="button" onClick={async () => { setFotoMsg('Lade …'); const r = await ladeBerichtFotos(regId); setFotos(r.fotos); setFotoMsg(r.error ?? (r.fotos.length ? null : 'Keine Fotos mehr vorhanden.')); }}
                      style={{ padding: '6px 12px', borderRadius: 7, cursor: 'pointer', background: 'transparent', color: 'var(--th-accent)', border: '1px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12 }}>
                      Fotos anzeigen
                    </button>
                  )}
                </div>
                {fotoMsg && <div style={{ marginTop: 8, color: 'var(--th-text-muted)' }}>{fotoMsg}</div>}
                {fotos && fotos.length > 0 && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                    {fotos.map((f, i) => (
                      <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" title={`Seite ${i + 1} in voller Größe`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={f.url} alt={`Spielbericht Seite ${i + 1}`} style={{ height: 140, width: 'auto', borderRadius: 6, border: '1px solid var(--th-line-8)' }} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <fieldset disabled={readOnly && !proposing && !korrigieren} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Kopf — im Korrekturmodus gesperrt: korrigiert werden nur Aufstellung, Spiele, Highlights. */}
            <fieldset disabled={korrigieren} style={unsichtbar}>
            <Section title="Spielbericht – Kopfdaten">
              {hinweis('kopf')}
              <Field label="Begegnung *">
                {regId ? (
                  <input value={`${header.league_label ?? ''}${header.matchday ? ` · ${header.matchday}. Spieltag` : ''} · ${header.home_team_name} – ${header.guest_team_name}`} disabled style={{ ...input, opacity: 0.75 }} />
                ) : (
                  <select value={gewaehlt} onChange={e => onBegegnung(e.target.value)} style={input}>
                    <option value="">— Begegnung aus dem Spielplan wählen —</option>
                    {LIGEN_2027.map(l => {
                      const list = begegnungen.filter(b => b.liga === l.code);
                      return list.length ? (
                        <optgroup key={l.code} label={l.name}>
                          {list.map(b => (
                            <option key={b.key} value={b.key}>
                              {b.spieltag}. ST ({wochenendeText(b.fri, b.sun, false)}) · {team27(b.home)?.name ?? b.home} – {team27(b.away)?.name ?? b.away}
                            </option>
                          ))}
                        </optgroup>
                      ) : null;
                    })}
                  </select>
                )}
                <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-text-faint)' }}>
                  Liga, Spieltag, Heim und Gast kommen aus dem Spielplan {NEUE_SAISON.kurz}. Eintragen dürfen Heim- und Gastteam am selben Bericht; wer absendet, lässt den Gegner bestätigen{isAdminRole ? '' : '. Hat der Gegner schon angefangen, siehst du seinen Stand und machst einfach weiter'}.
                </span>
              </Field>
              <Row2>
                <Field label="Datum *"><input type="date" value={header.match_date ?? ''} onChange={e => setH('match_date', e.target.value || null)} style={input} /></Field>
                <Field label="Spielort"><input value={header.venue ?? ''} onChange={e => setH('venue', e.target.value)} style={input} /></Field>
              </Row2>
              <Row2>
                <Field label="TC Heim">
                  <input value={header.tc_home ?? ''} onChange={e => setH('tc_home', e.target.value)} style={input} />
                  {header.home_team_id && !header.tc_home?.trim() && (
                    <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-gold)' }}>Kein Teamkapitän hinterlegt</span>
                  )}
                </Field>
                <Field label="TC Gast">
                  <input value={header.tc_guest ?? ''} onChange={e => setH('tc_guest', e.target.value)} style={input} />
                  {header.guest_team_id && !header.tc_guest?.trim() && (
                    <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, color: 'var(--th-gold)' }}>Kein Teamkapitän hinterlegt</span>
                  )}
                </Field>
              </Row2>
            </Section>
            </fieldset>

            {/* Aufstellung */}
            <Section title="Aufstellung (H1–H8 / G1–G8 · Position 1–4 startet, 5–8 Wechsel)">
              {!readOnly && tmAufstellung && (tmAufstellung.home || tmAufstellung.guest) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--th-accent-a07)', border: '1px solid var(--th-accent-a25)' }}>
                  <span style={{ flex: '1 1 220px', fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-body)', lineHeight: 1.45 }}>
                    <strong style={{ color: 'var(--th-text-strong)' }}>Aufstellung aus dem Team Manager:</strong>{' '}
                    Heim {tmAufstellung.home ? `${tmAufstellung.home.filter(Boolean).length} Spieler` : '– nichts hinterlegt'} · Gast {tmAufstellung.guest ? `${tmAufstellung.guest.filter(Boolean).length} Spieler` : '– nichts hinterlegt'}
                  </span>
                  <button type="button" onClick={aufstellungUebernehmen} style={{ padding: '8px 14px', borderRadius: 8, cursor: 'pointer', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, border: '1.5px solid var(--th-accent)', background: 'var(--th-accent)', color: '#fff' }}>
                    Übernehmen
                  </button>
                </div>
              )}
              {hinweis('aufstellung')}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <Lineup label="Heim" players={homePlayers} setPlayers={aufstellungSetzen('home')} prefix="H" options={homeRoster} teamChosen={!!header.home_team_id} />
                <Lineup label="Gast" players={guestPlayers} setPlayers={aufstellungSetzen('guest')} prefix="G" options={guestRoster} teamChosen={!!header.guest_team_id} />
              </div>
              <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', margin: '4px 0 0' }}>Nur zu dritt angetreten? Auf einem der Plätze 1–4 „nicht besetzt“ wählen – die Einzel dieses Platzes gehen kampflos an den Gegner, Doppel spielen die Anwesenden.</p>
            </Section>

            {/* Spiele */}
            <Section title={`Spiele (Best of ${bestOf} Legs${bestOf === 5 ? ' · La Liga' : ''})`}>
              {GAME_SCHEDULE.map((s, i) => {
                const g = games[i];
                const showRound = i === 0 || GAME_SCHEDULE[i - 1].round !== s.round;
                const legStr = (x?: ReportGame | null) => x && x.legs_home != null && x.legs_guest != null ? `${x.legs_home}:${x.legs_guest}` : null;
                const propStr = legStr(proposedByNo.get(s.no));
                const baseStr = legStr(baseByNo.get(s.no));
                const curStr = legStr(g);
                const guestChanged = !!propStr && !!baseStr && propStr !== baseStr;   // Gegner hat dieses Spiel tatsächlich anders vorgeschlagen (Basis bekannt)
                const accepted = guestChanged && curStr === propStr;     // übernommen
                const pending = guestChanged && curStr !== propStr;      // abweichend / noch offen
                const proposedDiff = guestChanged;
                return (
                  <div key={s.no}>
                    {showRound && <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--th-text-faint)', margin: '10px 0 4px' }}>{s.round}</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--th-line-4)', background: accepted ? 'rgba(34,197,94,0.10)' : pending ? 'rgba(232,184,74,0.10)' : 'transparent', borderRadius: proposedDiff ? 6 : 0 }}>
                      <span style={{ width: 22, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 12, color: 'var(--th-text-faint)' }}>{s.no}</span>
                      {s.type === 'single' ? (
                        <span className="mdu-mr-single">
                          <SlotSel value={g.home_slot} onChange={v => setGameSlot(s.no, 'home_slot', v)} prefix="H" players={homePlayers} allowedSlots={singlesAllowed('home', s.homeSlot!)} />
                          <span className="mdu-mr-vs">vs</span>
                          <SlotSel value={g.guest_slot} onChange={v => setGameSlot(s.no, 'guest_slot', v)} prefix="G" players={guestPlayers} allowedSlots={singlesAllowed('guest', s.guestSlot!)} />
                        </span>
                      ) : (
                        <span className="mdu-mr-double">
                          <span className="mdu-mr-pair">
                            <SlotSel value={g.home_slot} onChange={v => setGameSlot(s.no, 'home_slot', v)} prefix="H" players={homePlayers} allowedSlots={doublesAllowed('home', s.no, g.home_slot2)} />
                            <SlotSel value={g.home_slot2} onChange={v => setGameSlot(s.no, 'home_slot2', v)} prefix="H" players={homePlayers} allowedSlots={doublesAllowed('home', s.no, g.home_slot)} />
                          </span>
                          <span className="mdu-mr-vs">vs</span>
                          <span className="mdu-mr-pair">
                            <SlotSel value={g.guest_slot} onChange={v => setGameSlot(s.no, 'guest_slot', v)} prefix="G" players={guestPlayers} allowedSlots={doublesAllowed('guest', s.no, g.guest_slot2)} />
                            <SlotSel value={g.guest_slot2} onChange={v => setGameSlot(s.no, 'guest_slot2', v)} prefix="G" players={guestPlayers} allowedSlots={doublesAllowed('guest', s.no, g.guest_slot)} />
                          </span>
                        </span>
                      )}
                      <select value={legToResult(g)} onChange={e => setGameLegs(s.no, e.target.value)} style={{ ...input, width: 80, padding: '7px 8px', ...(accepted ? { borderColor: 'var(--th-win)' } : pending ? { borderColor: 'var(--th-gold)' } : {}) }}>
                        <option value="">—</option>
                        {/* Ein vorhandener Wert aus dem anderen Modus bleibt sichtbar, bis er neu gewählt wird. */}
                        {legToResult(g) && !(legOptionen as readonly string[]).includes(legToResult(g)) && <option value={legToResult(g)}>{legToResult(g)} ⚠</option>}
                        {legOptionen.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                      {accepted && (
                        <span title={`Vorschlag übernommen (${baseStr ?? '–'} → ${curStr})`} style={{ flexShrink: 0, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 11, fontWeight: 700, color: 'var(--th-win)', background: 'rgba(34,197,94,0.16)', border: '1px solid var(--th-win)', borderRadius: 6, padding: '3px 6px', whiteSpace: 'nowrap' }}>
                          ✓ {propStr}
                        </span>
                      )}
                      {pending && (
                        <span title={`Vorschlag ${propStr} – aktuell ${curStr ?? '–'}`} style={{ flexShrink: 0, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 11, fontWeight: 700, color: '#A77A00', background: 'rgba(232,184,74,0.18)', border: '1px solid var(--th-gold)', borderRadius: 6, padding: '3px 6px', whiteSpace: 'nowrap' }}>
                          ➜ {propStr}
                        </span>
                      )}
                    </div>
                    {hinweis(`spiel-${s.no}`)}
                  </div>
                );
              })}
            </Section>

            {/* Ergebnis (auto) */}
            <Section title="Ergebnis (automatisch berechnet)">
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontFamily: 'var(--font-manrope)', fontSize: 14, color: 'var(--th-text-strong)' }}>
                <ResultBox label="Spiele" h={totals.spieleHome} g={totals.spieleGuest} />
                <ResultBox label="Legs" h={totals.legsHome} g={totals.legsGuest} />
                <ResultBox label="Punkte" h={totals.pointsHome} g={totals.pointsGuest} />
              </div>
              <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', marginTop: 8 }}>
                Einzelspieler-Punkte fließen in die Einzelrangliste (nur Einzelspiele): {bestOf === 5 ? '3:0 = 5 · 3:1 = 4 · 3:2 = 3 · 2:3 = 2 · 1:3 = 1 · 0:3 = 0' : '2:0 = 3 · 2:1 = 2 · 1:2 = 1 · 0:2 = 0'}. Doppel zählen für Spiele/Legs.
              </p>
            </Section>

            {/* Einzelranglisten-Auswertung (live) */}
            <Section title="Einzelranglisten-Auswertung">
              {ranking.length === 0 ? (
                <Muted>Sobald Einzelergebnisse eingetragen sind, erscheint hier die Auswertung.</Muted>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-manrope)', fontSize: 12, tableLayout: 'fixed' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--th-text-faint)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      <th style={{ padding: '4px 4px', width: 'auto' }}>Spieler</th>
                      <th style={{ padding: '4px 2px', width: 34, textAlign: 'center' }}>Sp.</th>
                      <th style={{ padding: '4px 2px', width: 24, textAlign: 'center' }}>S</th>
                      <th style={{ padding: '4px 2px', width: 24, textAlign: 'center' }}>N</th>
                      <th style={{ padding: '4px 2px', width: 46, textAlign: 'center' }}>Legs</th>
                      <th style={{ padding: '4px 4px', width: 40, textAlign: 'center' }}>Pkt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map(r => (
                      <tr key={r.side + r.slot} style={{ borderTop: '1px solid var(--th-line-4)' }}>
                        <td style={{ padding: '6px 4px', maxWidth: 0 }}>
                          <div style={{ fontWeight: 700, color: 'var(--th-text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</div>
                          <div style={{ fontSize: 10, color: 'var(--th-text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.team}</div>
                        </td>
                        <td style={{ padding: '6px 2px', textAlign: 'center' }}>{r.singles}</td>
                        <td style={{ padding: '6px 2px', textAlign: 'center' }}>{r.wins}</td>
                        <td style={{ padding: '6px 2px', textAlign: 'center' }}>{r.losses}</td>
                        <td style={{ padding: '6px 2px', textAlign: 'center', whiteSpace: 'nowrap' }}>{r.legsWon}:{r.legsLost}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'center', fontWeight: 800, color: 'var(--th-accent)' }}>{r.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', margin: 0 }}>Nur Einzelspiele · Punkte dem tatsächlich eingesetzten Spieler zugeordnet (inkl. Auswechslungen).</p>
            </Section>

            <Section title="Highlights (für die Spielerstatistik)">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: 2, minWidth: 160 }}>
                  <Field label="Spieler">
                    <select value={hlPick} onChange={e => { setHlPick(e.target.value); setHlSpielWahl(null); }} style={input}>
                      <option value="">— wählen —</option>
                      {highlightPlayerOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </Field>
                </div>
                {hlMeineSpiele.length > 0 && (
                  <div style={{ width: 90 }}>
                    <Field label="Spiel">
                      <select value={hlSpiel ?? ''} onChange={e => setHlSpielWahl(Number(e.target.value))} style={input}>
                        {hlMeineSpiele.map(nr => <option key={nr} value={nr}>{nr}</option>)}
                      </select>
                    </Field>
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 110 }}>
                  <Field label="Typ">
                    <select value={hlType} onChange={e => setHlType(e.target.value as HighlightType)} style={input}>
                      {HIGHLIGHT_TYPES.map(t => <option key={t} value={t}>{HIGHLIGHT_TYPE_LABELS[t]}</option>)}
                    </select>
                  </Field>
                </div>
                <div style={{ width: 100 }}>
                  <Field label={HIGHLIGHT_VALUE_CONFIG[hlType].label}>
                    <input type="number" min={HIGHLIGHT_VALUE_CONFIG[hlType].min} max={HIGHLIGHT_VALUE_CONFIG[hlType].max}
                      value={hlValue} onChange={e => { setHlValue(e.target.value); if (msg?.ort === 'highlight') setMsg(null); }}
                      placeholder={`${HIGHLIGHT_VALUE_CONFIG[hlType].min}–${HIGHLIGHT_VALUE_CONFIG[hlType].max}`} style={input} />
                  </Field>
                </div>
                <button type="button" onClick={addHighlight} style={{ ...ghost, padding: '9px 16px' }}>{hlEdit != null ? 'Änderung speichern' : 'Hinzufügen'}</button>
                {hlEdit != null && <button type="button" onClick={() => { setHlEdit(null); setHlValue(''); }} style={{ ...ghost, padding: '9px 16px' }}>Abbrechen</button>}
              </div>
              {hinweis('highlight')}

              {(header.highlights ?? []).length === 0 ? (
                <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', margin: 0 }}>Noch keine Highlights erfasst (180er, 171, High Finish, Short Leg).</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(header.highlights ?? []).map((hl, i) => (
                    <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 999, background: 'var(--th-accent-a07)', border: '1px solid var(--th-accent-a25)', fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-body)' }}>
                      <strong style={{ color: 'var(--th-text-strong)' }}>{hl.side === 'home' ? 'H' : 'G'}{hl.slot}</strong> {playerName(hl.side, hl.slot)}{hl.game_no ? ` · Spiel ${hl.game_no}` : ''} · {HIGHLIGHT_TYPE_LABELS[hl.type]}{hl.value ? (HIGHLIGHT_VALUE_CONFIG[hl.type].isCount ? ` ×${hl.value}` : ` ${hl.value}`) : ''}
                      <button type="button" onClick={() => editHighlight(i)} aria-label="Ändern" title="Ändern" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--th-accent)', fontSize: 14, lineHeight: 1, padding: 0 }}>✎</button>
                      <button type="button" onClick={() => removeHighlight(i)} aria-label="Entfernen" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--th-loss)', fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>
                    </span>
                  ))}
                </div>
              )}
            </Section>

            <fieldset disabled={korrigieren} style={unsichtbar}>
            <Section title="Protest">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                <input type="checkbox" checked={header.protest} onChange={e => {
                  if (e.target.checked && !confirm('Wirklich Protest einlegen?\n\nDie Ligaleitung und der Gegner werden beim Absenden sofort informiert. Eine Begründung ist Pflicht.')) return;
                  setH('protest', e.target.checked);
                }} /> Protest eingelegt
              </label>
              {header.protest && (
                <>
                  <textarea value={header.protest_note ?? ''} onChange={e => setH('protest_note', e.target.value)} rows={3}
                    placeholder="Begründung (Pflicht): Was ist passiert?" style={{ ...input, marginTop: 8, resize: 'vertical' }} />
                  <div style={{ marginTop: 4, fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: (header.protest_note ?? '').trim().length < PROTEST_MIN ? 'var(--th-loss)' : 'var(--th-text-faint)' }}>
                    {(header.protest_note ?? '').trim().length < PROTEST_MIN
                      ? `Begründung Pflicht – noch ${PROTEST_MIN - (header.protest_note ?? '').trim().length} Zeichen.`
                      : 'Die Ligaleitung und der Gegner werden beim Absenden informiert.'}
                  </div>
                </>
              )}
              {hinweis('protest')}
            </Section>
            </fieldset>

            </fieldset>

            {history.length > 0 && (
              <Section title="Verlauf">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {history.map(e => (
                    <div key={e.id} style={{ display: 'flex', gap: 10, fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-body)', borderBottom: '1px solid var(--th-line-4)', paddingBottom: 5 }}>
                      <span style={{ flexShrink: 0, color: 'var(--th-text-faint)', minWidth: 120 }}>{new Date(e.created_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ color: 'var(--th-text-strong)' }}>{HISTORY_ACTION_LABELS[e.action] ?? e.action}</strong>
                        {e.note ? `: ${e.note}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {korrigieren ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(() => {
                  const liste = korrBasis ? unterschiede(korrBasis, jetztStand()) : [];
                  return (
                    <div style={{ padding: '11px 15px', borderRadius: 10, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-8)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)' }}>
                      <strong style={{ color: 'var(--th-text-strong)' }}>Deine Änderungen ({liste.length})</strong>
                      {liste.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.5 }}>{liste.map((t, i) => <li key={i}>{t}</li>)}</ul>
                        : <div style={{ marginTop: 4, color: 'var(--th-text-muted)' }}>Noch nichts geändert.</div>}
                    </div>
                  );
                })()}
                <label htmlFor="korrektur-grund" style={{ fontFamily: 'var(--font-manrope)', fontSize: 11, fontWeight: 700, color: 'var(--th-text-body)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>Begründung *</label>
                <textarea id="korrektur-grund" value={korrGrund} onChange={e => setKorrGrund(e.target.value.slice(0, 500))} rows={3}
                  placeholder="z. B. Spiel 15 und 16: Gastspieler vertauscht – auf dem Papierbogen stehen G6 und G2." style={{ ...input, resize: 'vertical' }} />
                <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: korrGrund.trim().length >= KORREKTUR_MIN ? 'var(--th-text-faint)' : 'var(--th-gold)' }}>
                  Pflicht, mindestens {KORREKTUR_MIN} Zeichen ({korrGrund.trim().length}/{KORREKTUR_MIN}) – der Gegner und die Ligaleitung sehen den Grund.
                </div>
                {hinweis('korrektur')}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => void onKorrekturAnfragen()} disabled={busy} style={primary}>{busy ? 'Bitte warten …' : 'Korrektur anfragen'}</button>
                  <button type="button" onClick={korrekturAbbrechen} disabled={busy} style={ghost}>Abbrechen</button>
                </div>
              </div>
            ) : readOnly ? (
              proposing ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <textarea value={proposalNote} onChange={e => setProposalNote(e.target.value)} rows={2} placeholder="Was soll geändert werden? (Pflicht)" style={{ ...input, resize: 'vertical' }} />
                  {hinweis('vorschlag')}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" onClick={onSubmitProposal} disabled={busy} style={primary}>{busy ? 'Bitte warten …' : 'Vorschlag absenden'}</button>
                    <button type="button" onClick={() => { setProposing(false); if (regId) loadExisting(regId); }} disabled={busy} style={ghost}>Abbrechen</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {loadedStatus === 'changes_requested' && (
                    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)' }}>
                      Dein Änderungswunsch wurde übermittelt – jetzt ist die Heimmannschaft am Zug. Sobald sie den Bericht erneut einreicht, kannst du bestätigen oder erneut ändern.
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {loadedStatus === 'submitted' && (
                      <button type="button" onClick={() => { setSubmitBase(games.map(g => ({ ...g }))); setProposing(true); setMsg(null); }} style={{ ...ghost, color: 'var(--th-gold)', borderColor: 'var(--th-gold)' }}>Änderung vorschlagen</button>
                    )}
                    <Link href="/mein-bereich/spielberichte/uebersicht" style={{ ...ghost, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Zurück zur Übersicht</Link>
                  </div>
                </div>
              )
            ) : (
              <>
                {proposedGames && (
                  <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.4)' }}>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', marginBottom: 8 }}>
                      <strong style={{ color: 'var(--th-gold)' }}>Der Gegner hat einen Änderungsvorschlag gemacht.</strong> Übernimm ihn in den Bogen, prüfe und sende erneut ab – oder ignoriere ihn.
                    </div>
                    <button type="button" onClick={applyProposal} style={{ ...ghost, color: 'var(--th-gold)', borderColor: 'var(--th-gold)' }}>Vorschlag übernehmen</button>
                  </div>
                )}
                {isAdminRole && loadedStatus !== 'confirmed' && (
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={adminDirekt} onChange={e => setAdminDirekt(e.target.checked)} style={{ marginTop: 3 }} />
                    <span><strong>Als Ligaleitung direkt bestätigen</strong> — der Gegner muss nicht mehr bestätigen, beide Kapitäne werden benachrichtigt. Ohne Haken geht der Bericht wie üblich zur Bestätigung an den Gegner.</span>
                  </label>
                )}
                {hinweis('aktionen')}
                {autoErlaubt && autoStatus && <AutoSpeicherHinweis s={autoStatus} />}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={onSaveDraft} disabled={busy} style={ghost}>Als Entwurf speichern</button>
                  <button type="button" onClick={onSubmit} disabled={busy} style={primary}>{busy ? 'Bitte warten …' : isAdminRole && loadedStatus === 'confirmed' ? 'Änderungen speichern (bleibt bestätigt)' : adminDirekt ? 'Speichern und bestätigen' : 'Spielbericht absenden'}</button>
                  <Link href="/mein-bereich/spielberichte/uebersicht" style={{ ...ghost, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Zur Übersicht</Link>
                  <button type="button" onClick={formularLeeren} disabled={busy} style={{ ...ghost, color: 'var(--th-loss)', borderColor: 'var(--th-loss)' }}>Formular leeren</button>
                </div>
              </>
            )}
          </div>
        )}
    </MemberShell>
  );
}

// ── kleine Bausteine ───────────────────────────────────────────

/** Status des automatischen Zwischenspeicherns (Live-Ticker, 11.11.2026). */
function AutoSpeicherHinweis({ s }: { s: { art: 'ok' | 'fehler' | 'konflikt'; zeit: number } }) {
  const zeit = new Date(s.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const [farbe, text] = s.art === 'ok' ? ['var(--th-accent)', `✓ Automatisch gespeichert · ${zeit} — erscheint im Live-Ticker`]
    : s.art === 'fehler' ? ['var(--th-gold)', '⚠ Noch nicht gespeichert – wird erneut versucht. Deine Eingaben bleiben auf diesem Gerät.']
    : ['var(--th-loss)', '⚠ Jemand anders hat diesen Bericht inzwischen gespeichert. Automatisches Speichern pausiert – bitte Seite neu laden, damit nichts überschrieben wird.'];
  return <div role="status" style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, fontWeight: 700, color: farbe, margin: '0 0 8px' }}>{text}</div>;
}

/**
 * Korrektur eines bestätigten Berichts (Migration 0061): offene Anfrage mit
 * Grund und Änderungen — Bestätigen/Ablehnen für den anderen TC und die
 * Ligaleitung, Zurückziehen für den Antragsteller. Ohne Anfrage: Einstieg
 * „Korrektur anfragen“ mit Frist (7 Tage nach dem Spiel).
 */
function KorrekturKarte({ korrektur: k, teamVon, busy, notiz, setNotiz, anfragen, entscheiden, hinweis }: {
  korrektur: Korrektur | null; teamVon: (id: string | null) => string; busy: boolean;
  notiz: string; setNotiz: (s: string) => void;
  anfragen: { frist: string | null; offen: boolean; los: () => void } | null;
  entscheiden: (a: 'bestaetigen' | 'ablehnen' | 'zurueckziehen') => void;
  hinweis: React.ReactNode;
}) {
  const box: React.CSSProperties = { padding: '12px 15px', borderRadius: 10, fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-body)', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: 8 };
  if (!k) {
    return (
      <div style={{ ...box, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-8)' }}>
        {anfragen && (anfragen.offen ? (
          <>
            <span><strong style={{ color: 'var(--th-text-strong)' }}>Fehler im bestätigten Bericht?</strong> Bis {anfragen.frist ? datumDe(anfragen.frist) : '–'} ({KORREKTUR_TAGE} Tage nach dem Spiel) kannst du eine Korrektur anfragen. Der Gegner bestätigt, die Ligaleitung ist informiert – bis dahin bleibt der bisherige Stand.</span>
            <button type="button" onClick={anfragen.los} disabled={busy} style={{ ...ghost, alignSelf: 'flex-start', color: 'var(--th-gold)', borderColor: 'var(--th-gold)' }}>Korrektur anfragen</button>
          </>
        ) : (
          <span style={{ color: 'var(--th-text-muted)' }}>Korrektur anfragen ging bis {anfragen.frist ? datumDe(anfragen.frist) : '–'} ({KORREKTUR_TAGE} Tage nach dem Spiel). Ist noch etwas falsch, wende dich bitte an die Ligaleitung.</span>
        ))}
        {hinweis}
      </div>
    );
  }
  const liste = unterschiede(k.base, k.changes);
  return (
    <div style={{ ...box, background: 'rgba(232,184,74,0.10)', border: '1px solid rgba(232,184,74,0.45)' }}>
      <span><strong style={{ color: 'var(--th-gold)' }}>Korrektur angefragt</strong> von {teamVon(k.requested_team_id)} am {new Date(k.created_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr. Bis zur Bestätigung gilt der bisherige Stand (unten zu sehen).</span>
      <span><strong style={{ color: 'var(--th-text-strong)' }}>Grund:</strong> „{k.reason}“</span>
      <div>
        <strong style={{ color: 'var(--th-text-strong)' }}>Änderungen ({liste.length}):</strong>
        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{liste.map((t, i) => <li key={i}>{t}</li>)}</ul>
      </div>
      {k.darfEntscheiden && (
        <>
          <input value={notiz} onChange={e => setNotiz(e.target.value.slice(0, 300))} placeholder="Anmerkung (optional, z. B. Grund für die Ablehnung)" style={input} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => entscheiden('bestaetigen')} style={primary}>{busy ? 'Bitte warten …' : 'Bestätigen und übernehmen'}</button>
            <button type="button" disabled={busy} onClick={() => entscheiden('ablehnen')} style={{ ...ghost, color: 'var(--th-loss)', borderColor: 'var(--th-loss)' }}>Ablehnen</button>
          </div>
        </>
      )}
      {!k.darfEntscheiden && (
        <span style={{ color: 'var(--th-text-muted)' }}>Wartet auf {teamVon(k.confirm_team_id)}. Antwortet dort niemand, entscheidet die Ligaleitung.</span>
      )}
      {k.darfZurueckziehen && (
        <button type="button" disabled={busy} onClick={() => entscheiden('zurueckziehen')} style={{ ...ghost, alignSelf: 'flex-start' }}>Anfrage zurückziehen</button>
      )}
      {hinweis}
    </div>
  );
}

const NB_WERT = '__nicht_besetzt';

function Lineup({ label, players, setPlayers, prefix, options, teamChosen }: {
  label: string; players: ReportPlayer[];
  setPlayers: (f: (a: ReportPlayer[]) => ReportPlayer[]) => void;
  prefix: string; options: RosterOption[]; teamChosen: boolean;
}) {
  function pick(slot: number, id: string) {
    // „nicht besetzt“ (zu dritt angetreten, lib/nicht-besetzt.ts): höchstens ein Platz je Seite — der vorige wird frei.
    if (id === NB_WERT) {
      setPlayers(arr => arr.map(x => x.slot === slot ? { ...x, player_id: null, name: NICHT_BESETZT, pass_no: null } : istNichtBesetzt(x.name) ? { ...x, name: '' } : x));
      return;
    }
    const opt = options.find(o => o.id === id);
    setPlayers(arr => arr.map(x => x.slot === slot ? { ...x, player_id: id || null, name: opt ? opt.name : '', pass_no: opt?.passNo ?? x.pass_no } : x));
  }
  return (
    <div>
      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12, color: 'var(--th-accent)', marginBottom: 6 }}>{label}</div>
      {!teamChosen && <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', marginBottom: 6 }}>Bitte zuerst Mannschaft wählen.</div>}
      {players.map(p => {
        const usedByOthers = new Set(players.filter(x => x.slot !== p.slot && x.player_id).map(x => x.player_id));
        return (
          <div key={p.slot} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <span style={{ width: 26, fontFamily: 'var(--font-jetbrains-mono)', fontSize: 12, color: p.slot <= 4 ? 'var(--th-text-body)' : 'var(--th-text-faint)' }}>{prefix}{p.slot}</span>
            <select value={p.player_id ?? (istNichtBesetzt(p.name) ? NB_WERT : '')} onChange={e => pick(p.slot, e.target.value)} disabled={!teamChosen} style={{ ...input, flex: 1, padding: '7px 9px', opacity: teamChosen ? 1 : 0.6 }}>
              <option value="">{p.slot <= 4 ? '— Spieler wählen * —' : '— Wechsel (optional) —'}</option>
              {options.map(o => <option key={o.id} value={o.id} disabled={usedByOthers.has(o.id)}>{o.name}{o.passNo ? ` · ${o.passNo}` : ''}{o.isCaptain ? ' (C)' : ''}{usedByOthers.has(o.id) ? ' — bereits gewählt' : ''}</option>)}
              {p.slot <= 4 && <option value={NB_WERT}>— nicht besetzt (zu dritt) —</option>}
            </select>
          </div>
        );
      })}
    </div>
  );
}

function SlotSel({ value, onChange, prefix, players, allowedSlots }: { value: number | null; onChange: (v: number | null) => void; prefix: string; players: ReportPlayer[]; allowedSlots?: number[] }) {
  const named = players.filter(p => p.name.trim() && (!allowedSlots || allowedSlots.includes(p.slot) || p.slot === value));
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)} style={{ ...input, flex: 1, minWidth: 0, width: '100%', padding: '6px 8px' }}>
      <option value="">{prefix}?</option>
      {named.map(p => <option key={p.slot} value={p.slot}>{prefix}{p.slot} · {p.name}</option>)}
    </select>
  );
}

function ResultBox({ label, h, g }: { label: string; h: number; g: number }) {
  return (
    <div style={{ background: 'var(--th-bg-header)', border: '1px solid var(--th-line-8)', borderRadius: 10, padding: '10px 16px', textAlign: 'center', minWidth: 90 }}>
      <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--th-text-faint)' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 900, fontSize: 22, color: 'var(--th-text-strong)' }}>{h}:{g}</div>
    </div>
  );
}

/** Meldung an Ort und Stelle (unter dem Feld, um das es geht). */
function Meldung({ id, kind, text }: { id: string; kind: 'ok' | 'err'; text: string }) {
  return (
    <div id={id} role={kind === 'err' ? 'alert' : 'status'} style={{
      scrollMarginTop: 100, padding: '9px 12px', borderRadius: 8, fontFamily: 'var(--font-manrope)', fontSize: 13, lineHeight: 1.45,
      background: kind === 'err' ? 'rgba(212,0,0,0.10)' : 'rgba(34,197,94,0.10)',
      border: `1px solid ${kind === 'err' ? 'rgba(212,0,0,0.35)' : 'rgba(34,197,94,0.35)'}`,
      color: kind === 'err' ? '#E24B4A' : 'var(--th-win)',
    }}>{text}</div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 11, letterSpacing: '0.14em', color: 'var(--th-accent)', textTransform: 'uppercase' }}>{title}</div>
      {children}
    </div>
  );
}
function Row2({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>{children}</div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontFamily: 'var(--font-manrope)', fontSize: 11, fontWeight: 700, color: 'var(--th-text-body)', marginBottom: 5, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{label}</label>
      {children}
    </div>
  );
}

const input: React.CSSProperties = {
  width: '100%', padding: '9px 12px', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)',
  borderRadius: 8, color: 'var(--th-text-strong)', fontFamily: 'var(--font-manrope)', fontSize: 14, outline: 'none',
};
const unsichtbar: React.CSSProperties = { border: 0, padding: 0, margin: 0, minWidth: 0 };
const ghost: React.CSSProperties = { padding: '12px 22px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--th-accent)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13 };
const primary: React.CSSProperties = { padding: '12px 28px', borderRadius: 8, cursor: 'pointer', background: 'var(--th-accent)', color: '#fff', border: '1px solid var(--th-accent-hover)', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 13 };

const liveLeiste: React.CSSProperties = { padding: '12px 16px', minHeight: 46, borderRadius: 10, border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(20,24,34,0.85)', color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'var(--font-manrope)', backdropFilter: 'blur(6px)' };
