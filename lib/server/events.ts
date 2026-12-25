// ============================================================
// Turnier- und Eventkalender — Server-Lader (Betreiber 20.12.2026)
// ============================================================
// Öffentlich: freigegebene Events aus `events` (Migration 0088, service_role) + die Ranking-Abende der MDC
// aus deren Wochenplan (statische Daten im Repo, nichts in der DB). Fehlt die Tabelle, bleibt es bei der MDC.
// ============================================================

import { supabaseAdmin } from '@/lib/supabase/admin';
import { venue27 } from '@/lib/data/saison-2027';
import { playDaysFrom } from '@/data/venues';
import { MDC_ORIGIN } from '@/lib/mdc/site';
import { kalender, type EventZeile, type KalenderEintrag } from '@/lib/events';

export const heuteBerlin = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

/** So viele Tage voraus stehen die MDC-Abende in der Liste — danach verweist die Seite auf mdc-ranking.de. */
export const MDC_TAGE = 14;

export function alsEintrag(z: EventZeile): KalenderEintrag {
  const v = venue27(z.venue_id);
  return {
    id: z.id, art: z.art, titel: z.titel, datum: z.datum, uhrzeit: z.uhrzeit,
    ort: v?.name ?? z.ort, adresse: v?.address ?? null, text: z.beschreibung, link: z.link,
    ...(z.bild_url ? { bild: z.bild_url } : {}),
  };
}

function mdcEintraege(heute: string): KalenderEintrag[] {
  const out: KalenderEintrag[] = [];
  for (const tag of playDaysFrom(heute, MDC_TAGE)) {
    for (const p of tag.eintraege) {
      out.push({
        id: `mdc-${tag.date}-${p.venue.id}`, art: 'mdc',
        titel: p.zusatz
          ? 'MDC-Ranking (Zusatztermin)'
          : p.statt ? 'MDC-Ranking (Beginn geändert)' : 'MDC-Ranking',
        datum: tag.date, uhrzeit: p.time,
        ort: p.venue.name, adresse: `${p.venue.street}, ${p.venue.zip} ${p.venue.city}`,
        text: p.abgesagt ? (p.note ?? 'Fällt aus.') : p.statt ? `Statt ${p.statt} Uhr.` : null,
        link: `${MDC_ORIGIN}/turniere`, ...(p.abgesagt ? { abgesagt: true } : {}),
      });
    }
  }
  return out;
}

/** Alles Öffentliche ab heute, sortiert. */
export async function ladeKalender(): Promise<{ heute: string; eintraege: KalenderEintrag[] }> {
  const heute = heuteBerlin();
  let events: KalenderEintrag[] = [];
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.from('events').select('*').eq('status', 'frei').gte('datum', heute).order('datum').limit(300);
    if (!error) events = ((data ?? []) as EventZeile[]).map(alsEintrag);
  }
  return { heute, eintraege: kalender([...events, ...mdcEintraege(heute)], heute) };
}
