'use client';

// ============================================================
// CaptainContact — TC-Zeile mit (für eingeloggte Kapitäne) Telefon/WhatsApp
// ============================================================
//
// Zeigt „TC: <Name>" und — wenn der/die Betrachter:in eingeloggte:r Teamkapitän
// (oder Admin) ist und der Kapitän seine Nummer freigegeben hat — einen
// klickbaren WhatsApp-Link. Logout: dezenter Hinweis zum Einloggen.
// Die Nummern kommen ausschließlich aus der gated Route /api/captain-phones.

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { Icon } from './icon';

export type KapitaenNummer = { phone: string; whatsapp: string | null; name?: string | null };
type PhoneMap = Record<string, KapitaenNummer>;

let cache: Promise<PhoneMap> | null = null;
async function fetchPhones(token: string): Promise<PhoneMap> {
  if (cache) return cache;
  cache = (async () => {
    try {
      const res = await fetch('/api/captain-phones', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return {};
      const d = await res.json();
      return (d.phones ?? {}) as PhoneMap;
    } catch { return {}; }
  })();
  return cache;
}

export function CaptainContact({ teamId, captainName }: { teamId: string; captainName: string | null }) {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [entry, setEntry] = useState<{ phone: string; whatsapp: string | null } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) { if (!cancelled) setLoggedIn(false); return; }
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) { if (!cancelled) setLoggedIn(false); return; }
      const phones = await fetchPhones(token);
      if (!cancelled) { setLoggedIn(true); setEntry(phones[teamId] ?? null); }
    })();
    return () => { cancelled = true; };
  }, [teamId]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', flexWrap: 'wrap' }}>
      <Icon name="user" size={12} stroke={2} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {captainName ? `TC: ${captainName}` : 'Noch nicht verfügbar'}
      </span>
      {entry && (() => {
        const tel = entry.phone.replace(/\s+/g, '');
        const wa = entry.whatsapp ?? `https://wa.me/${tel.replace(/[^\d]/g, '')}`;
        return (
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              type="button"
              onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(o => !o); }}
              aria-haspopup="menu"
              aria-expanded={open}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer',
                background: 'none', border: 'none', padding: 0,
                color: 'var(--th-win)', fontWeight: 700, fontFamily: 'inherit', fontSize: 'inherit',
              }}
            >
              · <Icon name="phone" size={12} stroke={2} /> {entry.phone}
            </button>
            {open && (
              <>
                <span
                  onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(false); }}
                  style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                />
                <span role="menu" style={{
                  position: 'absolute', zIndex: 41, top: '100%', left: 0, marginTop: 5,
                  display: 'flex', flexDirection: 'column', minWidth: 170,
                  background: 'var(--th-bg-card)', border: '1px solid var(--th-line-10)',
                  borderRadius: 10, padding: 5, boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                }}>
                  {[
                    { label: 'Anrufen', href: `tel:${tel}`, blank: false },
                    { label: 'WhatsApp-Nachricht', href: wa, blank: true },
                    { label: 'SMS', href: `sms:${tel}`, blank: false },
                  ].map(o => (
                    <a key={o.label} href={o.href}
                      target={o.blank ? '_blank' : undefined} rel="noopener noreferrer"
                      onClick={e => { e.stopPropagation(); setOpen(false); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 7,
                        fontFamily: 'var(--font-manrope)', fontSize: 13, fontWeight: 600,
                        color: 'var(--th-text-strong)', textDecoration: 'none', whiteSpace: 'nowrap',
                      }}>
                      <Icon name="phone" size={13} stroke={2} style={{ color: 'var(--th-text-faint)' }} /> {o.label}
                    </a>
                  ))}
                </span>
              </>
            )}
          </span>
        );
      })()}
      {loggedIn === false && captainName && (
        <span title="Nur eingeloggte Teamkapitäne sehen die Telefonnummer" style={{ color: 'var(--th-text-faint)', fontSize: 11 }}>
          · einloggen für Tel.
        </span>
      )}
    </div>
  );
}

/** Alle freigegebenen Kapitäns-Nummern (null = lädt noch; leer = nicht berechtigt). */
export function useKapitaenNummern(): PhoneMap | null {
  const [map, setMap] = useState<PhoneMap | null>(null);
  useEffect(() => {
    let weg = false;
    (async () => {
      const { data: session } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      const token = session.session?.access_token;
      const m = token ? await fetchPhones(token) : {};
      if (!weg) setMap(m);
    })();
    return () => { weg = true; };
  }, []);
  return map;
}

/**
 * Kasten „Kapitän von <Team>: Name · Nummer“ mit Anrufen / WhatsApp — beim Verlegen
 * und in Mein Spielplan (Betreiber 19.12.2026: die Nummer war nur unter „Teams“ zu finden).
 */
export function KapitaenKontakt({ teamName, eintrag, kompakt }: { teamName: string; eintrag: KapitaenNummer | null | undefined; kompakt?: boolean }) {
  const basis: React.CSSProperties = { fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)' };
  if (!eintrag) {
    if (kompakt) return null;
    return <div style={{ ...basis, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--th-line-8)' }}>
      Für den Kapitän von <b style={{ color: 'var(--th-text-strong)' }}>{teamName}</b> ist keine Telefonnummer hinterlegt – frag bei der Ligaleitung nach.
    </div>;
  }
  const tel = eintrag.phone.replace(/\s+/g, '');
  const wa = eintrag.whatsapp ?? `https://wa.me/${tel.replace(/[^\d]/g, '')}`;
  const knopf: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: kompakt ? '5px 10px' : '8px 13px', borderRadius: 8, textDecoration: 'none', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: kompakt ? 12 : 13, border: '1.5px solid var(--th-win)', color: 'var(--th-win)', whiteSpace: 'nowrap' };
  return (
    <div style={{ ...basis, display: 'flex', flexDirection: 'column', gap: 8, ...(kompakt ? {} : { padding: '11px 13px', borderRadius: 10, border: '1px solid var(--th-win)', background: 'rgba(34,197,94,0.08)' }) }}>
      <div>
        {kompakt ? 'Kapitän' : <>Kapitän von <b style={{ color: 'var(--th-text-strong)' }}>{teamName}</b></>}
        {eintrag.name ? <>: <b style={{ color: 'var(--th-text-strong)' }}>{eintrag.name}</b></> : null}
        {' · '}<b style={{ color: 'var(--th-text-strong)', whiteSpace: 'nowrap' }}>{eintrag.phone}</b>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <a href={`tel:${tel}`} style={{ ...knopf, background: kompakt ? 'transparent' : 'var(--th-win)', color: kompakt ? 'var(--th-win)' : '#fff' }}><Icon name="phone" size={13} stroke={2} /> Anrufen</a>
        <a href={wa} target="_blank" rel="noopener noreferrer" style={knopf}>WhatsApp</a>
      </div>
    </div>
  );
}

/** Teamseite, Karte „Team Info“: Nummer des Kapitäns mit Anrufen/WhatsApp — nur für eingeloggte Kapitäne/Co-Captains/Ligaleitung. */
export function TeamKapitaenNummer({ teamId }: { teamId: string }) {
  const nummern = useKapitaenNummern();
  // Nicht eingeloggt → Hinweis; eingeloggte Spieler ohne Kapitänsrecht sehen nichts (Betreiber 19.12.2026).
  const [gast, setGast] = useState(false);
  useEffect(() => {
    let weg = false;
    (async () => {
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (!weg) setGast(!data.session);
    })();
    return () => { weg = true; };
  }, []);
  const e = nummern?.[teamId];
  if (!e) return gast
    ? <a href="/login" style={{ display: 'block', marginTop: 6, fontSize: 12, color: 'var(--th-text-faint)', textDecoration: 'underline' }}>Als Kapitän einloggen, um die Telefonnummer zu sehen</a>
    : null;
  const tel = e.phone.replace(/\s+/g, '');
  const wa = e.whatsapp ?? `https://wa.me/${tel.replace(/[^\d]/g, '')}`;
  const knopf: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 8, textDecoration: 'none', fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 12.5, border: '1.5px solid var(--th-win)', color: 'var(--th-win)', whiteSpace: 'nowrap' };
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
      <b style={{ color: 'var(--th-text-strong)', whiteSpace: 'nowrap' }}>{e.phone}</b>
      <a href={`tel:${tel}`} style={{ ...knopf, background: 'var(--th-win)', color: '#fff' }}><Icon name="phone" size={13} stroke={2} /> Anrufen</a>
      <a href={wa} target="_blank" rel="noopener noreferrer" style={knopf}>WhatsApp</a>
      <span style={{ flexBasis: '100%', fontSize: 11.5, color: 'var(--th-text-faint)' }}>Nummer des TC – nur für eingeloggte Kapitäne sichtbar</span>
    </span>
  );
}
