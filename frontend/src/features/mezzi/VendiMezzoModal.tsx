import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { mezziApi, documentiApi } from '../../lib/api';
import type { Mezzo } from '../../lib/api';

const oggi = () => new Date().toISOString().slice(0, 10);
const giorno = (d?: string | null) => (d ? d.slice(0, 10) : '');
const fmtIt = (d: string) => new Date(d).toLocaleDateString('it-IT');

/** Tipo dei documenti caricati con la vendita (compaiono anche nella scheda Documenti) */
export const TIPO_DOC_VENDITA = 'Vendita';

interface Props {
  open: boolean;
  mezzo: Mezzo;
  /** Assegnazione ancora aperta: viene chiusa alla data di vendita */
  assegnazioneAperta?: { nome: string; dataInizio: string } | null;
  onClose: () => void;
  onDone: () => void;
}

/** Vendita del mezzo: acquirente, data, prezzo, note e documenti (atto, fattura…). Serve anche a modificare una vendita già registrata. */
export default function VendiMezzoModal({ open, mezzo, assegnazioneAperta, onClose, onDone }: Props) {
  const modifica = mezzo.stato?.toUpperCase() === 'VENDUTO';
  const [acquirente, setAcquirente] = useState('');
  const [piva, setPiva] = useState('');
  const [data, setData] = useState(oggi());
  const [prezzo, setPrezzo] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setAcquirente(mezzo.venditaAcquirente ?? '');
    setPiva(mezzo.venditaPartitaIva ?? '');
    setData(giorno(mezzo.venditaData) || oggi());
    setPrezzo(mezzo.venditaPrezzo != null ? Number(mezzo.venditaPrezzo).toFixed(2).replace('.', ',') : '');
    setNote(mezzo.venditaNote ?? '');
    setFiles([]); setErrore(''); setSaving(false);
  }, [open, mezzo]);

  const minData = assegnazioneAperta ? giorno(assegnazioneAperta.dataInizio) : undefined;
  const dataInvalida = !data || (minData != null && data < minData);

  const conferma = async () => {
    if (!acquirente.trim()) { setErrore("Indica l'azienda acquirente"); return; }
    if (dataInvalida) { setErrore('Controlla la data di vendita'); return; }
    const p = prezzo.trim() ? Number(prezzo.replace(/\./g, '').replace(',', '.')) : null;
    if (p != null && isNaN(p)) { setErrore('Prezzo non valido'); return; }
    setSaving(true); setErrore('');
    try {
      await mezziApi.vendi(mezzo.id, { acquirente: acquirente.trim(), partitaIva: piva.trim(), data, prezzo: p, note: note.trim() });
      const falliti: string[] = [];
      for (const f of files) {
        try { await documentiApi.upload('mezzo', mezzo.id, f.name, f, { tipo: TIPO_DOC_VENDITA }); }
        catch { falliti.push(f.name); }
      }
      if (falliti.length) { setErrore(`Vendita salvata, ma non sono riuscito a caricare: ${falliti.join(', ')}`); setSaving(false); setFiles(files.filter(f => falliti.includes(f.name))); return; }
      onDone();
    } catch (e: any) {
      setErrore(e?.message ?? 'Salvataggio non riuscito');
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={saving ? () => {} : onClose} width={560}
      title={modifica ? `Vendita di ${mezzo.targa}` : `Vendi ${mezzo.targa}`}
      subtitle={[mezzo.marca, mezzo.modello].filter(Boolean).join(' ') + (mezzo.azienda ? ` · di ${mezzo.azienda.ragioneSociale}` : '')}>
      <div className="form-grid">
        <div className="form-field span-2">
          <label className="form-label">Azienda acquirente <span className="req">*</span></label>
          <input className="form-input" value={acquirente} onChange={e => setAcquirente(e.target.value.toUpperCase())} placeholder="Ragione sociale di chi compra" autoFocus />
        </div>
        <div className="form-field">
          <label className="form-label">Partita IVA acquirente</label>
          <input className="form-input" value={piva} onChange={e => setPiva(e.target.value.replace(/\s/g, ''))} />
        </div>
        <div className="form-field">
          <label className="form-label">Data di vendita <span className="req">*</span></label>
          <input className="form-input" type="date" value={data} min={minData} onChange={e => setData(e.target.value)} />
        </div>
        <div className="form-field">
          <label className="form-label">Prezzo di vendita (€)</label>
          <input className="form-input" inputMode="decimal" value={prezzo} onChange={e => setPrezzo(e.target.value)} placeholder="Facoltativo" />
        </div>
        <div className="form-field span-2">
          <label className="form-label">Note</label>
          <textarea className="form-input" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Condizioni, km alla consegna, accordi…" style={{ resize: 'vertical', minHeight: 70, paddingTop: 8 }} />
        </div>
        <div className="form-field span-2">
          <label className="form-label">Documenti {modifica ? 'da aggiungere' : ''}</label>
          <input ref={fileRef} type="file" multiple hidden onChange={e => { const nuovi = Array.from(e.target.files ?? []); setFiles(f => [...f, ...nuovi]); e.target.value = ''; }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {files.map((f, i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 6, background: '#F4F4F5', fontSize: 12.5 }}>
                {f.name}
                <button type="button" aria-label={`Togli ${f.name}`} onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} style={{ border: 0, background: 'none', cursor: 'pointer', color: '#71717A', fontSize: 14, lineHeight: 1 }}>×</button>
              </span>
            ))}
            <button type="button" className="btn-outline" style={{ padding: '5px 10px', fontSize: 12.5 }} onClick={() => fileRef.current?.click()}>+ Aggiungi file</button>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Atto di vendita, fattura, passaggio di proprietà… Li ritrovi anche nella scheda Documenti.</span>
        </div>
      </div>
      {!modifica && assegnazioneAperta && (
        <div style={{ marginTop: 12, padding: '9px 12px', borderRadius: 8, background: '#FFF7ED', color: '#9A3412', fontSize: 13 }}>
          Il mezzo è assegnato a <b>{assegnazioneAperta.nome}</b> dal {fmtIt(assegnazioneAperta.dataInizio)}: l'assegnazione verrà chiusa alla data di vendita.
        </div>
      )}
      {errore && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--danger)' }}>{errore}</div>}
      <div className="form-actions">
        <button className="btn-outline" onClick={onClose} disabled={saving}>Annulla</button>
        <button className="btn-primary" onClick={conferma} disabled={saving}>{saving ? 'Salvataggio…' : modifica ? 'Salva vendita' : 'Conferma vendita'}</button>
      </div>
    </Modal>
  );
}
