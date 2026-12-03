'use client';

// ============================================================
// Mein Bereich → Tablet im Lokal (Betreiber, 03.12.2026, Klick-Umfrage)
// ============================================================
// Für alle Kapitäne / Co-Captains mit Recht „Spielberichte“ (und die Ligaleitung), OHNE
// Team Manager: Tablet koppeln, Testspiel, Geräte verwalten (components/mdu/kiosk-geraete.tsx,
// /api/team/kiosk). Ablauf am Tablet: /kiosk (lib/server/kiosk.ts).
// ============================================================

import Link from 'next/link';
import { MemberShell, Notice, Muted, LoginLink } from '@/components/mdu/member-area';
import { KioskGeraete } from '@/components/mdu/kiosk-geraete';
import { useAuth } from '@/lib/auth/auth-context';
import { hasMinRole, hatTcRecht } from '@/lib/auth/roles';
import { team27 } from '@/lib/data/saison-2027';

const text: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 14, color: 'var(--th-text-body)', lineHeight: 1.6 };

export default function TabletPage() {
  const { user, loading } = useAuth();
  const teamId = user?.teamId ?? null;
  const t = teamId ? team27(teamId) : undefined;
  const darf = !!user && !!teamId && hatTcRecht(user, teamId, 'spielberichte');

  return (
    <MemberShell title="Tablet im Lokal">
      {loading ? <Muted>Lade …</Muted>
        : !user ? <Notice title="Bitte einloggen">Dieser Bereich ist nur für angemeldete Mitglieder.{' '}<LoginLink /></Notice>
        : !teamId || !t ? <Notice title="Kein Team verknüpft">Deinem Konto ist für die Saison 2026/27 kein Team zugeordnet.</Notice>
        : !darf ? <Notice title="Nur für Kapitäne">Ein Tablet einrichten können der Kapitän und ein Co-Captain mit dem Recht „Spielberichte“.</Notice>
        : (
          <>
            <div style={{ ...text, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '16px 18px', marginBottom: 18 }}>
              <b style={{ color: 'var(--th-text-strong)' }}>So geht&apos;s:</b>
              <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                <li>Unten ein Gerät anlegen – du bekommst einen achtstelligen Code (15 Minuten gültig).</li>
                <li>Am Tablet im Lokal <b>mdudarts.de/kiosk</b> öffnen und den Code eintippen. Am besten die Seite als App auf den Startbildschirm legen.</li>
                <li>Am Spieltag zeigt das Tablet von selbst euer Spiel – daheim wie auswärts, ohne Anmeldung. Jeder am Tisch kann die Ergebnisse eintragen, alles läuft live im Ticker.</li>
                <li>Nach dem letzten Spiel „Abend fertig – absenden“. Bestätigen tut dann der Gegner.</li>
              </ol>
              <div style={{ marginTop: 10, fontSize: 13, color: 'var(--th-text-muted)' }}>
                Erst mal ausprobieren? Beim Gerät gibt es „Testspiel starten“.
                {' '}Mehr in den <Link href="/faq#tablet-im-lokal" style={{ color: 'var(--th-accent)', fontWeight: 700 }}>FAQ</Link>.
              </div>
            </div>
            <KioskGeraete teamId={teamId} ligaleitung={hasMinRole(user, 'league_admin')} />
          </>
        )}
    </MemberShell>
  );
}
