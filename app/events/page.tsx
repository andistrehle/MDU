import type { Metadata } from 'next';
import { DesktopHeader } from '@/components/mdu/desktop-header';
import { Footer } from '@/components/mdu/footer';
import { PageBanner } from '@/components/mdu/page-banner';
import { EventListe, EventVorschlag } from '@/components/mdu/events';
import { ladeKalender, MDC_TAGE } from '@/lib/server/events';

// Turnier- und Eventkalender (Betreiber 20.12.2026, Wunsch Nr. 1 der Website-Umfrage).
// Stündlich neu (MDC-Wochenplan), nach jeder Freigabe sofort über revalidatePath in /api/events.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Turniere & Events',
  description: 'Turniere und Events in den Spielstätten der Münchner Dart Union, Termine der MDU und die Ranking-Abende der Munich Darts Challenge.',
};

export default async function EventsPage() {
  const { heute, eintraege } = await ladeKalender();
  return (
    <div style={{ background: 'var(--th-bg-page)', color: 'var(--th-text-strong)', minHeight: '100vh', position: 'relative', isolation: 'isolate' }}>
      <DesktopHeader activeHref="/mehr" />
      <PageBanner eyebrow="Münchner Dart Union" title="Turniere & Events" boardRight="max(20px, calc(50vw - 300px))" />
      <div className="mdu-section-pad" style={{ maxWidth: 760, margin: '0 auto', padding: '28px 20px 80px' }}>
        <EventListe eintraege={eintraege} heute={heute} mdcTage={MDC_TAGE} />
        <EventVorschlag />
      </div>
      <Footer />
    </div>
  );
}
