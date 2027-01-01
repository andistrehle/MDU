// WM-Tipp: Server-Lader (service_role). Rechnet die Rangliste aus allen Tipps — die Tipps selbst sind per RLS
// gesperrt (jeder sieht nur seine eigenen), nach außen geht nur das Gerechnete und die Tipps vergangener Spiele.
import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { team27 } from '@/lib/data/saison-2027';
import { alleZeilen } from '@/lib/supabase/alle-zeilen';
import { rangliste, gruppenRangliste, tippsFuerWertung, sichtbareTipps, type WmSichtbar, tippOffen, erinnerungFaellig, fehlendeTipps, teilnahmeGruppen, kurzName, vorabOffen, nachtragOffen, vorabVollstaendig, WM_TIPP_LIVE, type WmBonusZeile, type WmSpiel, type WmTipp, type WmVorab, type WmAuswertung, type WmZeile } from '@/lib/wm-tipp';

/** `sichtbar` = Tipps aller zu Spielen, die schon begonnen haben (Tippübersicht wie Kicktipp, Betreiber 09.12.2026) —
 *  als [spiel_id, user_id, sets_a, sets_b], damit es klein bleibt. Tipps noch offener Spiele verlassen den Server nie. */
export interface WmStand {
  spiele: WmSpiel[]; auswertung: WmAuswertung; zeilen: WmZeile[]; teilnehmer: number; sichtbar: WmSichtbar[];
  /** Ranglisten nur innerhalb der eigenen Liga bzw. des eigenen Teams — die 180er-Frage wird dort neu vergeben (gruppenRangliste). */
  zeilenLiga: WmZeile[]; zeilenTeam: WmZeile[];
  /** Bonus-Tipps aller, die ich sehen darf — erst wenn die Vorab-Tipps zu sind, vorher leer (Betreiber 12.12.2026). */
  bonus: WmBonusZeile[];
  /** Nachzügler (Betreiber 13.12.2026): solange ich im Nachtrag noch Lücken habe, bleiben die Bonus-Tipps der anderen zu. */
  bonusGesperrt?: boolean;
  /** Ob Migration 0080 (Teilnahme „nur im Team“) schon ausgeführt ist — ohne sie zählen alle wie „Gesamt + Team“. */
  teilnahmeAn: boolean;
  /** Ob Migration 0081 (Tippname) schon ausgeführt ist. */
  tippnameAn: boolean;
  /** Nur für die Ligaleitung: wer hinter einem Tippnamen steckt (Kontoname · Team). */
  echt?: Record<string, string>;
}

export async function ladeWmStand(ich: { id?: string; teamId: string | null; liga: string | null; admin?: boolean } = { teamId: null, liga: null }): Promise<WmStand | null> {
  const db = supabaseAdmin;
  if (!db) return null;
  const [sp, ti, vo, au, tn] = await Promise.all([
    db.from('wm_spiele').select('id, runde, nr, beginn, spieler_a, spieler_b, ziel, sets_a, sets_b').order('beginn', { ascending: true, nullsFirst: false }).order('nr'),
    ladeTipps(),
    alleZeilen<WmVorab>((von, bis) => db.from('wm_vorab').select('user_id, vf, hf, finale, weltmeister, n180, neun_darter, bester_deutscher').order('user_id').range(von, bis)),
    db.from('wm_auswertung').select('n180, neun_darter, bester_deutscher').eq('id', 1).maybeSingle(),
    ladeTeilnahme(),
  ]);
  if (sp.error) throw new Error(sp.error.message);
  if (ti.error) throw new Error(ti.error.message);
  if (vo.error) throw new Error(vo.error.message);
  const spiele = (sp.data ?? []) as WmSpiel[];
  const tipps = (ti.data ?? []) as WmTipp[];
  const vorab = (vo.data ?? []) as WmVorab[];
  const auswertung = (au.data ?? { n180: null, neun_darter: null, bester_deutscher: null }) as WmAuswertung;

  const ids = [...new Set([...tipps.map(t => t.user_id), ...vorab.map(v => v.user_id)])];
  type Profil = { id: string; display_name: string | null; team_id: string | null; first_name: string | null; last_name: string | null; player_id: string | null };
  const profile = new Map<string, Profil>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('profiles').select('id, display_name, team_id, first_name, last_name, player_id').in('id', ids.slice(i, i + 200));
    for (const p of (data ?? []) as Profil[]) profile.set(p.id, p);
  }
  const tippname = new Map(tn.zeilen.filter(x => x.tippname?.trim()).map(x => [x.user_id, x.tippname!.trim()]));
  const echt: Record<string, string> = {};
  const teilnehmer = ids.map(id => {
    const p = profile.get(id);
    const teamId = p?.team_id ?? null;
    const konto = p?.display_name?.trim() || 'Ohne Namen';
    const tn_ = tippname.get(id);
    // Ohne Tippnamen: „Vorname N.“ (Betreiber 10.12.2026), nie der volle Kontoname.
    const kurz = p ? kurzName(p) : 'Ohne Namen';
    if (ich.admin && (tn_ || kurz !== konto)) echt[id] = [konto, teamId ? team27(teamId)?.name : null].filter(Boolean).join(' · ');
    return { user_id: id, name: tn_ ?? kurz, teamId, liga: teamId ? team27(teamId)?.league ?? null : null };
  });
  // „Nur im Team“ (Migration 0080): fehlt in Gesamt/Liga, für Fremde unsichtbar. Fehlt die Tabelle noch, zählen alle offen.
  const nurTeam = new Set(tn.zeilen.filter(x => x.nur_team).map(x => x.user_id));
  const { offen, sichtbar: darfSehen } = teilnahmeGruppen(teilnehmer, nurTeam, ich.teamId);
  const offenIds = new Set(offen.map(t => t.user_id));
  // „Nur Team“ je Tipp (0092): zählt nicht in Gesamt/Liga.
  const tippsOffen = tippsFuerWertung(tipps, false).filter(t => offenIds.has(t.user_id));
  const vorabOffen_ = vorab.filter(v => offenIds.has(v.user_id));
  const jetzt = new Date();
  const begonnen = new Set(spiele.filter(s => !tippOffen(s, jetzt)).map(s => s.id));
  const teamVon = new Map(teilnehmer.map(t => [t.user_id, t.teamId]));
  const sichtbar = sichtbareTipps(tipps, begonnen, darfSehen, id => teamVon.get(id) ?? null, ich.teamId);
  const bonusGesperrt = !!ich.id && nachtragOffen(jetzt, spiele) && !vorabVollstaendig(vorab.find(v => v.user_id === ich.id) ?? null);
  const bonus: WmBonusZeile[] = vorabOffen(jetzt, spiele) || bonusGesperrt ? [] : vorab.filter(v => darfSehen.has(v.user_id))
    .map(v => [v.user_id, v.hf ?? [], v.finale ?? [], v.weltmeister, v.n180, v.neun_darter, v.bester_deutscher]);
  const zeilenLiga = ich.liga ? gruppenRangliste(offen, t => t.liga === ich.liga, spiele, tippsOffen, vorabOffen_, auswertung) : [];
  const zeilenTeam = ich.teamId ? gruppenRangliste(teilnehmer, t => t.teamId === ich.teamId, spiele, tippsFuerWertung(tipps, true), vorab, auswertung) : [];
  return { spiele, auswertung, zeilen: rangliste(offen, spiele, tippsOffen, vorabOffen_, auswertung), teilnehmer: offen.length, sichtbar, bonus, ...(bonusGesperrt ? { bonusGesperrt } : {}), zeilenLiga, zeilenTeam, teilnahmeAn: tn.an, tippnameAn: tn.tippname, ...(ich.admin ? { echt } : {}) };
}

/** Alle Tipps; fehlt die Spalte nur_team (0092) noch, ohne sie. Dazu die Team-Tipps (0093, eigene Tabelle): ein ZWEITER Tipp
 *  zum selben Spiel, der nur im eigenen Team gilt — der normale bleibt für Gesamt/Liga. Ohne die Tabelle wie bisher. */
async function ladeTipps() {
  const db = supabaseAdmin!;
  let haupt = await alleZeilen<WmTipp>((von, bis) => db.from('wm_tipps').select('user_id, spiel_id, sets_a, sets_b, nur_team').order('user_id').order('spiel_id').range(von, bis));
  if (haupt.error) haupt = await alleZeilen<WmTipp>((von, bis) => db.from('wm_tipps').select('user_id, spiel_id, sets_a, sets_b').order('user_id').order('spiel_id').range(von, bis));
  if (haupt.error) return haupt;
  const team = await alleZeilen<WmTipp>((von, bis) => db.from('wm_tipps_team').select('user_id, spiel_id, sets_a, sets_b').order('user_id').order('spiel_id').range(von, bis));
  if (team.error || !team.data?.length) return haupt;
  return { ...haupt, data: [...(haupt.data ?? []), ...team.data.map(t => ({ ...t, nur_team: true }))] };
}

async function ladeTeilnahme(): Promise<{ an: boolean; tippname: boolean; zeilen: { user_id: string; nur_team: boolean; tippname?: string | null }[] }> {
  const db = supabaseAdmin!;
  type Z = { user_id: string; nur_team: boolean; tippname?: string | null };
  const voll = await alleZeilen<Z>((von, bis) => db.from('wm_teilnahme').select('user_id, nur_team, tippname').order('user_id').range(von, bis));
  if (!voll.error) return { an: true, tippname: true, zeilen: voll.data };
  const ohne = await alleZeilen<Z>((von, bis) => db.from('wm_teilnahme').select('user_id, nur_team').order('user_id').range(von, bis));
  return ohne.error ? { an: false, tippname: false, zeilen: [] } : { an: true, tippname: false, zeilen: ohne.data };
}

/**
 * Erinnerung „Tipps fehlen“ (Betreiber 09.12.2026, Klick-Umfrage): eine Stunde vor dem ersten Spiel eines WM-Tages bekommt
 * jeder Mitspieler (wer schon etwas getippt hat), dem für diesen Tag noch Tipps fehlen, EINE Glocke (+ Push über den Trigger
 * aus 0056). Einmal je Tag und Konto: gemerkt über die Glocke selbst (type 'wm_tipp', Link mit dem Tag). Läuft im
 * 5-Minuten-Abgleich; solange WM_TIPP_LIVE aus ist, passiert nichts.
 */
export async function wmErinnerung(jetzt = new Date()): Promise<{ gesendet: number; datum?: string }> {
  const db = supabaseAdmin;
  if (!WM_TIPP_LIVE || !db) return { gesendet: 0 };
  const { data: sp, error } = await db.from('wm_spiele').select('id, runde, nr, beginn, spieler_a, spieler_b, ziel, sets_a, sets_b');
  if (error) throw new Error(error.message);
  const f = erinnerungFaellig((sp ?? []) as WmSpiel[], jetzt);
  if (!f || !f.spiele.length) return { gesendet: 0 };
  const link = `/wm-tipp?tag=${f.datum}`;

  const [ti, vo, schon] = await Promise.all([
    alleZeilen<{ user_id: string; spiel_id: string }>((von, bis) => db.from('wm_tipps').select('user_id, spiel_id').order('user_id').order('spiel_id').range(von, bis)),
    alleZeilen<{ user_id: string }>((von, bis) => db.from('wm_vorab').select('user_id').order('user_id').range(von, bis)),
    alleZeilen<{ id: string; recipient_user_id: string }>((von, bis) => db.from('notifications').select('id, recipient_user_id').eq('type', 'wm_tipp').eq('action_url', link).order('id').range(von, bis)),
  ]);
  if (ti.error || vo.error || schon.error) throw new Error((ti.error ?? vo.error ?? schon.error)!.message);
  const gemeldet = new Set(schon.data.map(x => x.recipient_user_id));
  const mitspieler = [...new Set([...ti.data.map(t => t.user_id), ...vo.data.map(v => v.user_id)])].filter(u => !gemeldet.has(u));
  const fehlt = fehlendeTipps(mitspieler, f.spiele, ti.data);
  const erstes = new Date(f.spiele[0].beginn!).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
  const zeilen = [...fehlt].map(([id, n]) => {
    const text = `Dir fehlen für heute noch ${n} Tipp${n === 1 ? '' : 's'} – das erste Spiel beginnt um ${erstes} Uhr.`;
    return { recipient_user_id: id, type: 'wm_tipp', title: 'WM-Tipp: Tipps fehlen noch', message: text, short_text: text, related_entity_type: 'wm_tipp', action_url: link };
  });
  for (let i = 0; i < zeilen.length; i += 500) {
    const { error: e } = await db.from('notifications').insert(zeilen.slice(i, i + 500));
    if (e) throw new Error(e.message);
  }
  return { gesendet: zeilen.length, datum: f.datum };
}
