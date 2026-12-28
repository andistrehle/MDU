'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { AdminGuard } from '@/components/mdu/admin-guard';
import { useAuth } from '@/lib/auth/auth-context';
import {
  listAllNews, saveNews, deleteNews, setNewsStatus,
  istSpieltagsbericht, erzeugeSpieltagsbericht, pusheSpieltagsbericht, pusheNews,
  type NewsRecord, type NewsStatus, pusheNachtrag, ladeSpieltagSocial } from '@/lib/supabase/news';
import { NewsArticleCard } from '@/components/mdu/news-article-card';
import { NewsZahlenKlein } from '@/components/mdu/news-reaktionen';
import { SpieltagSocial } from '@/components/mdu/spieltag-social';
import { NewsSocial } from '@/components/mdu/news-social';

interface FormState {
  id?: string;
  title: string;
  category: string;
  display_date: string;
  source: string;
  teaser: string;
  contentText: string;   // Absätze durch Leerzeile getrennt
  status: NewsStatus;
}

const STATUS_LABEL: Record<NewsStatus, string> = {
  draft: 'Entwurf', published: 'Veröffentlicht', archived: 'Archiviert',
};
const STATUS_COLOR: Record<NewsStatus, string> = {
  draft: 'var(--th-text-faint)', published: 'var(--th-win)', archived: 'var(--th-text-muted)',
};
const STATUS_ORDER: NewsStatus[] = ['published', 'draft', 'archived'];

function todayDe(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

const EMPTY_FORM: FormState = {
  title: '', category: 'MDU News', display_date: '', source: 'Münchner Dart Union',
  teaser: '', contentText: '', status: 'draft',
};

const inputStyle: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8,
  background: 'var(--th-bg-page)', border: '1px solid var(--th-line-8)',
  color: 'var(--th-text-strong)', fontFamily: 'var(--font-manrope)', fontSize: 13,
};
const labelStyle: CSSProperties = {
  fontFamily: 'var(--font-manrope)', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em',
  textTransform: 'uppercase', color: 'var(--th-text-muted)', marginBottom: 5, display: 'block',
};
function btn(bg: string, fg: string, border: string): CSSProperties {
  return {
    padding: '8px 14px', borderRadius: 8, background: bg, color: fg, border: `1px solid ${border}`,
    fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer',
  };
}

export default function AdminNewsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<NewsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Rückmeldung direkt am betroffenen Beitrag bzw. am Knopf „Spieltagsbericht erzeugen“.
  const [meldung, setMeldung] = useState<Record<string, { text: string; ok: boolean }>>({});
  const [vorschau, setVorschau] = useState<string | null>(null);
  const [social, setSocial] = useState<string | null>(null);
  const [erzeugt, setErzeugt] = useState<{ busy: boolean; text?: string; ok?: boolean }>({ busy: false });
  const [markiert, setMarkiert] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listAllNews();
    setItems(data);
    setLoadError(error);
    // Glocke „Spieltagsbericht bereit“ verlinkt /admin/news?id=… → Beitrag hervorheben.
    setMarkiert(m => m ?? new URLSearchParams(window.location.search).get('id'));
    setLoading(false);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const melde = (id: string, text: string, ok: boolean) => setMeldung(m => ({ ...m, [id]: { text, ok } }));

  // Nachtrag-Push (nur Push, keine Glocke) — Vorschlag aus social.nachtrag (lib/server/spieltag-nachzuegler.ts)
  const [nachtrag, setNachtrag] = useState<{ id: string; titel: string; text: string } | null>(null);
  const nachtragOeffnen = async (n: NewsRecord) => {
    const { data } = await ladeSpieltagSocial(n.id);
    const v = (data?.social as { nachtrag?: { titel: string; text: string } } | undefined)?.nachtrag;
    setNachtrag({ id: n.id, titel: v?.titel ?? `Nachtrag: ${n.title}`.slice(0, 80), text: v?.text ?? 'Der Spieltagsbericht ist ergänzt.' });
  };
  const nachtragSenden = async () => {
    if (!nachtrag || !window.confirm(`Glocke + Push an ALLE Konten schicken?\n\n„${nachtrag.titel}“\n${nachtrag.text}`)) return;
    const id = nachtrag.id;
    melde(id, 'Nachtrag wird gesendet …', true);
    const { data, error } = await pusheNachtrag(id, nachtrag.titel, nachtrag.text);
    if (error) { melde(id, `Nicht gesendet: ${error}`, false); return; }
    setNachtrag(null);
    melde(id, `Nachtrag an ${(data as { konten?: number } | undefined)?.konten ?? 0} Konten gesendet (Glocke + Push).`, true);
  };

  const pushen = async (id: string) => {
    melde(id, 'Push wird gesendet …', true);
    const { data, error } = await pusheSpieltagsbericht(id);
    if (error) { melde(id, `Push nicht gesendet: ${error}`, false); return; }
    melde(id, data?.schonGesendet ? 'Push war schon gesendet – nicht noch einmal geschickt.' : `Push an ${data?.gesendet ?? 0} von ${data?.geraete ?? 0} Geräten gesendet.`, true);
  };

  // Normale News: Glocke + Push an alle Konten (einmal je Beitrag), mit Rückfrage.
  const newsPushen = async (n: NewsRecord) => {
    if (!window.confirm(`Glocke + Push an ALLE Konten schicken?\n\n„${n.title}“\n${n.teaser}\n\nGeht je Beitrag nur einmal.`)) return;
    melde(n.id, 'Wird gesendet …', true);
    const { data, error } = await pusheNews(n.id);
    if (error) { melde(n.id, `Nicht gesendet: ${error}`, false); return; }
    melde(n.id, data?.schonGesendet ? 'Wurde schon an alle geschickt – nicht noch einmal.' : `Glocke an ${data?.konten ?? 0} Konten – wer Push eingeschaltet hat, bekommt es aufs Handy.`, true);
  };

  const erzeugen = async () => {
    setErzeugt({ busy: true, text: 'Wird erzeugt – das dauert bis zu einer Minute …' });
    const start = Date.now();
    const { data, error } = await erzeugeSpieltagsbericht();
    if (error) {
      // Claude braucht rund eine Minute — am Handy reißt dabei manchmal die
      // Verbindung ab, obwohl der Server fertig wird. Dann nachsehen, ob der
      // Entwurf in dieser Zeit aktualisiert wurde, statt einen Fehler zu melden.
      const { data: liste } = await listAllNews();
      const neu = liste.find(n => istSpieltagsbericht(n.id) && n.status === 'draft' && Date.parse(n.updated_at) >= start - 5000);
      if (neu) {
        setErzeugt({ busy: false, ok: true, text: 'Entwurf erzeugt – die Verbindung war zwischendurch weg, der Server ist aber fertig geworden. Bitte unten prüfen.' });
        setMarkiert(neu.id);
        await reload();
        return;
      }
      setErzeugt({ busy: false, text: `${error} Falls es länger gedauert hat: Seite neu laden – der Entwurf kann trotzdem erzeugt worden sein.`, ok: false });
      return;
    }
    const offen = Number(data?.offen ?? 0);
    setErzeugt({ busy: false, ok: true, text: `Entwurf erzeugt (${data?.begegnungen} Begegnungen${offen ? `, ${offen} noch offen` : ''}${data?.quelle === 'vorlage' ? ' – Text aus der Vorlage, Claude war nicht erreichbar' : ''}). Bitte unten prüfen.` });
    setMarkiert(String(data?.newsId ?? ''));
    await reload();
  };

  const startNew = () => { setFormError(null); setForm({ ...EMPTY_FORM, display_date: todayDe() }); };
  const startEdit = (n: NewsRecord) => {
    setFormError(null);
    setForm({
      id: n.id, title: n.title, category: n.category, display_date: n.display_date,
      source: n.source ?? '', teaser: n.teaser, contentText: n.content.join('\n\n'), status: n.status,
    });
  };

  const submit = async () => {
    if (!form || !user) return;
    if (!form.title.trim()) { setFormError('Bitte einen Titel eingeben.'); return; }
    const content = form.contentText.split(/\n\s*\n+/).map(s => s.trim()).filter(Boolean);
    if (content.length === 0) { setFormError('Bitte einen Inhalt (mindestens einen Absatz) eingeben.'); return; }
    setSaving(true); setFormError(null);
    const { error } = await saveNews({
      id: form.id, title: form.title, teaser: form.teaser, source: form.source || null,
      display_date: form.display_date, category: form.category, content, status: form.status,
    }, user.id);
    setSaving(false);
    if (error) { setFormError(error); return; }
    setForm(null);
    await reload();
  };

  const quickStatus = async (n: NewsRecord, status: NewsStatus) => {
    if (!user) return;
    // Hinweis, wenn beim Erzeugen noch Berichte fehlten (Betreiber, 01.12.2026)
    if (status === 'published' && istSpieltagsbericht(n.id)) {
      const { data } = await ladeSpieltagSocial(n.id);
      const so = (data?.social ?? null) as { offen?: { key: string; text: string }[]; nachgereicht?: string[] } | null;
      const fehlt = (so?.offen ?? []).filter(o => !(so?.nachgereicht ?? []).includes(o.key));
      const neu = (so?.offen ?? []).filter(o => (so?.nachgereicht ?? []).includes(o.key));
      if (neu.length && !window.confirm(`Seit dem Erzeugen nachgereicht:\n${neu.map(o => '• ' + o.text).join('\n')}\n\nDer Entwurf enthält sie noch nicht – besser erst neu erzeugen. Trotzdem veröffentlichen?`)) return;
      if (fehlt.length && !window.confirm(`Es fehlt noch ${fehlt.length === 1 ? 'ein Spielbericht' : `${fehlt.length} Spielberichte`}:\n${fehlt.map(o => '• ' + o.text).join('\n')}\n\nKommt er später, bekommst du eine Glocke und kannst einen Nachtrag pushen. Jetzt veröffentlichen?`)) return;
    }
    setBusyId(n.id);
    const { error } = await setNewsStatus(n.id, status, user.id);
    setBusyId(null);
    if (error) { melde(n.id, error, false); return; }
    await reload();
    if (status === 'published' && istSpieltagsbericht(n.id)) await pushen(n.id);
  };

  const remove = async (n: NewsRecord) => {
    if (!user) return;
    if (!window.confirm(`Meldung „${n.title}" wirklich unwiderruflich löschen?`)) return;
    setBusyId(n.id);
    const { error } = await deleteNews(n.id);
    setBusyId(null);
    if (error) { setLoadError(error); return; }
    await reload();
  };

  type StringField = 'title' | 'category' | 'display_date' | 'source' | 'teaser' | 'contentText';
  const field = (key: StringField, value: string) => setForm(f => (f ? { ...f, [key]: value } : f));

  return (
    <AdminGuard title="News" subtitle="Aktuelles verwalten.">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, maxWidth: 820 }}>
        <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)' }}>
          {loading ? 'Lädt …' : `${items.length} ${items.length === 1 ? 'Meldung' : 'Meldungen'}`}
        </div>
        {!form && (
          <button type="button" onClick={startNew} style={btn('var(--th-accent)', '#fff', 'var(--th-accent-hover)')}>
            + Neue Meldung
          </button>
        )}
      </div>

      {loadError && (
        <div style={{ maxWidth: 820, marginBottom: 14, padding: '11px 14px', borderRadius: 10, background: 'var(--th-loss-a12, rgba(220,60,60,0.12))', border: '1px solid var(--th-line-8)', fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-strong)' }}>
          {loadError}
        </div>
      )}

      {/* ── Spieltagsbericht ───────────────────────────────── */}
      <div style={{ maxWidth: 820, marginBottom: 18, background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, padding: '14px 18px' }}>
        <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 800, fontSize: 14, color: 'var(--th-text-strong)' }}>Spieltagsbericht</div>
        <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-text-muted)', margin: '4px 0 10px', lineHeight: 1.55 }}>
          Entsteht jeden Spielsonntag am Abend (20 Uhr, in der Sommerzeit 21 Uhr) automatisch als Entwurf (Kategorie „Spieltag“), du bekommst eine Glocke.
          Prüfen, ggf. bearbeiten, dann veröffentlichen – erst dann geht der Push an alle Geräte raus.
          Später eingereichte Berichte: hier neu erzeugen (überschreibt den Entwurf). Jederzeit von Hand möglich, auch mitten im Wochenende – was noch nicht gespielt ist, steht als „spielt …“ drin. Ist der Bericht des letzten Wochenendes schon veröffentlicht, entsteht ein Nachtrag mit allen seither dazugekommenen Spielen.
        </p>
        <button type="button" onClick={erzeugen} disabled={erzeugt.busy} style={{ ...btn('transparent', 'var(--th-accent)', 'var(--th-accent)'), opacity: erzeugt.busy ? 0.6 : 1 }}>
          {erzeugt.busy ? 'Erzeugt …' : 'Bericht jetzt erzeugen'}
        </button>
        {erzeugt.text && (
          <div style={{ marginTop: 8, fontFamily: 'var(--font-manrope)', fontSize: 12.5, fontWeight: 700, color: erzeugt.ok === false ? 'var(--th-loss, #d64545)' : 'var(--th-text-strong)' }}>
            {erzeugt.text}
          </div>
        )}
      </div>

      {/* ── Editor ─────────────────────────────────────────── */}
      {form && (
        <div style={{ maxWidth: 820, marginBottom: 22, background: 'var(--th-bg-card)', border: '1px solid var(--th-accent-a25)', borderRadius: 14, padding: 20 }}>
          <div style={{ fontFamily: 'var(--font-saira-condensed)', fontWeight: 800, fontSize: 20, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--th-text-strong)', marginBottom: 16 }}>
            {form.id ? 'Meldung bearbeiten' : 'Neue Meldung'}
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Titel</label>
            <input style={inputStyle} value={form.title} onChange={e => field('title', e.target.value)} placeholder="Überschrift der Meldung" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <label style={labelStyle}>Kategorie</label>
              <input style={inputStyle} value={form.category} onChange={e => field('category', e.target.value)} placeholder="MDU News" />
            </div>
            <div>
              <label style={labelStyle}>Anzeige-Datum</label>
              <input style={inputStyle} value={form.display_date} onChange={e => field('display_date', e.target.value)} placeholder="06.07.2026" />
            </div>
            <div>
              <label style={labelStyle}>Status</label>
              <select style={inputStyle} value={form.status} onChange={e => { const v = e.target.value as NewsStatus; setForm(f => (f ? { ...f, status: v } : f)); }}>
                {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Quelle</label>
            <input style={inputStyle} value={form.source} onChange={e => field('source', e.target.value)} placeholder="Münchner Dart Union" />
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Teaser (Kurzbeschreibung)</label>
            <textarea style={{ ...inputStyle, minHeight: 52, resize: 'vertical' }} value={form.teaser} onChange={e => field('teaser', e.target.value)} placeholder="Ein bis zwei Sätze Anriss." />
          </div>

          <div style={{ marginBottom: 6 }}>
            <label style={labelStyle}>Inhalt</label>
            <textarea style={{ ...inputStyle, minHeight: 180, resize: 'vertical', lineHeight: 1.6 }} value={form.contentText} onChange={e => field('contentText', e.target.value)} placeholder={'Absätze durch eine Leerzeile trennen.\n\nFür Fettschrift **so** schreiben.\n\nVideo als eigener Absatz: [video:/videos/datei.mp4|/videos/vorschau.jpg]'} />
            <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 11.5, color: 'var(--th-text-faint)', marginTop: 6 }}>
              Absätze durch eine Leerzeile trennen. <code style={{ fontFamily: 'var(--font-jetbrains-mono)' }}>**fett**</code>, Zwischenüberschrift als eigener Absatz <code style={{ fontFamily: 'var(--font-jetbrains-mono)' }}>## Titel</code>, Link <code style={{ fontFamily: 'var(--font-jetbrains-mono)' }}>[Text](/pfad)</code>.
            </div>
          </div>

          {formError && (
            <div style={{ marginTop: 10, fontFamily: 'var(--font-manrope)', fontSize: 12.5, color: 'var(--th-loss, #d64545)', fontWeight: 700 }}>
              {formError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button type="button" onClick={submit} disabled={saving} style={{ ...btn('var(--th-accent)', '#fff', 'var(--th-accent-hover)'), opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Speichert …' : (form.id ? 'Änderungen speichern' : 'Meldung anlegen')}
            </button>
            <button type="button" onClick={() => { setForm(null); setFormError(null); }} disabled={saving} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-10)')}>
              Abbrechen
            </button>
          </div>
        </div>
      )}

      {/* ── Liste ──────────────────────────────────────────── */}
      <div style={{ background: 'var(--th-bg-card)', border: '1px solid var(--th-line-6)', borderRadius: 14, overflow: 'hidden', maxWidth: 820 }}>
        {!loading && items.length === 0 && (
          <div style={{ padding: '20px 18px', fontFamily: 'var(--font-manrope)', fontSize: 13, color: 'var(--th-text-muted)' }}>
            Noch keine Meldungen. Lege oben die erste an.
          </div>
        )}
        {items.map((n, i) => (
          <div key={n.id} style={{ padding: '14px 18px', borderBottom: i < items.length - 1 ? '1px solid var(--th-line-4)' : 'none', ...(markiert === n.id ? { background: 'var(--th-accent-a10, rgba(212,0,0,0.06))', boxShadow: 'inset 3px 0 0 var(--th-accent)' } : {}) }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-manrope)', fontWeight: 700, fontSize: 14, color: 'var(--th-text-strong)' }}>{n.title}</div>
                <div style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-muted)', marginTop: 2 }}>
                  {n.display_date} · {n.category}
                </div>
                {n.status === 'published' && <div style={{ marginTop: 4 }}><NewsZahlenKlein id={n.id} /></div>}
              </div>
              <span style={{ flexShrink: 0, fontFamily: 'var(--font-manrope)', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: STATUS_COLOR[n.status] }}>
                {STATUS_LABEL[n.status]}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              <button type="button" onClick={() => startEdit(n)} disabled={busyId === n.id} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-10)')}>
                Bearbeiten
              </button>
              {STATUS_ORDER.filter(s => s !== n.status).map(s => (
                <button key={s} type="button" onClick={() => quickStatus(n, s)} disabled={busyId === n.id}
                  style={btn('transparent', s === 'published' ? 'var(--th-win)' : 'var(--th-text-muted)', 'var(--th-line-8)')}>
                  → {STATUS_LABEL[s]}{s === 'published' && istSpieltagsbericht(n.id) ? ' + Push an alle' : ''}
                </button>
              ))}
              {istSpieltagsbericht(n.id) && n.status === 'published' && (
                <button type="button" onClick={() => pushen(n.id)} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-8)')}>
                  Push senden
                </button>
              )}
              {istSpieltagsbericht(n.id) && n.status === 'published' && (
                <button type="button" onClick={() => void nachtragOeffnen(n)} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-8)')}>
                  📲 Nachtrag pushen
                </button>
              )}
              {!istSpieltagsbericht(n.id) && n.status === 'published' && (
                <button type="button" onClick={() => newsPushen(n)} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-8)')}>
                  🔔 Glocke + Push an alle
                </button>
              )}
              <button type="button" onClick={() => setVorschau(v => (v === n.id ? null : n.id))} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-8)')}>
                {vorschau === n.id ? 'Vorschau zu' : 'Vorschau'}
              </button>
              {(
                <button type="button" onClick={() => setSocial(v => (v === n.id ? null : n.id))} style={btn('transparent', 'var(--th-text-strong)', 'var(--th-line-8)')}>
                  {social === n.id ? 'Facebook & Instagram zu' : 'Facebook & Instagram'}
                </button>
              )}
              <button type="button" onClick={() => remove(n)} disabled={busyId === n.id} style={btn('transparent', 'var(--th-loss, #d64545)', 'var(--th-line-8)')}>
                Löschen
              </button>
            </div>
            {nachtrag?.id === n.id && (
              <div style={{ marginTop: 12, padding: 12, border: '1px solid var(--th-line-8)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8, fontFamily: 'var(--font-manrope)', fontSize: 13 }}>
                <b>Nachtrag an alle: Glocke + Push</b>
                <span style={{ color: 'var(--th-text-muted)', fontSize: 12 }}>Jedes Konto bekommt eine Glocke und den Push dazu. Antippen öffnet diesen Spieltagsbericht – vorher ergänzen.</span>
                <input value={nachtrag.titel} maxLength={80} onChange={e => setNachtrag({ ...nachtrag, titel: e.target.value })} style={{ font: 'inherit', padding: 8, borderRadius: 8, border: '1px solid var(--th-line-10)', background: 'var(--th-bg-page)', color: 'var(--th-text-strong)' }} />
                <textarea value={nachtrag.text} maxLength={200} rows={3} onChange={e => setNachtrag({ ...nachtrag, text: e.target.value })} style={{ font: 'inherit', padding: 8, borderRadius: 8, border: '1px solid var(--th-line-10)', background: 'var(--th-bg-page)', color: 'var(--th-text-strong)' }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => void nachtragSenden()} style={btn('var(--th-accent)', '#fff', 'var(--th-accent)')}>Senden</button>
                  <button type="button" onClick={() => setNachtrag(null)} style={btn('transparent', 'var(--th-text-muted)', 'var(--th-line-8)')}>Abbrechen</button>
                </div>
              </div>
            )}
            {meldung[n.id] && (
              <div style={{ marginTop: 8, fontFamily: 'var(--font-manrope)', fontSize: 12.5, fontWeight: 700, color: meldung[n.id].ok ? 'var(--th-text-strong)' : 'var(--th-loss, #d64545)' }}>
                {meldung[n.id].text}
              </div>
            )}
            {social === n.id && (istSpieltagsbericht(n.id)
              ? <SpieltagSocial newsId={n.id} veroeffentlicht={n.status === 'published'} />
              : <NewsSocial id={n.id} titel={n.title} teaser={n.teaser} kategorie={n.category} />)}
            {vorschau === n.id && (
              <div style={{ marginTop: 12 }}>
                <NewsArticleCard article={{ id: `vorschau-${n.id}`, title: n.title, teaser: n.teaser, source: n.source ?? 'Münchner Dart Union', date: n.display_date, category: n.category, content: n.content }} />
              </div>
            )}
          </div>
        ))}
      </div>

      <p style={{ fontFamily: 'var(--font-manrope)', fontSize: 12, color: 'var(--th-text-faint)', marginTop: 16, maxWidth: 820, lineHeight: 1.6 }}>
        Öffentlich sichtbar sind nur <strong>veröffentlichte</strong> Meldungen. Entwürfe und archivierte
        Meldungen siehst nur du hier. Die Startseite zeigt die drei neuesten Meldungen, eine vierte nur,
        wenn sie höchstens zwei Wochen alt ist; <code style={{ fontFamily: 'var(--font-jetbrains-mono)' }}>/news</code> alle.
      </p>
    </AdminGuard>
  );
}
