'use client';
// Startseite: Karte zum WM-Tipp (Betreiber 10.12.2026). Steht bis zum Ende der WM (WM_ENDE).
// Seit 21.12.2026 (Betreiber) NUR bei denen, die mittippen: eingeloggt und mindestens ein Tipp
// (Spiel oder Vorab). Alle anderen sehen die Karte nicht mehr — die WM läuft längst.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { supabase } from '@/lib/supabase/client';

const WM_ENDE = new Date('2027-01-05T00:00:00+01:00');
/** gemerkt je Konto auf dem Gerät, damit die Karte beim nächsten Besuch ohne Abfrage sofort da ist */
const MERKER = 'mdu-wm-tipper';

export function WmTippHinweis() {
  const { user } = useAuth();
  /** Konto, von dem feststeht, dass es mittippt */
  const [tipper, setTipper] = useState<string | null>(null);

  useEffect(() => {
    const db = supabase;
    if (!user || !db || new Date() >= WM_ENDE) return;
    let weg = false;
    (async () => {
      let ja = false;
      try { ja = localStorage.getItem(MERKER) === user.id; } catch { /* ohne Speicher */ }
      if (!ja) {
        const [t, v] = await Promise.all([
          db.from('wm_tipps').select('spiel_id').eq('user_id', user.id).limit(1),
          db.from('wm_vorab').select('user_id').eq('user_id', user.id).limit(1),
        ]);
        ja = (t.data?.length ?? 0) + (v.data?.length ?? 0) > 0;
        if (ja) try { localStorage.setItem(MERKER, user.id); } catch { /* ohne Speicher */ }
      }
      if (ja && !weg) setTipper(user.id);
    })();
    return () => { weg = true; };
  }, [user]);

  if (!user || tipper !== user.id || new Date() >= WM_ENDE) return null;
  return (
    <div style={{ maxWidth: 1200, margin: '12px auto 0', padding: '0 16px' }}>
      <Link href="/wm-tipp" style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 12, textDecoration: 'none',
        background: 'var(--th-bg-card)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', color: 'var(--th-text-body)',
      }}>
        <span aria-hidden style={{ fontSize: 24 }}>🎯</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', color: 'var(--th-text-strong)', fontSize: 15 }}>WM-Tipp der MDU</strong>
          <span style={{ fontSize: 13 }}>Deine Tipps, die Tippübersicht und die Rangliste zur Darts-WM.</span>
        </span>
        <span style={{ fontWeight: 800, color: 'var(--th-accent)', whiteSpace: 'nowrap', fontSize: 13.5 }}>Zum WM-Tipp ›</span>
      </Link>
    </div>
  );
}
