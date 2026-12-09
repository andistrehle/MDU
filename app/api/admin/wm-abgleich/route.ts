// POST /api/admin/wm-abgleich — WM-Spielplan und Ergebnisse jetzt mit Sport1 abgleichen (nur Ligaleitung).
import { NextResponse } from 'next/server';
import { authenticateRequest, isAdminUser } from '@/lib/server/auth';
import { wmAbgleich } from '@/lib/server/wm-sport1';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  if (!isAdminUser(auth.user)) return NextResponse.json({ error: 'Nur für die Ligaleitung.' }, { status: 403 });
  const r = await wmAbgleich();
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
