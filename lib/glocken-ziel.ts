// Wohin führt ein Glocken-Eintrag? (Betreiber 05.12.2026: „Neuer Spielbericht“ → direkt in den Bericht.)
// Die DB-Auslöser (0012/0014/0062) setzen nur die Liste als action_url; der Bericht steht in related_entity_id.
// Rein, ohne Abhängigkeiten — nutzen Glocke (Browser) und Push (Server).

const LISTEN = ['/admin/spielberichte', '/mein-bereich/spielberichte/uebersicht'];

export function glockenZiel(n: { action_url: string | null; related_entity_type?: string | null; related_entity_id?: string | null }): string | null {
  const url = n.action_url;
  if (n.related_entity_type === 'match_report' && n.related_entity_id && (!url || LISTEN.includes(url))) {
    const id = encodeURIComponent(n.related_entity_id);
    return url === '/admin/spielberichte' ? `/mein-bereich/spielberichte?id=${id}&from=admin` : `/mein-bereich/spielberichte?id=${id}`;
  }
  return url;
}
