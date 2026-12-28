'use client';

// ============================================================
// Admin — Spieler-Nachmeldungen prüfen (bestätigen / ablehnen)
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { AdminGuard } from '@/components/mdu/admin-guard';
import { useAuth } from '@/lib/auth/auth-context';
import { canManageLeague } from '@/lib/auth/roles';
import { team27 } from '@/lib/data/saison-2027';
import { BESTAETIGEN_AB, BESTAETIGEN_BIS, RUECKRUNDE_AB, WECHSEL_ZU, bestaetigenErlaubt, datumDe, heuteBerlin, wechselPhase, wechselVon } from '@/lib/mannschaftswechsel';
import {
  listAllNominations, reviewNomination, bekannteSpieler, updateNominationLicense, reprocessNominationSeason, NOMINATION_STATUS_LABELS, LAST_LEAGUE_LABELS,
  ladeNachmeldungHinweise, nachmeldungNeuPruefen,
  type PlayerNomination, type NominationStatus, type BekannterSpieler, type NachmeldungHinweis,
} from '@/lib/supabase/nominations';

const STATUSES: NominationStatus[] = ['pending', 'approved', 'rejected'];

/** Warum ein Wechsel gerade nicht bestätigt werden kann (Spielbedingungen 4.3). */
function wechselSperrText(): string {
  return wechselPhase(heuteBerlin()) === 'zu'
    ? WECHSEL_ZU
    : `Mannschaftswechsel: bestätigen erst ${datumDe(BESTAETIGEN_AB)}–${datumDe(BESTAETIGEN_BIS)}, spielberechtigt ab ${datumDe(RUECKRUNDE_AB)}.`;
}

export default function AdminNachmeldungenPage() {
  const { user } = useAuth();
  const canReview = canManageLeague(user);
  const [rows, setRows] = useState<PlayerNomination[] | null>(null);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [licenseEditId, setLicenseEditId] = useState<string | null>(null);
  const [licenseVal, setLicenseVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { if (canReview) listAllNominations().then(setRows); }, [canReview]);

  // Schon bekannte Spieler (Passnummer aus früherer Saison, schon im Kader) — nur für offene Nachmeldungen.
  const [bekannt, setBekannt] = useState<Map<string, BekannterSpieler>>(new Map());
  useEffect(() => { if (rows) void bekannteSpieler(rows.filter(r => r.status === 'pending')).then(setBekannt); }, [rows]);
  // Ligaübergreifende Prüfung (Migration 0091, Betreiber 28.12.2026): Hinweis je offener Nachmeldung.
  const [hinweise, setHinweise] = useState<Map<string, NachmeldungHinweis>>(new Map());
  const [hinweisFehlt, setHinweisFehlt] = useState(false);
  const [pruefeId, setPruefeId] = useState<string | null>(null);
  useEffect(() => {
    const ids = (rows ?? []).filter(r => r.status === 'pending').map(r => r.id);
    if (ids.length) void ladeNachmeldungHinweise(ids).then(h => { setHinweise(new Map(h.hinweise.map(x => [x.nomination_id, x]))); setHinweisFehlt(h.fehlt); });
  }, [rows]);
  async function neuPruefen(id: string) {
    setPruefeId(id); setMsg(null);
    const r = await nachmeldungNeuPruefen(id);
    setPruefeId(null);
    if (r.error) { setMsg(r.error); return; }
    if (r.hinweis) setHinweise(m => new Map(m).set(id, r.hinweis!));
  }
  const teamName = (id: string) => team27(id)?.name ?? id;

  const filtered = useMemo(() => (rows ?? []).filter(r => !statusFilter || r.status === statusFilter), [rows, statusFilter]);

  async function approve(id: string) {
    // Freigabe erzeugt eine vorläufige Passnummer + übernimmt den Spieler in den
    // Kader → vor dieser folgenreichen Aktion rückfragen (REV-035).
    const nom = (rows ?? []).find(n => n.id === id);
    const who = nom ? `${nom.first_name} ${nom.last_name}`.trim() : 'diesen Spieler';
    const k = bekannt.get(id);
    const von = nom && k ? wechselVon(k.kader, nom.team_id) : [];
    if (von.length && k?.treffer === 1 && wechselPhase(heuteBerlin()) !== 'frei' && !bestaetigenErlaubt(heuteBerlin())) { setMsg(wechselSperrText()); return; }
    const text = k?.license && k.treffer === 1
      ? `Er behält seine Passnummer ${k.license} und wird in den Kader übernommen.${von.length ? `\n\nMannschaftswechsel: Er steht noch im Kader von ${von.map(teamName).join(', ')} – dort danach austragen.` : ''}`
      : 'Es wird eine vorläufige Passnummer erzeugt und der Spieler in den Kader übernommen.';
    if (!window.confirm(`„${who}" freigeben?\n\n${text}`)) return;
    setBusy(true); setMsg(null);
    const { error } = await reviewNomination(id, 'approved');
    setBusy(false);
    if (error) { setMsg(error); return; }
    setRows(await listAllNominations());
  }
  async function reject(id: string) {
    if (!note.trim()) { setMsg('Bitte eine Begründung für die Ablehnung eingeben.'); return; }
    setBusy(true); setMsg(null);
    const { error } = await reviewNomination(id, 'rejected', note.trim());
    setBusy(false);
    if (error) { setMsg(error); return; }
    setRejectId(null); setNote('');
    setRows(await listAllNominations());
  }
  async function reprocess(id: string) {
    const nom = (rows ?? []).find(n => n.id === id);
    const who = nom ? `${nom.first_name} ${nom.last_name}`.trim() : 'diesen Spieler';
    if (!window.confirm(`Saison + Passnummer von „${who}" auf die aktuelle Anmelde-Saison (26/27) korrigieren?\n\nDie Passnummer wird auf „MDU 27" im richtigen Team-Block gesetzt und der Spieler in den 26/27-Kader übernommen.`)) return;
    setBusy(true); setMsg(null);
    const { error, license } = await reprocessNominationSeason(id);
    setBusy(false);
    if (error) { setMsg(error); return; }
    setMsg(`Korrigiert${license ? ` → ${license}` : ''}.`);
    setRows(await listAllNominations());
  }
  async function saveLicense(id: string) {
    setBusy(true); setMsg(null);
    const { error } = await updateNominationLicense(id, licenseVal);
    setBusy(false);
    if (error) { setMsg(error); return; }
    setLicenseEditId(null);
    setRows(await listAllNominations());
  }

  return (
    <AdminGuard title="Spieler-Nachmeldungen" subtitle="Von Teamkapitänen nachgemeldete Spieler prüfen.">
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={ctl}>
          <option value="">Alle Status</option>
          {STATUSES.map(s => <option key={s} value={s}>{NOMINATION_STATUS_LABELS[s]}</option>)}
        </select>
      </div>

      {msg && <div role="alert" style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(212,0,0,0.10)', border: '1px solid rgba(212,0,0,0.35)', fontFamily: 'var(--font-manrope)', fontSize: 13, color: '#E24B4A', marginBottom: 14, maxWidth: 620 }}>{msg}</div>}

      {rows === null ? <p style={muted}>Lade …</p>
        : filtered.length === 0 ? (
          <div style={{ background: 'var(--th-bg-card)', border: '1px dashed var(--th-line-10)', borderRadius: 14, padding: '32px 24px', maxWidth: 620, ...muted }}>
            Keine Nachmeldungen für diesen Filter.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 720 }}>
            {filtered.map(r => (
              <div key={r.id} style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 12, padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 15, color: 'var(--th-text-strong)' }}>{r.first_name} {r.last_name}</div>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', marginTop: 2 }}>
                      {r.team_name} · Letzte Liga: {r.last_league ? LAST_LEAGUE_LABELS[r.last_league] : 'Keine Angabe'} · {new Date(r.created_at).toLocaleDateString('de-DE')}
                      {r.status === 'rejected' && r.review_note ? ` · Begründung: ${r.review_note}` : ''}
                    </div>
                  </div>
                  <span style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', color: r.status === 'approved' ? 'var(--th-win)' : r.status === 'rejected' ? 'var(--th-loss)' : 'var(--th-accent)' }}>{NOMINATION_STATUS_LABELS[r.status]}</span>
                </div>

                {r.status === 'pending' && (() => {
                  const von = wechselVon(bekannt.get(r.id)?.kader ?? [], r.team_id);
                  if (!von.length || (bekannt.get(r.id)?.treffer ?? 0) !== 1) return null;
                  const phase = wechselPhase(heuteBerlin());
                  const jetzt = bestaetigenErlaubt(heuteBerlin());
                  return (
                    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: 'rgba(212,0,0,0.08)', border: '1.5px solid var(--th-loss)', fontFamily: 'var(--font-manrope)', fontSize: 13, lineHeight: 1.5, color: 'var(--th-text-body)' }}>
                      <div style={{ fontWeight: 900, fontSize: 14, color: 'var(--th-loss)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>⇄ Mannschaftswechsel</div>
                      von <strong>{von.map(teamName).join(', ')}</strong> zu <strong>{teamName(r.team_id)}</strong>
                      <br />{phase === 'frei' ? <>Außerhalb der Saison 2026/27 – nach dem Bestätigen im alten Kader austragen.</>
                        : phase === 'zu' ? <>{WECHSEL_ZU} Ablehnen.</>
                        : jetzt ? <>Jetzt bestätigen (bis <strong>{datumDe(BESTAETIGEN_BIS)}</strong>), spielberechtigt ab {datumDe(RUECKRUNDE_AB)}. Danach im Kader von {von.map(teamName).join(', ')} austragen.</>
                        : <>Vorgemerkt. Bestätigen <strong>{datumDe(BESTAETIGEN_AB)}–{datumDe(BESTAETIGEN_BIS)}</strong> (nach der Hinrunde, vor dem Rückrundenstart), spielberechtigt ab {datumDe(RUECKRUNDE_AB)} – Spielbedingungen 4.3.</>}
                    </div>
                  );
                })()}

                {r.status === 'pending' && bekannt.get(r.id) && (() => {
                  const k = bekannt.get(r.id)!;
                  const box = (farbe: string, inhalt: React.ReactNode) => (
                    <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, border: `1px solid ${farbe}`, fontFamily: 'var(--font-manrope)', fontSize: 12.5, lineHeight: 1.5, color: 'var(--th-text-body)' }}>{inhalt}</div>
                  );
                  if (k.treffer > 1) return box('var(--th-gold)', <>Es gibt <strong>{k.treffer} Spieler</strong> mit diesem Namen. Beim Bestätigen wird deshalb eine NEUE Passnummer vergeben – falls er einer davon ist, danach unter „Nummer ändern“ seine alte eintragen.</>);
                  return box(k.kader.length ? 'var(--th-loss)' : 'var(--th-win)', <>
                    Schon bekannt{k.license ? <>: Passnummer <strong style={{ fontFamily: 'var(--font-jetbrains-mono)' }}>{k.license}</strong> – wird beim Bestätigen übernommen, keine neue Nummer.</> : ' (ohne Passnummer) – beim Bestätigen wird eine Nummer vergeben.'}
                    {k.playerId && <> <a href={`/spieler/${k.playerId}`} style={{ color: 'var(--th-accent)', fontWeight: 700 }}>Profil</a></>}
                    {k.kader.includes(r.team_id) && <><br /><strong style={{ color: 'var(--th-loss)' }}>Steht schon im Kader 2026/27 von {teamName(r.team_id)}.</strong> Die Nachmeldung ist damit doppelt – Ablehnen genügt.</>}
                  </>);
                })()}

                {r.status === 'pending' && !hinweisFehlt && (() => {
                  const h = hinweise.get(r.id);
                  const fertig = !!h?.geprueft_at;
                  const laeuft = pruefeId === r.id || (!!h?.arbeit_at && !fertig);
                  return (
                    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, border: `1px solid ${h?.widerspruch ? 'var(--th-loss)' : 'var(--th-line-10)'}`, background: h?.widerspruch ? 'rgba(212,0,0,0.06)' : 'transparent', fontFamily: 'var(--font-manrope)', fontSize: 12.5, lineHeight: 1.55, color: 'var(--th-text-body)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: h?.widerspruch ? 'var(--th-loss)' : 'var(--th-text-muted)' }}>
                          {h?.widerspruch ? '⚠ Andere Ligen – Widerspruch zur Angabe' : '🔎 Andere Ligen'}
                        </strong>
                        <button onClick={() => neuPruefen(r.id)} disabled={pruefeId !== null} style={{ ...ghost, padding: '4px 10px', fontSize: 11 }}>{pruefeId === r.id ? 'Prüfe … (bis 1 Min.)' : fertig ? 'Neu prüfen' : 'Jetzt prüfen'}</button>
                      </div>
                      {!fertig && <div style={{ marginTop: 6, color: 'var(--th-text-muted)' }}>{laeuft ? 'Wird gerade geprüft …' : 'Noch nicht geprüft – läuft automatisch innerhalb der nächsten Stunde.'}</div>}
                      {fertig && h && (<>
                        {h.eigene.length > 0
                          ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{h.eigene.map((z, i) => <li key={i}>{z}</li>)}</ul>
                          : <div style={{ marginTop: 6 }}>MDU-Kader (2025/26, 2026/27) und MDC-Register: kein Treffer.</div>}
                        {h.text && <div style={{ marginTop: 8, whiteSpace: 'pre-line' }}><strong>Websuche:</strong>{' '}{h.text}</div>}
                        {h.web === 'fehler' && <div style={{ marginTop: 8, color: 'var(--th-text-muted)' }}>Die Websuche nach anderen Ligen hat nicht geklappt – wird automatisch noch einmal versucht.</div>}
                        {h.web.startsWith('teilweise') && <div style={{ marginTop: 8, color: 'var(--th-loss)' }}>Websuche unvollständig – ein Teil der Suchen wurde abgelehnt ({h.web.slice(10)}). „Neu prüfen“ versucht es noch einmal.</div>}
                        {h.web === 'ohne' && <div style={{ marginTop: 8, color: 'var(--th-text-muted)' }}>Websuche nicht eingerichtet – nur die eigenen Daten geprüft.</div>}
                        {h.quellen.length > 0 && (
                          <div style={{ marginTop: 6 }}>Quellen:{' '}
                            {h.quellen.map((q, i) => <span key={q.url}>{i > 0 && ' · '}<a href={q.url} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'var(--th-accent)' }}>{q.titel}</a></span>)}
                          </div>
                        )}
                        <div style={{ marginTop: 6, fontSize: 11, color: 'var(--th-text-muted)' }}>
                          Automatisch gesucht, bitte prüfen – Namensgleiche sind möglich, und „nichts gefunden“ heißt nicht, dass er nirgends spielt.
                          {h.geprueft_at ? ` Stand ${new Date(h.geprueft_at).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })}.` : ''}
                        </div>
                      </>)}
                    </div>
                  );
                })()}

                {r.status === 'pending' && (
                  <div style={{ marginTop: 10 }}>
                    {rejectId === r.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Begründung für die Ablehnung (Pflicht)" style={inp} />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button onClick={() => reject(r.id)} disabled={busy} style={btnRed}>Ablehnung absenden</button>
                          <button onClick={() => { setRejectId(null); setNote(''); setMsg(null); }} disabled={busy} style={ghost}>Abbrechen</button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {(() => {
                          const k = bekannt.get(r.id);
                          const gesperrt = !!k && k.treffer === 1 && wechselVon(k.kader, r.team_id).length > 0 && wechselPhase(heuteBerlin()) !== 'frei' && !bestaetigenErlaubt(heuteBerlin());
                          const zu = gesperrt && wechselPhase(heuteBerlin()) === 'zu';
                          return <button onClick={() => approve(r.id)} disabled={busy || gesperrt} title={gesperrt ? wechselSperrText() : undefined} style={{ ...btnGreen, opacity: gesperrt ? 0.45 : 1, cursor: gesperrt ? 'not-allowed' : 'pointer' }}>{!gesperrt ? 'Bestätigen' : zu ? 'Wechsel nicht mehr möglich' : `Bestätigen ab ${datumDe(BESTAETIGEN_AB)}`}</button>;
                        })()}
                        <button onClick={() => { setRejectId(r.id); setNote(''); setMsg(null); }} disabled={busy} style={btnRed}>Ablehnen</button>
                      </div>
                    )}
                  </div>
                )}

                {r.status === 'approved' && (
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)' }}>Passnummer:</span>
                    {licenseEditId === r.id ? (
                      <>
                        <input value={licenseVal} onChange={e => setLicenseVal(e.target.value)} style={{ ...ctl, padding: '7px 10px', fontSize: 13, fontFamily: 'var(--font-jetbrains-mono)', width: 150 }} />
                        <button onClick={() => saveLicense(r.id)} disabled={busy} style={btnGreen}>Speichern</button>
                        <button onClick={() => { setLicenseEditId(null); setMsg(null); }} disabled={busy} style={ghost}>Abbrechen</button>
                      </>
                    ) : (
                      <>
                        <span style={{ fontFamily: 'var(--font-jetbrains-mono)', fontSize: 13, fontWeight: 700, color: 'var(--th-text-strong)' }}>{r.license_number ?? '—'}</span>
                        {r.license_provisional && r.license_number && (
                          <span title="Automatisch generiert – offizielle Nummer der dartunion später eintragen." style={{ fontFamily: 'var(--font-manrope)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--th-accent)', border: '1px solid var(--th-accent-a25)', borderRadius: 4, padding: '2px 6px' }}>vorläufig</span>
                        )}
                        <button onClick={() => { setLicenseEditId(r.id); setLicenseVal(r.license_number ?? ''); setMsg(null); }} disabled={busy} style={{ ...ghost, padding: '6px 12px' }}>Nummer ändern</button>
                        <button onClick={() => reprocess(r.id)} disabled={busy} title="Saison + Passnummer auf die aktuelle Anmelde-Saison (26/27) geraderücken." style={{ ...ghost, padding: '6px 12px' }}>Saison korrigieren</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </AdminGuard>
  );
}

const muted: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 14, color: 'var(--th-text-muted)' };
const ctl: React.CSSProperties = { padding: '10px 14px', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)', borderRadius: 8, color: 'var(--th-text-strong)', fontFamily: 'var(--font-manrope)', fontSize: 14, outline: 'none' };
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', background: 'var(--th-bg-header)', border: '1px solid var(--th-line-10)', borderRadius: 8, color: 'var(--th-text-strong)', fontFamily: 'var(--font-manrope)', fontSize: 13, outline: 'none', resize: 'vertical' };
const btnGreen: React.CSSProperties = { padding: '9px 18px', borderRadius: 8, cursor: 'pointer', background: '#1E9E5A', color: '#fff', border: '1px solid #1E9E5A', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13 };
const btnRed: React.CSSProperties = { padding: '9px 18px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--th-loss)', border: '1px solid var(--th-loss)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13 };
const ghost: React.CSSProperties = { padding: '9px 18px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'var(--th-text-muted)', border: '1px solid var(--th-line-10)', fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 13 };
