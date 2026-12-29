// ============================================================
// Bazis-Bot: Ankunfts-Umfrage in die WhatsApp-Gruppe (Betreiber, 23.10.2026)
// ============================================================
// INOFFIZIELL: meldet sich wie WhatsApp Web als „verknüpftes Gerät“ an
// (Bibliothek baileys). WhatsApp erlaubt das nicht — die Nummer kann gesperrt
// werden. Vom Betreiber bewusst so gewählt.
//
// Läuft in GitHub Actions (.github/workflows/bazis-umfrage.yml), nie auf Vercel.
// Das Repo ist ÖFFENTLICH, Protokolle auch: Deshalb wird hier nichts über die
// Gruppe, ihre Mitglieder oder die Nummer ausgegeben, und die Anmeldung liegt
// nur VERSCHLÜSSELT (AES-256-GCM, Schlüssel WA_SCHLUESSEL) im Cache der Actions.
//
//   node bot.mjs anmelden   → Kopplungscode ausgeben, Gerät verknüpfen, Gruppe prüfen
//   node bot.mjs anmelden-qr → stattdessen QR-Code ins Protokoll (zweites Gerät zum Anzeigen nötig)
//   node bot.mjs anmelden-lokal → AUF DEM EIGENEN RECHNER: QR-Code im Terminal scannen, danach
//      steht die verschlüsselte Anmeldung in WA_SITZUNG.txt → als GitHub-Geheimnis WA_SITZUNG
//      eintragen. Nötig, weil WhatsApp das Koppeln von GitHub-Rechnern (Rechenzentrum) ablehnte.
//   node bot.mjs umfrage    → heute Spieltag + ab 11 Uhr + noch nicht gepostet → posten
//   node bot.mjs test       → Umfrage fürs nächste Spiel an dich selbst („Du“-Chat)
//   node bot.mjs live       → LIVE-TICKER (Betreiber, 12.11.2026): läuft während des Bazis-Spiels, fragt
//      jede Minute /api/live ab und schreibt nach JEDEM neuen Spielergebnis eine Nachricht in die
//      Gruppe WA_GRUPPE_LIVE (eigene Gruppe, NICHT die Umfrage-Gruppe), zum Schluss den Endstand.
//      Ohne Bazis-Spiel heute oder ohne WA_GRUPPE_LIVE: meldet sich gar nicht erst an.
//   node bot.mjs live-test  → dasselbe, aber an dich selbst („Du“-Chat)
//   node bot.mjs signal-anmelden / signal-test → Live-Ticker zusätzlich per Signal an EINE Person (signal.mjs)
//   node bot.mjs spiegel    → Gruppe WA_GRUPPE_SPIEGEL nach Signal spiegeln (+ zitierte Antworten zurück), alle 15 Min.
// Umfrage-Inhalt: umfrage.json (erzeugt von umfrage.ts, im Workflow davor).
// ENV: WA_SCHLUESSEL, WA_GRUPPE (genauer Gruppenname), WA_NUMMER (nur fürs Anmelden)
// ============================================================

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, { BufferJSON, Browsers, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion, useMultiFileAuthState as authAusOrdner, delay, downloadMediaMessage } from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { signalAnmelden, signalAntworten, signalLaden, signalSenden, signalSpeichern, signalUmfrage } from './signal.mjs';

const HIER = dirname(fileURLToPath(import.meta.url));
const SITZUNG = join(HIER, 'sitzung', 'sitzung.enc');
const AUTH = join(HIER, '.auth');
const modus = process.argv[2] || 'umfrage';
const SCHLUESSEL = process.env.WA_SCHLUESSEL || '';

// Das Protokoll ist ÖFFENTLICH. Die Krypto-Bibliothek unter baileys schreibt beim Schließen einer
// Chat-Sitzung deren Schlüssel per console.log heraus („Closing session: SessionEntry …“, 13.11.2026
// gesehen). Deshalb geht NUR unsere eigene Ausgabe ins Protokoll — alles andere wird verschluckt.
const roh = { log: console.log.bind(console), error: console.error.bind(console) };
for (const k of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir']) console[k] = () => {};
const sag = (t) => roh.log(`[bazis-bot] ${t}`);
const sagRoh = (t) => roh.log(t);
const heute = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const stundeBerlin = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

// ── Sitzung ver-/entschlüsseln (Inhalt: alle Dateien des Auth-Ordners + Merker) ──
function schluessel(salz) { return scryptSync(SCHLUESSEL, salz, 32); }
function sitzungLaden() {
  rmSync(AUTH, { recursive: true, force: true }); mkdirSync(AUTH, { recursive: true });
  // Noch nichts im Cache, aber lokal angemeldet (Geheimnis WA_SITZUNG) → das ist der Anfang.
  if (!existsSync(SITZUNG) && process.env.WA_SITZUNG) {
    mkdirSync(dirname(SITZUNG), { recursive: true });
    writeFileSync(SITZUNG, Buffer.from(process.env.WA_SITZUNG.trim(), 'base64'));
  }
  if (!existsSync(SITZUNG)) return { gepostet: [] };
  const roh = readFileSync(SITZUNG);
  const salz = roh.subarray(0, 16), iv = roh.subarray(16, 28), tag = roh.subarray(28, 44), daten = roh.subarray(44);
  const d = createDecipheriv('aes-256-gcm', schluessel(salz), iv); d.setAuthTag(tag);
  const inhalt = JSON.parse(Buffer.concat([d.update(daten), d.final()]).toString('utf8'));
  for (const [name, text] of Object.entries(inhalt.dateien)) writeFileSync(join(AUTH, name), text);
  return inhalt.merker ?? { gepostet: [] };
}
function sitzungSpeichern(merker, nur = null) {
  const dateien = {};
  for (const name of readdirSync(AUTH)) if (!nur || nur.includes(name)) dateien[name] = readFileSync(join(AUTH, name), 'utf8');
  const salz = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', schluessel(salz), iv);
  const daten = Buffer.concat([c.update(JSON.stringify({ dateien, merker }), 'utf8'), c.final()]);
  mkdirSync(dirname(SITZUNG), { recursive: true });
  writeFileSync(SITZUNG, Buffer.concat([salz, iv, c.getAuthTag(), daten]));
}

// ── Gesendete Nachrichten für Wiederholungs-Anfragen (Betreiber 05.12.2026) ──
// Kann ein Empfänger (auch das eigene Handy) eine Nachricht nicht entschlüsseln, zeigt WhatsApp
// „Warte auf diese Nachricht“ und bittet den Absender, sie neu zu verschlüsseln. Das geht nur, solange
// der Bot verbunden ist UND die Nachricht noch kennt (getMessage) — vorher beendete er sich 5 s nach
// dem Senden und kannte nichts. Jetzt: jede gesendete Nachricht merken (auch im Merker, damit ein
// späterer Lauf noch antworten kann) und nach dem Senden länger verbunden bleiben.
const gesendet = new Map();
function gesendetLaden(merker) {
  for (const [id, m] of Object.entries(merker.gesendet || {})) {
    try { gesendet.set(id, JSON.parse(m, BufferJSON.reviver)); } catch { /* kaputt → weglassen */ }
  }
}
function gesendetMerken(merker) {
  merker.gesendet = Object.fromEntries([...gesendet].slice(-30).map(([id, m]) => [id, JSON.stringify(m, BufferJSON.replacer)]));
}
const wiederholZaehler = (() => { const m = new Map(); return { get: k => m.get(k), set: (k, v) => { m.set(k, v); }, del: k => { m.delete(k); }, flushAll: () => m.clear() }; })();
let wiederholt = 0;

// ── Verbinden (mit Neustart nach dem Koppeln, Code 515) ──
async function verbinden({ koppeln = false, qr = false } = {}) {
  const { state, saveCreds } = await authAusOrdner(AUTH);
  // Version zuerst direkt bei WhatsApp Web abfragen (01.12.2026: WhatsApp lehnte die Angabe aus dem
  // Baileys-Repo mit 405 „Connection Failure“ ab, weil die dort noch veraltet war). Notfalls fest über
  // das Geheimnis/ENV WA_WEB_VERSION („2.3000.1234567890“), sonst die Angabe aus dem Baileys-Repo.
  const fest = (process.env.WA_WEB_VERSION || '').split('.').map(Number);
  const { version } = fest.length === 3 && fest.every(n => n > 0) ? { version: fest }
    : await fetchLatestWaWebVersion().then(r => (r.isLatest ? r : Promise.reject(r.error)))
      .catch(() => fetchLatestBaileysVersion()).catch(() => ({ version: undefined }));
  sag(`WhatsApp-Web-Version: ${version ? version.join('.') : 'Vorgabe'}`);
  let codeAngefordert = false;
  for (let versuch = 0; versuch < 4; versuch++) {
    const sock = makeWASocket({
      version, auth: state, browser: Browsers.macOS('Chrome'), logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false, syncFullHistory: false,
      msgRetryCounterCache: wiederholZaehler,
      getMessage: async (key) => { const m = key?.id ? gesendet.get(key.id) : undefined; if (m) wiederholt++; return m; },
    });
    const senden0 = sock.sendMessage.bind(sock);
    sock.sendMessage = async (...a) => { const r = await senden0(...a); if (r?.key?.id && r.message) gesendet.set(r.key.id, r.message); return r; };
    sock.ev.on('creds.update', saveCreds);
    // Spiegel: Gruppen-Nachrichten einsammeln, sobald die Verbindung steht (auch nachgeholte).
    sock.ev.on('messaging-history.set', ({ messages, syncType }) => {
      spiegelZahl.verlauf = (spiegelZahl.verlauf || 0) + 1; spiegelZahl.verlaufTyp = syncType;
      for (const m of messages || []) { spiegelZahl.verlaufNachrichten = (spiegelZahl.verlaufNachrichten || 0) + 1; if (m?.key?.remoteJid?.endsWith('@g.us')) spiegelSammler.push(m); }
    });
    sock.ev.on('messages.update', (u) => { spiegelZahl.updates = (spiegelZahl.updates || 0) + (u?.length || 0); });
    sock.ev.on('messages.upsert', ({ messages, type }) => {
      spiegelZahl.ereignisse++; spiegelZahl.typen[type] = (spiegelZahl.typen[type] || 0) + 1;
      for (const m of messages || []) { spiegelZahl.nachrichten++; if (m?.key?.remoteJid?.endsWith('@g.us')) spiegelSammler.push(m); }
    });
    // QR-Weg (Modus „anmelden-qr“): QR-Code ins Protokoll, mit dem Handy abscannen.
    if (qr) sock.ev.on('connection.update', async (u) => {
      if (!u.qr) return;
      sag('Neuer QR-Code (gilt ca. 20 Sekunden) – WhatsApp → Verknüpfte Geräte → Gerät hinzufügen → scannen:');
      sagRoh(await QRCode.toString(u.qr, { type: 'terminal', small: true }));
    });
    // Kopplungscode nur EINMAL anfordern: Ein neuer Code macht den alten ungültig.
    // Angefordert wird erst, wenn der Server bereit ist (erstes „qr“-Ereignis).
    if (koppeln && !state.creds.registered && !codeAngefordert) {
      codeAngefordert = true;
      let nummer = (process.env.WA_NUMMER || '').replace(/\D/g, '');
      if (nummer.startsWith('00')) nummer = nummer.slice(2);
      if (nummer.startsWith('0')) nummer = '49' + nummer.slice(1);
      if (nummer.length < 10) throw new Error('WA_NUMMER fehlt oder ist zu kurz (Geheimnis in GitHub, z. B. 4917612345678).');
      await new Promise((bereit) => {
        const uhr = setTimeout(bereit, 10_000);
        sock.ev.on('connection.update', (u) => { if (u.qr) { clearTimeout(uhr); bereit(); } });
      });
      const code = await sock.requestPairingCode(nummer);
      sag('──────────────────────────────────────────');
      sag(`KOPPLUNGSCODE:  ${code.slice(0, 4)}-${code.slice(4)}`);
      sag('WhatsApp → Einstellungen → Verknüpfte Geräte → Gerät hinzufügen →');
      sag('„Stattdessen mit Telefonnummer verknüpfen“ → Code eingeben. Du hast ca. 3 Minuten.');
      sag('──────────────────────────────────────────');
    }
    const ergebnis = await new Promise((fertig) => {
      const uhr = setTimeout(() => fertig('zeit'), koppeln || qr ? 4 * 60_000 : 60_000);
      sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
        if (connection === 'open') { clearTimeout(uhr); fertig('offen'); }
        if (connection === 'close') {
          clearTimeout(uhr);
          const code = lastDisconnect?.error?.output?.statusCode;
          // Nur Code + Kurztext ins Protokoll (Repo ist öffentlich — keine Nummer, keine Gruppe).
          sag(`Verbindung geschlossen – Code ${code ?? '?'} (${String(lastDisconnect?.error?.message ?? '').slice(0, 80)})`);
          fertig(code === DisconnectReason.loggedOut ? 'abgemeldet' : code === 403 ? 'gesperrt' : 'neu');
        }
      });
    });
    if (ergebnis === 'offen') return sock;
    if (ergebnis === 'gesperrt') throw new Error('WhatsApp verweigert die Verbindung (403) – Nummer bzw. Gerät gesperrt?');
    if (ergebnis === 'abgemeldet') throw new Error('WhatsApp hat das Gerät abgemeldet – bitte neu anmelden (Modus „anmelden“).');
    if (ergebnis === 'zeit') throw new Error(koppeln ? 'Kein Kopplungscode eingegeben (Zeit abgelaufen).' : 'Verbindung kam nicht zustande.');
    sock.end(undefined);
    await delay(2000);
  }
  throw new Error('Verbindung nach mehreren Versuchen nicht möglich.');
}

async function gruppeFinden(sock) {
  const name = (process.env.WA_GRUPPE || '').trim();
  if (!name) throw new Error('WA_GRUPPE fehlt (genauer Name der WhatsApp-Gruppe als GitHub-Geheimnis).');
  const gruppen = Object.values(await sock.groupFetchAllParticipating());
  const treffer = gruppen.filter(g => (g.subject || '').trim() === name);
  if (treffer.length !== 1) throw new Error(treffer.length ? 'Mehrere Gruppen mit diesem Namen.' : 'Gruppe nicht gefunden – Name in WA_GRUPPE genau so wie in WhatsApp?');
  return treffer[0].id;
}

async function gruppeNachName(sock, name) {
  const gruppen = Object.values(await sock.groupFetchAllParticipating());
  const treffer = gruppen.filter(g => (g.subject || '').trim() === name);
  if (treffer.length !== 1) throw new Error(treffer.length ? 'Mehrere Gruppen mit diesem Namen (Live).' : 'Live-Gruppe nicht gefunden – Name in WA_GRUPPE_LIVE genau so wie in WhatsApp?');
  return treffer[0].id;
}

// ── Live-Ticker ──────────────────────────────────────────────
const TEAM = 'freibad-bazis';
const SITE = 'https://www.mdudarts.de';
const tickerHolen = async () => {
  const r = await fetch(`${SITE}/api/live`, { headers: { 'cache-control': 'no-cache' } });
  if (!r.ok) throw new Error(`Ticker antwortet ${r.status}`);
  const d = await r.json();
  return (d.spiele || []).find(s => s.home === TEAM || s.away === TEAM) || null;
};
const namen = (l) => (l && l.length ? l.join(' / ') : '?');
// Highlights (Betreiber 13.11.2026): an die Meldung des Spiels, in dem sie passiert sind (Zuordnung macht
// /api/live: letztes Spiel der Person mit Ergebnis). Später eingetragene kommen als Nachtrag zu diesem Spiel.
const hlKurz = (h) => h.typ === '180' || h.typ === '171' ? `🎯 ${h.wert > 1 ? `${h.wert}× ` : ''}${h.typ}`
  : h.typ === 'high_finish' ? `💥 High Finish ${h.wert}` : `⚡ Short Leg ${h.wert} Darts`;
const hlZeilen = (liste) => liste.map(h => `${hlKurz(h)} – ${h.name || '?'}`).join('\n');
const spielText = (s, g, heim, gast) =>
  `🎯 Spiel ${g.nr}${g.doppel ? ' · Doppel' : ''}\n${namen(g.heim)} ${g.legsHeim}:${g.legsGast} ${namen(g.gast)}\n➡️ ${s.homeName} ${heim}:${gast} ${s.awayName}`;

// Startnachricht (Betreiber, 13.11.2026): Lokal, Gegner, Anwurf + alle Zusagen aus dem Team Manager
// (egal, wer am Ende spielt). Die Namen holt der Bot über /api/live/aufgebot, das nur diesem
// Workflow antwortet (GitHub-OIDC-Ausweis, `permissions: id-token: write`).
async function oidcToken() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, tok = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !tok) return null;
  const r = await fetch(`${url}&audience=mdudarts`, { headers: { authorization: `Bearer ${tok}` } });
  return r.ok ? (await r.json()).value : null;
}
async function mitAusweis(pfad, key, was) {
  try {
    const t = await oidcToken();
    if (!t) { sag(`Kein GitHub-Ausweis – ${was} entfällt.`); return null; }
    const r = await fetch(`${SITE}/api/live/${pfad}?team=${TEAM}&spiel=${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${t}` } });
    if (!r.ok) { sag(`${pfad} antwortet ${r.status} – ${was} entfällt.`); return null; }
    return await r.json();
  } catch { sag(`${pfad} nicht erreichbar – ${was} entfällt.`); return null; }
}
const aufgebotHolen = (key) => mitAusweis('aufgebot', key, 'Liste der Zusagen');
/** Minuten bis „uhrzeit“ (Berliner Zeit, heute); null ohne Uhrzeit. */
function minutenBis(uhrzeit) {
  if (!uhrzeit) return null;
  const [h, m] = uhrzeit.split(':').map(Number);
  const teile = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return h * 60 + m - (Number(teile.hour) * 60 + Number(teile.minute));
}
function startText(s, a) {
  const team = a?.team || (s.home === TEAM ? s.homeName : s.awayName);
  const gegner = a?.gegner || (s.home === TEAM ? s.awayName : s.homeName);
  const lokal = a?.lokal ? ` aus dem ${a.lokal}` : '';
  const uhr = a?.uhrzeit || s.uhrzeit;
  const zeilen = [`🔴 Heute live${lokal} 🍻`, '', `⚔️ ${team} gg. ${gegner}`, ''];
  if (uhr) zeilen.push(`⏰ Anwurf ist um ${uhr} Uhr`);
  if (a) zeilen.push('', '🎯 Heute an der Scheibe:', ...(a.zugesagt?.length ? a.zugesagt.map(n => `▪️ ${n}`) : ['(noch keine Zusagen)']));
  zeilen.push('', 'Gute Unterhaltung und good Darts 🎯🔥');
  return zeilen.join('\n');
}
/** Frühestens 30 Minuten vor Anwurf starten (Berliner Zeit); ohne Uhrzeit sofort. */
async function wartenBisStart(uhrzeit) {
  const bis = minutenBis(uhrzeit);
  if (bis === null) return;
  const warte = bis - 30;
  if (warte > 0 && warte < 6 * 60) { sag(`Warte ${warte} Min. bis 30 Min. vor Anwurf.`); await delay(warte * 60_000); }
}

async function liveLauf(ziel) {
  const ende = Date.now() + 5 * 3600_000;
  let s = await tickerHolen().catch(() => null);
  if (!s) { sag('Heute kein Spiel der Bazis im Ticker – nichts zu tun.'); return null; }
  const merkerKey = `live:${s.key}`;
  return { s, merkerKey, ende, ziel };
}

function umfrageLesen() {
  const pfad = join(HIER, 'umfrage.json');
  if (!existsSync(pfad)) return null;
  return JSON.parse(readFileSync(pfad, 'utf8') || 'null');
}

let signalAktiv = false;

// ── Spiegel: WhatsApp-Gruppe → Signal (Betreiber 13.11.2026, Test über GitHub) ──
// Alles aus der Gruppe WA_GRUPPE_SPIEGEL (genauer Name) geht per Signal an SIGNAL_EMPFAENGER — ein
// Mitglied ohne WhatsApp: Text mit Absender, Bilder, Sprachnachrichten, Umfragen (als Text). Antwortet
// er in Signal mit ZITAT auf eine weitergeleitete Nachricht, landet die Antwort als Antwort darauf in der
// Gruppe („Name (Signal): …“, von deiner Nummer). Alles andere, was er dir schreibt, bleibt bei Signal.
// Läuft in JEDEM Modus mit WhatsApp-Verbindung (sonst verbrauchte z. B. der Live-Lauf die Nachrichten),
// dazu der Workflow bazis-spiegel.yml alle 15 Min. Erste Runde: nur Nachrichten ab jetzt.
// Datenschutz: Die Gruppe weiß Bescheid (Betreiber).
const SPIEGEL = (process.env.WA_GRUPPE_SPIEGEL || '').trim();
const spiegelSammler = [];
// Nur ANZAHLEN fürs (öffentliche) Protokoll, nie Inhalte oder Namen.
const spiegelZahl = { ereignisse: 0, typen: {}, nachrichten: 0, gruppe: 0, alt: 0, bekannt: 0, leer: 0, stub: {} };
let spiegelGruppe = null; // { jid, name }

const textVon = (msg) => msg?.conversation || msg?.extendedTextMessage?.text || '';
function inhalt(m) {
  let msg = m.message || {};
  if (msg.ephemeralMessage) msg = msg.ephemeralMessage.message || {};
  if (msg.viewOnceMessageV2) msg = msg.viewOnceMessageV2.message || {};
  if (msg.documentWithCaptionMessage) msg = msg.documentWithCaptionMessage.message || {};
  return msg;
}

async function spiegelBereit(sock, merker) {
  if (!SPIEGEL || !signalAktiv) return false;
  if (spiegelGruppe) return true;
  try {
    const jid = await gruppeNachName(sock, SPIEGEL);
    spiegelGruppe = { jid, name: SPIEGEL };
    if (!merker.spiegelSeit) merker.spiegelSeit = Math.floor(Date.now() / 1000); // nichts von früher nachschicken
    return true;
  } catch (e) { sag(`Spiegel: ${e.message.replace('Live-Gruppe', 'Gruppe').replace('WA_GRUPPE_LIVE', 'WA_GRUPPE_SPIEGEL')}`); return false; }
}

/** Gesammeltes weiterleiten + zitierende Antworten aus Signal in die Gruppe stellen. */
async function spiegelLeeren(sock, merker) {
  if (!(await spiegelBereit(sock, merker))) return;
  const { jid, name: gruppe } = spiegelGruppe;
  const ids = new Set(merker.spiegelIds || []);
  const karte = merker.spiegelKarte || {}; // Signal-Zeitstempel → WhatsApp-Nachricht (für Antworten)
  const ich = sock.user?.name || 'Ich';
  let n = 0;
  while (spiegelSammler.length) {
    const m = spiegelSammler.shift();
    if (m.key.remoteJid !== jid || !m.key.id) continue;
    spiegelZahl.gruppe++;
    if (ids.has(m.key.id)) { spiegelZahl.bekannt++; continue; }
    const zeit = Number(m.messageTimestamp?.toNumber ? m.messageTimestamp.toNumber() : m.messageTimestamp || 0);
    if (zeit && zeit < (merker.spiegelSeit || 0)) { spiegelZahl.alt++; continue; }
    if (!m.message) { spiegelZahl.leer++; const st = String(m.messageStubType ?? '-'); spiegelZahl.stub[st] = (spiegelZahl.stub[st] || 0) + 1; continue; }
    ids.add(m.key.id);
    const msg = inhalt(m);
    const wer = m.key.fromMe ? ich : (m.pushName || 'Jemand');
    const kopf = `💬 Nachricht aus ${gruppe}\n${wer} schreibt:`;
    let ts = null;
    try {
      const text = textVon(msg);
      const umfrage = msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3;
      if (text) ts = await signalSenden(`${kopf}\n${text}`);
      else if (umfrage) ts = await signalSenden(`${kopf}\n📊 Umfrage: ${umfrage.name}\n${(umfrage.options || []).map(o => `▫️ ${o.optionName}`).join('\n')}\n(Abstimmen geht nur in WhatsApp)`);
      else if (msg.imageMessage || msg.audioMessage) {
        const bild = !!msg.imageMessage;
        const buf = await downloadMediaMessage({ ...m, message: msg }, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
        const datei = join(HIER, `.spiegel-${m.key.id}.${bild ? 'jpg' : 'ogg'}`);
        writeFileSync(datei, buf);
        const unter = bild ? (msg.imageMessage.caption ? `\n${msg.imageMessage.caption}` : '\n📷 Bild') : '\n🎤 Sprachnachricht';
        ts = await signalSenden(`${kopf}${unter}`, { dateien: [datei] });
        rmSync(datei, { force: true });
      } else if (msg.videoMessage) ts = await signalSenden(`${kopf}\n🎥 Video${msg.videoMessage.caption ? `: ${msg.videoMessage.caption}` : ''} (nur in WhatsApp)`);
      else if (msg.documentMessage) ts = await signalSenden(`${kopf}\n📎 Datei: ${msg.documentMessage.fileName || ''} (nur in WhatsApp)`);
      else { spiegelZahl.andere = (spiegelZahl.andere || 0) + 1; spiegelZahl.arten = [...new Set([...(spiegelZahl.arten || []), ...Object.keys(msg)])].slice(0, 12); continue; } // Reaktionen, Abstimmungen, Sticker, Systemmeldungen
    } catch (e) { sag(`Spiegel: eine Nachricht nicht weitergeleitet (${e.message}).`); continue; }
    if (ts) karte[ts] = { id: m.key.id, participant: m.key.participant || null, fromMe: !!m.key.fromMe, text: (textVon(msg) || '…').slice(0, 200) };
    n++;
    await delay(800);
  }
  // Antworten aus Signal (nur mit Zitat auf eine weitergeleitete Nachricht)
  let a = 0;
  for (const r of signalAntworten()) {
    const ziel = karte[r.zitat];
    if (!ziel || !r.text.trim()) continue;
    const zitiert = { key: { remoteJid: jid, id: ziel.id, participant: ziel.participant || undefined, fromMe: ziel.fromMe }, message: { conversation: ziel.text } };
    const raus = await sock.sendMessage(jid, { text: `${r.name || 'Signal'} (Signal): ${r.text}` }, { quoted: zitiert });
    if (raus?.key?.id) ids.add(raus.key.id); // eigene Antwort nicht zurückspiegeln
    a++;
    await delay(800);
  }
  merker.spiegelIds = [...ids].slice(-500);
  merker.spiegelKarte = Object.fromEntries(Object.entries(karte).slice(-300));
  const z = spiegelZahl;
  sag(`Spiegel: ${n} weitergeleitet, ${a} Antwort(en) in die Gruppe. [Ereignisse ${z.ereignisse} ${JSON.stringify(z.typen)}, Nachrichten ${z.nachrichten}, aus der Gruppe ${z.gruppe}, bekannt ${z.bekannt}, alt ${z.alt}, leer ${z.leer} ${JSON.stringify(z.stub)}, andere ${z.andere || 0} ${JSON.stringify(z.arten || [])}, Verlauf ${z.verlauf || 0}/${z.verlaufNachrichten || 0} (${z.verlaufTyp ?? '-'}), Updates ${z.updates || 0}]`);
}

async function main() {
  if (!SCHLUESSEL || SCHLUESSEL.length < 16) {
    sag('Nicht eingerichtet (Geheimnis WA_SCHLUESSEL fehlt oder ist kürzer als 16 Zeichen) – nichts zu tun.');
    return;
  }
  // Signal (Betreiber, 13.11.2026): eigene Modi, ohne WhatsApp-Anmeldung.
  if (modus === 'signal-anmelden') {
    // QR-Code per WhatsApp an dich selbst — WhatsApp-Anmeldung wie bei den anderen Modi.
    const m = sitzungLaden();
    if (!existsSync(join(AUTH, 'creds.json'))) throw new Error('WhatsApp nicht angemeldet – der QR-Code für Signal geht über WhatsApp an dich.');
    const sock = await verbinden();
    try {
      const ich = sock.user.id.replace(/:\d+@/, '@');
      await signalAnmelden(async (link, versuch) => {
        const bild = await QRCode.toBuffer(link, { width: 640, margin: 2 });
        await sock.sendMessage(ich, { image: bild, caption: `🔗 Signal verknüpfen (Code ${versuch}/4, gilt ca. 2 Min.)\nSignal → Einstellungen → Verknüpfte Geräte → + → diesen Code scannen.` });
      });
      await sock.sendMessage(ich, { text: '✅ Signal ist verknüpft – der Live-Ticker geht ab jetzt auch per Signal raus.' });
      await delay(3000);
    } finally { sock.end(undefined); await delay(1000); sitzungSpeichern(m); rmSync(AUTH, { recursive: true, force: true }); }
    return;
  }
  if (modus === 'signal-test') {
    if (!signalLaden()) throw new Error('Signal nicht bereit – SIGNAL_EMPFAENGER gesetzt und „signal-anmelden“ gelaufen?');
    await signalSenden('[TEST] MDU Live-Bot ✓ – so kommt der Live-Ticker bei Signal an.', { anMich: true });
    signalSpeichern();
    sag('Signal-Test an dich selbst geschickt ✓ (Chat „Notiz an mich“).');
    return;
  }
  // Umfrage NUR per Signal (Test, Betreiber 13.11.2026) — WhatsApp bleibt unberührt.
  if (modus === 'signal-umfrage') {
    const u = umfrageLesen();
    if (!u) { sag('Heute kein Spiel mit fester Uhrzeit – nichts zu tun.'); return; }
    if (!signalLaden()) throw new Error('Signal nicht bereit – SIGNAL_EMPFAENGER gesetzt und „signal-anmelden“ gelaufen?');
    const ok = await signalUmfrage(u.name, u.optionen);
    signalSpeichern();
    if (!ok) throw new Error('Signal-Umfrage nicht verschickt.');
    sag(`Signal-Umfrage für ${u.datum} (${u.uhrzeit} Uhr) verschickt ✓`);
    return;
  }
  if (modus === 'spiegel' && !SPIEGEL) { sag('WA_GRUPPE_SPIEGEL fehlt – Spiegel nicht eingerichtet, nichts zu tun.'); return; }
  const merker = sitzungLaden();
  gesendetLaden(merker);
  if (SPIEGEL && !modus.startsWith('anmelden')) signalAktiv = signalLaden();
  if (modus === 'spiegel' && !signalAktiv) throw new Error('Signal nicht bereit – Spiegel braucht SIGNAL_EMPFAENGER + „signal-anmelden“.');

  if (modus === 'umfrage') {
    const u = umfrageLesen();
    if (!u || u.datum !== heute()) { sag('Heute kein Spiel mit fester Uhrzeit – nichts zu tun.'); return; }
    if (stundeBerlin() < 11) { sag('Noch vor 11 Uhr – der nächste Lauf postet.'); return; }
    if (merker.gepostet.includes(u.datum)) { sag('Umfrage für heute ist schon in der Gruppe.'); return; }
  }
  // Freie Umfrage von Hand (Betreiber 13.12.2026, z. B. Ausweichtermine fürs Nachholspiel): Frage + Antworten
  // kommen über die Workflow-Eingaben (FREI_FRAGE, FREI_OPTIONEN durch „;“ getrennt), Ziel ist WA_GRUPPE.
  const freiFrage = (process.env.FREI_FRAGE || '').trim();
  const freiOptionen = (process.env.FREI_OPTIONEN || '').split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  if (modus === 'frei-umfrage' && (!freiFrage || freiOptionen.length < 2 || freiOptionen.length > 12)) {
    throw new Error('Freie Umfrage braucht eine Frage und 2–12 Antworten (durch „;“ getrennt).');
  }
  let live = null;
  if (modus === 'live' || modus === 'live-test') {
    const gruppeName = (process.env.WA_GRUPPE_LIVE || '').trim();
    if (modus === 'live' && !gruppeName) { sag('WA_GRUPPE_LIVE fehlt – Live-Ticker nicht eingerichtet, nichts zu tun.'); return; }
    live = await liveLauf(gruppeName);
    if (!live) return;
    if (modus === 'live' && (merker.liveFertig || []).includes(live.merkerKey)) { sag('Live-Ticker für dieses Spiel ist schon abgeschlossen.'); return; }
    // Warten VOR dem Anmelden (13.11.2026: 75 Min. mit offener, ungenutzter Verbindung → WhatsApp trennte, „Connection Closed“).
    if (modus === 'live' && !(merker.liveStart || []).includes(live.merkerKey)) {
      // Zu früh gestartet (11.12.2026: GitHub startete den Abendlauf vom Vortag erst um 10:26 Uhr — die
      // Startnachricht für das 20-Uhr-Spiel ging sofort raus, weil das Warten nur bis 6 h reichte): mehr als
      // 3 h vor Anwurf nichts tun, die Abendläufe (18:47/19:17 UTC) übernehmen.
      const bis = minutenBis(live.s.uhrzeit);
      if (bis !== null && bis - 30 > 180) { sag(`Noch ${bis} Min. bis Anwurf – zu früh, der Abendlauf übernimmt.`); return; }
      await wartenBisStart(live.s.uhrzeit);
      live.ende = Date.now() + 4 * 3600_000; // Job-Grenze 320 Min.: Wartezeit + Spiel müssen hineinpassen
      live.s = (await tickerHolen().catch(() => null)) || live.s;
    }
  }
  if (!modus.startsWith('anmelden') && !existsSync(join(AUTH, 'creds.json'))) {
    throw new Error('Noch nicht angemeldet – Workflow zuerst einmal mit Modus „anmelden“ starten (Standard ist „test“).');
  }

  let sock = await verbinden({ koppeln: modus === 'anmelden', qr: modus === 'anmelden-qr' || modus === 'anmelden-lokal' });
  try {
    if (modus.startsWith('anmelden')) {
      await gruppeFinden(sock);
      sag('Angemeldet ✓ – Gruppe gefunden ✓. Ab jetzt postet der Bot an jedem Spieltag um 11 Uhr.');
    } else if (live) {
      const an = modus === 'live' ? await gruppeNachName(sock, live.ziel) : sock.user.id.replace(/:\d+@/, '@');
      const vor = modus === 'live-test' ? '[TEST] ' : '';
      const gepostet = new Set((merker.liveSpiele || {})[live.merkerKey] || []);
      const link = `${SITE}/live?spiel=${encodeURIComponent(live.s.key)}`;
      // Parallel an EINE Person per Signal, falls eingerichtet (sonst tut signalSenden nichts).
      signalAktiv = signalLaden();
      // WhatsApp trennt lange Verbindungen gelegentlich (13.11.2026 nach ~53 Min.: „Connection Closed“) —
      // dann neu verbinden und noch einmal senden, statt den ganzen Live-Lauf zu verlieren.
      const senden = async (text) => {
        try { await sock.sendMessage(an, { text: vor + text }); }
        catch (e) {
          sag(`Senden gescheitert (${e.message}) – verbinde neu.`);
          try { sock.end(undefined); } catch { /* schon zu */ }
          await delay(3000);
          sock = await verbinden();
          await sock.sendMessage(an, { text: vor + text });
          sag('Neu verbunden ✓');
        }
        if (signalAktiv) await signalSenden(vor + text, { anMich: modus === 'live-test' }).catch(() => {});
        await delay(1500);
      };
      // Tage, an denen die Startnachricht schon von Hand/zu früh rausging (11.12.2026: verspäteter Lauf um 10:26,
      // Betreiber: „die Aufstellung soll er nicht nochmal schicken“) — Ergebnisse laufen normal.
      const START_SCHON_GESENDET = ['2026-12-11'];
      if (modus === 'live' && START_SCHON_GESENDET.includes(heute())) merker.liveStart = [...new Set([...(merker.liveStart || []), live.merkerKey])];
      if (!gepostet.size && !(merker.liveStart || []).includes(live.merkerKey)) {
        await senden(startText(live.s, await aufgebotHolen(live.s.key)));
        if (modus === 'live') merker.liveStart = [...(merker.liveStart || []), live.merkerKey].slice(-60);
      }
      // Vorbericht (Betreiber, 13.11.2026): genau zwischen Startnachricht und Anwurf, spätestens vor dem ersten Spiel.
      const bisAnwurf = minutenBis(live.s.uhrzeit);
      const vorberichtAb = Date.now() + Math.max(0, Math.floor((bisAnwurf ?? 0) / 2)) * 60_000;
      let vorberichtDa = modus === 'live-test' ? false : (merker.liveVorbericht || []).includes(live.merkerKey);
      const vorberichtSenden = async () => {
        vorberichtDa = true;
        const v = await mitAusweis('vorbericht', live.s.key, 'Vorbericht');
        if (v?.text) { await senden(v.text); sag(`Vorbericht gepostet ✓ (${v.quelle})`); }
        if (modus === 'live') merker.liveVorbericht = [...(merker.liveVorbericht || []), live.merkerKey].slice(-60);
      };
      const hlGemeldet = new Set((merker.liveHighlights || {})[live.merkerKey] || []);
      let s = live.s;
      while (Date.now() < live.ende) {
        // Neue Spiele in Reihenfolge melden, mit dem Stand NACH diesem Spiel (aus allen bis dahin gemeldeten).
        const bekannt = [...s.spiele].sort((a, b) => a.nr - b.nr);
        if (!vorberichtDa && !gepostet.size && (Date.now() >= vorberichtAb || bekannt.some(g => !gepostet.has(g.nr)))) await vorberichtSenden();
        const hlNeu = (s.highlights || []).filter(h => !hlGemeldet.has(h.id));
        for (const g of bekannt) {
          if (gepostet.has(g.nr)) continue;
          gepostet.add(g.nr);
          const bis = bekannt.filter(x => gepostet.has(x.nr));
          const heim = bis.filter(x => x.legsHeim > x.legsGast).length, gast = bis.filter(x => x.legsGast > x.legsHeim).length;
          const dazu = hlNeu.filter(h => h.spiel === g.nr);
          dazu.forEach(h => hlGemeldet.add(h.id));
          await senden(spielText(s, g, heim, gast) + (dazu.length ? `\n${hlZeilen(dazu)}` : ''));
        }
        // Nachtrag: Highlight zu einem schon gemeldeten Spiel (später eingetragen)
        const nach = hlNeu.filter(h => !hlGemeldet.has(h.id) && h.spiel != null && gepostet.has(h.spiel));
        for (const nr of [...new Set(nach.map(h => h.spiel))].sort((a, b) => a - b)) {
          const teil = nach.filter(h => h.spiel === nr);
          teil.forEach(h => hlGemeldet.add(h.id));
          await senden(`🔥 Nachtrag Spiel ${nr}\n${hlZeilen(teil)}`);
        }
        merker.liveSpiele = { ...(merker.liveSpiele || {}), [live.merkerKey]: [...gepostet] };
        merker.liveHighlights = { ...(merker.liveHighlights || {}), [live.merkerKey]: [...hlGemeldet].slice(-200) };
        if (s.status === 'beendet') {
          const rest = (s.highlights || []).filter(h => !hlGemeldet.has(h.id));
          rest.forEach(h => hlGemeldet.add(h.id));
          await senden(`🏁 Endstand: ${s.homeName} ${s.standHeim}:${s.standGast} ${s.awayName}${rest.length ? `\n${hlZeilen(rest)}` : ''}\n${SITE}/spielbericht/${live.s.key.replace('|', '--')}`);
          if (modus === 'live') merker.liveFertig = [...(merker.liveFertig || []), live.merkerKey].slice(-60);
          sag('Endstand gemeldet ✓');
          break;
        }
        if (modus === 'live-test' && gepostet.size) { sag('Test: bisherige Ergebnisse geschickt ✓'); break; }
        await spiegelLeeren(sock, merker).catch((e) => sag(`Spiegel: ${e.message}`));
        await delay(60_000);
        s = (await tickerHolen().catch(() => null)) || s;
      }
      sag(`Live-Ticker: ${gepostet.size} Spiele gemeldet.`);
    } else if (modus === 'spiegel') {
      // Verpasste Nachrichten liefert WhatsApp erst nach ~1 Minute nach (Test 13.11.2026: 38 „append“-Pakete).
      // Deshalb mindestens 75 s warten, dann bis 20 s Ruhe ist, höchstens 4 Min.
      const mithoeren = Number(process.env.SPIEGEL_MINUTEN || 0);
      if (mithoeren > 0) { sag(`Spiegel: höre ${mithoeren} Min. mit – jetzt eine Nachricht in die Gruppe schreiben.`); await delay(mithoeren * 60_000); }
      const bis = Date.now() + 240_000;
      await delay(75_000);
      let zuletzt = -1, ruhigSeit = Date.now();
      while (Date.now() < bis) {
        if (spiegelZahl.nachrichten !== zuletzt) { zuletzt = spiegelZahl.nachrichten; ruhigSeit = Date.now(); }
        if (Date.now() - ruhigSeit > 20_000) break;
        await delay(3000);
      }
    } else if (modus === 'frei-umfrage') {
      const gruppe = await gruppeFinden(sock);
      const raus = await sock.sendMessage(gruppe, { poll: { name: freiFrage, values: freiOptionen, selectableCount: 0 } });
      if (raus?.key?.id) merker.spiegelIds = [...(merker.spiegelIds || []), raus.key.id].slice(-500);
      sag(`Freie Umfrage mit ${freiOptionen.length} Antworten gepostet ✓`);
      await delay(120_000); // wie oben: Geräte, die nicht entschlüsseln konnten, fordern neu an
    } else if (modus === 'test') {
      const u = umfrageLesen();
      if (!u) throw new Error('Kein kommendes Spiel mit fester Uhrzeit gefunden.');
      await gruppeFinden(sock);
      const ich = sock.user.id.replace(/:\d+@/, '@');
      await sock.sendMessage(ich, { poll: { name: `[TEST] ${u.name}`, values: u.optionen, selectableCount: 0 } });
      sag('Test-Umfrage an dich selbst geschickt ✓ (Chat „Du“/„Ich“ in WhatsApp). Gruppe gefunden ✓.');
    } else {
      const u = umfrageLesen();
      const gruppe = await gruppeFinden(sock);
      const raus = await sock.sendMessage(gruppe, { poll: { name: u.name, values: u.optionen, selectableCount: 0 } });
      if (raus?.key?.id) merker.spiegelIds = [...(merker.spiegelIds || []), raus.key.id].slice(-500); // geht schon direkt an Signal
      merker.gepostet = [...merker.gepostet, u.datum].slice(-60);
      sag(`Umfrage für ${u.datum} (${u.uhrzeit} Uhr) gepostet ✓`);
      // Parallel per Signal an EINE Person (Betreiber 13.11.2026), falls eingerichtet; Fehler bremsen nichts.
      signalAktiv = signalLaden();
      if (signalAktiv && await signalUmfrage(u.name, u.optionen).catch(() => false)) sag('Umfrage auch per Signal verschickt ✓');
      // Verbunden bleiben, damit Geräte, die die Umfrage nicht entschlüsseln konnten, sie neu anfordern können.
      await delay(120_000);
    }
    await delay(5000); // Nachricht rausschicken, Schlüssel speichern lassen
    if (wiederholt) sag(`${wiederholt} Wiederholungs-Anfrage(n) beantwortet ✓`);
    // Zuletzt: was bis hierher aus der Gruppe kam, weiterleiten (sonst wäre es abgeholt, aber nicht gespiegelt).
    if (!modus.startsWith('anmelden')) await spiegelLeeren(sock, merker).catch((e) => sag(`Spiegel: ${e.message}`));
  } finally {
    if (signalAktiv) signalSpeichern();
    sock.end(undefined);
    await delay(1000);
    gesendetMerken(merker);
    sitzungSpeichern(merker);
    if (modus === 'anmelden-lokal' && existsSync(join(AUTH, 'creds.json'))) {
      // Für das GitHub-Geheimnis (max. 48 KB) nur die Zugangsdaten — der Rest entsteht neu.
      sitzungSpeichern(merker, ['creds.json']);
      writeFileSync(join(HIER, 'WA_SITZUNG.txt'), readFileSync(SITZUNG).toString('base64'));
      rmSync(dirname(SITZUNG), { recursive: true, force: true });
      sag('Fertig ✓  Die Datei WA_SITZUNG.txt (in diesem Ordner) mit dem Editor öffnen, den');
      sag('ganzen Inhalt kopieren und in GitHub als Geheimnis „WA_SITZUNG“ eintragen. Danach die Datei löschen.');
    }
    rmSync(AUTH, { recursive: true, force: true });
  }
}

// Signal-Stand IMMER sichern, auch wenn main() vorzeitig endet (10.12.2026: der Live-Lauf holte beim Start die
// Signal-Nachrichten ab — darunter eine zitierende Antwort für die Gruppe —, endete mit „Heute kein Spiel“ VOR dem
// try/finally und verwarf sie samt Signal-Schlüsselstand). Doppelt sichern schadet nicht (DATEN ist danach weg).
const signalSichern = () => { if (signalAktiv) { try { signalSpeichern(); } catch (e) { roh.error(`[bazis-bot] Signal nicht gesichert: ${e.message}`); } } };
main().then(() => { signalSichern(); process.exit(0); }).catch((e) => { signalSichern(); roh.error(`[bazis-bot] FEHLER: ${e.message}`); process.exit(1); });
