// Turnier- und Eventkalender — Browser-Seite (Server: /api/events, lib/server/events.ts).
import { supabase } from './client';
import type { EventEingabe, EventZeile } from '@/lib/events';

async function token(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function ladeEvents(): Promise<{ events: EventZeile[]; admin: boolean; fehlt: boolean; angemeldet: boolean }> {
  const t = await token();
  if (!t) return { events: [], admin: false, fehlt: false, angemeldet: false };
  try {
    const r = await fetch('/api/events', { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' });
    const j = await r.json() as { events?: EventZeile[]; admin?: boolean; fehlt?: boolean };
    return { events: j.events ?? [], admin: !!j.admin, fehlt: !!j.fehlt, angemeldet: true };
  } catch { return { events: [], admin: false, fehlt: false, angemeldet: true }; }
}

export type EventAktion = 'vorschlagen' | 'freigeben' | 'ablehnen' | 'aendern' | 'loeschen' | 'push';
export async function eventAktion(aktion: EventAktion, o: { id?: string; event?: EventEingabe; grund?: string } = {}): Promise<{ error: string | null; schonGesendet?: boolean; konten?: number; hinweis?: string }> {
  const t = await token();
  if (!t) return { error: 'Bitte neu einloggen.' };
  try {
    const r = await fetch('/api/events', { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion, ...o }) });
    const j = await r.json() as { error?: string; schonGesendet?: boolean; konten?: number; hinweis?: string };
    return r.ok ? { error: null, schonGesendet: j.schonGesendet, konten: j.konten, hinweis: j.hinweis } : { error: j.error ?? 'Hat nicht geklappt.' };
  } catch { return { error: 'Keine Verbindung – bitte noch einmal versuchen.' }; }
}
