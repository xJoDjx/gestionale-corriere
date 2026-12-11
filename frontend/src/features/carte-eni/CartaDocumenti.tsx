// Documenti di una carta ENI (es. modulo di consegna firmato dall'autista, scansionato).
// Usa il sistema documenti comune (entityType 'carta_eni').
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import DocumentPreview from '../../components/ui/DocumentPreview';
import type { PreviewTarget } from '../../components/ui/DocumentPreview';
import { Button, IconButton, Empty, Icon } from '../../components/ds';
import { documentiApi } from '../../lib/api';
import type { Documento } from '../../lib/api';

export const TIPI_DOC_CARTA = [
  { value: 'CONSEGNA', label: 'Consegna firmata' },
  { value: 'RESTITUZIONE', label: 'Restituzione' },
  { value: 'ALTRO', label: 'Altro' },
];
const tipoLabel = (t?: string | null) => TIPI_DOC_CARTA.find((x) => x.value === t)?.label ?? t ?? '';
const fmtData = (d: string) => new Date(d).toLocaleDateString('it-IT');
const fmtSize = (b?: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export interface CartaRef { id: string; numeroCarta: string; utilizzatore?: string | null }

export default function CartaDocumenti({ carta, onClose, onChange }: {
  carta: CartaRef; onClose: () => void; onChange?: (n: number) => void;
}) {
  const [docs, setDocs] = useState<Documento[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [tipo, setTipo] = useState('CONSEGNA');
  const [nome, setNome] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState('');
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const nomeSuggerito = (t: string) => `${tipoLabel(t)} carta ${carta.numeroCarta.slice(-6)}${carta.utilizzatore ? ` · ${carta.utilizzatore}` : ''}`;

  const carica = useCallback(async () => {
    setLoading(true);
    try {
      const d = await documentiApi.list('carta_eni', carta.id);
      setDocs(d);
      onChange?.(d.length);
    } catch (e: any) {
      setErrore(e?.message ?? 'Impossibile caricare i documenti');
    } finally {
      setLoading(false);
    }
  }, [carta.id, onChange]);
  useEffect(() => { carica(); }, [carica]);

  const scegli = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f);
    setErrore('');
    if (!nome.trim()) setNome(nomeSuggerito(tipo));
  };

  const salva = async () => {
    if (!file) { setErrore('Scegli il file da caricare'); return; }
    setSaving(true);
    setErrore('');
    try {
      await documentiApi.upload('carta_eni', carta.id, nome.trim() || nomeSuggerito(tipo), file, { tipo, note: note.trim() || undefined });
      setFile(null); setNome(''); setNote(''); setTipo('CONSEGNA');
      if (inputRef.current) inputRef.current.value = '';
      await carica();
    } catch (e: any) {
      setErrore(e?.message ?? 'Caricamento non riuscito');
    } finally {
      setSaving(false);
    }
  };

  const elimina = async (d: Documento) => {
    if (!window.confirm(`Eliminare "${d.nome}"?`)) return;
    await documentiApi.remove(d.id);
    carica();
  };

  const apri = (d: Documento) => setPreview({
    title: d.nome, path: `/documenti/${d.id}/download`, fileHint: d.filePath, mimeType: d.mimeType,
    onDownload: () => documentiApi.download(d.id),
  });

  return (
    <>
      <Modal open onClose={onClose} width={640}
        title={`Documenti carta ${carta.numeroCarta}`}
        subtitle={carta.utilizzatore ? `Utilizzatore: ${carta.utilizzatore}` : 'Carta non assegnata'}>
        <div className="ced-wrap">
          <div
            className={`ced-drop${drag ? ' is-drag' : ''}${file ? ' has-file' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); scegli(e.dataTransfer.files?.[0]); }}
            role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
          >
            <Icon name={file ? 'doc' : 'upload'} size={18} />
            {file
              ? <span><strong>{file.name}</strong> · {fmtSize(file.size)} <span className="ced-muted">(clic per cambiarlo)</span></span>
              : <span>Trascina qui la scansione o <strong>clic per sceglierla</strong> · PDF o immagine</span>}
            <input ref={inputRef} type="file" accept=".pdf,image/*,.doc,.docx" hidden onChange={(e) => scegli(e.target.files?.[0])} />
          </div>

          {file && (
            <div className="ced-form">
              <label className="ds-field"><span>Tipo</span>
                <select className="ds-input" value={tipo} onChange={(e) => {
                  const t = e.target.value;
                  if (!nome.trim() || nome === nomeSuggerito(tipo)) setNome(nomeSuggerito(t));
                  setTipo(t);
                }}>
                  {TIPI_DOC_CARTA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label className="ds-field"><span>Nome</span>
                <input className="ds-input" value={nome} onChange={(e) => setNome(e.target.value)} />
              </label>
              <label className="ds-field ced-full"><span>Note</span>
                <input className="ds-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Es. consegnata a mano il 10/12" />
              </label>
              <div className="ced-full ced-actions">
                <Button onClick={() => { setFile(null); setNome(''); if (inputRef.current) inputRef.current.value = ''; }} disabled={saving}>Annulla</Button>
                <Button variant="primary" icon="upload" onClick={salva} disabled={saving}>{saving ? 'Caricamento…' : 'Carica documento'}</Button>
              </div>
            </div>
          )}
          {errore && <div className="ced-errore">{errore}</div>}

          {loading ? <Empty>Caricamento…</Empty>
            : docs.length === 0 ? <Empty>Nessun documento per questa carta. Carica la scansione del modulo firmato alla consegna.</Empty>
            : (
              <ul className="ced-list">
                {docs.map((d) => (
                  <li key={d.id}>
                    <button type="button" className="ced-item" onClick={() => apri(d)} title="Apri anteprima">
                      <span className="ced-ic"><Icon name="doc" size={14} /></span>
                      <span className="ced-main">
                        <span className="ced-nome">{d.nome}</span>
                        <span className="ced-meta">
                          {d.tipo && <span className="ced-tipo">{tipoLabel(d.tipo)}</span>}
                          caricato il {fmtData(d.createdAt)}{d.dimensione ? ` · ${fmtSize(d.dimensione)}` : ''}{d.note ? ` · ${d.note}` : ''}
                        </span>
                      </span>
                    </button>
                    <span className="ced-acts">
                      <IconButton icon="download" label="Scarica" onClick={() => documentiApi.download(d.id)} />
                      <IconButton icon="trash" label="Elimina" danger onClick={() => elimina(d)} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </Modal>
      <DocumentPreview target={preview} onClose={() => setPreview(null)} />
    </>
  );
}
