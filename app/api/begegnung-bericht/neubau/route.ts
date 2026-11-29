// ============================================================
// /api/begegnung-bericht/neubau — Spielbericht-Seite neu bauen (Migration 0076)
// ============================================================
// Der Einzelbericht wird im Hintergrund (`after`) geschrieben; dort greift
// revalidatePath nicht zuverlässig. Deshalb ruft lib/server/begegnung-bericht.ts
// nach dem Schreiben diese Route auf — mit dem gemeinsamen Geheimnis
// PUSH_WEBHOOK_SECRET (wie /api/cron/postfach), nur Pfade /spielbericht/….
// ============================================================

import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { timingSafeEqual } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sauber = (s: string | null | undefined) => (s ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
function geheimStimmt(roh: string | null): boolean {
  const soll = sauber(process.env.PUSH_WEBHOOK_SECRET), wert = sauber(roh);
  if (!soll || !wert) return false;
  const a = Buffer.from(wert), b = Buffer.from(soll);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!geheimStimmt(request.headers.get('x-push-secret'))) return NextResponse.json({ error: 'Kein Zugriff.' }, { status: 401 });
  const { pfad } = await request.json().catch(() => ({})) as { pfad?: unknown };
  if (typeof pfad !== 'string' || !/^\/spielbericht\/[^/?#]+$/.test(pfad)) return NextResponse.json({ error: 'Ungültiger Pfad.' }, { status: 400 });
  revalidatePath(pfad);
  return NextResponse.json({ ok: true });
}
