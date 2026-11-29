// ============================================================
// Route Handler: Ergebnis-Seiten nach einem Spielbericht neu bauen
// ============================================================
//
// POST /api/match-reports/published  (Authorization: Bearer <access token>)
//
// Tabellen und Ergebnisse 2026/27 rechnen aus den Spielberichten
// (lib/server/ergebnisse-2027.ts) und sind statisch gebaut. Nach Einreichen,
// Ändern, Bestätigen oder Löschen ruft die Oberfläche diese Route auf; sie
// markiert die betroffenen Seiten. Neu gebaut wird erst beim nächsten Aufruf
// der jeweiligen Seite — kein Schwall an ISR-Schreibvorgängen.
//
// Nur für Kapitäne und Ligaleitung: Jeder Aufruf kostet beim nächsten Besuch
// einen Neubau, das soll niemand von außen auslösen können.
// ============================================================

import { NextResponse } from 'next/server';
import { ergebnisSeitenMarkieren } from '@/lib/server/ergebnis-neubau';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Danach schreibt Claude per `after` den Einzelbericht (lib/server/ergebnis-neubau.ts).
export const maxDuration = 300;

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const u = auth.user;
  if (!isAdminUser(u) && u.role !== 'team_captain' && !u.coRechte.includes('spielberichte') && !u.vertretungen.length) {
    return NextResponse.json({ error: 'Kein Zugriff.' }, { status: 403 });
  }
  ergebnisSeitenMarkieren();
  return NextResponse.json({ ok: true });
}
