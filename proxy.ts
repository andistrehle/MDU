// ============================================================
// Proxy (früher „middleware") — serverseitiger Route-Guard + Security-Header
// ============================================================
//
// Guard (REV-002): Gäste (ohne Anmelde-Marker) werden von /admin und
// /mein-bereich schon am Server auf /login?next=… umgeleitet, statt erst
// clientseitig. Der Marker „mdu-auth" wird nach dem Login gesetzt (siehe
// auth-context) und enthält KEINE Tokens — die eigentliche Autorisierung
// (welche Rolle darf was) bleibt bei der Supabase-RLS und den Server-APIs
// (z. B. /api/admin/users). Dieser Guard ist die Zugangs-Vorstufe (kein
// Aufblitzen geschützter Seiten für Gäste), nicht die Sicherheitsgrenze selbst.
//
// Zusätzlich setzt der Proxy defensive Security-Header auf alle Antworten.

import { NextResponse, type NextRequest } from 'next/server';
import { COMING_SOON, PREVIEW_KEY } from '@/lib/site-config';
import { MDC_STANDALONE, MDC_ORIGIN } from '@/lib/mdc/site';
import { SESSION_COOKIE_PREFIX, SESSION_COOKIE_MAX_AGE } from '@/lib/auth/session-storage';

/**
 * Ist die MDC auf ihre eigene Domain umgezogen? Dann führt `mdudarts.de/mdc`
 * dorthin, statt die Seiten ein zweites Mal auszuliefern (doppelte Inhalte).
 *
 * Bewusst über eine Umgebungsvariable und nicht fest im Code: Die Weiterleitung
 * darf erst greifen, wenn mdc-ranking.de wirklich läuft — sonst schickt sie
 * Besucher auf eine Platzhalterseite. Im Vercel-Projekt der MDU setzen:
 * `NEXT_PUBLIC_MDC_MOVED=1`.
 */
const MDC_MOVED = process.env.NEXT_PUBLIC_MDC_MOVED === '1';

const PROTECTED_PREFIXES = ['/admin', '/mein-bereich', '/mein-profil', '/mein-team'];
const PREVIEW_COOKIE = 'mdu-preview';
/** Merker „heute schon neu gesetzt" für die Sitzungs-Cookies (siehe unten). */
const AUTH_STAMP_COOKIE = 'mdu-auth-stamp';

/**
 * Sitzungs-Cookies vom Server neu setzen (einmal am Tag, nur bei Seitenaufrufen).
 *
 * Der Browser-Client legt die Supabase-Sitzung in `mdu-sb.*` ab
 * (lib/auth/session-storage.ts). Per Skript gesetzte Cookies kappt iOS/WebKit
 * auf 7 Tage — wer die Web-App eine Woche nicht öffnet, wäre abgemeldet. Kommen
 * dieselben Werte per Set-Cookie vom Server, gilt die volle Laufzeit (90 Tage).
 *
 * Nur bei echten Seitenaufrufen (`sec-fetch-dest: document`): Dann läuft auf
 * der neuen Seite noch kein Skript, das in derselben Sekunde das Token
 * erneuern könnte. Selbst wenn — der Client nimmt beim Lesen immer die NEUERE
 * Sitzung aus Cookie und localStorage, ein veralteter Stand setzt sich nie durch.
 */
function restampSession(request: NextRequest, res: NextResponse) {
  if (request.method !== 'GET' || request.headers.get('sec-fetch-dest') !== 'document') return;
  if (request.cookies.has(AUTH_STAMP_COOKIE)) return;
  const parts = request.cookies.getAll().filter(c => c.name.startsWith(SESSION_COOKIE_PREFIX));
  if (!parts.length) return;
  const opts = {
    path: '/', sameSite: 'lax' as const,
    secure: request.nextUrl.protocol === 'https:',
    maxAge: SESSION_COOKIE_MAX_AGE,
  };
  for (const c of parts) res.cookies.set(c.name, c.value, opts);
  res.cookies.set('mdu-auth', '1', opts);
  res.cookies.set(AUTH_STAMP_COOKIE, '1', { ...opts, maxAge: 60 * 60 * 24 });
}

// Zweitdomain(s), die dauerhaft auf die Hauptdomain umgeleitet werden. Greift,
// sobald die Domain auf Vercel zeigt und im Projekt hinterlegt ist — dann fängt
// die Middleware jeden Aufruf ab und schickt ihn per 308 auf www.mdudarts.de
// (Pfad/Query bleiben erhalten).
const REDIRECT_HOSTS = new Set(['mdu-darts.de', 'www.mdu-darts.de']);
const CANONICAL_ORIGIN = 'https://www.mdudarts.de';

/**
 * Passwort für den Verwaltungsbereich der MDC (`/admin`). Server-only, kein
 * `NEXT_PUBLIC_` — es darf nicht im Browser-Bündel landen.
 *
 * Ist es NICHT gesetzt, bleibt `/admin` die reine Oberflächen-Demo: Der
 * Ergebnis-Upload meldet sich dann selbst als nicht eingerichtet, es gibt also
 * nichts zu schützen. Sobald es gesetzt ist, verlangt die Seite es — über die
 * Passwortabfrage des Browsers (HTTP Basic).
 *
 * Warum Basic und keine Anmeldeseite: Eine Anmeldung bräuchte eine Sitzung und
 * damit ein Cookie. Die MDC setzt keine Cookies, und das steht so in den
 * Datenschutzhinweisen. Die Passwortabfrage des Browsers kommt ohne aus — sie
 * schickt die Zugangsdaten bei jedem Aufruf selbst mit.
 */
const MDC_ADMIN_PASSWORD = (process.env.MDC_ADMIN_PASSWORD ?? '').trim();

/**
 * Zweites Passwort — für die WIRTE, und nur fürs Ansetzen (seit 17.10.2026).
 *
 * Das Ranking am Freitag, Samstag oder Sonntag ist kein fester Abend, es wird
 * von Lokal zu Lokal verabredet. Damit der Wirt den Termin selbst eintragen
 * kann, ohne an Ergebnisse, Passnummern und News zu kommen, öffnet dieses
 * Passwort GENAU EINE Seite: `/admin/ansetzen`. Überall sonst im
 * Verwaltungsbereich gilt weiterhin nur `MDC_ADMIN_PASSWORD`.
 *
 * Ist es nicht gesetzt, ändert sich nichts: Dann kommt dort wie bisher nur die
 * Turnierleitung hinein.
 */
const MDC_TERMIN_PASSWORD = (process.env.MDC_TERMIN_PASSWORD ?? '').trim();

/**
 * Die einzige Seite, die auch mit dem Termin-Passwort aufgeht.
 *
 * Der Pfad kommt je nach Domain mit oder ohne `/mdc` davor — auf
 * mdc-ranking.de wird erst nach dem Wächter umgeschrieben. Beides prüfen,
 * sonst hinge der Zugang daran, über welche Adresse jemand kommt.
 *
 * WICHTIG: Server-Aktionen von Next werden an die Adresse der Seite geschickt,
 * auf der sie stehen. Die Aktionen zum Ansetzen liegen deshalb unter genau
 * diesem Pfad — und jede von ihnen prüft den Zugang zusätzlich selbst
 * (`lib/mdc/zugang.ts`), weil eine Aktions-Kennung auch an eine andere
 * Adresse geschickt werden könnte.
 */
function istAnsetzSeite(pfad: string): boolean {
  const p = pfad.startsWith('/mdc/') ? pfad.slice('/mdc'.length) : pfad;
  return p === '/admin/ansetzen' || p.startsWith('/admin/ansetzen/');
}

/** Vergleich ohne frühen Abbruch — gleiche Laufzeit bei gleicher Länge. */
function gleich(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Das Passwort aus der `Authorization`-Kopfzeile — richtig entschlüsselt.
 *
 * `atob` allein genügt NICHT: Es liefert eine Byte-Kette, kein UTF-8. Ein
 * Passwort mit Umlaut käme dann als „GrÃ¼Ã-di" an und könnte nie passen —
 * niemand mit so einem Passwort käme jemals hinein, ganz gleich wie sorgfältig
 * er tippt. Deshalb Bytes einsammeln und ausdrücklich als UTF-8 lesen.
 */
function passwortAus(header: string): string | null {
  if (!header.startsWith('Basic ')) return null;
  try {
    const bytes = Uint8Array.from(atob(header.slice('Basic '.length)), z => z.charCodeAt(0));
    const text = new TextDecoder('utf-8').decode(bytes);
    // Benutzername ist gleichgültig — es gibt nur ein Passwort.
    return text.slice(text.indexOf(':') + 1);
  } catch {
    return null;   // kaputte Kodierung → wie ein falsches Passwort behandeln
  }
}

/**
 * Was bei einer Abweisung im Browser steht. Eine nackte Zeile Text hilft
 * niemandem, der abends im Lokal davorsteht — hier steht, dass der Browser
 * fragt, dass der Benutzername beliebig ist und wie man es noch einmal
 * versucht.
 */
function abweisungsSeite(ansetzen: boolean): string {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${ansetzen ? 'Ranking ansetzen' : 'Turnierverwaltung'} — Zugang</title>
<style>
  body { margin:0; padding:32px 22px; font-family: system-ui, -apple-system, sans-serif;
         color:#141A24; background:#F3F7FC; line-height:1.6; }
  main { max-width:34rem; margin:0 auto; background:#fff; border:1px solid #DDE5F0;
         border-radius:14px; padding:26px 24px; }
  h1 { margin:0 0 14px; font-size:1.25rem; color:#1F3B73; }
  ul, ol { padding-left:20px; } li { margin:6px 0; }
  details { margin:16px 0; padding:12px 14px; background:#F3F7FC;
            border:1px solid #DDE5F0; border-radius:10px; }
  summary { cursor:pointer; }
  a { color:#D61A1A; }
</style></head>
<body><main>
  <h1>${ansetzen ? 'Zugang für die Lokale' : 'Zugang nur für die Turnierverwaltung'}</h1>
  <p>Diese Seite ist mit einem Passwort geschützt. Der Browser fragt danach in
     einem eigenen kleinen Fenster.</p>
  <ul>
    <li><strong>Benutzername:</strong> beliebig — zum Beispiel <code>mdc</code>.
        Das Feld wird nicht geprüft.</li>
    <li><strong>Passwort:</strong> ${ansetzen
      ? 'das Passwort fürs Ansetzen, das du von der Turnierleitung bekommen hast. '
        + 'Es öffnet nur diese Seite — Ergebnisse und Passnummern bleiben zu.'
      : 'das von der Turnierleitung vergebene.'}</li>
  </ul>
  <p>Diese Meldung erscheint, wenn die Abfrage abgebrochen wurde oder das
     Passwort nicht gepasst hat. <strong>Seite neu laden</strong>, dann fragt
     der Browser erneut.</p>
  <details>
    <summary><strong>Es kommt gar keine Abfrage?</strong></summary>
    <p>Dann hat sich der Browser etwas gemerkt oder zeigt das kleine Fenster
       nicht. Der Reihe nach:</p>
    <ol>
      <li>Seite <strong>neu laden</strong> (herunterziehen).</li>
      <li>In einem <strong>privaten Fenster</strong> öffnen — dort weiß der
          Browser nichts von vorher.</li>
      <li>Hast du die Seite aus Facebook oder WhatsApp heraus geöffnet? Dann
          im Menü <strong>„In Chrome öffnen"</strong> bzw. „In Safari öffnen"
          wählen — die eingebauten Browser dieser Apps zeigen die
          Passwortabfrage teils gar nicht.</li>
      <li>Hilft nichts davon: ein <strong>gespeichertes falsches Passwort</strong>
          löschen (Browser-Einstellungen → Passwörter → mdc-ranking.de) oder
          einen anderen Browser nehmen.</li>
    </ol>
  </details>
  <p><a href="/">Zurück zur Startseite</a></p>
</main></body></html>`;
}

/**
 * Will hier gerade ein MENSCH eine Seite aufmachen — oder holt der Browser
 * im Hintergrund etwas?
 *
 * Daran hängt eine einzige Entscheidung: ob die 401 den Kopf
 * `WWW-Authenticate` trägt. Mit ihm fragt der Browser nach dem Passwort, ohne
 * ihn zeigt er nur die Seite. Beides kann schiefgehen:
 *
 *   • Fragt er bei einem Abruf im Hintergrund, steht die Passwortabfrage
 *     mitten im Scrollen auf dem Bildschirm, obwohl niemand dorthin wollte.
 *   • Fragt er bei einem echten Seitenaufruf NICHT, steht der Wirt vor der
 *     Hinweisseite und kommt nie hinein — er bekommt gar keine Gelegenheit,
 *     das Passwort einzutippen.
 *
 * Entschieden wird deshalb an `Sec-Fetch-Dest`, und nicht mehr an `Purpose`.
 * Nachgemessen am fertigen Build (11.12.2026), das ist der Grund:
 *
 *   echter Seitenaufruf   dest=document  mode=navigate   (sonst nichts)
 *   Vorabruf des Routers  dest=empty     mode=cors
 *   Chrome-Prerender      dest=document  mode=navigate   + Sec-Purpose: prefetch
 *
 * Die alte Regel sah nur auf `Purpose`/`Sec-Purpose` und lag damit in BEIDE
 * Richtungen falsch: Den Vorabruf des Next-Routers erwischte sie gar nicht
 * (Next entfernt `next-router-prefetch`, bevor der Proxy ihn sieht — siehe
 * `next/dist/docs/…/proxy.md`, „RSC requests and rewrites"; nachgemessen kam
 * er hier als `null` an). Den Prerender von Chrome dagegen erwischte sie —
 * und der IST ein Seitenaufruf: Wer die Adresse in die Leiste tippt, dessen
 * Chrome lädt sie vorab, bekam die 401 ohne Aufforderung, und damit war die
 * Seite ohne Passwortabfrage da. Genau das ist einem Wirt am 11.12.2026
 * passiert — „es kommt immer die Seite, ohne dass er eine Chance hat, ein
 * Passwort einzugeben".
 *
 * Beim Prerender zu fragen schadet nicht: Chrome zeigt dafür keinen Dialog,
 * es verwirft den vorgeladenen Versuch und holt die Seite beim echten
 * Aufruf noch einmal — dann kommt die Abfrage.
 *
 * OHNE `Sec-Fetch-Dest` wird gefragt. Safari bringt die Fetch-Metadaten erst
 * ab 16.4 mit, und diese Seite bedient absichtlich noch iOS 15 (siehe
 * `browserslist`). Lieber einmal zu viel gefragt als jemanden aussperren.
 */
function istSeitenaufruf(request: NextRequest): boolean {
  const h = request.headers;
  const ziel = h.get('sec-fetch-dest');
  if (ziel) return ziel === 'document';

  // Alte Browser: nur die ausdrücklich als Vorabruf gekennzeichneten Abrufe
  // bleiben stumm, alles andere gilt als Seitenaufruf.
  return !(h.get('x-middleware-prefetch') === '1'
    || h.get('purpose') === 'prefetch'
    || (h.get('sec-purpose') ?? '').includes('prefetch'));
}

/**
 * Fehlversuche je Absender — gegen das stumpfe Durchprobieren.
 *
 * Ein einziges Passwort schützt Ergebnisfreigabe, Passnummernvergabe und News;
 * ohne Bremse ließe es sich beliebig oft raten. Bewusst klein gehalten und im
 * Arbeitsspeicher: Der Proxy läuft bei Vercel je Instanz, das Zählwerk gilt
 * also PRO INSTANZ und ist keine harte Garantie — es macht das Durchprobieren
 * aber um Größenordnungen teurer. Für mehr bräuchte es einen gemeinsamen
 * Speicher, und den will sich diese Seite (keine Cookies, keine Datenbank)
 * nicht einhandeln.
 *
 * Wer das RICHTIGE Passwort schickt, wird nie ausgesperrt: Gezählt werden nur
 * Fehlversuche, und ein Treffer räumt den Zähler ab. Wer sich also zehnmal
 * vertippt und es dann richtig macht, kommt sofort hinein.
 */
const FEHLVERSUCHE = new Map<string, number[]>();
const MAX_FEHLVERSUCHE = 10;
const SPERRFENSTER = 10 * 60_000;

function absender(request: NextRequest): string {
  const weiter = request.headers.get('x-forwarded-for') ?? '';
  return (weiter.split(',')[0] || request.headers.get('x-real-ip') || 'unbekannt').trim();
}

function zuVieleFehlversuche(schluessel: string): boolean {
  const jetzt = Date.now();
  const bisher = (FEHLVERSUCHE.get(schluessel) ?? []).filter(t => jetzt - t < SPERRFENSTER);
  FEHLVERSUCHE.set(schluessel, bisher);
  return bisher.length >= MAX_FEHLVERSUCHE;
}

function merkeFehlversuch(schluessel: string): void {
  const jetzt = Date.now();
  const bisher = (FEHLVERSUCHE.get(schluessel) ?? []).filter(t => jetzt - t < SPERRFENSTER);
  bisher.push(jetzt);
  FEHLVERSUCHE.set(schluessel, bisher);
  // Damit die Karte nicht unbegrenzt wächst.
  if (FEHLVERSUCHE.size > 2000) {
    for (const [k, v] of FEHLVERSUCHE) {
      const frisch = v.filter(t => jetzt - t < SPERRFENSTER);
      if (frisch.length === 0) FEHLVERSUCHE.delete(k); else FEHLVERSUCHE.set(k, frisch);
    }
  }
}

/** Was nach zu vielen Fehlversuchen im Browser steht. */
const GESPERRT = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Turnierverwaltung — zu viele Versuche</title>
<style>
  body { margin:0; padding:32px 22px; font-family: system-ui, -apple-system, sans-serif;
         color:#141A24; background:#F3F7FC; line-height:1.6; }
  main { max-width:34rem; margin:0 auto; background:#fff; border:1px solid #DDE5F0;
         border-radius:14px; padding:26px 24px; }
  h1 { margin:0 0 14px; font-size:1.25rem; color:#1F3B73; }
  a { color:#D61A1A; }
</style></head>
<body><main>
  <h1>Zu viele Fehlversuche</h1>
  <p>Das Passwort hat zehnmal hintereinander nicht gepasst. Aus Sicherheitsgründen
     nimmt die Seite für <strong>zehn Minuten</strong> keine weiteren Versuche an.</p>
  <p>Danach einfach neu laden — dann fragt der Browser wieder.</p>
  <p><a href="/">Zurück zur Startseite</a></p>
</main></body></html>`;

/**
 * Prüft den Zugang zum MDC-Verwaltungsbereich.
 * Gibt `null` zurück, wenn durchgelassen werden darf.
 */
function mdcAdminGuard(request: NextRequest, pfad: string): NextResponse | null {
  if (!MDC_ADMIN_PASSWORD) return null;   // nicht eingerichtet → nur die Demo

  // Auf der Ansetz-Seite zählt zusätzlich das Passwort der Wirte. Überall
  // sonst bleibt es bei dem einen.
  const ansetzen = istAnsetzSeite(pfad);
  const erlaubt = ansetzen && MDC_TERMIN_PASSWORD
    ? [MDC_ADMIN_PASSWORD, MDC_TERMIN_PASSWORD]
    : [MDC_ADMIN_PASSWORD];

  const schluessel = absender(request);
  const passwort = passwortAus(request.headers.get('authorization') ?? '');
  if (passwort !== null && erlaubt.some(p => gleich(passwort, p))) {
    FEHLVERSUCHE.delete(schluessel);   // richtig geraten ist kein Fehlversuch
    return null;
  }

  // Ein Abruf im Hintergrund ohne Zugangsdaten ist kein Rateversuch — sonst
  // sperrte sich jemand aus, nur weil der Browser etwas vorgeladen hat.
  if (istSeitenaufruf(request)) {
    if (zuVieleFehlversuche(schluessel)) {
      return withSecurityHeaders(new NextResponse(GESPERRT, {
        status: 429,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '600' },
      }));
    }
    // Nur ein ECHTER Versuch zählt: Ohne Kopfzeile hat niemand etwas geraten,
    // das ist bloß der erste Aufruf, bevor der Browser fragt.
    if (passwort !== null) merkeFehlversuch(schluessel);
  }

  const kopf: Record<string, string> = {
    'Content-Type': 'text/html; charset=utf-8',
    // Nichts davon gehört in einen Zwischenspeicher.
    'Cache-Control': 'no-store',
  };
  // Nur wer wirklich hierher wollte, wird nach dem Passwort gefragt.
  if (istSeitenaufruf(request)) {
    kopf['WWW-Authenticate'] = 'Basic realm="MDC Turnierverwaltung", charset="UTF-8"';
  }

  return withSecurityHeaders(new NextResponse(abweisungsSeite(ansetzen), { status: 401, headers: kopf }));
}

function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Frame-Options', 'SAMEORIGIN');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return res;
}

export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase().split(':')[0];
  const { pathname, search } = request.nextUrl;

  // ── Eigenständige MDC-Seite (mdc-ranking.de) ──
  // Dieses Projekt kennt nur die MDC. Die Seiten liegen im Code unter
  // `app/mdc`, sollen aber ohne Präfix erreichbar sein — also wird jeder
  // Aufruf intern dorthin umgeschrieben. Von der MDU-Seite ist hier nichts
  // erreichbar, weil auch `/tabellen` in `/mdc/tabellen` läuft und dort ins
  // Leere greift.
  if (MDC_STANDALONE) {
    // Wer die alte Adresse mit Präfix aufruft (alte Verweise, Lesezeichen),
    // wird auf die kurze Form geschickt — eine Adresse je Seite.
    if (pathname === '/mdc' || pathname.startsWith('/mdc/')) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.slice('/mdc'.length) || '/';
      return withSecurityHeaders(NextResponse.redirect(url, 308));
    }
    // Verwaltung: vor dem Umschreiben prüfen. Die Abfrage gilt auch für die
    // Formularsendungen der Upload-Seite — die laufen über dieselbe Adresse.
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      const abweisung = mdcAdminGuard(request, pathname);
      if (abweisung) return abweisung;
    }
    const url = request.nextUrl.clone();
    url.pathname = `/mdc${pathname === '/' ? '' : pathname}`;
    return withSecurityHeaders(NextResponse.rewrite(url));
  }

  // Zweitdomain → Hauptdomain (dauerhaft, Pfad/Query beibehalten).
  if (REDIRECT_HOSTS.has(host)) {
    const dest = new URL(pathname + search, CANONICAL_ORIGIN);
    return withSecurityHeaders(NextResponse.redirect(dest, 308));
  }

  // ── Munich Darts Challenge (`/mdc`) ──
  // Eigenständiges Projekt: Weder der Coming-Soon-Schalter der MDU noch ihr
  // Anmelde-Guard dürfen dort greifen. Sonst würde ein MDU-Wartungsmodus die
  // MDC gleich mit abschalten — und `/mdc/admin` fiele unter den Guard für
  // `/admin`, obwohl es damit nichts zu tun hat.
  // Die Sicherheits-Header bekommt die MDC weiterhin; die gelten für jede
  // Seite, die von hier ausgeliefert wird.
  if (pathname === '/mdc' || pathname.startsWith('/mdc/')) {
    // Nach dem Umzug wohnt die MDC unter mdc-ranking.de. Dann führt die alte
    // Adresse dauerhaft dorthin, statt dieselben Seiten zweimal auszuliefern.
    if (MDC_MOVED) {
      const ziel = new URL((pathname.slice('/mdc'.length) || '/') + search, MDC_ORIGIN);
      return withSecurityHeaders(NextResponse.redirect(ziel, 308));
    }
    // Solange die MDC hier noch ausgeliefert wird, gilt für ihre Verwaltung
    // dieselbe Abfrage wie auf der eigenen Domain.
    if (pathname === '/mdc/admin' || pathname.startsWith('/mdc/admin/')) {
      const abweisung = mdcAdminGuard(request, pathname);
      if (abweisung) return abweisung;
    }
    return withSecurityHeaders(NextResponse.next());
  }

  // ── Coming-Soon-/Wartungsmodus (lib/site-config.ts) ──
  // Bei aktivem COMING_SOON wird JEDER Aufruf auf die Holding-Seite
  // umgeschrieben. Ausnahme: eine Vorschau-Sitzung (Cookie), damit man sich
  // nicht selbst aussperrt. Vorschau an/aus per `?vorschau=<KEY>` / `?vorschau=aus`.
  if (COMING_SOON) {
    const vorschau = request.nextUrl.searchParams.get('vorschau');

    // Vorschau beenden → Cookie löschen, sauber ohne Query weiterleiten.
    if (vorschau === 'aus') {
      const url = request.nextUrl.clone();
      url.searchParams.delete('vorschau');
      const res = NextResponse.redirect(url);
      res.cookies.set(PREVIEW_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' });
      return withSecurityHeaders(res);
    }
    // Vorschau aktivieren → Cookie setzen, sauber ohne Query weiterleiten.
    if (vorschau === PREVIEW_KEY) {
      const url = request.nextUrl.clone();
      url.searchParams.delete('vorschau');
      const res = NextResponse.redirect(url);
      res.cookies.set(PREVIEW_COOKIE, '1', { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
      return withSecurityHeaders(res);
    }

    const hasPreview = request.cookies.get(PREVIEW_COOKIE)?.value === '1';
    // Ohne Vorschau: alles auf die Holding-Seite (kein Loop auf /coming-soon selbst).
    if (!hasPreview && pathname !== '/coming-soon') {
      const url = request.nextUrl.clone();
      url.pathname = '/coming-soon';
      url.search = '';
      return withSecurityHeaders(NextResponse.rewrite(url));
    }
    // mit Vorschau-Cookie: normal weiter (fällt in den Auth-Guard unten).
  }

  const isProtected = PROTECTED_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'));
  const hasSession = request.cookies.has('mdu-auth') || request.cookies.has(SESSION_COOKIE_PREFIX + '0');
  if (isProtected && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return withSecurityHeaders(NextResponse.redirect(url));
  }

  const res = NextResponse.next();
  restampSession(request, res);
  return withSecurityHeaders(res);
}

export const config = {
  // Auf allen Seiten laufen (für die Header), außer Next-Interna und statischen
  // Assets — dort sind weder Guard noch Header nötig.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:webp|png|jpg|jpeg|svg|ico|txt|xml|mp4)$).*)'],
};
