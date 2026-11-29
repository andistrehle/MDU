'use client';

// ============================================================
// Reiter „Bericht“ · „Spielbogen“ auf /spielbericht/<heim>--<gast>
// (Betreiber, 29.11.2026: Bericht vorn). Sprünge #spiel-<nr> (Spielerprofil)
// und #bogen öffnen den Spielbogen. Die Ligaleitung bearbeitet hier direkt:
// ✎ Bearbeiten · Neu schreiben · Ausblenden (/api/begegnung-bericht).
// ============================================================

import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth/auth-context';
import { hasMinRole } from '@/lib/auth/roles';
import { supabase } from '@/lib/supabase/client';
import { renderRich, ueberschrift } from './rich-text';

export interface EinzelBerichtDaten { titel: string; inhalt: string[]; quelle?: string; ausgeblendet?: boolean }

type Reiter = 'bericht' | 'bogen';

export function BerichtReiter({ matchKey, bericht, bogen }: { matchKey: string; bericht: EinzelBerichtDaten | null; bogen: ReactNode }) {
  const { user } = useAuth();
  const admin = hasMinRole(user, 'league_admin');
  const [lokal, setLokal] = useState<EinzelBerichtDaten | null | undefined>(undefined); // undefined = Stand der Seite
  const sichtbar = lokal === undefined ? bericht : lokal && !lokal.ausgeblendet ? lokal : null;
  const [reiter, setReiter] = useState<Reiter>('bericht');

  useEffect(() => {
    const pruefe = () => { const h = window.location.hash; if (h === '#bogen' || h.startsWith('#spiel-')) setReiter('bogen'); };
    pruefe();
    window.addEventListener('hashchange', pruefe);
    return () => window.removeEventListener('hashchange', pruefe);
  }, []);
  // Nach dem Umschalten auf den Bogen noch zur Partie springen (#spiel-<nr>).
  useEffect(() => {
    if (reiter !== 'bogen') return;
    const h = window.location.hash;
    if (h.startsWith('#spiel-')) document.getElementById(h.slice(1))?.scrollIntoView({ block: 'center' });
  }, [reiter]);

  const waehle = (r: Reiter) => {
    setReiter(r);
    try { history.replaceState(null, '', r === 'bogen' ? '#bogen' : window.location.pathname + window.location.search); } catch { /* egal */ }
  };

  const zeigeReiter = !!sichtbar;
  return (
    <>
      <style>{CSS}</style>
      {admin && <Verwaltung matchKey={matchKey} start={bericht} onNeu={setLokal} />}
      {zeigeReiter && (
        <div className="eb-reiter" role="tablist">
          <button role="tab" aria-selected={reiter === 'bericht'} className={reiter === 'bericht' ? 'an' : ''} onClick={() => waehle('bericht')}>Bericht</button>
          <button role="tab" aria-selected={reiter === 'bogen'} className={reiter === 'bogen' ? 'an' : ''} onClick={() => waehle('bogen')}>Spielbogen</button>
        </div>
      )}
      {zeigeReiter && reiter === 'bericht' && <BerichtText b={sichtbar!} onBogen={() => waehle('bogen')} />}
      <div style={{ display: zeigeReiter && reiter === 'bericht' ? 'none' : undefined }}>{bogen}</div>
    </>
  );
}

function BerichtText({ b, onBogen }: { b: EinzelBerichtDaten; onBogen: () => void }) {
  return (
    <article className="eb-text">
      <h2 className="eb-titel">{b.titel}</h2>
      {b.inhalt.map((p, i) => {
        const u = ueberschrift(p);
        return u ? <h3 key={i} className="eb-zw">{u}</h3> : <p key={i}>{renderRich(p)}</p>;
      })}
      <p className="eb-hinweis">
        Automatisch aus dem Spielbericht erstellt.{' '}
        <button type="button" onClick={onBogen}>Zum Spielbogen →</button>
      </p>
    </article>
  );
}

async function aufruf(method: 'GET' | 'POST', key: string, body?: object): Promise<{ bericht?: EinzelBerichtDaten | null; error?: string }> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  if (!token) return { error: 'Bitte neu anmelden.' };
  const r = await fetch(method === 'GET' ? `/api/begegnung-bericht?key=${encodeURIComponent(key)}` : '/api/begegnung-bericht', {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify({ key, ...body }) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { error: j.error || 'Hat nicht geklappt.' };
}

const alsText = (inhalt: string[]) => inhalt.join('\n\n');
const ausText = (t: string) => t.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);

function Verwaltung({ matchKey, start, onNeu }: { matchKey: string; start: EinzelBerichtDaten | null; onNeu: (b: EinzelBerichtDaten | null) => void }) {
  const [b, setB] = useState<EinzelBerichtDaten | null>(start);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [titel, setTitel] = useState(''), [text, setText] = useState('');
  const [laeuft, setLaeuft] = useState<string | null>(null), [fehler, setFehler] = useState<string | null>(null);

  // Echten Stand holen (die Seite kennt ausgeblendete Berichte nicht).
  useEffect(() => { void aufruf('GET', matchKey).then(r => { if (!r.error) setB(r.bericht ?? null); }); }, [matchKey]);

  const los = async (aktion: string, extra: object = {}, nachricht = 'Speichern …') => {
    setLaeuft(nachricht); setFehler(null);
    const r = await aufruf('POST', matchKey, { aktion, ...extra });
    setLaeuft(null);
    if (r.error) { setFehler(r.error); return; }
    const neu = r.bericht && r.bericht.titel ? r.bericht : null;
    setB(neu); onNeu(neu); setBearbeiten(false);
  };

  const quelle = b?.quelle === 'hand' ? 'von Hand bearbeitet' : b?.quelle === 'vorlage' ? 'Vorlage (Claude war nicht erreichbar)' : b ? 'von Claude geschrieben' : null;
  return (
    <div className="eb-admin">
      <div className="eb-admin-kopf">
        <strong>Ligaleitung · Einzelbericht:</strong>{' '}
        {b ? <>{quelle}{b.ausgeblendet && <span className="eb-aus"> · ausgeblendet</span>}</> : 'noch keiner'}
      </div>
      {!bearbeiten && (
        <div className="eb-knoepfe">
          {b && <button onClick={() => { setTitel(b.titel); setText(alsText(b.inhalt)); setBearbeiten(true); }} disabled={!!laeuft}>✎ Bearbeiten</button>}
          <button disabled={!!laeuft} onClick={() => {
            if (b?.quelle === 'hand' && !confirm('Deine Änderungen gehen verloren. Neu schreiben lassen?')) return;
            void los('neu', {}, 'Claude schreibt … (bis zu einer Minute)');
          }}>{b ? 'Neu schreiben' : 'Jetzt schreiben'}</button>
          {b && <button disabled={!!laeuft} onClick={() => void los(b.ausgeblendet ? 'einblenden' : 'ausblenden')}>{b.ausgeblendet ? 'Einblenden' : 'Ausblenden'}</button>}
        </div>
      )}
      {bearbeiten && (
        <div className="eb-form">
          <label>Überschrift<input value={titel} onChange={e => setTitel(e.target.value)} maxLength={140} /></label>
          <label>Text <span className="eb-klein">(Absätze mit Leerzeile trennen · „## Überschrift“ als Zwischenüberschrift · **fett**)</span>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={16} />
          </label>
          <div className="eb-knoepfe">
            <button disabled={!!laeuft} onClick={() => void los('speichern', { titel, inhalt: ausText(text) })}>Speichern</button>
            <button disabled={!!laeuft} onClick={() => setBearbeiten(false)}>Abbrechen</button>
          </div>
          <div className="eb-klein">Von Hand bearbeitete Berichte schreibt das System bei späteren Änderungen am Spielbericht nicht mehr neu.</div>
        </div>
      )}
      {laeuft && <div className="eb-klein">{laeuft}</div>}
      {fehler && <div className="eb-fehler">{fehler}</div>}
    </div>
  );
}

const CSS = `
.eb-reiter{display:flex;gap:6px;margin:22px 0 4px;border-bottom:1px solid var(--th-line-8)}
.eb-reiter button{font-family:var(--font-saira-condensed);font-weight:800;font-size:16px;text-transform:uppercase;letter-spacing:.06em;background:none;border:0;border-bottom:3px solid transparent;padding:8px 14px;color:var(--th-text-muted);cursor:pointer;margin-bottom:-1px}
.eb-reiter button.an{color:var(--th-text-strong);border-bottom-color:var(--th-accent)}
.eb-text{max-width:720px;font-size:15.5px;line-height:1.65;color:var(--th-text-body,var(--th-text-strong))}
.eb-titel{font-family:var(--font-saira-condensed);font-weight:900;font-size:26px;line-height:1.15;margin:18px 0 10px}
.eb-zw{font-family:var(--font-saira-condensed);font-weight:800;font-size:17px;text-transform:uppercase;letter-spacing:.05em;margin:22px 0 6px;color:var(--th-text-strong)}
.eb-text p{margin:0 0 12px}
.eb-hinweis{font-size:12.5px;color:var(--th-text-muted);margin-top:20px!important}
.eb-hinweis button{background:none;border:0;padding:0;color:var(--th-accent);font-weight:700;cursor:pointer;font-size:inherit}
.eb-admin{margin-top:18px;border:1px dashed var(--th-line-12,var(--th-line-8));border-radius:10px;padding:10px 12px;font-size:13px;background:var(--th-bg-card)}
.eb-aus{color:#B42318;font-weight:700}
.eb-knoepfe{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.eb-knoepfe button{font:inherit;font-weight:700;border:1px solid var(--th-line-12,var(--th-line-8));background:var(--th-bg-page);color:var(--th-text-strong);border-radius:8px;padding:6px 12px;cursor:pointer}
.eb-knoepfe button:disabled{opacity:.5}
.eb-form{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.eb-form label{display:flex;flex-direction:column;gap:4px;font-weight:700}
.eb-form input,.eb-form textarea{font:inherit;font-weight:400;font-size:14px;border:1px solid var(--th-line-12,var(--th-line-8));border-radius:8px;padding:8px;background:var(--th-bg-page);color:var(--th-text-strong);width:100%;box-sizing:border-box}
.eb-klein{font-size:12px;font-weight:400;color:var(--th-text-muted);margin-top:6px}
.eb-fehler{color:#B42318;font-weight:700;margin-top:6px}
`;
