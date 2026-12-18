// ============================================================
// Team Manager als Premium — Preise, Zahlungswege, Sichtbarkeit
// ============================================================
//
// Vom Betreiber festgelegt (17.10.2026):
//   • Verkäufer: der Betreiber privat/gewerblich (NICHT die MDU) → vor dem
//     Start Impressum-Angabe, Abo-Bedingungen + Widerruf, Datenschutz-Absatz
//     (Rechtstexte nur auf Anweisung, anwaltlich prüfen).
//   • Preis je Team: Saisonpass 49 € ODER 8,99 € im Monat (monatlich einzeln;
//     bis 27.10.2026 waren es 7,99 €).
//     Weihnachtsangebot 18.12.2026–06.01.2027: Saisonpass 39,99 € (ANGEBOT).
//   • 14 Tage gratis testen, je Team einmal, startet beim ersten Klick.
//   • Bezahlen (Betreiber, 29.10.2026, OHNE Stripe): PayPal / Kreditkarte über
//     den PayPal-Knopf → sofort frei (lib/server/paypal.ts, Webhook);
//     Überweisung → TC meldet, Betreiber schaltet unter Admin → Premium frei.
//     Alles in lib/server/premium.ts, Tabellen aus Migration 0063.
//   • NOCH NICHT ÖFFENTLICH: Upgrade-Seite und Admin-Ansicht sieht nur der
//     Super-Admin als Vorschau (PREMIUM_OEFFENTLICH = false). Knöpfe tun dort
//     nichts. Bis zum Start bleibt die Freischaltung in lib/features.ts.
// ============================================================

import { hasRole, type UserProfile } from '@/lib/auth/roles';

/** Erst auf true, wenn Zahlungsdaten (IBAN, PayPal), Rechtstexte und Migration 0063 stehen. */
export const PREMIUM_OEFFENTLICH = true;

/** Vorschau sehen: bis zum Start nur der Super-Admin. */
export const premiumVorschau = (user: Pick<UserProfile, 'role'> | null | undefined) =>
  !!user && hasRole(user as UserProfile, 'super_admin');

export const TESTTAGE = 14;

/** Vorstellungsvideo (Betreiber, 06.11.2026) — Kaufseite, News-Beitrag, Startseiten-Banner. */
export const TM_VIDEO = { src: '/videos/mdu-team-manager.mp4', poster: '/videos/mdu-team-manager.jpg' };
/** Start-Laufband auf der Startseite: ab Start 7 Tage, Tipp führt zum News-Beitrag mit Video. */
export const TM_START = { datum: '2026-11-06', tage: 7, newsId: 'team-manager-ist-da' };

/** Saisonpass gilt bis (Betreiber, 29.10.2026: bis Ende Mai, nicht bis zum letzten Spielwochenende). */
export const SAISONPASS_BIS = '2027-05-31';

/** Weihnachtsangebot (Betreiber 18.12.2026, Klick-Umfrage): Saisonpass 39,99 € statt 49 € bis EINSCHLIESSLICH
 *  06.01.2027 (Berliner Datum), danach von selbst wieder der Normalpreis. Monatspreis unverändert. */
export const SAISON_NORMAL_CENTS = 4900;
export const ANGEBOT = { cents: 3999, bis: '2027-01-06', bisText: '06.01.2027', name: 'Weihnachtsangebot' };

const berlinTag = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d);
/** Läuft das Angebot an diesem Zeitpunkt noch? */
export const angebotAktiv = (jetzt: Date = new Date()) => berlinTag(jetzt) <= ANGEBOT.bis;
/** Was der Saisonpass an diesem Zeitpunkt kostet. */
export const saisonCents = (jetzt: Date = new Date()) => (angebotAktiv(jetzt) ? ANGEBOT.cents : SAISON_NORMAL_CENTS);
/** Darf eine PayPal-Zahlung über diesen Betrag den Saisonpass freischalten? Der Angebotspreis gilt noch einen Tag
 *  nach dem Ende — die Bestellung wird VOR dem Bezahlen angelegt, und wer um Mitternacht zahlt, soll nicht scheitern. */
export const saisonBetragOk = (cents: number, jetzt: Date = new Date()) =>
  cents === saisonCents(jetzt) || (cents === ANGEBOT.cents && angebotAktiv(new Date(jetzt.getTime() - 24 * 3600 * 1000)));
/** Preisangabe für STATISCHE Texte (FAQ, Bedingungen, Umfrage-Auswertung): stimmt auch dann noch, wenn die Seite
 *  nach dem Ende des Angebots nicht neu gebaut wurde. */
export const saisonPreisText = (jetzt: Date = new Date()) =>
  angebotAktiv(jetzt)
    ? `${euroText(ANGEBOT.cents)} (${ANGEBOT.name} bis ${ANGEBOT.bisText}, danach ${euroText(SAISON_NORMAL_CENTS)})`
    : euroText(SAISON_NORMAL_CENTS);

export const PREISE = {
  // cents rechnet bei JEDEM Zugriff (Angebot läuft von selbst aus) — nicht in eine Konstante auf Modulebene kopieren.
  saison: { get cents(): number { return saisonCents(); }, name: 'Saisonpass', zeile: 'einmal pro Saison', hinweis: 'gilt bis 31.05.2027' },
  monat: { cents: 899, name: 'Monatlich', zeile: 'pro Monat', hinweis: 'jeden Monat neu, jederzeit beendbar' },
} as const;
export type PremiumModell = keyof typeof PREISE;

/** Zahlungswege (Betreiber, 17.10.2026). IBAN folgt noch — bis dahin Platzhalter. Keine Barzahlung. */
const UEBERWEISUNG = { inhaber: 'Andreas Strehle', iban: 'DE59 7002 0270 0664 6096 14' };

/** Steuerhinweis an jedem Preis (Betreiber, 05.11.2026: Kleinunternehmer). */
export const STEUER_HINWEIS = 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.';

/** Anbieter (Verkäufer) des Team Managers — der Betreiber, nicht die MDU (Betreiber, 17.10.2026). */
export const ANBIETER = { name: 'Andreas Strehle', anschrift: 'Zenettistraße 30 · 80337 München', email: 'kontakt@mdudarts.de' };
export const ZAHLUNG = {
  paypal: { aktiv: true, empfaenger: 'paypal.me/AndreasStrehle', me: 'AndreasStrehle' },
  // Überweisung erscheint erst, wenn echte Kontodaten eingetragen sind (keine Platzhalter vor Kunden).
  ueberweisung: { ...UEBERWEISUNG, aktiv: !UEBERWEISUNG.iban.startsWith('folgt') },
};

/** paypal.me-Link mit Betrag (öffnet PayPal mit vorbelegtem Betrag). */
export const paypalLink = (cents: number) => `https://www.paypal.com/paypalme/${ZAHLUNG.paypal.me}/${(cents / 100).toFixed(2)}EUR`;

export const verwendungszweck = (teamName: string, modell: PremiumModell, saisonName: string) =>
  `Team Manager ${teamName} ${modell === 'saison' ? saisonName : 'Monat'}`;

export const euroText = (cents: number) => (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

/** Was der Team Manager kann — für die Upgrade-Seite. Nur, was es wirklich gibt. */
export const LEISTUNGEN: { titel: string; text: string }[] = [
  { titel: 'Dashboard', text: 'Nächstes Spiel mit Countdown, wer dabei ist, Kasse und Aufgaben auf einen Blick.' },
  { titel: 'Zu- und Absagen', text: 'Jeder sagt mit einem Tipp zu, mit Begründung bei Absage. Du siehst sofort, wer kommt.' },
  { titel: 'Aufstellung', text: 'Aus den Zusagen H1–H8 aufstellen und in den Spielbericht übernehmen.' },
  { titel: 'Eigene Termine', text: 'Pokal, andere Ligen, Training – eintragen oder aus Excel importieren.' },
  { titel: 'Team benachrichtigen', text: 'Nachricht ans ganze Team, Offene zum Zu- oder Absagen erinnern, neue und geänderte Termine – per Glocke und Push aufs Handy.' },
  { titel: 'Teamkasse', text: 'Strafenkatalog, Beiträge, Kassenbuch und wer was offen hat.' },
  { titel: 'Gegneranalyse', text: 'Tabelle, Form, direkter Vergleich und die besten Spieler des nächsten Gegners.' },
  { titel: 'Statistik', text: 'Wer wie oft zugesagt und gespielt hat – deine Quote im Vergleich zum Team.' },
];
