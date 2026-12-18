import type { ReactNode } from 'react';

// Gemeinsame Auszeichnungen für News und Einzelberichte (ohne 'use client',
// damit auch Server-Komponenten sie nutzen können).

/**
 * Rendert die wenigen Auszeichnungen im Beitrag: **fett** und Links
 * [Text](/pfad) (nur Pfade auf der eigenen Seite oder https). Zeilenumbrüche
 * im Absatz bleiben stehen (Ergebnislisten im Spieltagsbericht).
 * Ein Link darf auch IN Fettschrift stehen: **[Text](/pfad)** (18.12.2026 — stand vorher als roher Text da).
 */
export function renderRich(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).map((part, i) => {
    const fett = /^\*\*([^*]+)\*\*$/.exec(part);
    if (fett) return <strong key={i} style={{ fontWeight: 800, color: 'var(--th-text-strong)' }}>{renderRich(fett[1])}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link && (link[2].startsWith('/') || link[2].startsWith('https://'))) {
      return <a key={i} href={link[2]} style={{ color: 'var(--th-accent)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }}>{link[1]}</a>;
    }
    return <span key={i}>{part}</span>;
  });
}

/** Zwischenüberschrift: ein Absatz „## Titel“. */
export const ueberschrift = (p: string) => /^##\s+(.+)$/.exec(p.trim())?.[1] ?? null;
