// ============================================================
// Route Handler: Kapitäns-Telefonnummern (nur für eingeloggte Kapitäne)
// ============================================================
//
// GET /api/captain-phones  (Authorization: Bearer <supabase access token>)
// Liefert je Team die freigegebene Telefonnummer des Teamkapitäns — aber NUR,
// wenn der/die Anfragende selbst eingeloggte:r Teamkapitän (oder Ligaleitung/
// Admin) ist. Sonst leeres Ergebnis. player_contacts ist nicht public-read;
// der Zugriff läuft ausschließlich hier über service_role.
// ============================================================

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { SEASON_TEAM_ASSIGNMENTS, getCurrentSeason, getPlayerByName } from '@/lib/data';
import { NEUE_SAISON } from '@/lib/data/saison-2027';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Deutsche Rufnummer → wa.me-Link (international, nur Ziffern). */
function toWhatsApp(phone: string): string | null {
  let n = phone.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = '49' + n.slice(1);
  return /^\d{6,15}$/.test(n) ? `https://wa.me/${n}` : null;
}

export async function GET(request: Request) {
  const empty = NextResponse.json({ phones: {} });
  if (!supabaseAdmin) return empty;

  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return empty;

  // Anfragenden authentifizieren + Rolle prüfen (nur Kapitäne/Admins).
  const authClient = createClient(url, anon, { auth: { persistSession: false } });
  const { data: ures } = await authClient.auth.getUser(token);
  if (!ures.user) return empty;
  const { data: me } = await supabaseAdmin.from('profiles').select('role').eq('id', ures.user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role;
  if (role !== 'team_captain' && role !== 'league_admin' && role !== 'super_admin') {
    // Co-Captains (Rolle „player“) brauchen die Nummer genauso — z. B. vor einer Verlegung.
    const { data: co } = await supabaseAdmin.from('team_co_captains').select('user_id').eq('user_id', ures.user.id).limit(1);
    if (!co || co.length === 0) return empty;
  }

  // Team → Kapitän-Spieler-Slug bestimmen:
  //   1. statische Saisondaten (Kapitänsname → Spieler-Slug) — deckt vorab
  //      hinterlegte Nummern auch ohne registriertes Konto ab.
  //   2. registrierte Kapitäns-Konten (profiles) — überschreiben, falls vorhanden.
  //   3. Kapitän der Saison 2026/27 — überschreibt beides (siehe unten).
  const teamToSlug = new Map<string, string>();
  const season = getCurrentSeason().id;
  for (const a of SEASON_TEAM_ASSIGNMENTS) {
    if (a.seasonId !== season || !a.captain) continue;
    const p = getPlayerByName(a.captain);
    if (p) teamToSlug.set(a.teamId, p.id);
  }
  const { data: caps } = await supabaseAdmin
    .from('profiles').select('team_id, player_id')
    .eq('role', 'team_captain').not('team_id', 'is', null).not('player_id', 'is', null);
  for (const cap of (caps ?? []) as { team_id: string; player_id: string }[]) {
    teamToSlug.set(cap.team_id, cap.player_id);
  }
  //   3. Kapitän der Saison 2026/27 (season_team_assignments.captain_player_id)
  //      hat Vorrang: Ein Team kann mehrere Kapitäns-Konten haben (alter + neuer
  //      TC) — dann entschied bisher der Zufall der Reihenfolge, und es stand die
  //      Nummer des alten TC da (Sound Warrior's, Okt. 2026). Hat der Saison-TC
  //      keine Nummer freigegeben, wird keine gezeigt statt der eines anderen.
  const { data: sta } = await supabaseAdmin
    .from('season_team_assignments').select('team_id, captain_player_id')
    .eq('season_id', NEUE_SAISON.id).eq('status', 'approved').not('captain_player_id', 'is', null);
  for (const a of (sta ?? []) as { team_id: string; captain_player_id: string }[]) {
    teamToSlug.set(a.team_id, a.captain_player_id);
  }

  // Freigegebene Nummern der beteiligten Kapitän-Spieler laden.
  const slugs = [...new Set(teamToSlug.values())];
  const phones: Record<string, { phone: string; whatsapp: string | null; name: string | null }> = {};
  if (slugs.length > 0) {
    // Name des Kapitäns aus dem Kader 2026/27 (für „Kapitän: … · Nummer“ beim Verlegen).
    const { data: kader } = await supabaseAdmin
      .from('season_roster_assignments').select('player_id, first_name, last_name')
      .eq('season_id', NEUE_SAISON.id).in('player_id', slugs);
    const nameBySlug = new Map<string, string>();
    for (const z of (kader ?? []) as { player_id: string; first_name: string | null; last_name: string | null }[]) {
      const n = `${z.first_name ?? ''} ${z.last_name ?? ''}`.trim();
      if (n) nameBySlug.set(z.player_id, n);
    }
    const { data: contacts } = await supabaseAdmin
      .from('player_contacts').select('player_id, phone')
      .eq('phone_public', true).not('phone', 'is', null).in('player_id', slugs);
    const phoneBySlug = new Map<string, string>();
    for (const c of (contacts ?? []) as { player_id: string; phone: string }[]) phoneBySlug.set(c.player_id, c.phone);
    for (const [teamId, slug] of teamToSlug) {
      const phone = phoneBySlug.get(slug);
      if (phone) phones[teamId] = { phone, whatsapp: toWhatsApp(phone), name: nameBySlug.get(slug) ?? null };
    }
  }
  return NextResponse.json({ phones });
}
