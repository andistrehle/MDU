// ============================================================
// Nachzügler zum Spieltagsbericht (Betreiber, 01.12.2026)
// ============================================================
// Anlass: Team Desaster Mädels – Würmtal Bazis kam zwei Tage nach dem Spieltagsbericht, die Glocke
// „Neuer Spielbericht“ ging zwischen allen anderen unter. Beim Erzeugen merkt sich der Bericht die
// fehlenden Begegnungen (spieltag_berichte.social.offen). Kommt eine davon später herein, bekommt
// die Ligaleitung EINE eigene Glocke: Entwurf → „neu erzeugen“, veröffentlicht → „ergänzen + Nachtrag
// pushen“ (Admin → News, Knopf „📲 Nachtrag pushen“, Vorschlag in social.nachtrag).
// Angestoßen nach jeder Änderung an einem Spielbericht (ergebnisSeitenMarkieren → after).
// ============================================================

import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ladeErgebnisse27 } from '@/lib/server/ergebnisse-2027';
import { team27 } from '@/lib/data/saison-2027';
import type { SocialDaten } from '@/lib/spieltag-social';

const name = (id: string) => team27(id)?.name ?? id;

export async function nachzueglerPruefen(): Promise<number> {
  const db = supabaseAdmin;
  if (!db) return 0;
  const seit = new Date(Date.now() - 21 * 864e5).toISOString();
  const { data: berichte } = await db.from('spieltag_berichte').select('wochenende, news_id, social, push_at').gte('erstellt_at', seit);
  const kandidaten = ((berichte ?? []) as { wochenende: string; news_id: string; social: SocialDaten | null; push_at: string | null }[])
    .filter(b => b.social?.offen?.some(o => !(b.social!.nachgereicht ?? []).includes(o.key)));
  if (!kandidaten.length) return 0;
  const { byKey } = await ladeErgebnisse27();
  let gemeldet = 0;
  for (const b of kandidaten) {
    const s = b.social!;
    const neu = (s.offen ?? []).filter(o => byKey[o.key] && !(s.nachgereicht ?? []).includes(o.key));
    if (!neu.length) continue;
    const zeilen = neu.map(o => { const e = byKey[o.key]; return `${name(e.home)} – ${name(e.away)} ${e.spieleHome}:${e.spieleAway}`; });
    // Erst merken, dann melden — ein zweiter Aufruf gleichzeitig schickt nichts doppelt.
    const nachgereicht = [...(s.nachgereicht ?? []), ...neu.map(o => o.key)];
    const e0 = byKey[neu[0].key];
    const sieger = e0.spieleHome > e0.spieleAway ? name(e0.home) : e0.spieleAway > e0.spieleHome ? name(e0.away) : null;
    const nachtrag = neu.length === 1
      ? { titel: `Nachgereicht: ${sieger ? `${sieger} ${sieger === name(e0.home) ? `gewinnt ${e0.spieleHome}:${e0.spieleAway}` : `gewinnt ${e0.spieleAway}:${e0.spieleHome}`}` : `${name(e0.home)} – ${name(e0.away)} ${e0.spieleHome}:${e0.spieleAway}`}`,
          text: `Der letzte Spielbericht vom Wochenende ist da: ${zeilen[0]}. Der Spieltagsbericht ist ergänzt.` }
      : { titel: 'Nachgereicht: Spielberichte vom Wochenende', text: `Nachgereicht: ${zeilen.join(' · ')}. Der Spieltagsbericht ist ergänzt.` };
    const { error } = await db.from('spieltag_berichte').update({ social: { ...s, nachgereicht, nachtrag } }).eq('wochenende', b.wochenende);
    if (error) continue;
    const veroeffentlicht = !!b.push_at;
    const text = `${zeilen.join(' · ')} – ${veroeffentlicht
      ? 'stand im Spieltagsbericht noch als offen. Bitte ergänzen und ggf. „📲 Nachtrag pushen“.'
      : 'fehlte im Entwurf des Spieltagsberichts. Bitte den Entwurf neu erzeugen.'}`;
    const { data: ll } = await db.from('profiles').select('id').in('role', ['league_admin', 'super_admin']);
    const ids = ((ll ?? []) as { id: string }[]).map(p => p.id);
    if (ids.length) await db.from('notifications').insert(ids.map(rid => ({
      recipient_user_id: rid, type: 'spieltag_nachzuegler', title: 'Spielbericht nachgereicht', message: text, short_text: text,
      related_entity_type: 'news', action_url: `/admin/news?id=${b.news_id}`,
    })));
    gemeldet += neu.length;
  }
  return gemeldet;
}
