'use client';

// ============================================================
// Live-Band auf JEDER Seite (Betreiber, 28.11.2026: „das Live-Ticker-Banner gerne überall, wenn ich auf der Seite
// rumklicke“). Schwebt unten über der Navigation (Handy) bzw. am unteren Rand (PC), nur wenn heute etwas läuft oder
// fertig ist — `LiveBand` entscheidet das selbst. Nicht dort, wo das Band schon im Seitenkopf steht (Startseite,
// Spielplan, Ergebnisse, Ligaseite), nicht auf /live, im Spielbericht-Formular (eigene Ticker-Leiste) und im Kiosk.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LiveBand } from './live-ticker';

const OHNE = [/^\/$/, /^\/spielplan(\/|$)/, /^\/ergebnisse(\/|$)/, /^\/ligen\//, /^\/live(\/|$)/, /^\/mein-bereich\/spielberichte/, /^\/kiosk/];

export function LiveBandGlobal() {
  const pathname = usePathname() ?? '/';
  const box = useRef<HTMLDivElement>(null);
  const [unten, setUnten] = useState(0);
  const aus = OHNE.some(r => r.test(pathname));

  // Abstand = Höhe der unteren Navigation, falls sie sichtbar ist (am PC ist sie ausgeblendet).
  useEffect(() => {
    if (aus) return;
    const messen = () => {
      const nav = document.querySelector('.mdu-bottom-nav') as HTMLElement | null;
      setUnten(nav && getComputedStyle(nav).display !== 'none' ? nav.offsetHeight : 0);
    };
    messen();
    window.addEventListener('resize', messen);
    return () => window.removeEventListener('resize', messen);
  }, [aus, pathname]);

  // Platz unten frei halten, solange das Band sichtbar ist — sonst verdeckt es das Seitenende.
  useEffect(() => {
    const el = box.current;
    if (aus || !el) return;
    const setzen = () => document.documentElement.style.setProperty('--mdu-liveband-h', `${el.offsetHeight}px`);
    const ro = new ResizeObserver(setzen);
    ro.observe(el); setzen();
    return () => { ro.disconnect(); document.documentElement.style.setProperty('--mdu-liveband-h', '0px'); };
  }, [aus]);

  if (aus) return null;
  return (
    <div ref={box} className="mdu-no-print" style={{ position: 'fixed', left: 0, right: 0, bottom: unten, zIndex: 49, boxShadow: '0 -4px 14px rgba(0,0,0,0.18)' }}>
      <LiveBand />
    </div>
  );
}
