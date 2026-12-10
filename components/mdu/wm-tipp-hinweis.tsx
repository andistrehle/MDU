// Startseite: Hinweis auf den WM-Tipp (Betreiber 10.12.2026, Freischaltung). Steht bis zum Ende der WM (WM_ENDE).
import Link from 'next/link';

const WM_ENDE = new Date('2027-01-05T00:00:00+01:00');

export function WmTippHinweis() {
  if (new Date() >= WM_ENDE) return null;
  return (
    <div style={{ maxWidth: 1200, margin: '12px auto 0', padding: '0 16px' }}>
      <Link href="/wm-tipp" style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 12, textDecoration: 'none',
        background: 'var(--th-bg-card)', border: '1.5px solid var(--th-accent)', fontFamily: 'var(--font-manrope)', color: 'var(--th-text-body)',
      }}>
        <span aria-hidden style={{ fontSize: 24 }}>🎯</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', color: 'var(--th-text-strong)', fontSize: 15 }}>WM-Tipp der MDU</strong>
          <span style={{ fontSize: 13 }}>Tipp jedes Spiel der Darts-WM – wer wird WM-Tippkönig? Mit deinem MDU-Konto, kostenlos.</span>
        </span>
        <span style={{ fontWeight: 800, color: 'var(--th-accent)', whiteSpace: 'nowrap', fontSize: 13.5 }}>Mittippen ›</span>
      </Link>
    </div>
  );
}
