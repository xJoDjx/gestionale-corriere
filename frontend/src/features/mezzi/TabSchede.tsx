// Schede automezzo: stato del mezzo alla consegna e alla riconsegna (danni, franchigie, note, foto).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { schedeMezziApi, documentiApi, fetchFileBlob, ENTITY_SCHEDA_MEZZO } from '../../lib/api';
import type { SchedaMezzo, TipoSchedaMezzo, DannoScheda, Documento, Padroncino, VistaMezzo } from '../../lib/api';
import Modal from '../../components/ui/Modal';
import DocumentPreview from '../../components/ui/DocumentPreview';
import type { PreviewTarget } from '../../components/ui/DocumentPreview';
import { fmtDate, fmtEur, Icon } from '../../components/ds';
import { useAuthStore } from '../../stores/auth.store';
import { ZONE_DANNO, DOTAZIONI, LIVELLI, PULIZIA, PNEUMATICI, livelloLabel, totaleFranchigie, vistaLabel, fmtDataOra } from './schedeMezzoCostanti';
import MappaDanni from './MappaDanni';
import { generaPdfScheda } from './generaPdfScheda';
import type { DatiMezzoPdf } from './generaPdfScheda';
import './TabSchede.css';

const oggi = () => new Date().toISOString().slice(0, 10);
const isImg = (d: { mimeType?: string | null; nome: string }) =>
  (d.mimeType ?? '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|bmp)$/i.test(d.nome);

/** Riduce le foto grandi del telefono (max 2000 px, JPEG) prima del caricamento */
async function comprimi(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.type === 'image/gif' || f.size < 1_500_000) return f;
  try {
    const bmp = await createImageBitmap(f);
    const r = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return f; }
}

/** Immagine come data URL JPEG ridotta, per il PDF */
async function perPdf(blob: Blob): Promise<{ dataUrl: string; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const r = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return { dataUrl: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height };
  } catch { return null; }
}

/** URL locale di un'immagine già caricata (scaricata con il token) */
function useDocUrl(doc: Documento | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!doc || !isImg(doc)) return;
    let alive = true; let u: string | null = null;
    fetchFileBlob(`/documenti/${doc.id}/download`).then(b => { if (alive) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => {});
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [doc]);
  return url;
}

/** Miniatura di una foto già caricata */
function Thumb({ doc, onOpen, onRemove, children }: { doc: Documento; onOpen: () => void; onRemove?: () => void; children?: React.ReactNode }) {
  const url = useDocUrl(doc);
  return (
    <div className="sm-thumb">
      <button type="button" className="sm-thumb-img" onClick={onOpen} title={doc.nome}>
        {isImg(doc) ? (url ? <img src={url} alt={doc.nome} /> : <span className="sm-thumb-load" />) : <span className="sm-thumb-file"><Icon name="doc" size={18} /><span>{doc.nome}</span></span>}
      </button>
      {onRemove && <button type="button" className="sm-thumb-x" aria-label={`Elimina ${doc.nome}`} onClick={onRemove}>×</button>}
      {children}
    </div>
  );
}

/** Foto piccola sulla riga del danno */
function MiniFoto({ doc, url, onOpen }: { doc?: Documento; url?: string | null; onOpen?: () => void }) {
  const u = useDocUrl(doc ?? null);
  const src = url ?? u;
  return (
    <button type="button" className={`sm-mini${doc ? '' : ' is-new'}`} onClick={onOpen} title={doc ? doc.nome : 'Da caricare al salvataggio'} disabled={!onOpen}>
      {src ? <img src={src} alt="" /> : <span className="sm-thumb-load" />}
    </button>
  );
}

interface MezzoInfo extends DatiMezzoPdf { id: string }

interface Props {
  mezzo: MezzoInfo;
  padroncini: Padroncino[];
  /** padroncino dell'assegnazione aperta (o dell'ultima), proposto nelle nuove schede */
  padroncinoProposto?: string | null;
  onCount?: (n: number) => void;
}

export default function TabSchede({ mezzo, padroncini, padroncinoProposto, onCount }: Props) {
  const [schede, setSchede] = useState<SchedaMezzo[]>([]);
  const [loading, setLoading] = useState(true);
  const [aperta, setAperta] = useState<{ scheda?: SchedaMezzo; tipo: TipoSchedaMezzo } | null>(null);
  const [pdfId, setPdfId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const s = await schedeMezziApi.list(mezzo.id); setSchede(s); onCount?.(s.length); }
    catch { setSchede([]); }
    finally { setLoading(false); }
  }, [mezzo.id, onCount]);
  useEffect(() => { load(); }, [load]);

  /** Consegna di riferimento per una riconsegna: l'ultima consegna fino a quella data (stesso padroncino se possibile) */
  const consegnaPrima = useCallback((data: string, padroncinoId?: string | null, escludi?: string) => {
    const cons = schede.filter(s => s.tipo === 'CONSEGNA' && s.id !== escludi && s.data.slice(0, 10) <= data.slice(0, 10));
    return cons.find(s => padroncinoId && s.padroncinoId === padroncinoId) ?? cons[0] ?? null;
  }, [schede]);

  const totali = useMemo(() => {
    const ric = schede.filter(s => s.tipo === 'RICONSEGNA');
    return { franchigie: ric.reduce((t, s) => t + totaleFranchigie(s.danni), 0), nCons: schede.length - ric.length, nRic: ric.length };
  }, [schede]);

  const stampa = async (s: SchedaMezzo) => {
    setPdfId(s.id);
    try {
      const docs = (s.nAllegati ?? 0) > 0 ? await documentiApi.list(ENTITY_SCHEDA_MEZZO, s.id) : [];
      const foto: { nome: string; dataUrl: string; w: number; h: number }[] = [];
      // le foto collegate a un punto vanno per prime, nell'ordine dei punti, con la nota come didascalia
      const punto = (id: string) => s.danni.findIndex(d => (d.fotoIds ?? []).includes(id));
      const imgs = docs.filter(isImg).sort((a, b) => {
        const pa = punto(a.id), pb = punto(b.id);
        return (pa < 0 ? 1e6 : pa) - (pb < 0 ? 1e6 : pb);
      });
      for (const d of imgs) {
        const p = punto(d.id);
        const nome = p >= 0 ? `Punto ${s.danni[p].vista ? p + 1 : '–'} · ${s.danni[p].vista ? vistaLabel(s.danni[p].vista) : s.danni[p].zona}${s.danni[p].descrizione ? ` · ${s.danni[p].descrizione}` : ''}` : d.nome;
        try { const im = await perPdf(await fetchFileBlob(`/documenti/${d.id}/download`)); if (im) foto.push({ nome, ...im }); } catch { /* salta */ }
      }
      await generaPdfScheda(s, mezzo, foto);
    } finally { setPdfId(null); }
  };

  const elimina = async (s: SchedaMezzo) => {
    if (!confirm(`Eliminare la scheda di ${s.tipo === 'CONSEGNA' ? 'consegna' : 'riconsegna'} del ${fmtDate(s.data)}?`)) return;
    try { await schedeMezziApi.remove(s.id); load(); } catch (e: any) { alert(e?.message ?? 'Eliminazione non riuscita'); }
  };

  return (
    <section className="dm2-card dm2-list">
      <div className="dm2-lhead">
        <div className="dm2-col" style={{ gap: 2 }}>
          <h2 className="dm2-h2">Schede consegna e riconsegna</h2>
          <span className="dm2-muted">
            {schede.length
              ? `${totali.nCons} consegn${totali.nCons === 1 ? 'a' : 'e'} · ${totali.nRic} riconsegn${totali.nRic === 1 ? 'a' : 'e'}${totali.franchigie > 0 ? ` · franchigie ${fmtEur(totali.franchigie)}` : ''}`
              : 'Stato del mezzo quando lo consegnate e quando torna: danni, franchigie, note e foto'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="dm2-btn dm2-btn-sm" title="Modulo da stampare e compilare a mano" onClick={() => generaPdfScheda(null, mezzo)}><Icon name="download" size={13} />Scheda vuota</button>
          <button type="button" className="dm2-btn dm2-btn-sm" onClick={() => setAperta({ tipo: 'CONSEGNA' })}><Icon name="plus" size={13} />Consegna</button>
          <button type="button" className="dm2-btn dm2-btn-sm" onClick={() => setAperta({ tipo: 'RICONSEGNA' })}><Icon name="plus" size={13} />Riconsegna</button>
        </div>
      </div>

      {loading ? <div className="dm2-ev-empty dm2-muted">Caricamento…</div>
        : schede.length === 0 ? <div className="dm2-ev-empty dm2-muted">Nessuna scheda. Alla consegna compilate lo stato del mezzo: al ritorno saprete quali danni c'erano già.</div>
        : (
          <div className="sm-list">
            {schede.map(s => {
              const nuovi = s.danni.filter(d => !d.preesistente).length;
              const gia = s.danni.length - nuovi;
              const fr = totaleFranchigie(s.danni);
              const rif = s.tipo === 'RICONSEGNA' ? consegnaPrima(s.data, s.padroncinoId, s.id) : null;
              return (
                <div key={s.id} className="sm-row" role="button" tabIndex={0}
                  onClick={() => setAperta({ scheda: s, tipo: s.tipo })}
                  onKeyDown={e => { if (e.key === 'Enter') setAperta({ scheda: s, tipo: s.tipo }); }}>
                  <span className={`sm-tipo sm-tipo-${s.tipo.toLowerCase()}`}>{s.tipo === 'CONSEGNA' ? 'Consegna' : 'Riconsegna'}</span>
                  <div className="sm-main">
                    <span className="dm2-b">{fmtDate(s.data)} · {s.padroncino?.ragioneSociale ?? 'Padroncino non indicato'}</span>
                    <span className="dm2-small dm2-muted">
                      {[s.autista ? `Autista ${s.autista}` : '', s.km != null ? `${s.km.toLocaleString('it-IT')} km` : '',
                        s.carburante != null ? `${mezzo.elettrico ? 'Batteria' : 'Carburante'} ${livelloLabel(s.carburante)}` : '',
                        rif ? `consegna del ${fmtDate(rif.data)}` : ''].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </div>
                  <span className="sm-danni">
                    {s.danni.length === 0 ? <span className="sm-ok">Nessun danno</span> : <>
                      {nuovi > 0 && <span className={s.tipo === 'RICONSEGNA' ? 'sm-nuovi' : 'sm-gia'}>{nuovi} {s.tipo === 'RICONSEGNA' ? (nuovi === 1 ? 'danno nuovo' : 'danni nuovi') : (nuovi === 1 ? 'danno' : 'danni')}</span>}
                      {gia > 0 && <span className="sm-gia">{gia} già present{gia === 1 ? 'e' : 'i'}</span>}
                    </>}
                  </span>
                  <span className="sm-fr">{fr > 0 ? fmtEur(fr) : ''}</span>
                  <span className="sm-att" title="Foto e allegati">{(s.nAllegati ?? 0) > 0 ? <><Icon name="doc" size={12} />{s.nAllegati}</> : ''}</span>
                  <span className="sm-acts" onClick={e => e.stopPropagation()}>
                    <button type="button" className="dm2-btn dm2-btn-xs" onClick={() => stampa(s)} disabled={pdfId === s.id} title="Scheda da stampare e firmare">
                      <Icon name="download" size={12} />{pdfId === s.id ? '…' : 'PDF'}
                    </button>
                    <button type="button" className="dm2-btn dm2-btn-xs dm2-btn-icon dm2-btn-danger" aria-label="Elimina scheda" title="Elimina scheda" onClick={() => elimina(s)}><Icon name="trash" size={12} /></button>
                  </span>
                </div>
              );
            })}
          </div>
        )}

      {aperta && (
        <SchedaModal
          key={aperta.scheda?.id ?? aperta.tipo}
          mezzo={mezzo} padroncini={padroncini} tipoIniziale={aperta.tipo} scheda={aperta.scheda}
          padroncinoProposto={padroncinoProposto}
          consegnaPrima={consegnaPrima}
          onClose={() => setAperta(null)}
          onSaved={() => { setAperta(null); load(); }}
          onPdf={stampa}
        />
      )}
    </section>
  );
}

// ─── Modulo scheda ────────────────────────────────────

interface RigaDanno {
  /** chiave locale della riga (serve per collegare le foto nuove) */
  k: string;
  zona: string; descrizione: string; preesistente: boolean; franchigia: string;
  vista: VistaMezzo | null; x: number | null; y: number | null; inseritoIl: string;
  fotoIds: string[];
}
interface FileNuovo { id: string; file: File; url: string | null; dannoK: string | null }

let seq = 0;
const nuovaK = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;
const adesso = () => new Date().toISOString();
const rigaVuota = (): RigaDanno => ({ k: nuovaK(), zona: ZONE_DANNO[0], descrizione: '', preesistente: false, franchigia: '', vista: null, x: null, y: null, inseritoIl: adesso(), fotoIds: [] });
const daDanno = (d: DannoScheda): RigaDanno => ({
  k: nuovaK(),
  zona: d.zona, descrizione: d.descrizione, preesistente: d.preesistente,
  franchigia: d.franchigia != null && d.franchigia !== '' ? Number(d.franchigia).toFixed(2).replace('.', ',') : '',
  vista: d.vista ?? null, x: d.x ?? null, y: d.y ?? null, inseritoIl: d.inseritoIl ?? adesso(),
  fotoIds: d.fotoIds ?? [],
});
const numEur = (s: string) => { const t = s.trim(); if (!t) return null; const n = Number(t.replace(/\./g, '').replace(',', '.')); return isNaN(n) ? NaN : n; };

function Seg<T extends string>({ value, options, onChange, label }: { value: T | null; options: readonly { v: T; label: string }[]; onChange: (v: T | null) => void; label: string }) {
  return (
    <div className="sm-livelli" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(value === o.v ? null : o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

function SchedaModal({ mezzo, padroncini, tipoIniziale, scheda, padroncinoProposto, consegnaPrima, onClose, onSaved, onPdf }: {
  mezzo: MezzoInfo; padroncini: Padroncino[]; tipoIniziale: TipoSchedaMezzo; scheda?: SchedaMezzo;
  padroncinoProposto?: string | null;
  consegnaPrima: (data: string, padroncinoId?: string | null, escludi?: string) => SchedaMezzo | null;
  onClose: () => void; onSaved: () => void; onPdf: (s: SchedaMezzo) => void;
}) {
  const user = useAuthStore(s => s.user);
  const [tipo, setTipo] = useState<TipoSchedaMezzo>(scheda?.tipo ?? tipoIniziale);
  const [data, setData] = useState(scheda?.data.slice(0, 10) ?? oggi());
  const [padroncinoId, setPadroncinoId] = useState(scheda ? (scheda.padroncinoId ?? '') : (padroncinoProposto ?? ''));
  const [autista, setAutista] = useState(scheda?.autista ?? '');
  const [km, setKm] = useState(scheda?.km != null ? String(scheda.km) : '');
  const [carburante, setCarburante] = useState<number | null>(scheda?.carburante ?? null);
  const [dotazioni, setDotazioni] = useState<Record<string, boolean>>(scheda?.dotazioni ?? {});
  const [pulizia, setPulizia] = useState<string | null>(scheda?.pulizia ?? null);
  const [pneumatici, setPneumatici] = useState<string | null>(scheda?.pneumatici ?? null);
  const [nLucchetti, setNLucchetti] = useState(scheda?.nLucchetti != null ? String(scheda.nLucchetti) : '');
  const [danni, setDanni] = useState<RigaDanno[]>(scheda?.danni.map(daDanno) ?? []);
  const [sel, setSel] = useState<number | null>(null);
  const [note, setNote] = useState(scheda?.note ?? '');
  const [compilataDa, setCompilataDa] = useState(scheda?.compilataDa ?? (user ? `${user.nome} ${user.cognome}`.trim() : ''));
  const [allegati, setAllegati] = useState<Documento[]>([]);
  const [nuoviFile, setNuoviFile] = useState<FileNuovo[]>([]);
  const fotoRigaRef = useRef<HTMLInputElement>(null);
  const fotoPerRiga = useRef<string | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const descRefs = useRef<(HTMLInputElement | null)[]>([]);
  const daFocus = useRef<number | null>(null);

  useEffect(() => {
    if (scheda) documentiApi.list(ENTITY_SCHEDA_MEZZO, scheda.id).then(setAllegati).catch(() => setAllegati([]));
  }, [scheda]);
  useEffect(() => () => nuoviFile.forEach(f => f.url && URL.revokeObjectURL(f.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (daFocus.current != null) { descRefs.current[daFocus.current]?.focus({ preventScroll: true }); daFocus.current = null; }
  }, [danni.length]);

  const voci = DOTAZIONI.filter(d => !d.soloElettrico || mezzo.elettrico);
  const riconsegna = tipo === 'RICONSEGNA';
  const consegnaRif = riconsegna ? consegnaPrima(data, padroncinoId, scheda?.id) : null;
  const totale = totaleFranchigie(danni.map(d => ({ ...d, franchigia: numEur(d.franchigia) })));

  const setDanno = (i: number, p: Partial<RigaDanno>) => setDanni(ds => ds.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const aggiungiPunto = (vista: VistaMezzo, x: number, y: number) => {
    daFocus.current = danni.length;
    setSel(danni.length);
    setDanni(ds => [...ds, { ...rigaVuota(), zona: vistaLabel(vista), vista, x, y }]);
  };
  const seleziona = (i: number) => { setSel(i); descRefs.current[i]?.focus({ preventScroll: true }); };
  const togli = (i: number) => {
    const k = danni[i]?.k;
    setDanni(ds => ds.filter((_, j) => j !== i)); setSel(null);
    if (k) setNuoviFile(nf => nf.map(f => (f.dannoK === k ? { ...f, dannoK: null } : f)));
  };
  const riprendiDanni = () => {
    if (!consegnaRif) return;
    const chiave = (d: { zona: string; descrizione: string; vista?: string | null; x?: number | null; y?: number | null }) =>
      d.vista && d.x != null && d.y != null ? `${d.vista}|${d.x.toFixed(3)}|${d.y.toFixed(3)}` : `${d.zona}|${d.descrizione.trim().toLowerCase()}`;
    const presenti = new Set(danni.map(chiave));
    const da = consegnaRif.danni.filter(d => !presenti.has(chiave(d))).map(d => ({ ...daDanno(d), preesistente: true, franchigia: '', fotoIds: [] }));
    setDanni(ds => [...da, ...ds]);
    setSel(null);
  };

  const aggiungiFile = (list: FileList | null, dannoK: string | null = null) => {
    const files = Array.from(list ?? []);
    setNuoviFile(prev => [...prev, ...files.map(f => ({ id: nuovaK(), file: f, url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null, dannoK: f.type.startsWith('image/') ? dannoK : null }))]);
  };
  /** collega una foto già caricata a un punto (o la scollega con k = '') */
  const collegaFoto = (docId: string, k: string) =>
    setDanni(ds => ds.map(d => ({ ...d, fotoIds: d.k === k ? [...d.fotoIds.filter(x => x !== docId), docId] : d.fotoIds.filter(x => x !== docId) })));
  const puntoDi = (docId: string) => danni.find(d => d.fotoIds.includes(docId))?.k ?? '';
  const numeroRiga = (k: string) => { const i = danni.findIndex(d => d.k === k); return i < 0 ? '' : danni[i].vista ? String(i + 1) : '–'; };
  const coloreRiga = (k: string) => { const d = danni.find(x => x.k === k); return !d || !riconsegna ? 'is-cons' : d.preesistente ? 'is-gia' : 'is-nuovo'; };
  const apriFoto = (d: Documento) => setPreview({ title: d.nome, path: `/documenti/${d.id}/download`, fileHint: d.nome, mimeType: d.mimeType, onDownload: () => documentiApi.download(d.id) });
  const opzioniPunto = (
    <>
      <option value="">Nessun punto</option>
      {danni.map((d, i) => <option key={d.k} value={d.k}>{d.vista ? `Punto ${i + 1}` : 'Senza punto'} · {(d.descrizione || (d.vista ? vistaLabel(d.vista) : d.zona)).slice(0, 28)}</option>)}
    </>
  );

  const salva = async (poiPdf = false) => {
    if (!data) { setErrore('Indica la data'); return; }
    const righe = danni.filter(d => d.descrizione.trim() || d.vista);
    if (righe.some(d => Number.isNaN(numEur(d.franchigia)))) { setErrore('Controlla gli importi delle franchigie'); return; }
    const kmN = km.trim() ? Number(km.replace(/\./g, '')) : null;
    if (kmN != null && (isNaN(kmN) || kmN < 0)) { setErrore('Km non validi'); return; }
    const nL = nLucchetti.trim() ? Number(nLucchetti) : null;
    setSaving(true); setErrore('');
    const idAllegati = new Set(allegati.map(a => a.id));
    const payload = (nuoviIds: Map<string, string[]> = new Map()) => ({
      mezzoId: mezzo.id, tipo, data, padroncinoId: padroncinoId || null, autista: autista.trim() || null,
      km: kmN == null ? null : Math.round(kmN), carburante, dotazioni, pulizia, pneumatici,
      nLucchetti: nL == null || isNaN(nL) ? null : Math.round(nL),
      note: note.trim() || null, compilataDa: compilataDa.trim() || null,
      danni: righe.map(d => ({
        zona: d.zona, descrizione: d.descrizione.trim(), preesistente: riconsegna && d.preesistente,
        franchigia: !riconsegna || d.preesistente ? null : numEur(d.franchigia),
        vista: d.vista, x: d.x, y: d.y, inseritoIl: d.inseritoIl,
        fotoIds: [...d.fotoIds.filter(id => idAllegati.has(id)), ...(nuoviIds.get(d.k) ?? [])],
      })),
    });
    const righeK = new Set(righe.map(d => d.k));
    try {
      let s = scheda ? await schedeMezziApi.update(scheda.id, payload()) : await schedeMezziApi.create(payload());
      const falliti: string[] = [];
      const nuoviIds = new Map<string, string[]>();
      for (const { file, dannoK } of nuoviFile) {
        try {
          const f = await comprimi(file);
          const doc = await documentiApi.upload(ENTITY_SCHEDA_MEZZO, s.id, f.name, f, { tipo: f.type.startsWith('image/') ? 'Foto' : 'Allegato' });
          if (dannoK && righeK.has(dannoK) && doc?.id) nuoviIds.set(dannoK, [...(nuoviIds.get(dannoK) ?? []), doc.id]);
        } catch { falliti.push(file.name); }
      }
      // seconda passata: collega ai punti le foto appena caricate
      if (nuoviIds.size) s = await schedeMezziApi.update(s.id, payload(nuoviIds));
      if (falliti.length) { alert(`Scheda salvata, ma questi file non sono stati caricati: ${falliti.join(', ')}`); }
      if (poiPdf) onPdf({ ...s, nAllegati: allegati.length + nuoviFile.length - falliti.length });
      onSaved();
    } catch (e: any) {
      setErrore(e?.message ?? 'Salvataggio non riuscito'); setSaving(false);
    }
  };

  const rimuoviAllegato = async (d: Documento) => {
    if (!confirm(`Eliminare ${d.nome}?`)) return;
    try {
      await documentiApi.remove(d.id);
      setAllegati(a => a.filter(x => x.id !== d.id));
      setDanni(ds => ds.map(r => ({ ...r, fotoIds: r.fotoIds.filter(x => x !== d.id) })));
    } catch (e: any) { alert(e?.message ?? 'Eliminazione non riuscita'); }
  };

  const nomePad = padroncini.find(p => p.id === padroncinoId)?.ragioneSociale;

  return (
    <Modal open onClose={saving ? () => {} : onClose} width={980}
      title={`${scheda ? 'Scheda di' : 'Nuova scheda di'} ${riconsegna ? 'riconsegna' : 'consegna'} · ${mezzo.targa}`}
      subtitle={riconsegna ? 'Stato del mezzo al ritorno: segnate i danni nuovi e le franchigie da addebitare' : 'Stato del mezzo quando lo consegnate: i danni segnati qui risultano già presenti alla riconsegna'}>
      <div className="sm-form">
        {!scheda && (
          <div className="sm-seg" role="radiogroup" aria-label="Tipo di scheda">
            {(['CONSEGNA', 'RICONSEGNA'] as const).map(t => (
              <button key={t} type="button" role="radio" aria-checked={tipo === t} className={tipo === t ? 'on' : ''} onClick={() => setTipo(t)}>
                {t === 'CONSEGNA' ? 'Consegna al padroncino' : 'Riconsegna dal padroncino'}
              </button>
            ))}
          </div>
        )}

        <div className="sm-grid">
          <label className="sm-f"><span>Data</span><input type="date" className="form-input" value={data} onChange={e => setData(e.target.value)} /></label>
          <label className="sm-f sm-f2"><span>{riconsegna ? 'Riconsegnato da' : 'Consegnato a'}</span>
            <select className="form-input" value={padroncinoId} onChange={e => setPadroncinoId(e.target.value)}>
              <option value="">— Non indicato —</option>
              {padroncini.map(p => <option key={p.id} value={p.id}>{p.ragioneSociale}</option>)}
            </select>
          </label>
          <label className="sm-f"><span>Autista (se noto)</span><input className="form-input" value={autista} onChange={e => setAutista(e.target.value)} placeholder="Nome di chi lo guidava" /></label>
          <label className="sm-f"><span>Km</span><input className="form-input" inputMode="numeric" value={km} onChange={e => setKm(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Contachilometri" /></label>
          <div className="sm-f"><span>{mezzo.elettrico ? 'Batteria' : 'Carburante'}</span>
            <Seg value={carburante == null ? null : String(carburante)} label={mezzo.elettrico ? 'Batteria' : 'Carburante'}
              options={LIVELLI.map(l => ({ v: String(l.v), label: l.label }))}
              onChange={v => setCarburante(v == null ? null : Number(v))} />
          </div>
        </div>

        <div className="sm-sec">
          <div className="sm-sec-h">
            <h3>Stato dell'automezzo {totale > 0 && <span className="sm-tot">Franchigie da addebitare {fmtEur(totale)}</span>}</h3>
            {consegnaRif && consegnaRif.danni.length > 0 && (
              <button type="button" className="sm-link" onClick={riprendiDanni}>
                Riprendi i {consegnaRif.danni.length} danni della consegna del {fmtDate(consegnaRif.data)}
              </button>
            )}
          </div>
          {riconsegna && (
            <div className="sm-hint">
              {consegnaRif
                ? <>Consegna di riferimento: {fmtDate(consegnaRif.data)}{consegnaRif.padroncino ? ` a ${consegnaRif.padroncino.ragioneSociale}` : ''} · {consegnaRif.danni.length ? `${consegnaRif.danni.length} danni già segnati` : 'nessun danno segnato'}. I danni «c'era già» (grigi) non si addebitano.</>
                : <>Nessuna scheda di consegna precedente per questo mezzo: non si può sapere quali danni c'erano già.</>}
            </div>
          )}
          <div className="sm-mappa">
            <MappaDanni punti={danni.map(d => ({ ...d, nFoto: d.fotoIds.length + nuoviFile.filter(f => f.dannoK === d.k).length }))} riconsegna={riconsegna} selezionato={sel}
              onAggiungi={aggiungiPunto} onSeleziona={seleziona} onSposta={(i, x, y) => setDanno(i, { x, y })} />
            <div className="sm-legenda">
              <span>Clicca sul disegno nel punto danneggiato, poi scrivi la nota. I punti si possono trascinare.</span>
              {riconsegna
                ? <><span><i className="vm-dot is-nuovo" />Danno nuovo</span><span><i className="vm-dot is-gia" />C'era già</span></>
                : <span><i className="vm-dot is-cons" />Presente alla consegna</span>}
            </div>
          </div>

          <input ref={fotoRigaRef} type="file" accept="image/*" multiple hidden
            onChange={e => { aggiungiFile(e.target.files, fotoPerRiga.current); fotoPerRiga.current = null; e.target.value = ''; }} />
          {danni.length > 0 && (
            <div className={`sm-danni-t${riconsegna ? '' : ' is-cons'}`}>
              <div className="sm-dh"><span>#</span><span>Zona</span><span>Nota</span><span>Foto</span><span>Inserito il</span>{riconsegna && <><span>C'era già</span><span>Franchigia €</span></>}<span /></div>
              {danni.map((d, i) => (
                <div key={d.k} className={`sm-dr${d.preesistente ? ' is-gia' : ''}${sel === i ? ' is-sel' : ''}`} onFocus={() => setSel(i)}>
                  <span className={`sm-n ${!riconsegna ? 'is-cons' : d.preesistente ? 'is-gia' : 'is-nuovo'}`} title={d.vista ? 'Segnato sul disegno' : 'Senza punto sul disegno'}>{d.vista ? i + 1 : '–'}</span>
                  {d.vista
                    ? <span className="sm-zona">{vistaLabel(d.vista)}</span>
                    : <select className="form-input" value={d.zona} onChange={e => setDanno(i, { zona: e.target.value })} aria-label="Zona">
                        {[...new Set([...ZONE_DANNO, d.zona])].map(z => <option key={z}>{z}</option>)}
                      </select>}
                  <input ref={el => { descRefs.current[i] = el; }} className="form-input" value={d.descrizione} onChange={e => setDanno(i, { descrizione: e.target.value })} placeholder="es. graffio, ammaccatura, specchietto rotto…" aria-label={`Nota del danno ${i + 1}`} />
                  <span className="sm-fotoriga">
                    {d.fotoIds.map(id => { const doc = allegati.find(a => a.id === id); return doc ? <MiniFoto key={id} doc={doc} onOpen={() => apriFoto(doc)} /> : null; })}
                    {nuoviFile.filter(f => f.dannoK === d.k).map(f => <MiniFoto key={f.id} url={f.url} />)}
                    <button type="button" className="sm-mini sm-mini-add" title="Aggiungi una foto di questo punto" aria-label={`Foto del danno ${i + 1}`}
                      onClick={() => { fotoPerRiga.current = d.k; fotoRigaRef.current?.click(); }}><Icon name="plus" size={12} /></button>
                  </span>
                  <span className="sm-ts">{fmtDataOra(d.inseritoIl)}</span>
                  {riconsegna && <>
                    <label className="sm-check sm-c" title="Danno già presente prima: non si addebita"><input type="checkbox" aria-label="C'era già" checked={d.preesistente} onChange={e => setDanno(i, { preesistente: e.target.checked, franchigia: e.target.checked ? '' : d.franchigia })} /></label>
                    <input className="form-input sm-num" inputMode="decimal" value={d.franchigia} disabled={d.preesistente} onChange={e => setDanno(i, { franchigia: e.target.value })} placeholder={d.preesistente ? '—' : '0,00'} aria-label="Franchigia" />
                  </>}
                  <button type="button" className="sm-del" aria-label={`Togli danno ${i + 1}`} onClick={() => togli(i)}>×</button>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="sm-link" style={{ alignSelf: 'flex-start' }} onClick={() => { daFocus.current = danni.length; setDanni(ds => [...ds, rigaVuota()]); }}>
            + Danno senza punto sul disegno (es. meccanica, interno)
          </button>
        </div>

        <div className="sm-sec">
          <div className="sm-grid">
            <div className="sm-f"><span>Stato di pulizia</span>
              <Seg value={pulizia} options={PULIZIA} onChange={setPulizia} label="Stato di pulizia" />
            </div>
            <div className="sm-f"><span>Stato pneumatici</span>
              <Seg value={pneumatici} options={PNEUMATICI} onChange={setPneumatici} label="Stato pneumatici" />
            </div>
            <label className="sm-f"><span>Nr. lucchetti in dotazione</span>
              <input className="form-input" inputMode="numeric" value={nLucchetti} onChange={e => setNLucchetti(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 120 }} />
            </label>
          </div>
        </div>

        <div className="sm-sec">
          <div className="sm-sec-h"><h3>Documenti e dotazioni</h3>
            <button type="button" className="sm-link" onClick={() => setDotazioni(Object.fromEntries(voci.map(v => [v.key, true])))}>Tutte presenti</button>
          </div>
          <div className="sm-dot">
            {voci.map(v => (
              <label key={v.key} className="sm-check">
                <input type="checkbox" checked={!!dotazioni[v.key]} onChange={e => setDotazioni(d => ({ ...d, [v.key]: e.target.checked }))} />{v.label}
              </label>
            ))}
          </div>
        </div>

        <div className="sm-sec">
          <div className="sm-sec-h"><h3>Foto e allegati</h3></div>
          <input ref={fotoRef} type="file" accept="image/*" multiple hidden onChange={e => { aggiungiFile(e.target.files); e.target.value = ''; }} />
          <input ref={fileRef} type="file" multiple hidden onChange={e => { aggiungiFile(e.target.files); e.target.value = ''; }} />
          <div className="sm-foto">
            {allegati.map(d => (
              <Thumb key={d.id} doc={d} onOpen={() => apriFoto(d)} onRemove={() => rimuoviAllegato(d)}>
                {isImg(d) && danni.length > 0 && (
                  <select className={`sm-punto${puntoDi(d.id) ? ' on' : ''}`} value={puntoDi(d.id)} onChange={e => collegaFoto(d.id, e.target.value)} aria-label={`Punto della foto ${d.nome}`}>
                    {opzioniPunto}
                  </select>
                )}
                {puntoDi(d.id) && <span className={`sm-thumb-n ${coloreRiga(puntoDi(d.id))}`}>{numeroRiga(puntoDi(d.id))}</span>}
              </Thumb>
            ))}
            {nuoviFile.map(f => (
              <div key={f.id} className="sm-thumb is-new">
                <span className="sm-thumb-img">{f.url ? <img src={f.url} alt={f.file.name} /> : <span className="sm-thumb-file"><Icon name="doc" size={18} /><span>{f.file.name}</span></span>}</span>
                <button type="button" className="sm-thumb-x" aria-label={`Togli ${f.file.name}`} onClick={() => setNuoviFile(nf => { if (f.url) URL.revokeObjectURL(f.url); return nf.filter(x => x.id !== f.id); })}>×</button>
                {f.url && danni.length > 0 && (
                  <select className={`sm-punto${f.dannoK ? ' on' : ''}`} value={f.dannoK ?? ''} onChange={e => setNuoviFile(nf => nf.map(x => (x.id === f.id ? { ...x, dannoK: e.target.value || null } : x)))} aria-label={`Punto della foto ${f.file.name}`}>
                    {opzioniPunto}
                  </select>
                )}
                {f.dannoK && <span className={`sm-thumb-n ${coloreRiga(f.dannoK)}`}>{numeroRiga(f.dannoK)}</span>}
              </div>
            ))}
            <button type="button" className="sm-add" onClick={() => fotoRef.current?.click()}><Icon name="plus" size={16} />Foto</button>
            <button type="button" className="sm-add" onClick={() => fileRef.current?.click()}><Icon name="doc" size={16} />File</button>
          </div>
          {nuoviFile.length > 0 && <span className="dm2-small dm2-muted">{nuoviFile.length} file da caricare al salvataggio</span>}
        </div>

        <div className="sm-grid">
          <label className="sm-f sm-f3"><span>Note</span>
            <textarea className="form-input" rows={3} value={note} onChange={e => setNote(e.target.value)} style={{ resize: 'vertical', minHeight: 70, paddingTop: 8 }}
              placeholder={tipo === 'CONSEGNA' ? 'Condizioni generali, pulizia, accordi…' : 'Cosa è successo, accordi sulle franchigie…'} />
          </label>
          <label className="sm-f"><span>Compilata da</span><input className="form-input" value={compilataDa} onChange={e => setCompilataDa(e.target.value)} /></label>
        </div>

        {errore && <div className="sm-err">{errore}</div>}
        <div className="form-actions" style={{ marginTop: 4 }}>
          <span className="dm2-small dm2-muted" style={{ marginRight: 'auto', alignSelf: 'center' }}>{nomePad ? `${tipo === 'CONSEGNA' ? 'A' : 'Da'} ${nomePad}` : ''}</span>
          <button className="btn-outline" onClick={onClose} disabled={saving}>Annulla</button>
          <button className="btn-outline" onClick={() => salva(true)} disabled={saving}>Salva e stampa PDF</button>
          <button className="btn-primary" onClick={() => salva(false)} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva scheda'}</button>
        </div>
      </div>
      <DocumentPreview target={preview} onClose={() => setPreview(null)} />
    </Modal>
  );
}
